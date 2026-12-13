// Private server delivery only. A receiver must durably deduplicate event_id
// before email/Notion actions. HTTP acceptance does not prove an email was sent.
const paymentMail = {
 mn:['Төлбөр хүлээн авлаа','Таны төлбөрийг хүлээн авлаа.','Захиалгын дугаар','Төлбөрийн дүн'],
 en:['Payment received','We have received your payment.','Booking reference','Amount received'],
 ko:['결제가 접수되었습니다','결제를 받았습니다.','예약 번호','결제 금액'],
 zh:['已收到付款','我们已收到您的付款。','预订编号','付款金额'],
 ja:['お支払いを受領しました','お支払いを受領しました。','予約番号','受領金額'],
 ru:['Платёж получен','Мы получили ваш платёж.','Номер бронирования','Полученная сумма'],
 de:['Zahlung erhalten','Wir haben Ihre Zahlung erhalten.','Buchungsnummer','Erhaltener Betrag'],
 fr:['Paiement reçu','Nous avons reçu votre paiement.','Référence de réservation','Montant reçu'],
 it:['Pagamento ricevuto','Abbiamo ricevuto il vostro pagamento.','Riferimento prenotazione','Importo ricevuto'],
};
const mailEscape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function notificationMail(event) {
 const booking=mailEscape(event.booking_id||event.quote_id||'');
 const paid=event.event_type==='quote.paid';
 const amount=Number(event.amount_mnt);
 const validAmount=typeof event.amount_mnt==='number'&&Number.isSafeInteger(amount)&&amount>0;
 const amountText=validAmount?String(amount)+' MNT':'—';
 const admin_subject=paid?'Мөнгө орлоо':'Шинэ захиалгын хүсэлт';
 const admin_content_html='<p>'+admin_subject+'</p><p>Захиалгын дугаар: '+booking+'</p>'+(paid?'<p>Төлбөрийн дүн: '+amountText+'</p>':'<p>Сул байр, эцсийн үнийг админ баталгаажуулна.</p>');
 const copy=paymentMail[event.language]||paymentMail.en;
 const eligible=paid&&event.payment_status==='paid'&&event.currency==='MNT'&&validAmount&&Boolean(event.booking_id)&&Boolean(event.customer_email);
 return {admin_subject,admin_content_html,
  customer_subject:eligible?copy[0]:null,
  customer_content_html:eligible?'<p>'+copy[1]+'</p><p>'+copy[2]+': '+booking+'</p><p>'+copy[3]+': '+amountText+'</p>':null};
}
export function outboxStatement(db,event,{paidQuote=null}={}) {
 const values=[event.event_id,event.event_type,event.booking_id||event.quote_id,JSON.stringify({...event,...notificationMail(event)}),Date.now(),event.created_at];
 if(paidQuote)return db.prepare("INSERT OR IGNORE INTO notification_outbox (event_id,event_type,entity_id,payload,available_at,created_at) SELECT ?,?,?,?,?,? FROM quotes WHERE id=? AND status='paid'").bind(...values,paidQuote);
 return db.prepare('INSERT OR IGNORE INTO notification_outbox (event_id,event_type,entity_id,payload,available_at,created_at) VALUES (?,?,?,?,?,?)').bind(...values);
}

export async function markPaidAndQueue(db,quote) {
 const booking=await db.prepare('SELECT id,name,email,arrival,departure,persons,message FROM bookings WHERE quote_id=?').bind(quote.id).first();
 const language=booking?.message?.match(/(?:^|\n)Booking language: (mn|en|ko|zh|ja|ru|de|fr|it)(?:\n|$)/)?.[1]||'mn';
 const event={version:1,event_id:'quote.paid:'+quote.id,event_type:'quote.paid',created_at:new Date().toISOString(),
  quote_id:quote.id,booking_id:booking?.id||null,reference:quote.reference,amount_mnt:quote.amount,currency:'MNT',payment_status:'paid',
  customer_email:booking?.email||null,customer_name:booking?.name||null,arrival:booking?.arrival||null,departure:booking?.departure||null,persons:booking?.persons||null,language,
  admin_message:'Мөнгө орлоо',customer_message:booking?.email?'Төлбөр хүлээн авлаа':null};
 await db.batch([
  db.prepare("UPDATE quotes SET status='paid' WHERE id=? AND status!='paid'").bind(quote.id),
  outboxStatement(db,event,{paidQuote:quote.id}),
 ]);
}

function webhookUrl(env) {
 if(!env.MAKE_WEBHOOK_URL)return null;
 const url=new URL(env.MAKE_WEBHOOK_URL);
 if(url.protocol!=='https:'||!url.hostname.endsWith('.make.com')||url.username||url.password)throw new Error('Invalid Make webhook configuration');
 return url.href;
}

function validWebhookSecret(secret) {
 return typeof secret==='string'&&/^[\x21-\x7e]{1,512}$/.test(secret);
}
function deliveryConfig(env) {
 const value=env.MAKE_WEBHOOK_ENABLED_AFTER;
 // Require an explicit UTC instant; reject rolled-over dates and ambiguous local time.
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value))return null;
 const parsed=Date.parse(value);if(!Number.isFinite(parsed))return null;
 const cutoff=new Date(parsed).toISOString();
 if(cutoff!==value.replace(/Z$/,value.includes('.')?'Z':'.000Z'))return null;
 const secret=env.MAKE_WEBHOOK_SECRET;
 if(!validWebhookSecret(secret))return null;
 const url=webhookUrl(env);return url?{url,cutoff,secret}:null;
}

export async function drainOutbox(env,{fetcher=(...args)=>fetch(...args),limit=3,now=Date.now}={}) {
 const config=deliveryConfig(env);if(!config)return {configured:false,attempted:0,accepted:0};
 const {url,cutoff,secret}=config;
 const db=env.DB;let attempted=0,accepted=0;
 const time=now();
 await db.prepare("UPDATE notification_outbox SET state='failed',lease=NULL,lease_until=0,last_error='attempt_limit' WHERE created_at>=? AND attempts>=5 AND (state='pending' OR (state='sending' AND lease_until<=?))").bind(cutoff,time).run();
 // A crashed dispatch becomes eligible after its lease. Reuse the same event ID;
 // receiver deduplication is mandatory for ambiguous network outcomes.
 const {results}=await db.prepare("SELECT event_id FROM notification_outbox WHERE created_at>=? AND attempts<5 AND ((state='pending' AND available_at<=?) OR (state='sending' AND lease_until<=?)) ORDER BY available_at,event_id LIMIT ?")
  .bind(cutoff,time,time,Math.max(1,Math.min(3,limit))).all();
 for(const item of results) {
  const lease=crypto.randomUUID(),start=now();
  const claim=await db.prepare("UPDATE notification_outbox SET state='sending',lease=?,lease_until=?,attempts=attempts+1 WHERE event_id=? AND created_at>=? AND attempts<5 AND ((state='pending' AND available_at<=?) OR (state='sending' AND lease_until<=?))")
   .bind(lease,start+30000,item.event_id,cutoff,start,start).run();
  if(!claim.meta.changes)continue;
  const row=await db.prepare('SELECT payload,attempts FROM notification_outbox WHERE event_id=? AND lease=?').bind(item.event_id,lease).first();
  if(!row)continue;attempted++;
  let error='network_error',retryable=true;
  try {
   const response=await fetcher(url,{method:'POST',headers:{'Content-Type':'application/json','X-Bataar-Event-Id':item.event_id,
    'x-make-apikey':secret},body:row.payload,signal:AbortSignal.timeout(10000),redirect:'manual'});
   if(response.ok) {
    await db.prepare("UPDATE notification_outbox SET state='accepted',accepted_at=?,lease=NULL,lease_until=0,last_error=NULL WHERE event_id=? AND lease=?")
     .bind(new Date(now()).toISOString(),item.event_id,lease).run();accepted++;continue;
   }
   error='http_'+response.status;retryable=response.status===429||response.status>=500;
  } catch {/* Never persist a provider error message, URL, body or secret. */}
  const state=retryable&&row.attempts<5?'pending':'failed';
  const delay=Math.min(3600000,60000*2**Math.min(row.attempts-1,6));
  await db.prepare('UPDATE notification_outbox SET state=?,available_at=?,lease=NULL,lease_until=0,last_error=? WHERE event_id=? AND lease=?')
   .bind(state,now()+delay,error,item.event_id,lease).run();
 }
 return {configured:true,attempted,accepted};
}

export function scheduleOutbox(env,ctx,options={}) {
 if(!ctx?.waitUntil)return false;
 try {if(!deliveryConfig(env))return false;}catch{return false;}
 try {ctx.waitUntil(drainOutbox(env,options).catch(()=>{console.error('NOTIFICATION_DELIVERY_FAILED');}));return true;}
 catch {console.error('NOTIFICATION_SCHEDULING_FAILED');return false;}
}

// Caller authenticates /admin before entering this module.
export async function routeOutbox(request,env,ctx,{json,fetcher}={}) {
 const path=new URL(request.url).pathname;
 if(path==='/admin/notifications/test'&&request.method==='POST') {
  let url;try{url=webhookUrl(env);}catch{return json({error:'Test webhook is not configured'},409);}
  const secret=env.MAKE_WEBHOOK_SECRET;
  if(!url||!validWebhookSecret(secret))return json({error:'Test webhook authentication must be a printable ASCII API key (1–512 characters)',reason:'configuration'},409);
  if(Number(request.headers.get('Content-Length')||0)>1024)return json({error:'Test request too large'},413);
  let body;try{const text=await request.text();if(text.length>1024)return json({error:'Test request too large'},413);body=JSON.parse(text);}catch{return json({error:'Invalid test request'},400);}
  const id=body?.test_id;
  if(typeof id!=='string'||!/^TEST-[A-Za-z0-9_-]{1,48}$/.test(id))return json({error:'Invalid test ID'},400);
  const label='TEST — NOT A REAL PAYMENT / ТУРШИЛТ — БОДИТ ТӨЛБӨР БИШ';
  const content='<p>'+label+'</p><p>Synthetic test reference: '+mailEscape(id)+'</p><p>1 MNT — synthetic amount only.</p>';
  const payload={version:1,event_id:'test:'+id,event_type:'quote.paid',synthetic_test:true,created_at:'2030-01-01T00:00:00.000Z',quote_id:id,booking_id:id,reference:id,
   amount_mnt:1,currency:'MNT',payment_status:'paid',customer_email:'customer@example.invalid',customer_name:'SYNTHETIC TEST',arrival:'2030-01-01',departure:'2030-01-02',persons:1,language:'mn',
   admin_message:label,customer_message:label,admin_subject:label,customer_subject:label,admin_content_html:content,customer_content_html:content};
  try {
   const send=fetcher||((...args)=>fetch(...args));
   const response=await send(url,{method:'POST',headers:{'Content-Type':'application/json','X-Bataar-Event-Id':payload.event_id,'x-make-apikey':secret},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000),redirect:'manual'});
   return json({accepted:response.ok,status:response.status},response.ok?200:502);
  }catch(error){
   const exception=['TypeError','ReferenceError','Error','TimeoutError','AbortError'].includes(error?.name)?error.name:'OtherError';
   const message=typeof error?.message==='string'?error.message.toLowerCase():'';
   const reason=exception==='TimeoutError'||exception==='AbortError'?'timeout':
    message.includes('abortsignal.timeout')||message.includes('abortsignal is not defined')?'abort_signal':
    message.includes('unsupported redirect')||message.includes('invalid redirect mode')?'redirect_mode':
    exception==='TypeError'&&message.includes('header')?'invalid_header':'network';
   return json({accepted:false,status:null,reason,exception},502);
  }
 }
 if(path==='/admin/notifications'&&request.method==='GET') {
  const {results}=await env.DB.prepare('SELECT event_id,event_type,entity_id,state,attempts,available_at,last_error,created_at,accepted_at FROM notification_outbox ORDER BY created_at DESC LIMIT 100').all();
  let configured=false;try{configured=Boolean(deliveryConfig(env));}catch{}
  return json({configured,events:results});
 }
 if(path==='/admin/notifications/dispatch'&&request.method==='POST') {
  let configured=false;try{configured=Boolean(deliveryConfig(env));}catch{}
  if(!configured)return json({error:'Make webhook authentication and activation cutoff are not configured'},409);
  return scheduleOutbox(env,ctx,{fetcher})?json({scheduled:true},202):json({error:'Background delivery context unavailable'},503);
 }
 const retry=path.match(/^\/admin\/notifications\/([^/]+)\/retry$/);
 if(retry&&request.method==='POST') {
  let id;try{id=decodeURIComponent(retry[1]);}catch{return json({error:'Invalid event ID'},400);}
  const row=await env.DB.prepare('SELECT state,lease_until FROM notification_outbox WHERE event_id=?').bind(id).first();
  if(!row)return json({error:'Not found'},404);
  if(row.state==='accepted'||(row.state==='sending'&&row.lease_until>Date.now()))return json({error:'Accepted or actively leased events cannot be retried'},409);
  const changed=await env.DB.prepare("UPDATE notification_outbox SET state='pending',attempts=0,available_at=?,lease=NULL,lease_until=0,last_error=NULL WHERE event_id=? AND state!='accepted' AND (state!='sending' OR lease_until<=?)")
   .bind(Date.now(),id,Date.now()).run();
  if(!changed.meta.changes)return json({error:'Event state changed; refresh before retry'},409);
  return json({queued:true,scheduled:scheduleOutbox(env,ctx,{fetcher})});
 }
 return null;
}
