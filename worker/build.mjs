import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
const qpay=readFileSync(new URL('./qpay.mjs',import.meta.url),'utf8').replace(/^export /gm,'');
const admin=readFileSync(new URL('./admin-ui.mjs',import.meta.url),'utf8')
  .replace("import {randomBytes} from 'node:crypto';", "const randomBytes = size => ({toString:() => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(size))))});")
  .replace(/^export /gm,'');
const outbox=readFileSync(new URL('./outbox.mjs',import.meta.url),'utf8').replace(/^export /gm,'');
const bookings='const routeBookings = (() => {'+readFileSync(new URL('./bookings.mjs',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+'; return routeBookings; })();';
const worker=readFileSync(new URL('./worker.mjs',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'');
mkdirSync(new URL('./dist/',import.meta.url),{recursive:true});
writeFileSync(new URL('./dist/worker.mjs',import.meta.url),qpay+'\n'+admin+'\n'+outbox+'\n'+bookings+'\n'+worker);
console.log('Worker bundle created without external dependencies');
