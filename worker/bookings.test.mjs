import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHandler} from './worker.mjs';
import vm from 'node:vm';

class FakeD1 {
  constructor() {
    this.sqlite=new DatabaseSync(':memory:');
    for(const file of ['schema.sql','bookings.sql']) this.sqlite.exec(readFileSync(new URL(file,import.meta.url),'utf8'));
  }
  prepare(sql) {
    const sqlite=this.sqlite;let values=[];
    const statement={
      bind(...args){values=args;return statement;},
      async first(column){const row=sqlite.prepare(sql).get(...values);return column?row?.[column]??null:row??null;},
      async all(){return {success:true,results:sqlite.prepare(sql).all(...values)};},
      async run(){const result=sqlite.prepare(sql).run(...values);return {success:true,meta:{changes:Number(result.changes),last_row_id:Number(result.lastInsertRowid)}};}
    };return statement;
  }
  async exec(sql){this.sqlite.exec(sql);return {count:1,duration:0};}
  async batch(statements){this.sqlite.exec('BEGIN');try{const result=[];for(const statement of statements)result.push(await statement.run());this.sqlite.exec('COMMIT');return result;}catch(error){this.sqlite.exec('ROLLBACK');throw error;}}
}

function fixture(t) {
  const DB=new FakeD1();t.after(()=>DB.sqlite.close());
  let invoiceCalls=0;
  const handler=createHandler({provider:{async accessToken(){return 'test-only-token';},async createInvoice(){invoiceCalls++;throw new Error('Inquiry handling must not create an invoice');}}});
  const env={DB,PAYMENTS_ADMIN_TOKEN:'test-only-admin-token-'.repeat(3),PAYMENTS_PUBLIC_URL:'https://payments.example.com',QPAY_ENVIRONMENT:'sandbox'};
  const request=(path,{form,body,auth=false,origin='https://payments.example.com',method=form||body?'POST':'GET'}={})=>handler(new Request(env.PAYMENTS_PUBLIC_URL+path,{method,headers:{...(auth?{Authorization:'Bearer '+env.PAYMENTS_ADMIN_TOKEN}:{}),...(origin?{Origin:origin}:{}),...(form?{'Content-Type':'application/x-www-form-urlencoded'}:body?{'Content-Type':'application/json'}:{})},...(form?{body:new URLSearchParams(form).toString()}:body?{body:JSON.stringify(body)}:{})}),env);
  return {DB,handler,env,request,get invoiceCalls(){return invoiceCalls;}};
}

const valid={name:'Test Guest',email:'guest@example.com',phone:'+976 99112233',arrival:'2026-11-01',departure:'2026-11-03',persons:'2',message:'Test only',website:''};
const count=(f,table)=>f.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;
async function inquiry(f){const response=await f.request('/booking',{form:valid});assert.equal(response.status,303);return f.DB.sqlite.prepare('SELECT * FROM bookings').get();}

test('public booking form stores a pending inquiry and does not issue payment',async t=>{
  const f=fixture(t);const form=await f.request('/booking');assert.equal(form.status,200);assert.equal(form.headers.get('Referrer-Policy'),'same-origin');assert.match(await form.text(),/name="website"/);
  const response=await f.request('/booking',{form:valid});assert.equal(response.status,303);
  const row=f.DB.sqlite.prepare('SELECT * FROM bookings').get();assert.equal(row.status,'pending');assert.equal(row.quote_id,null);
  assert.equal(count(f,'quotes'),0);assert.equal(f.invoiceCalls,0);
  const confirmation=await f.request(response.headers.get('location'));assert.equal(confirmation.status,200);assert.match(await confirmation.text(),/Test Guest/);
});

test('origin enforcement and honeypot prevent unwanted booking writes',async t=>{
  const f=fixture(t);
  assert.equal((await f.request('/booking',{form:valid,origin:'https://other.example.com'})).status,403);
  assert.equal((await f.request('/booking',{form:valid,origin:null})).status,403);
  assert.equal((await f.request('/booking',{form:{...valid,website:'spam'}})).status,200);
  assert.equal(count(f,'bookings'),0);assert.equal(count(f,'quotes'),0);
});

test('malformed dates, contacts and guest counts are rejected',async t=>{
  const f=fixture(t);
  for(const change of [{arrival:'2026-02-30'},{arrival:'tomorrow'},{departure:valid.arrival},{departure:'2026-10-31'},{name:''},{email:'invalid'},{phone:''},{persons:'0'},{persons:'2.5'},{persons:'101'}]) {
    assert.equal((await f.request('/booking',{form:{...valid,...change}})).status,400,JSON.stringify(change));
  }
  assert.equal(count(f,'bookings'),0);assert.equal(count(f,'quotes'),0);
});

test('booking approval requires administrator and explicit availability',async t=>{
  const f=fixture(t),booking=await inquiry(f),path='/admin/bookings/'+booking.id+'/approve';
  assert.equal((await f.request('/admin/bookings')).status,401);
  assert.equal((await f.request(path,{body:{amount:100,availabilityConfirmed:true}})).status,401);
  for(const body of [{amount:100},{amount:100,availabilityConfirmed:false},{amount:-1,availabilityConfirmed:true},{amount:1.5,availabilityConfirmed:true}]) assert.equal((await f.request(path,{auth:true,body})).status,400);
  assert.equal(count(f,'quotes'),0);assert.equal(f.DB.sqlite.prepare('SELECT status FROM bookings WHERE id=?').get(booking.id).status,'pending');
  const approved=await f.request(path,{auth:true,body:{amount:100,availabilityConfirmed:true}});assert.equal(approved.status,200);
  assert.equal((await approved.json()).amount,100);assert.equal(count(f,'quotes'),1);assert.equal(f.invoiceCalls,0);
});

test('parallel and repeated approval links one immutable quote',async t=>{
  const f=fixture(t),booking=await inquiry(f),path='/admin/bookings/'+booking.id+'/approve';
  // Real D1 batch is atomic; avoid transaction overlap in this SQLite adapter.
  const rawBatch=f.DB.batch.bind(f.DB);let queue=Promise.resolve();
  f.DB.batch=statements=>{const current=queue.then(()=>rawBatch(statements));queue=current.catch(()=>{});return current;};
  const responses=await Promise.all([100,200].map(amount=>f.request(path,{auth:true,body:{amount,availabilityConfirmed:true}})));
  for(const response of responses)assert.equal(response.status,200);
  const results=await Promise.all(responses.map(r=>r.json()));assert.equal(results[0].id,results[1].id);assert.equal(results[0].amount,results[1].amount);
  const repeated=await f.request(path,{auth:true,body:{amount:300,availabilityConfirmed:true}});assert.equal(repeated.status,200);assert.equal((await repeated.json()).amount,results[0].amount);
  assert.equal(count(f,'quotes'),1);assert.equal(f.invoiceCalls,0);
});


test('room totals use stored tariffs and ignore client amount',async t=>{
 const cases=[['standard',1,680000],['standard',3,1760000],['deluxe',3,3020000],['family',7,2600000]];
 for(const [room,persons,expected] of cases){const f=fixture(t);const response=await f.request('/booking',{form:{...valid,room,persons:String(persons),amount:'1'}});assert.equal(response.status,303);const pricing=JSON.parse(f.DB.sqlite.prepare('SELECT pricing FROM bookings').get().pricing);assert.equal(pricing.amount,expected);assert.equal(pricing.nights,2);const admin=await (await f.request('/admin/bookings',{auth:true})).json();assert.equal(JSON.parse(admin[0].pricing).amount,expected);}
 const f=fixture(t);assert.equal((await f.request('/booking',{form:{...valid,room:'fake'}})).status,400);
});

test('customer saved link reflects approval, invoice readiness and paid status',async t=>{
 const f=fixture(t),booking=await inquiry(f),path='/booking/confirmed/'+booking.token;
 assert.match(await (await f.request(path)).text(),/баталгаажуулалт хүлээж/);
 await f.request('/admin/bookings/'+booking.id+'/approve',{auth:true,body:{amount:520000,availabilityConfirmed:true}});
 let html=await (await f.request(path)).text();assert.match(html,/520,000/);assert.match(html,/нэхэмжлэхийг бэлдэж/);assert.doesNotMatch(html,/QR код харах/);
 f.DB.sqlite.prepare("UPDATE quotes SET status='awaiting_payment' WHERE id=?").run(booking.id);
 html=await (await f.request(path)).text();assert.match(html,/QPay-аар төлөх/);
 f.DB.sqlite.prepare("UPDATE quotes SET status='paid' WHERE id=?").run(booking.id);
 html=await (await f.request(path)).text();assert.match(html,/Захиалга, төлбөр баталгаажсан/);assert.doesNotMatch(html,/QPay-аар төлөх/);
 const rows=await (await f.request('/admin/bookings',{auth:true})).json();assert.equal(rows[0].bookingUrl,f.env.PAYMENTS_PUBLIC_URL+path);assert.equal(f.invoiceCalls,0);
});

test('site admin CORS permits only approved site origin and still requires token',async t=>{
 const f=fixture(t);const preflight=await f.request('/admin/bookings',{method:'OPTIONS',origin:'https://bataartravel.mn'});assert.equal(preflight.status,204);assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),'https://bataartravel.mn');
 assert.equal((await f.request('/admin/bookings',{origin:'https://bataartravel.mn'})).status,401);
 assert.equal((await f.request('/admin/bookings',{auth:true,origin:'https://bataartravel.mn'})).status,200);
 assert.equal((await f.request('/admin/bookings',{auth:true,origin:'https://evil.example.com'})).status,403);
 assert.equal((await f.request('/admin/bookings',{method:'OPTIONS',origin:'https://evil.example.com'})).status,403);
});

test('all nine booking languages render complete labels and preserve selected language',async t=>{
 const f=fixture(t);
 const titles={mn:'Захиалгын хүсэлт',en:'Reservation request',ko:'예약 요청',zh:'预订申请',ja:'予約リクエスト',ru:'Заявка на бронирование',de:'Buchungsanfrage',fr:'Demande de réservation',it:'Richiesta di prenotazione'};
 const backLabels={mn:'Сайт руу буцах',en:'Back to website',ko:'웹사이트로 돌아가기',zh:'返回网站',ja:'サイトに戻る',ru:'Вернуться на сайт',de:'Zurück zur Website',fr:'Retour au site',it:'Torna al sito'};
 for(const [lang,title] of Object.entries(titles)){
  const response=await f.request('/booking?lang='+lang+'&room=deluxe&persons=2&arrival=2026-11-01&departure=2026-11-03');const html=await response.text();
  assert.match(html,new RegExp('<html lang="'+lang+'">'));assert.ok(html.includes(title));assert.doesNotMatch(html,/undefined|<script>/);
  assert.ok(html.includes('<a class="site-back" href="https://bataartravel.mn/">← '+backLabels[lang]+'</a>'));
  const script=html.match(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/);assert.ok(script);assert.ok(response.headers.get('Content-Security-Policy').includes("script-src 'nonce-"+script[1]+"'"));new vm.Script(script[2]);
  assert.ok(html.includes('name="lang" value="'+lang+'"'));assert.equal((html.match(/<option value="it"/g)||[]).length,1);
  assert.ok(html.includes('Visa / Mastercard'));assert.ok(response.headers.get('Content-Security-Policy').includes("img-src 'self' https://bataartravel.mn"));
 }
 const response=await f.request('/booking?lang=it',{form:{...valid,lang:'it'}});assert.equal(response.status,303);assert.match(response.headers.get('Location'),/\?lang=it$/);
 const row=f.DB.sqlite.prepare('SELECT * FROM bookings').get();
 let html=await (await f.request(response.headers.get('Location'))).text();assert.match(html,/Richiesta ricevuta/);assert.match(html,/Aggiorna stato/);assert.ok(html.includes('<a class="site-back" href="https://bataartravel.mn/">← Torna al sito</a>'));
 await f.request('/admin/bookings/'+row.id+'/approve',{auth:true,body:{amount:520000,availabilityConfirmed:true}});
 f.DB.sqlite.prepare("UPDATE quotes SET status='awaiting_payment' WHERE id=?").run(row.id);
 html=await (await f.request(response.headers.get('Location'))).text();assert.match(html,/Paga con QPay/);assert.match(html,/href="\/pay\/[^"?]+\?lang=it"/);
});

test('language selector escapes query values and invalid languages fall back safely',async t=>{
 const f=fixture(t);const payload='"><script>alert(1)</script>';
 const html=await (await f.request('/booking?lang='+encodeURIComponent(payload)+'&room='+encodeURIComponent(payload)+'&arrival='+encodeURIComponent(payload))).text();
 assert.match(html,/<html lang="mn">/);assert.doesNotMatch(html,/<script>|<\/textarea><script>/);assert.match(html,/&lt;script&gt;/);
 const response=await f.request('/booking',{form:{...valid,lang:payload}});assert.equal(response.status,303);assert.match(response.headers.get('Location'),/\?lang=mn$/);
});

test('tour and room-only requests do not invent a tariff and options remain private',async t=>{
 for(const service of ['tour','room']){
  const f=fixture(t),tour='Canyon <script>test</script>';
  const form={...valid,lang:'en',service,room:'family',tour,meal_plan:'room_only',currency:'USD',amount:'1'};
  const response=await f.request('/booking?lang=en',{form});assert.equal(response.status,303);
  const row=f.DB.sqlite.prepare('SELECT * FROM bookings').get();assert.equal(row.pricing,null);assert.match(row.message,/Booking options: room_only\|USD/);
  assert.equal(count(f,'quotes'),0);assert.equal(f.invoiceCalls,0);
  const html=await (await f.request(response.headers.get('Location'))).text();assert.match(html,/separate camp quote/);assert.doesNotMatch(html,/<script>|guest@example.com|Test only/);
  if(service==='tour')assert.match(html,/Canyon &lt;script&gt;test&lt;\/script&gt;/);else assert.match(html,/Family room/);
 }
 const f=fixture(t);const html=await (await f.request('/booking?lang=it&service=tour&tour=Canyon&meal_plan=room_only&currency=USD')).text();assert.match(html,/name="service" value="tour"/);assert.match(html,/name="meal_plan" value="room_only"/);assert.match(html,/id="standard-rates" hidden/);
 for(const change of [{meal_plan:'free'},{currency:'EUR'},{service:'other'}])assert.equal((await f.request('/booking',{form:{...valid,...change}})).status,400);
});

test('same-day tours are accepted while accommodation still requires a night',async t=>{
 const f=fixture(t);assert.equal((await f.request('/booking',{form:{...valid,service:'tour',tour:'Day excursion',departure:valid.arrival}})).status,303);
 assert.equal(f.DB.sqlite.prepare('SELECT pricing FROM bookings').get().pricing,null);
 assert.equal((await f.request('/booking',{form:{...valid,service:'room',departure:valid.arrival}})).status,400);
});

test('configured dated USD estimate never changes stored MNT tariff',async t=>{
 const f=fixture(t);f.env.BOOKING_USD_RATE='3595.79';f.env.BOOKING_USD_RATE_DATE='2026-10-02';
 const response=await f.request('/booking',{form:{...valid,lang:'en',currency:'USD',meal_plan:'full_board'}});assert.equal(response.status,303);
 const row=f.DB.sqlite.prepare('SELECT * FROM bookings').get();assert.equal(JSON.parse(row.pricing).amount,1080000);
 const html=await (await f.request(response.headers.get('Location'))).text();assert.match(html,/1 USD = 3,595.79 MNT \(2026-10-02\)/);assert.match(html,/≈ 300.35 USD/);assert.match(html,/final invoice and QPay payment are in MNT/);
});

test('standard room-only lodging handles solo, paired and odd groups without changing full-board',async t=>{
 for(const [persons,expected] of [[1,420000],[2,560000],[3,980000]]){
  const f=fixture(t);const response=await f.request('/booking',{form:{...valid,room:'standard',persons:String(persons),meal_plan:'room_only',amount:'1'}});assert.equal(response.status,303);
  const row=f.DB.sqlite.prepare('SELECT * FROM bookings').get(),pricing=JSON.parse(row.pricing);assert.equal(pricing.amount,expected);assert.equal(pricing.mealPlan,'room_only');assert.equal(pricing.breakdown.breakfast,0);assert.equal(pricing.breakdown.lunch,0);assert.equal(pricing.breakdown.dinner,0);
  const html=await (await f.request(response.headers.get('Location'))).text();assert.doesNotMatch(html,/байр \+ 3 хоол/);
 }
 for(const [room,persons,expected] of [['standard',1,680000],['standard',2,1080000],['deluxe',1,1220000],['deluxe',2,1800000],['family',6,1300000]]){
  const f=fixture(t);const response=await f.request('/booking',{form:{...valid,room,persons:String(persons),meal_plan:'full_board'}});assert.equal(response.status,303);assert.equal(JSON.parse(f.DB.sqlite.prepare('SELECT pricing FROM bookings').get().pricing).amount,expected);
 }
 for(const room of ['deluxe','family']){const f=fixture(t);assert.equal((await f.request('/booking',{form:{...valid,room,meal_plan:'room_only'}})).status,303);assert.equal(f.DB.sqlite.prepare('SELECT pricing FROM bookings').get().pricing,null);}
});

test('nonce-protected live estimate handles changed fields and authoritative server totals',async t=>{
 const f=fixture(t);f.env.BOOKING_USD_RATE='3595.79';f.env.BOOKING_USD_RATE_DATE='2026-10-02';
 const response=await f.request('/booking?lang=en&tour='+encodeURIComponent('</script><script>alert(1)</script>'));
 const html=await response.text(),script=html.match(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/);assert.equal((html.match(/<script nonce=/g)||[]).length,1);
 assert.ok(response.headers.get('Content-Security-Policy').includes("script-src 'nonce-"+script[1]+"'"));assert.ok(!script[2].includes('alert(1)'));assert.doesNotMatch(script[2],/innerHTML|fetch\(|localStorage/);
 const field=value=>({value,label:{hidden:false},closest(){return this.label;}}),fields={service:field('room'),room:field('standard'),tour:field(''),persons:field('1'),arrival:field('2026-11-01'),departure:field('2026-11-03'),meal_plan:field('full_board'),currency:field('MNT')};
 const live={},fallback={},rates={},listeners={};const form={elements:{namedItem:name=>fields[name]},addEventListener(name,callback){listeners[name]=callback;}};
 vm.runInNewContext(script[2],{document:{querySelector:()=>form,getElementById:id=>id==='live-estimate'?live:id==='standard-rates'?rates:fallback}});
 assert.equal(fallback.hidden,true);assert.match(live.textContent,/680,000 ₮/);assert.equal(fields.tour.label.hidden,true);
 fields.meal_plan.value='room_only';listeners.change();assert.match(live.textContent,/420,000 ₮/);assert.doesNotMatch(live.textContent,/3 meals/);
 fields.currency.value='USD';listeners.input();assert.match(live.textContent,/116.80 USD/);assert.match(live.textContent,/2026-10-02/);
 fields.room.value='deluxe';listeners.change();assert.match(live.textContent,/separate camp quote/);
 fields.meal_plan.value='full_board';listeners.change();assert.match(live.textContent,/1,220,000 ₮/);
 fields.service.value='tour';listeners.change();assert.equal(fields.room.label.hidden,true);assert.equal(fields.tour.label.hidden,false);assert.equal(rates.hidden,true);assert.equal(fields.persons.max,'100');assert.doesNotMatch(live.textContent,/1,220,000/);
 fields.service.value='room';fields.room.value='standard';fields.departure.value=fields.arrival.value;listeners.change();assert.match(live.textContent,/Submit your details/);assert.equal(rates.hidden,false);assert.equal(fields.persons.max,'50');
});

test('room guest limit is consistently fifty and tour limit is one hundred',async t=>{
 const f=fixture(t);assert.match(await (await f.request('/booking')).text(),/name="persons"[^>]*max="50"/);
 assert.match(await (await f.request('/booking?service=tour')).text(),/name="persons"[^>]*max="100"/);
 for(const meal_plan of ['full_board','room_only'])assert.equal((await f.request('/booking',{form:{...valid,persons:'51',meal_plan}})).status,400);
 assert.equal((await f.request('/booking',{form:{...valid,persons:'50'}})).status,303);
 assert.equal((await f.request('/booking',{form:{...valid,service:'tour',persons:'100'}})).status,303);
 assert.equal((await f.request('/booking',{form:{...valid,service:'tour',persons:'101'}})).status,400);
});

test('language Apply serializes current booking choices without customer contact details',async t=>{
 const f=fixture(t);const html=await (await f.request('/booking?lang=mn&service=room&room=standard&persons=2&arrival=2026-10-10&departure=2026-10-11')).text();
 const script=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
 const field=value=>({value,label:{},closest(){return this.label;}});
 const fields={service:field('room'),tour:field(''),meal_plan:field('full_board'),currency:field('MNT'),room:field('standard'),persons:field('2'),arrival:field('2026-10-10'),departure:field('2026-10-11'),name:field('Private Guest'),email:field('private@example.com'),phone:field('private phone'),message:field('private notes')};
 const selectors=html.match(/<form method="get" class="language">([\s\S]*?)<\/form>/)[1];
 const languageFields={lang:field('mn')};for(const match of selectors.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g))languageFields[match[1]]=field(match[2]);
 const postEvents={},getEvents={},nodes={'live-estimate':{},'fallback-price':{},'standard-rates':{}};
 const post={elements:{namedItem:name=>fields[name]},addEventListener:(name,callback)=>postEvents[name]=callback};
 const get={elements:{namedItem:name=>languageFields[name]},addEventListener:(name,callback)=>getEvents[name]=callback};
 vm.runInNewContext(script,{document:{querySelector:selector=>selector==='form.language'?get:post,getElementById:id=>nodes[id]}});
 fields.meal_plan.value='room_only';fields.service.value='tour';fields.tour.value='Canyon trip';fields.currency.value='USD';fields.room.value='family';fields.persons.value='7';fields.arrival.value='2026-11-01';fields.departure.value='2026-11-01';postEvents.change();
 // Submit sync also catches programmatic changes without an input/change event.
 fields.tour.value='Updated canyon trip';languageFields.lang.value='it';getEvents.submit();
 const params=new URLSearchParams(Object.entries(languageFields).map(([name,item])=>[name,item.value]));
 for(const name of ['service','tour','meal_plan','currency','room','persons','arrival','departure'])assert.equal(params.get(name),fields[name].value,name);
 assert.equal(params.get('lang'),'it');assert.equal(params.get('meal_plan'),'room_only');assert.equal(params.get('service'),'tour');
 for(const name of ['name','email','phone','message'])assert.equal(params.has(name),false);
 const translated=await (await f.request('/booking?'+params)).text();assert.match(translated,/<html lang="it">/);assert.match(translated,/<option value="room_only" selected>/);assert.match(translated,/<option value="tour" selected>/);assert.match(translated,/value="Updated canyon trip"/);
});
