import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHandler} from './worker.mjs';
import {confirmedPayment,QPay,tokenExpiry} from './qpay.mjs';

class FakeD1 {
  constructor() { this.sqlite=new DatabaseSync(':memory:');for(const file of ['schema.sql','bookings.sql'])this.sqlite.exec(readFileSync(new URL(file,import.meta.url),'utf8')); }
  prepare(sql) {
    const sqlite=this.sqlite; let values=[];
    const statement={bind(...args){values=args;return statement;},async first(column){const row=sqlite.prepare(sql).get(...values);return column ? row?.[column] ?? null : row ?? null;},async all(){return {success:true,results:sqlite.prepare(sql).all(...values)};},async run(){const result=sqlite.prepare(sql).run(...values);return {success:true,meta:{changes:Number(result.changes),last_row_id:Number(result.lastInsertRowid)}};}};
    return statement;
  }
  async exec(sql){this.sqlite.exec(sql);return {count:1,duration:0};}
  async batch(statements){this.sqlite.exec('BEGIN');try{const result=[];for(const statement of statements)result.push(await statement.run());this.sqlite.exec('COMMIT');return result;}catch(error){this.sqlite.exec('ROLLBACK');throw error;}}
}

test('paid verification requires exact MNT sum, matching invoice and unique payment IDs',()=>{
  const row={payment_id:'p1',object_id:'invoice',payment_status:'PAID',payment_currency:'MNT',payment_amount:'100'};
  assert.equal(confirmedPayment([row],'invoice',100),true);
  assert.equal(confirmedPayment([row,row],'invoice',100),true);
  assert.equal(confirmedPayment([row],'invoice',200),false);
  assert.equal(confirmedPayment([{...row,payment_amount:'101'}],'invoice',100),false);
  assert.equal(confirmedPayment([{...row,payment_currency:'USD'}],'invoice',100),false);
  assert.equal(confirmedPayment([{...row,object_id:'other'}],'invoice',100),false);
  assert.equal(confirmedPayment([{...row,payment_status:'NEW'}],'invoice',100),false);
  assert.equal(confirmedPayment([{...row,payment_id:''}],'invoice',100),false);
});

test('token expiry accepts duration and epoch seconds but rejects expired tokens',()=>{
  const now=1700000000000;
  assert.equal(tokenExpiry(3600,now),now+3540000);
  assert.equal(tokenExpiry(1700003600,now),now+3540000);
  assert.throws(()=>tokenExpiry(60,now));assert.throws(()=>tokenExpiry(1600000000,now));
});

test('D1 authentication lease prevents parallel refresh and failed login releases claim',async t=>{
  const DB=new FakeD1();t.after(()=>DB.sqlite.close());
  const env={DB,QPAY_ENVIRONMENT:'sandbox',QPAY_CLIENT_ID:'test-client',QPAY_CLIENT_SECRET:'test-secret',QPAY_INVOICE_CODE:'test-code'};
  let calls=0,release;const gate=new Promise(resolve=>{release=resolve;});
  const provider=new QPay(env,async()=>{calls++;await gate;return Response.json({access_token:'test-only-token',expires_in:3600});});
  const otherIsolate=new QPay(env,async()=>{assert.fail('Shared cached token must prevent another authentication request');});
  const first=provider.accessToken();
  for(let i=0;i<20&&calls===0;i++) await new Promise(resolve=>setImmediate(resolve));
  await assert.rejects(otherIsolate.accessToken(),error=>error.status===503);assert.equal(calls,1);
  release();assert.equal(await first,'test-only-token');assert.equal(await otherIsolate.accessToken(),'test-only-token');assert.equal(calls,1);
  DB.sqlite.prepare('UPDATE qpay_auth SET token=NULL,expires=0 WHERE id=1').run();
  const failing=new QPay(env,async()=>new Response('',{status:401}));
  await assert.rejects(failing.accessToken(),error=>error.status===401);
  assert.equal(DB.sqlite.prepare('SELECT lease_until FROM qpay_auth WHERE id=1').get().lease_until,0);
});
function fixture(t,provider) {
  const DB=new FakeD1();t.after(()=>DB.sqlite.close());
  const handler=createHandler({provider});
  const env={DB,PAYMENTS_ADMIN_TOKEN:'test-only-admin-token-'.repeat(3),PAYMENTS_PUBLIC_URL:'https://payments.example.com',QPAY_ENVIRONMENT:'sandbox'};
  const request=(path,{body,auth=true,method=body===undefined?'GET':'POST'}={})=>handler(new Request('https://payments.example.com'+path,{method,headers:{...(auth?{Authorization:'Bearer '+env.PAYMENTS_ADMIN_TOKEN}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})}),env);
  const quote=async(reference='BOOKING',amount=100)=>{const response=await request('/admin/quotes',{body:{reference,amount,availabilityConfirmed:true}});assert.equal(response.status,201);return response.json();};
  const row=id=>DB.sqlite.prepare('SELECT * FROM quotes WHERE id=?').get(id);
  return {request,quote,row,DB};
}

test('admin authorization and explicit availability approval are required',async t=>{
  const f=fixture(t,{});
  assert.equal((await f.request('/admin/quotes',{auth:false})).status,401);
  assert.equal((await f.request('/admin/quotes',{body:{reference:'B',amount:100}})).status,400);
  assert.equal((await f.request('/admin/quotes',{body:{reference:'B',amount:1.5,availabilityConfirmed:true}})).status,400);
  const quote=await f.quote(); assert.equal(f.row(quote.id).status,'approved');
  const response=await f.request('/manage',{auth:false});assert.equal(response.status,200);
  const html=await response.text(); const nonce=html.match(/<script nonce="([^"]+)"/)[1];
  assert.ok(response.headers.get('content-security-policy').includes("script-src 'nonce-"+nonce+"'"));
  assert.doesNotMatch(html,/localStorage|sessionStorage|innerHTML/);
  assert.equal(response.headers.get('cache-control'),'no-store');
});

test('QPay auth failure preserves approved quote for explicit retry',async t=>{
  let failing=true,creates=0;
  const f=fixture(t,{async accessToken(){if(failing)throw Object.assign(new Error('test 401'),{status:401});return 'test-token';},async createInvoice(){creates++;return {invoice_id:'invoice',qr_text:'qr'};}});
  const quote=await f.quote();const path='/admin/quotes/'+quote.id+'/invoice';
  assert.equal((await f.request(path,{body:{}})).status,502);assert.equal(f.row(quote.id).status,'approved');assert.equal(creates,0);
  failing=false;assert.equal((await f.request(path,{body:{}})).status,200);assert.equal(creates,1);
});

test('concurrent invoice requests use one immutable approved amount',async t=>{
  let creates=0,release;const gate=new Promise(resolve=>{release=resolve;});
  const f=fixture(t,{async accessToken(){return 'test-token';},async createInvoice(quote){creates++;assert.equal(quote.amount,100);await gate;return {invoice_id:'invoice',qr_text:'qr'};}});
  const quote=await f.quote();const path='/admin/quotes/'+quote.id+'/invoice';
  const first=f.request(path,{body:{amount:1}});
  // Let the first request reach the provider while its claim is persisted.
  for(let i=0;i<20&&creates===0;i++) await new Promise(resolve=>setImmediate(resolve));
  assert.equal(creates,1);
  const second=await f.request(path,{body:{amount:1}});assert.equal(second.status,409);
  release();assert.equal((await first).status,200);
  assert.equal((await f.request(path,{body:{}})).status,200);assert.equal(creates,1);
});

test('ambiguous invoice failure requires reconciliation and cannot be retried',async t=>{
  let creates=0;
  const f=fixture(t,{async accessToken(){return 'test-token';},async createInvoice(){creates++;throw new Error('test timeout');}});
  const quote=await f.quote();const path='/admin/quotes/'+quote.id+'/invoice';
  assert.equal((await f.request(path,{body:{}})).status,502);assert.equal(f.row(quote.id).status,'needs_review');
  assert.equal((await f.request(path,{body:{}})).status,409);assert.equal(creates,1);
});

test('callback verifies stored invoice, public reads never call provider, and HTML escapes user text',async t=>{
  let checks=0,paid=false;
  const f=fixture(t,{async accessToken(){return 'test-token';},async createInvoice(){return {invoice_id:'invoice',qr_text:'qr',qr_image:'AAAA',urls:[{link:'javascript://bad',description:'bad'},{link:'https://bank.example/pay',description:'<script>bank</script>'}]};},async verifyInvoice(id,amount){checks++;assert.equal(id,'invoice');assert.equal(amount,100);return paid;}});
  const quote=await f.quote('<script>alert(1)</script>');
  await f.request('/admin/quotes/'+quote.id+'/invoice',{body:{}});
  const path=new URL(quote.paymentUrl).pathname;
  const page=await f.request(path,{auth:false});const html=await page.text();
  assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>alert|javascript:\/\/bad|<script>bank/);
  const callback='/callback/'+f.row(quote.id).callback;
  assert.equal((await f.request('/callback/fake',{auth:false})).status,404);
  assert.equal((await f.request(callback,{auth:false})).status,200);assert.equal(f.row(quote.id).status,'awaiting_payment');
  paid=true;await f.request(callback,{auth:false});assert.equal(f.row(quote.id).status,'paid');
  await f.request(callback,{auth:false});await f.request(path+'/status',{auth:false});assert.equal(checks,2);
});


test('QPay sender numbers fit 45 characters, remain stable and differ by quote',async()=>{
 const payloads=[];const q=new QPay({QPAY_ENVIRONMENT:'production',QPAY_INVOICE_CODE:'TEST',QPAY_CLIENT_ID:'test',QPAY_CLIENT_SECRET:'test',DB:{}},async(url,init)=>{payloads.push(JSON.parse(init.body));return new Response(JSON.stringify({invoice_id:'test',qr_text:'test'}));});
 await q.createInvoice({id:'a'.repeat(48),amount:1000},'https://example.com/callback','test');
 await q.createInvoice({id:'a'.repeat(48),amount:1000},'https://example.com/callback','test');
 await q.createInvoice({id:'b'.repeat(48),amount:1000},'https://example.com/callback','test');
 assert.ok(payloads[0].sender_invoice_no.length<=45);assert.equal(payloads[0].sender_invoice_no,payloads[1].sender_invoice_no);assert.notEqual(payloads[0].sender_invoice_no,payloads[2].sender_invoice_no);
});


test('invoice-scoped QPay results may omit object_id but never accept mismatches',()=>{
 const paid={payment_id:'test',payment_status:'PAID',payment_currency:'MNT',payment_amount:'20000.00'};
 assert.equal(confirmedPayment([paid],'invoice',20000),false);
 assert.equal(confirmedPayment([paid],'invoice',20000,true),true);
 assert.equal(confirmedPayment([{...paid,object_id:'other'}],'invoice',20000,true),false);
 assert.equal(confirmedPayment([{...paid,payment_amount:'19999.00'}],'invoice',20000,true),false);
 assert.equal(confirmedPayment([{...paid,payment_currency:'USD'}],'invoice',20000,true),false);
});
