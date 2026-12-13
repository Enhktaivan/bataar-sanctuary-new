import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHandler} from './worker.mjs';
import {confirmedPayment} from './qpay.mjs';
import {drainOutbox,outboxStatement,notificationMail,routeOutbox} from './outbox.mjs';

test('authenticated synthetic test has stable IDs, fixed recipient and no database writes',async t=>{
 const f=fixture(t);
 assert.equal((await f.request('/admin/notifications/test',{body:{test_id:'TEST-ONE'}})).status,401);
 assert.equal((await f.request('/admin/notifications/test',{auth:true,body:{test_id:'TEST-ONE'}})).status,409);
 const env={MAKE_WEBHOOK_URL:'https://hook.example.make.com/TEST_ONLY',MAKE_WEBHOOK_SECRET:'fake-test-key',DB:new Proxy({}, {get(){throw new Error('No DB access permitted');}})};
 let calls=0;const events=[];
 const json=(value,status=200)=>Response.json(value,{status});
 const request=body=>new Request('https://payments.example.invalid/admin/notifications/test',{method:'POST',body:JSON.stringify(body)});
 const fetcher=async(url,options)=>{calls++;assert.equal(options.headers['x-make-apikey'],env.MAKE_WEBHOOK_SECRET);assert.equal(options.redirect,'manual');assert.ok(options.signal instanceof AbortSignal);const event=JSON.parse(options.body);events.push(event);assert.equal(event.customer_email,'customer@example.invalid');assert.equal(event.synthetic_test,true);assert.match(event.customer_subject,/TEST.*NOT A REAL PAYMENT/);assert.match(event.admin_content_html,/БОДИТ ТӨЛБӨР БИШ/);assert.equal(event.amount_mnt,1);assert.ok(!options.body.includes(env.MAKE_WEBHOOK_SECRET));return new Response('accepted',{status:202});};
 assert.equal((await routeOutbox(request({test_id:'TEST-ONE'}),{...env,MAKE_WEBHOOK_SECRET:undefined},null,{json,fetcher})).status,409);
 for(const secret of ['Монгол','with space','a'.repeat(513),'bad\tkey']){
  const response=await routeOutbox(request({test_id:'TEST-ONE'}),{...env,MAKE_WEBHOOK_SECRET:secret},null,{json,fetcher});assert.equal(response.status,409);assert.equal((await response.json()).reason,'configuration');
  assert.equal((await drainOutbox({...f.env,MAKE_WEBHOOK_URL:env.MAKE_WEBHOOK_URL,MAKE_WEBHOOK_SECRET:secret},{fetcher})).configured,false);
 }
 for(const id of ['evil','TEST-<script>','TEST-'+ 'a'.repeat(49)])assert.equal((await routeOutbox(request({test_id:id}),env,null,{json,fetcher})).status,400);
 assert.equal(calls,0);
 for(let i=0;i<2;i++){const response=await routeOutbox(request({test_id:'TEST-ONE'}),env,null,{json,fetcher});assert.deepEqual(await response.json(),{accepted:true,status:202});}
 assert.equal(calls,2);assert.deepEqual(events[0],events[1]);assert.equal(events[0].event_id,'test:TEST-ONE');
 const failure=await routeOutbox(request({test_id:'TEST-ONE'}),env,null,{json,fetcher:async()=>{throw new Error('PRIVATE_PROVIDER_DETAIL');}});assert.equal(failure.status,502);assert.deepEqual(await failure.json(),{accepted:false,status:null,reason:'network',exception:'Error'});
 const redirect=await routeOutbox(request({test_id:'TEST-ONE'}),env,null,{json,fetcher:async(url,options)=>{assert.equal(options.redirect,'manual');return new Response(null,{status:302,headers:{Location:'https://untrusted.example.invalid'}});}});
 assert.equal(redirect.status,502);assert.deepEqual(await redirect.json(),{accepted:false,status:302});
 for(const [error,reason] of [[new DOMException('PRIVATE_DETAIL','TimeoutError'),'timeout'],[new TypeError('PRIVATE header value'),'invalid_header']]){
  const response=await routeOutbox(request({test_id:'TEST-ONE'}),env,null,{json,fetcher:async()=>{throw error;}});assert.deepEqual(await response.json(),{accepted:false,status:null,reason,exception:error.name});
 }
 assert.equal(eventCount(f),0);assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM bookings').get().n,0);assert.equal(f.creates,0);
});

test('payment email subjects and safe content cover nine locales without user HTML',()=>{
 const subjects=['Төлбөр хүлээн авлаа','Payment received','결제가 접수되었습니다','已收到付款','お支払いを受領しました','Платёж получен','Zahlung erhalten','Paiement reçu','Pagamento ricevuto'];
 for(const [index,language] of ['mn','en','ko','zh','ja','ru','de','fr','it'].entries()){
  const event={event_type:'quote.paid',payment_status:'paid',currency:'MNT',amount_mnt:20000,booking_id:'<img src=x onerror="bad">',customer_email:'test@example.invalid',customer_name:'PRIVATE-NAME',reference:'PRIVATE-REFERENCE',language};
  const mail=notificationMail(event);
  assert.equal(mail.customer_subject,subjects[index]);assert.equal(mail.admin_subject,'Мөнгө орлоо');
  assert.match(mail.customer_content_html,/20000 MNT/);assert.match(mail.customer_content_html,/&lt;img/);
  assert.doesNotMatch(JSON.stringify(mail),/<img|PRIVATE-NAME|PRIVATE-REFERENCE|https?:/);
  for(const altered of [{customer_email:null},{booking_id:null},{payment_status:'pending'},{currency:'USD'},{amount_mnt:'<script>'},{amount_mnt:-1}])assert.equal(notificationMail({...event,...altered}).customer_content_html,null);
 }
 const created=notificationMail({event_type:'booking.created',booking_id:'safe-id',customer_email:'test@example.invalid'});
 assert.equal(created.admin_subject,'Шинэ захиалгын хүсэлт');assert.match(created.admin_content_html,/safe-id/);assert.equal(created.customer_subject,null);
});

class FakeD1 {
 constructor(){this.sqlite=new DatabaseSync(':memory:');for(const file of ['schema.sql','bookings.sql','outbox.sql'])this.sqlite.exec(readFileSync(new URL(file,import.meta.url),'utf8'));this.queue=Promise.resolve();}
 prepare(sql){const sqlite=this.sqlite;let values=[];const statement={bind(...args){values=args;return statement;},async first(){return sqlite.prepare(sql).get(...values)||null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async run(){const result=sqlite.prepare(sql).run(...values);return {meta:{changes:Number(result.changes)}};}};return statement;}
 batch(statements){const current=this.queue.then(async()=>{this.sqlite.exec('BEGIN');try{const results=[];for(const statement of statements)results.push(await statement.run());this.sqlite.exec('COMMIT');return results;}catch(error){this.sqlite.exec('ROLLBACK');throw error;}});this.queue=current.catch(()=>{});return current;}
}
const form={name:'Test Guest',email:'guest@example.invalid',phone:'TEST-PHONE',arrival:'2026-11-01',departure:'2026-11-02',persons:'2',lang:'it',message:'PRIVATE-NOTES',website:''};
function fixture(t){
 const DB=new FakeD1();t.after(()=>DB.sqlite.close());let rows=[],creates=0,deliveries=0;
 const handler=createHandler({provider:{async accessToken(){return 'fake-provider-token';},async createInvoice(){creates++;return {invoice_id:'invoice1',qr_text:'qr'};},async verifyInvoice(id,amount){return confirmedPayment(rows,id,amount,true);}},notificationFetcher:async()=>{deliveries++;throw new Error('No live webhook permitted');}});
 const env={DB,PAYMENTS_ADMIN_TOKEN:'private-test-admin-'.repeat(3),PAYMENTS_PUBLIC_URL:'https://payments.example.invalid',QPAY_ENVIRONMENT:'sandbox',MAKE_WEBHOOK_SECRET:'private-test-webhook-secret',MAKE_WEBHOOK_ENABLED_AFTER:'2026-01-01T00:00:00.000Z'};
 const request=(path,{auth=false,form:fields,body,method=fields||body?'POST':'GET',ctx}={})=>handler(new Request(env.PAYMENTS_PUBLIC_URL+path,{method,headers:{Origin:env.PAYMENTS_PUBLIC_URL,...(auth?{Authorization:'Bearer '+env.PAYMENTS_ADMIN_TOKEN}:{}),...(fields?{'Content-Type':'application/x-www-form-urlencoded'}:body?{'Content-Type':'application/json'}:{})},...(fields?{body:new URLSearchParams(fields).toString()}:body?{body:JSON.stringify(body)}:{})}),env,ctx);
 const booking=async()=>{const response=await request('/booking',{form});assert.equal(response.status,303);return DB.sqlite.prepare('SELECT * FROM bookings').get();};
 const invoice=async booking=>{assert.equal((await request('/admin/bookings/'+booking.id+'/approve',{auth:true,body:{amount:20000,availabilityConfirmed:true}})).status,200);assert.equal((await request('/admin/quotes/'+booking.id+'/invoice',{auth:true,body:{}})).status,200);return DB.sqlite.prepare('SELECT * FROM quotes WHERE id=?').get(booking.id);};
 return {DB,env,request,booking,invoice,set rows(value){rows=value;},get deliveries(){return deliveries;},get creates(){return creates;}};
}
const paid={payment_id:'payment1',payment_status:'PAID',payment_currency:'MNT',payment_amount:'20000.00'};
const eventCount=f=>f.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM notification_outbox').get().n;

test('activation requires a valid UTC cutoff and API key; old events stay private and pending',async t=>{
 const f=fixture(t);await f.booking();f.env.MAKE_WEBHOOK_URL='https://hook.example.make.com/TEST_WEBHOOK';
 let calls=0;const fetcher=async()=>{calls++;return new Response('accepted');};
 const valid={...f.env};
 for(const invalid of [{MAKE_WEBHOOK_SECRET:undefined},{MAKE_WEBHOOK_SECRET:' '},{MAKE_WEBHOOK_SECRET:'bad\nkey'},{MAKE_WEBHOOK_ENABLED_AFTER:undefined},{MAKE_WEBHOOK_ENABLED_AFTER:'2026-02-30T00:00:00Z'},{MAKE_WEBHOOK_ENABLED_AFTER:'2026-10-03'},{MAKE_WEBHOOK_ENABLED_AFTER:'2026-10-03T00:00:00+08:00'}]){
  assert.equal((await drainOutbox({...valid,...invalid},{fetcher})).configured,false);
 }
 assert.equal(calls,0);
 const cutoff='2026-10-03T00:00:00.000Z';f.env.MAKE_WEBHOOK_ENABLED_AFTER=cutoff;
 const old=f.DB.sqlite.prepare('SELECT * FROM notification_outbox').get();
 f.DB.sqlite.prepare('UPDATE notification_outbox SET created_at=?').run('2026-10-02T23:59:59.999Z');
 await drainOutbox(f.env,{fetcher});assert.equal(calls,0);
 let row=f.DB.sqlite.prepare('SELECT * FROM notification_outbox').get();assert.equal(row.state,'pending');assert.equal(row.attempts,0);assert.equal(row.payload,old.payload);
 const event={event_id:'booking.created:TEST-NEW',event_type:'booking.created',booking_id:'TEST-NEW',created_at:cutoff};
 await outboxStatement(f.DB,event).run();await drainOutbox(f.env,{fetcher,now:()=>Date.now()+100});assert.equal(calls,1);
 row=f.DB.sqlite.prepare('SELECT * FROM notification_outbox WHERE event_id=?').get(old.event_id);assert.equal(row.state,'pending');assert.equal(row.attempts,0);
});

test('durable booking event excludes private capabilities and nonessential notes',async t=>{
 const f=fixture(t),booking=await f.booking();assert.equal(eventCount(f),1);
 const event=JSON.parse(f.DB.sqlite.prepare('SELECT payload FROM notification_outbox').get().payload);
 assert.equal(event.event_id,'booking.created:'+booking.id);assert.equal(event.event_type,'booking.created');assert.equal(event.language,'it');assert.equal(event.amount_mnt,null);assert.equal(event.customer_email,form.email);
 assert.equal(event.admin_subject,'Шинэ захиалгын хүсэлт');assert.match(event.admin_content_html,new RegExp(booking.id));assert.equal(event.customer_content_html,null);
 for(const sensitive of [booking.token,form.phone,form.message,f.env.PAYMENTS_ADMIN_TOKEN])assert.ok(!JSON.stringify(event).includes(sensitive));
 assert.equal(f.creates,0);assert.equal(f.deliveries,0);
});

test('only exact verified payment creates one stable owner/customer notification event',async t=>{
 const f=fixture(t),booking=await f.booking(),quote=await f.invoice(booking);
 for(const wrong of [{...paid,payment_currency:'USD'},{...paid,payment_amount:'19999'},{...paid,payment_status:'NEW'},{...paid,object_id:'other-invoice'}]){
  f.rows=[wrong];assert.equal((await f.request('/callback/'+quote.callback)).status,200);assert.equal(eventCount(f),1);
 }
 f.rows=[paid,paid];
 const responses=await Promise.all([f.request('/callback/'+quote.callback),f.request('/admin/quotes/'+quote.id+'/verify',{auth:true,body:{}})]);for(const response of responses)assert.equal(response.status,200);
 assert.equal(eventCount(f),2);assert.equal(f.DB.sqlite.prepare('SELECT status FROM quotes').get().status,'paid');
 const event=JSON.parse(f.DB.sqlite.prepare("SELECT payload FROM notification_outbox WHERE event_type='quote.paid'").get().payload);
 assert.equal(event.event_id,'quote.paid:'+quote.id);assert.equal(event.booking_id,booking.id);assert.equal(event.customer_email,form.email);assert.equal(event.amount_mnt,20000);assert.equal(event.currency,'MNT');assert.equal(event.language,'it');assert.equal(event.admin_message,'Мөнгө орлоо');assert.equal(event.customer_message,'Төлбөр хүлээн авлаа');
 assert.equal(event.customer_subject,'Pagamento ricevuto');assert.match(event.customer_content_html,/20000 MNT/);assert.equal(event.admin_subject,'Мөнгө орлоо');
 for(const sensitive of [quote.callback,quote.token,booking.token,'invoice1',form.phone,form.message,f.env.PAYMENTS_ADMIN_TOKEN])assert.ok(!JSON.stringify(event).includes(sensitive));
 await f.request('/callback/'+quote.callback);assert.equal(eventCount(f),2);assert.equal(f.deliveries,0);
});

test('manual quote has no fabricated customer email or guest confirmation recipient',async t=>{
 const f=fixture(t);const quote=await (await f.request('/admin/quotes',{auth:true,body:{reference:'Camp reference',amount:20000,availabilityConfirmed:true}})).json();await f.request('/admin/quotes/'+quote.id+'/invoice',{auth:true,body:{}});
 const row=f.DB.sqlite.prepare('SELECT * FROM quotes').get();f.rows=[paid];await f.request('/callback/'+row.callback);
 const event=JSON.parse(f.DB.sqlite.prepare('SELECT payload FROM notification_outbox').get().payload);assert.equal(event.customer_email,null);assert.equal(event.customer_message,null);assert.equal(event.reference,'Camp reference');assert.equal(event.admin_message,'Мөнгө орлоо');
});

test('booking/payment writes roll back with outbox failure rather than lose a durable event',async t=>{
 const f=fixture(t);f.DB.sqlite.exec("CREATE TRIGGER fail_outbox BEFORE INSERT ON notification_outbox BEGIN SELECT RAISE(ABORT,'fake outbox failure'); END");
 assert.equal((await f.request('/booking',{form})).status,502);assert.equal(f.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM bookings').get().n,0);
 f.DB.sqlite.exec('DROP TRIGGER fail_outbox');const booking=await f.booking(),quote=await f.invoice(booking);f.rows=[paid];
 f.DB.sqlite.exec("CREATE TRIGGER fail_outbox BEFORE INSERT ON notification_outbox BEGIN SELECT RAISE(ABORT,'fake outbox failure'); END");
 assert.equal((await f.request('/callback/'+quote.callback)).status,502);assert.equal(f.DB.sqlite.prepare('SELECT status FROM quotes').get().status,'awaiting_payment');
 f.DB.sqlite.exec('DROP TRIGGER fail_outbox');assert.equal((await f.request('/callback/'+quote.callback)).status,200);assert.equal(eventCount(f),2);
});

test('Make-off and fake Make outage never interrupt verified payment response',async t=>{
 const f=fixture(t),booking=await f.booking(),quote=await f.invoice(booking);f.rows=[paid];
 const tasks=[],ctx={waitUntil(promise){tasks.push(promise);}};
 f.env.MAKE_WEBHOOK_URL='https://hook.example.make.com/TEST_ONLY_PRIVATE_WEBHOOK';
 assert.equal((await f.request('/callback/'+quote.callback,{ctx})).status,200);await Promise.all(tasks);
 assert.equal(f.DB.sqlite.prepare('SELECT status FROM quotes').get().status,'paid');assert.ok(f.deliveries>0);
 const events=f.DB.sqlite.prepare('SELECT state,last_error FROM notification_outbox').all();assert.ok(events.every(row=>row.state==='pending'&&row.last_error==='network_error'));
});

test('delivery leases, retries and event IDs prevent duplicate in-flight dispatch',async t=>{
 const f=fixture(t),booking=await f.booking();f.env.MAKE_WEBHOOK_URL='https://hook.example.make.com/TEST_WEBHOOK';f.env.MAKE_WEBHOOK_SECRET='private-test-webhook-secret';
 let release,calls=0,started;const gate=new Promise(resolve=>release=resolve),ready=new Promise(resolve=>started=resolve);const start=Date.now()+100;
 const fetcher=async(url,request)=>{calls++;assert.equal(url,f.env.MAKE_WEBHOOK_URL);assert.equal(request.headers['x-make-apikey'],f.env.MAKE_WEBHOOK_SECRET);assert.equal(request.headers['X-Bataar-Event-Id'],'booking.created:'+booking.id);assert.ok(!request.body.includes(f.env.MAKE_WEBHOOK_SECRET));started();await gate;return new Response('Accepted',{status:200});};
 const first=drainOutbox(f.env,{fetcher,now:()=>start});await ready;assert.equal((await drainOutbox(f.env,{fetcher,now:()=>start})).attempted,0);release();await first;assert.equal(calls,1);
 assert.equal(f.DB.sqlite.prepare('SELECT state FROM notification_outbox').get().state,'accepted');assert.equal((await drainOutbox(f.env,{fetcher,now:()=>start+60000})).attempted,0);
});

test('retry backoff, stale lease recovery and attempt ceiling remain bounded',async t=>{
 const f=fixture(t);await f.booking();f.env.MAKE_WEBHOOK_URL='https://hook.example.make.com/TEST_WEBHOOK';const start=Date.now()+100;
 let calls=0;const fetcher=async()=>{calls++;return new Response('',{status:503});};
 await drainOutbox(f.env,{fetcher,now:()=>start});let row=f.DB.sqlite.prepare('SELECT * FROM notification_outbox').get();assert.equal(row.state,'pending');assert.equal(row.attempts,1);assert.equal(row.available_at,start+60000);
 await drainOutbox(f.env,{fetcher,now:()=>start+1000});assert.equal(calls,1);
 f.DB.sqlite.prepare("UPDATE notification_outbox SET state='sending',attempts=4,lease='expired',lease_until=?").run(start-1);
 await drainOutbox(f.env,{fetcher,now:()=>start});row=f.DB.sqlite.prepare('SELECT * FROM notification_outbox').get();assert.equal(row.attempts,5);assert.equal(row.state,'failed');
 await drainOutbox(f.env,{fetcher,now:()=>start+3600000});assert.equal(calls,2);
 f.DB.sqlite.prepare("UPDATE notification_outbox SET state='sending',lease_until=?").run(start-1);await drainOutbox(f.env,{fetcher,now:()=>start});assert.equal(f.DB.sqlite.prepare('SELECT state FROM notification_outbox').get().state,'failed');assert.equal(calls,2);
});

test('outbox inspection/retry requires admin and excludes secrets/payload from API',async t=>{
 const f=fixture(t),booking=await f.booking(),eventId='booking.created:'+booking.id;
 assert.equal((await f.request('/admin/notifications')).status,401);assert.equal((await f.request('/admin/notifications/'+encodeURIComponent(eventId)+'/retry',{body:{}})).status,401);
 const admin=await f.request('/admin/notifications',{auth:true}),text=await admin.text();assert.equal(admin.status,200);assert.ok(!text.includes(form.email));assert.ok(!text.includes(form.message));assert.ok(!text.includes(booking.token));
 f.DB.sqlite.prepare("UPDATE notification_outbox SET state='failed',attempts=5").run();
 assert.equal((await f.request('/admin/notifications/'+encodeURIComponent(eventId)+'/retry',{auth:true,body:{}})).status,200);let row=f.DB.sqlite.prepare('SELECT * FROM notification_outbox').get();assert.equal(row.state,'pending');assert.equal(row.attempts,0);
 f.DB.sqlite.prepare("UPDATE notification_outbox SET state='accepted'").run();assert.equal((await f.request('/admin/notifications/'+encodeURIComponent(eventId)+'/retry',{auth:true,body:{}})).status,409);
 assert.equal((await f.request('/admin/notifications/dispatch',{auth:true,body:{}})).status,409);
});
