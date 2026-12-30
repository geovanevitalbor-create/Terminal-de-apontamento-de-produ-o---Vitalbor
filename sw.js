/* Guarda o app inteiro no aparelho. A lista abaixo é feita na montagem: se um arquivo não vier igual ao da lista (faltou subir, ou o GitHub ainda
   está entregando o antigo), a versão nova não entra e o tablet continua com a que tem. Só mexe no que é do terminal. */
const VERSAO = '2026-12-30 10:30', ARQUIVOS = {
  "app.js": "bb540daf69f57544",
  "archivo.woff2": "e3a28eade21a900c",
  "estilo.css": "1d12d12f33929c7d",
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
  const c = await caches.open(NOME), antes = await Promise.all((await caches.keys()).filter(k => k.startsWith(PREFIXO) && k !== NOME).map(k => caches.open(k)));
  /* o que não mudou já está no aparelho: confere que é igual ao da lista e só baixa o resto */
  const daqui = async f => { for (const a of antes) { const r = await a.match(f); if (r && (await conta(await r.clone().arrayBuffer())) === ARQUIVOS[f]) return r; } return null; };
  await Promise.all(Object.keys(ARQUIVOS).map(async f => {
    const ja = await daqui(f); if (ja) return c.put(f, ja); let r; try { r = await fetch(`${f}?v=${encodeURIComponent(VERSAO)}`, { cache: 'no-store' }); } catch (e) { throw new Error(''); }
    if (!r.ok) throw new Error(r.status === 404 ? `falta o arquivo ${f}` : ''); const b = await r.arrayBuffer(); if ((await conta(b)) !== ARQUIVOS[f]) throw new Error(`o arquivo ${f} é de outra versão`);
    await c.put(f, new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
  }));
}
self.addEventListener('install', ev => ev.waitUntil(baixa().then(() => { if (!self.registration.active) return self.skipWaiting(); }, async e => { await caches.delete(NOME); if (e.message) for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ falha: e.message }); throw e; })));
self.addEventListener('activate', ev => ev.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith(PREFIXO) && k !== NOME) await caches.delete(k); await self.clients.claim(); })()));
/* a troca de versão com o Admin aberto: a senha passa por este bolso para ele não ter que digitar de novo. Fica só na memória, por meio minuto, e sai uma vez, para quem tem o número */
const bolso = new Map();
self.addEventListener('message', ev => {
  const d = ev.data || {}, diz = x => { if (ev.ports[0]) ev.ports[0].postMessage(x); }; if (d === 'assume') self.skipWaiting(); else if (d.versao) diz(VERSAO);
  else if (d.guarda) { bolso.set(d.guarda, d.v); setTimeout(() => bolso.delete(d.guarda), 30000); } else if (d.pega) { const v = bolso.get(d.pega); bolso.delete(d.pega); diz(v == null ? null : v); }
});
/* ---------- o aviso no celular do responsável ----------
   Chega com a tela apagada e o app fechado. Todo aviso tem de aparecer: se o texto não vier, entra um geral, porque aviso mudo faz o celular cancelar a inscrição.
   Do que chegou só se usa o texto; o endereço que abre é sempre o deste app */
self.addEventListener('push', ev => {
  let n = {}; try { const j = ev.data.json(); n = j.notification || j; } catch (e) { /* veio sem texto */ } const tx = (v, p, m) => (typeof v === 'string' && v.trim() ? v.slice(0, m) : p);
  ev.waitUntil(self.registration.showNotification(tx(n.title, 'Chamado na produção', 120), { body: tx(n.body, 'Abra o app para ver qual injetora chamou.', 300), tag: tx(n.tag, 'geral', 80), renotify: true, icon: 'icone-192.png', badge: 'icone-selo.png', lang: 'pt-BR', vibrate: [250, 120, 250], timestamp: Date.now() }));
});
self.addEventListener('notificationclick', ev => {
  ev.notification.close();
  ev.waitUntil((async () => {
    const raiz = self.registration.scope, abertas = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(c => c.url.startsWith(raiz));
    for (const c of abertas) { c.postMessage({ abre: 'responsavel' }); try { await c.focus(); return; } catch (e) { /* esta não deixou: abre outra */ } } await self.clients.openWindow(raiz + '#responsavel');
  })());
});
self.addEventListener('fetch', ev => {
  const u = new URL(ev.request.url), raiz = new URL(self.registration.scope); if (ev.request.method !== 'GET' || u.origin !== raiz.origin || !u.pathname.startsWith(raiz.pathname)) return;
  const f = u.pathname.slice(raiz.pathname.length) || 'index.html'; if (f === 'sw.js' || !(f in ARQUIVOS)) return;
  ev.respondWith(caches.open(NOME).then(c => c.match(f)).then(r => r || fetch(ev.request)));
});
