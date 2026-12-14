import {QPay} from './qpay.mjs';
import {routeBookings} from './bookings.mjs';
import {mountAdminUi} from './admin-ui.mjs';
import {markPaidAndQueue,scheduleOutbox,routeOutbox} from './outbox.mjs';

const security={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...security,'Content-Type':'application/json; charset=utf-8'}});
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opaque=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join('');
async function authenticated(received,token) {
  if (typeof token!=='string'||token.length<32||typeof received!=='string') return false;
  const encode=new TextEncoder();
  const [a,b]=await Promise.all([received,'Bearer '+token].map(x=>crypto.subtle.digest('SHA-256',encode.encode(x))));
  const x=new Uint8Array(a),y=new Uint8Array(b);let difference=0;
  for(let i=0;i<x.length;i++) difference|=x[i]^y[i];
  return difference===0;
}
async function body(request) {
  if (!request.headers.get('content-type')?.includes('application/json')) throw Object.assign(new Error('JSON required'),{httpStatus:400});
  const text=await request.text();
  if(new TextEncoder().encode(text).length>16384) throw Object.assign(new Error('Body too large'),{httpStatus:413});
  try {const data=JSON.parse(text);if(!data||Array.isArray(data)||typeof data!=='object')throw new Error();return data;}
  catch {throw Object.assign(new Error('Invalid JSON'),{httpStatus:400});}
}
function manage() {
  let response;
  mountAdminUi({get(_path,handler){handler({}, {set(headers){this.headers=headers;return this;},type(){return this;},send(html){response=new Response(html,{headers:{...security,...this.headers,'Content-Type':'text/html; charset=utf-8'}});}});}});
  return response;
}
// The hosted booking page links here with ?lang=; render the same language.
const paymentCopy={
 mn:['Батаарын Өлгий','төлбөр','Захиалга','Бааз захиалгыг баталсан. Төлбөрийн нэхэмжлэх бэлдэж байна.','Нэхэмжлэх бэлдэж байна.','Баазтай холбогдож нэхэмжлэхээ шалгуулна уу.','Төлбөр хүлээж байна.','Төлбөр баталгаажсан.','Банк / төлбөрийн апп сонгох','Төлөв шинэчлэх','Банкны апп'],
 en:['Motherland of Bataar','payment','Booking','The camp has approved your booking. The payment invoice is being prepared.','The invoice is being prepared.','Please contact the camp to have your invoice checked.','Awaiting payment.','Payment confirmed.','Choose a bank / payment app','Refresh status','Bank app'],
 ko:['Motherland of Bataar','결제','예약','캠프가 예약을 승인했습니다. 결제 청구서를 준비하고 있습니다.','청구서를 준비하고 있습니다.','캠프에 연락하여 청구서 확인을 요청해 주세요.','결제를 기다리고 있습니다.','결제가 확인되었습니다.','은행 / 결제 앱 선택','상태 새로고침','은행 앱'],
 zh:['Motherland of Bataar','付款','预订','营地已批准您的预订，正在准备付款账单。','正在准备账单。','请联系营地核对您的账单。','等待付款。','付款已确认。','选择银行 / 付款应用','刷新状态','银行应用'],
 ja:['Motherland of Bataar','お支払い','予約','キャンプがご予約を承認しました。お支払い請求書を準備しています。','請求書を準備しています。','請求書の確認についてキャンプへお問い合わせください。','お支払いをお待ちしています。','お支払いが確認されました。','銀行・決済アプリを選択','状況を更新','銀行アプリ'],
 ru:['Motherland of Bataar','оплата','Бронирование','Турбаза подтвердила бронирование. Счёт на оплату готовится.','Счёт готовится.','Свяжитесь с турбазой, чтобы проверить счёт.','Ожидается оплата.','Оплата подтверждена.','Выбрать банк / платёжное приложение','Обновить статус','Банковское приложение'],
 de:['Motherland of Bataar','Zahlung','Buchung','Das Camp hat Ihre Buchung bestätigt. Die Zahlungsrechnung wird erstellt.','Die Rechnung wird erstellt.','Bitte kontaktieren Sie das Camp, um Ihre Rechnung prüfen zu lassen.','Zahlung ausstehend.','Zahlung bestätigt.','Bank / Zahlungs-App wählen','Status aktualisieren','Bank-App'],
 fr:['Motherland of Bataar','paiement','Réservation','Le camp a approuvé votre réservation. La facture est en préparation.','La facture est en préparation.','Contactez le camp pour faire vérifier votre facture.','En attente de paiement.','Paiement confirmé.','Choisir une banque / application de paiement','Actualiser le statut','Application bancaire'],
 it:['Motherland of Bataar','pagamento','Prenotazione','Il campo ha approvato la prenotazione. La fattura di pagamento è in preparazione.','La fattura è in preparazione.','Contatta il campo per far verificare la fattura.','In attesa di pagamento.','Pagamento confermato.','Scegli una banca / app di pagamento','Aggiorna stato','App bancaria'],
};
function paymentPage(quote,requestedLang) {
  const lang=Object.hasOwn(paymentCopy,requestedLang)?requestedLang:'mn',c=paymentCopy[lang],suffix=lang==='mn'&&requestedLang!=='mn'?'':'?lang='+lang;
  const invoice=quote.invoice?JSON.parse(quote.invoice):null;
  const qr=typeof invoice?.qr_image==='string'&&/^[A-Za-z0-9+/=\r\n]+$/.test(invoice.qr_image)?`<img width="240" alt="QPay QR" src="data:image/png;base64,${invoice.qr_image}">`:'';
  const links=(Array.isArray(invoice?.urls)?invoice.urls:[]).filter(item=>item&&typeof item.link==='string'&&/^[a-z][a-z0-9+.-]*:\/\//i.test(item.link)&&!/^(javascript|data|file):/i.test(item.link))
    .map(item=>`<p><a rel="noreferrer noopener" href="${escape(item.link)}">${escape(item.description||item.name||c[10])}</a></p>`).join('');
  const status={approved:c[3],creating:c[4],needs_review:c[5],awaiting_payment:c[6],paid:c[7]}[quote.status]||quote.status;
  return new Response(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(c[0])} — ${escape(c[1])}</title><style>body{font:18px system-ui;max-width:560px;margin:40px auto;padding:20px}a{color:#075985}img{display:block}</style><h1 translate="no">${escape(c[0])}</h1><p>${escape(c[2])}: ${escape(quote.reference)}</p><h2>${quote.amount.toLocaleString('en-US')} ₮</h2><p>${escape(status)}</p>${quote.status==='awaiting_payment'?qr+'<details><summary>'+escape(c[8])+'</summary>'+links+'</details>':''}<p><a href="/pay/${escape(quote.token)}${suffix}">${escape(c[9])}</a></p></html>`,{headers:{...security,'Content-Type':'text/html; charset=utf-8'}});
}
function createInternalHandler({provider,notificationFetcher}={}) {
  return async function handle(request,env,ctx) {
    try {
      const url=new URL(request.url),path=url.pathname,method=request.method,db=env.DB;
      if(path==='/health'&&method==='GET')return json({ok:true});
      if(path==='/manage'&&method==='GET')return manage();
      const admin=path==='/admin'||path.startsWith('/admin/');
      if(admin&&!await authenticated(request.headers.get('Authorization'),env.PAYMENTS_ADMIN_TOKEN))return json({error:'Unauthorized'},401);
      const notificationResponse=await routeOutbox(request,env,ctx,{json,fetcher:notificationFetcher});
      if(notificationResponse)return notificationResponse;
      if(path==='/admin/provider/health'&&method==='GET') {
        try {
          await (provider||new QPay(env)).accessToken();
          return json({authenticated:true,environment:env.QPAY_ENVIRONMENT});
        } catch(error) {return json({authenticated:false,reason:error.message},502);}
      }
      const bookingResponse=await routeBookings(request,env,{json,opaque});
      if(bookingResponse){if(path==='/booking'&&method==='POST'&&bookingResponse.status===303)scheduleOutbox(env,ctx,{fetcher:notificationFetcher});return bookingResponse;}
      const publicUrl=new URL(env.PAYMENTS_PUBLIC_URL);
      if(publicUrl.protocol!=='https:')throw new Error('HTTPS payment URL required');
      const paymentUrl=token=>new URL('/pay/'+token,publicUrl).href;
      if(path==='/admin/quotes'&&method==='POST') {
        const {reference,amount,availabilityConfirmed}=await body(request);
        if(availabilityConfirmed!==true||typeof reference!=='string'||!reference.trim()||reference.length>120||!Number.isSafeInteger(amount)||amount<=0||amount>1000000000)return json({error:'Invalid approved quote'},400);
        const id=opaque(),token=opaque(),callback=opaque();
        await db.prepare('INSERT INTO quotes (id,reference,amount,status,token,callback,invoice,created) VALUES (?,?,?,?,?,?,?,?)').bind(id,reference.trim(),amount,'approved',token,callback,null,new Date().toISOString()).run();
        return json({id,amount,status:'approved',paymentUrl:paymentUrl(token)},201);
      }
      if(path==='/admin/quotes'&&method==='GET') {
        const {results}=await db.prepare('SELECT id,reference,amount,status,token,created FROM quotes ORDER BY created DESC LIMIT 100').all();
        return json(results.map(({token,...quote})=>({...quote,paymentUrl:paymentUrl(token)})));
      }
      const action=path.match(/^\/admin\/quotes\/([^/]+)\/(invoice|verify)$/);
      if(action&&method==='POST') {
        const quote=await db.prepare('SELECT * FROM quotes WHERE id=?').bind(action[1]).first();
        if(!quote)return json({error:'Not found'},404);
        const qpay=provider||new QPay(env);
        if(action[2]==='verify') {
          if(!quote.invoice)return json({error:'No invoice to verify'},409);
          if(quote.status!=='paid'&&await qpay.verifyInvoice(JSON.parse(quote.invoice).invoice_id,quote.amount))await markPaidAndQueue(db,quote);
          scheduleOutbox(env,ctx,{fetcher:notificationFetcher});
          const current=await db.prepare('SELECT status FROM quotes WHERE id=?').bind(quote.id).first();
          return json({status:current.status,paymentUrl:paymentUrl(quote.token)});
        }
        if(quote.invoice)return json({status:quote.status,paymentUrl:paymentUrl(quote.token)});
        if(quote.status!=='approved')return json({error:'Invoice needs reconciliation'},409);
        // Authenticate before claiming: definite pre-invoice auth failures remain retryable.
        const token=await qpay.accessToken();
        const claim=await db.prepare("UPDATE quotes SET status='creating' WHERE id=? AND status='approved' AND invoice IS NULL").bind(quote.id).run();
        if(!claim.meta.changes)return json({error:'Invoice creation in progress or needs reconciliation'},409);
        try {
          const invoice=await qpay.createInvoice(quote,new URL('/callback/'+quote.callback,publicUrl).href,token);
          if(!invoice?.invoice_id||!invoice.qr_text)throw new Error('Invalid invoice');
          await db.prepare("UPDATE quotes SET invoice=?,status='awaiting_payment' WHERE id=? AND status='creating'").bind(JSON.stringify(invoice),quote.id).run();
          return json({status:'awaiting_payment',paymentUrl:paymentUrl(quote.token)});
        } catch(error) {
          await db.prepare("UPDATE quotes SET status='needs_review' WHERE id=? AND status='creating'").bind(quote.id).run();
          throw error;
        }
      }
      const callback=path.match(/^\/callback\/([^/]+)$/);
      if(callback&&['GET','POST'].includes(method)) {
        const quote=await db.prepare('SELECT * FROM quotes WHERE callback=?').bind(callback[1]).first();
        if(!quote||!quote.invoice)return json({error:'Not found'},404);
        if(quote.status!=='paid'&&await (provider||new QPay(env)).verifyInvoice(JSON.parse(quote.invoice).invoice_id,quote.amount))await markPaidAndQueue(db,quote);
        scheduleOutbox(env,ctx,{fetcher:notificationFetcher});
        return json({ok:true});
      }
      const payment=path.match(/^\/pay\/([^/]+)(\/status)?$/);
      if(payment&&method==='GET') {
        const quote=await db.prepare('SELECT * FROM quotes WHERE token=?').bind(payment[1]).first();
        if(!quote)return json({error:'Not found'},404);
        return payment[2]?json({amount:quote.amount,status:quote.status}):paymentPage(quote,url.searchParams.get('lang'));
      }
      return json({error:'Not found'},404);
    } catch(error) {
      console.error('PAYMENT_FAILURE',error.name,error.message,error.status,error.operation);
      return json({providerStatus:error.status||null,operation:error.operation||null,error:error.httpStatus?'Invalid request':'Payment service could not complete the request. Camp review may be needed.'},error.httpStatus|| (error.status===503?503:502));
    }
  };
}
export function createHandler(options={}) {
 const handler=createInternalHandler(options);
 return async(request,env,ctx)=>{
  const url=new URL(request.url),origin=request.headers.get('Origin');
  const admin=url.pathname.startsWith('/admin/');
  const allowed=origin==='https://bataartravel.mn'||origin===url.origin;
  if(admin&&origin&&!allowed)return json({error:'Invalid request origin'},403);
  if(admin&&request.method==='OPTIONS'){
   if(!allowed)return json({error:'Invalid request origin'},403);
   return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600','Vary':'Origin'}});
  }
  const response=await handler(request,env,ctx);
  if(admin&&allowed){const headers=new Headers(response.headers);headers.set('Access-Control-Allow-Origin',origin);headers.set('Vary','Origin');return new Response(response.body,{status:response.status,headers});}
  return response;
 };
}
export default {fetch:createHandler()};
