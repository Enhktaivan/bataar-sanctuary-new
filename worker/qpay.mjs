export function confirmedPayment(rows, invoiceId, amount, invoiceScoped = false) {
  if (!Array.isArray(rows) || !Number.isSafeInteger(amount) || amount <= 0) return false;
  const ids = new Set(); let total = 0;
  for (const row of rows) {
    if (!row || (row.object_id !== invoiceId && !(invoiceScoped && row.object_id == null)) || row.payment_status !== 'PAID' || row.payment_currency !== 'MNT') continue;
    const value = Number(row.payment_amount);
    if (!row.payment_id || ids.has(row.payment_id) || !Number.isSafeInteger(value) || value <= 0) continue;
    ids.add(row.payment_id); total += value;
    if (!Number.isSafeInteger(total)) return false;
  }
  return total === amount;
}

export function tokenExpiry(value, now = Date.now()) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 60) throw new Error('Invalid QPay token expiry');
  // QPay deployments can return either a duration or Unix seconds.
  const expiry = seconds > 1000000000 ? seconds * 1000 : now + seconds * 1000;
  if (expiry <= now + 60000) throw new Error('Expired QPay token');
  return expiry - 60000;
}

export class QPay {
  constructor(env, fetcher = (...args) => fetch(...args)) {
    if (!['sandbox', 'production'].includes(env.QPAY_ENVIRONMENT)) throw new Error('Explicit QPay environment required');
    if (!env.QPAY_CLIENT_ID || !env.QPAY_CLIENT_SECRET || !env.QPAY_INVOICE_CODE) throw new Error('QPay credentials required');
    this.env = env; this.db = env.DB; this.fetcher = fetcher;
    this.base = env.QPAY_ENVIRONMENT === 'production' ? 'https://merchant.qpay.mn' : 'https://merchant-sandbox.qpay.mn';
  }
  async request(path, body, authorization) {
    const response = await this.fetcher(this.base + path, {method:'POST', headers:{'Content-Type':'application/json', Authorization:authorization},
      ...(body === undefined ? {} : {body:JSON.stringify(body)}), signal:AbortSignal.timeout(15000)});
    if (!response.ok) {
      if (response.status === 401 && authorization.startsWith('Bearer ')) {
        await this.db.prepare('UPDATE qpay_auth SET token=NULL,expires=0 WHERE id=1 AND token=?').bind(authorization.slice(7)).run();
      }
      const error = new Error('QPay request failed'); error.status=response.status; error.operation=path; throw error;
    }
    return response.json();
  }
  async accessToken() {
    const now=Date.now();
    const cached=await this.db.prepare('SELECT * FROM qpay_auth WHERE id=1').first();
    if (cached?.token && cached.expires > now) return cached.token;
    const lease=crypto.randomUUID();
    const claim=await this.db.prepare('UPDATE qpay_auth SET lease=?,lease_until=? WHERE id=1 AND lease_until<=? AND expires<=?')
      .bind(lease,now+30000,now,now).run();
    if (!claim.meta.changes) {
      // Another isolate may have completed between the read and claim.
      const fresh=await this.db.prepare('SELECT * FROM qpay_auth WHERE id=1').first();
      if (fresh?.token && fresh.expires > Date.now()) return fresh.token;
      const error=new Error('QPay authentication in progress'); error.status=503; throw error;
    }
    try {
      const bytes=new TextEncoder().encode(this.env.QPAY_CLIENT_ID + ':' + this.env.QPAY_CLIENT_SECRET);
      const basic=btoa(Array.from(bytes, c=>String.fromCharCode(c)).join(''));
      const data=await this.request('/v2/auth/token', undefined, 'Basic '+basic);
      if (typeof data.access_token !== 'string' || !data.access_token) throw new Error('Invalid QPay token');
      const expires=tokenExpiry(data.expires_in);
      const saved=await this.db.prepare('UPDATE qpay_auth SET token=?,expires=?,lease=NULL,lease_until=0 WHERE id=1 AND lease=?')
        .bind(data.access_token,expires,lease).run();
      if (!saved.meta.changes) throw new Error('Authentication lease expired');
      return data.access_token;
    } finally {
      await this.db.prepare('UPDATE qpay_auth SET lease=NULL,lease_until=0 WHERE id=1 AND lease=?').bind(lease).run();
    }
  }
  async createInvoice(quote, callbackUrl, token) {
    // Existing IDs fit locally but QPay limits sender_invoice_no to 45 characters.
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(quote.id));
    const sender=quote.id.length<=45?quote.id:'B'+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('').slice(0,40);
    const data=await this.request('/v2/invoice', {invoice_code:this.env.QPAY_INVOICE_CODE,sender_invoice_no:sender,
      invoice_receiver_code:'BATAAR_TRAVEL',invoice_description:'Bataar Travel booking '+quote.id,
      amount:quote.amount,callback_url:callbackUrl}, 'Bearer '+token);
    if (!data.invoice_id || !data.qr_text) throw new Error('Invalid QPay invoice response');
    return data;
  }
  async verifyInvoice(invoiceId, amount) {
    const token=await this.accessToken(); const rows=[];
    for (let page=1;page<=20;page++) {
      const data=await this.request('/v2/payment/check',{object_type:'INVOICE',object_id:invoiceId,offset:{page_number:page,page_limit:100}},'Bearer '+token);
      if (!Array.isArray(data.rows)) throw new Error('Invalid QPay payment response');
      rows.push(...data.rows);
      if (data.rows.length<100 || (Number.isFinite(Number(data.count)) && rows.length>=Number(data.count))) return confirmedPayment(rows,invoiceId,amount,true);
    }
    throw new Error('QPay payment result exceeds verification limit');
  }
}
