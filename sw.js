/* Guarda o app inteiro no aparelho. A lista abaixo é feita na montagem: se um arquivo não vier igual ao da lista (faltou subir, ou o GitHub ainda
   está entregando o antigo), a versão nova não entra e o tablet continua com a que tem. Só mexe no que é do terminal. */
const VERSAO = '2026-12-28 20:24', ARQUIVOS = {
  "app.js": "fa953f0dcdf80132",
  "archivo.woff2": "e3a28eade21a900c",
  "estilo.css": "5f7a6894b72ccc36",
  "icone-180.png": "88506f8e1ab03e4f",
  "icone-192.png": "59b820bb5fc5510b",
  "icone-512.png": "8f29c3e2c4e95a66",
  "icone-cheio-512.png": "9d1f7694b085b7b3",
  "index.html": "b9520fc062304f49",
  "manifest.webmanifest": "b22ad93e4f2eab68",
  "maquina.js": "c72ac04d78b9839b",
  "outfit.woff2": "6c18d579fd87c377"
}, PREFIXO = 'vitalbor-terminal-', NOME = PREFIXO + VERSAO;
const conta = async b => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)), x => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
async function baixa() {
  const c = await caches.open(NOME);
  await Promise.all(Object.keys(ARQUIVOS).map(async f => {
    let r; try { r = await fetch(`${f}?v=${encodeURIComponent(VERSAO)}`, { cache: 'no-store' }); } catch (e) { throw new Error(''); }
    if (!r.ok) throw new Error(r.status === 404 ? `falta o arquivo ${f}` : ''); const b = await r.arrayBuffer(); if ((await conta(b)) !== ARQUIVOS[f]) throw new Error(`o arquivo ${f} é de outra versão`);
    await c.put(f, new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
  }));
}
self.addEventListener('install', ev => ev.waitUntil(baixa().then(() => { if (!self.registration.active) return self.skipWaiting(); }, async e => { await caches.delete(NOME); if (e.message) for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ falha: e.message }); throw e; })));
self.addEventListener('activate', ev => ev.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith(PREFIXO) && k !== NOME) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', ev => { if (ev.data === 'assume') self.skipWaiting(); });
self.addEventListener('fetch', ev => {
  const u = new URL(ev.request.url), raiz = new URL(self.registration.scope); if (ev.request.method !== 'GET' || u.origin !== raiz.origin || !u.pathname.startsWith(raiz.pathname)) return;
  const f = u.pathname.slice(raiz.pathname.length) || 'index.html'; if (f === 'sw.js' || !(f in ARQUIVOS)) return;
  ev.respondWith(caches.open(NOME).then(c => c.match(f)).then(r => r || fetch(ev.request)));
});
