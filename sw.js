/* Table â€” service worker. Canonical pattern (2.1): ordered install, cache only OK
   responses, network-first raced against a 2.5s timeout, HTML fallback for navigations. */
const CACHE = 'table-household-week-v4';
const SHELL = ['./household-config.js?v=household-week-4','./household.js?v=household-week-4','./assets/dinners/cod-piccata-reduction-v1.webp', './assets/dinners/cod-piccata-plate-v2.webp', './assets/dinners/chicken-piccata-plate-v2.webp', './assets/dinners/blackened-hammour-tacos-cook-v1.webp', './assets/dinners/blackened-hammour-tacos-plate-v1.webp', './assets/dinners/blackened-hammour-tacos-prep-v1.webp', './assets/dinners/chicken-dhansak-cook-v1.webp', './assets/dinners/chicken-dhansak-plate-v1.webp', './assets/dinners/chicken-dhansak-prep-v1.webp', './assets/dinners/chicken-stroganoff-prep-v1.webp', './assets/dinners/chicken-stroganoff-cook-v1.webp', './assets/dinners/chicken-stroganoff-plate-v1.webp', './assets/dinners/musakhan-chicken-bowl-prep-v1.webp', './assets/dinners/musakhan-chicken-bowl-cook-v1.webp', './assets/dinners/musakhan-chicken-bowl-plate-v1.webp', './assets/dinners/chicken-tortilla-soup-prep-v1.webp', './assets/dinners/chicken-tortilla-soup-cook-v1.webp', './assets/dinners/chicken-tortilla-soup-plate-v1.webp', './assets/dinners/chicken-piccata-prep-v1.webp', './assets/dinners/chicken-piccata-cook-v1.webp', './assets/dinners/chicken-piccata-plate-v1.webp', './assets/dinners/cod-piccata-prep-v1.webp', './assets/dinners/cod-piccata-cook-v1.webp', './assets/dinners/cod-piccata-plate-v1.webp', './', './index.html', './styles.css?v=household-week-4', './wayfinding.css?v=household-week-4', './app.js', './catalog.js?v=household-week-4', './navigation.js?v=household-week-4', './table.js?v=household-week-4', './manifest.webmanifest?v=household-week-4',
  './assets/dinners/halal-cart-side-roast-v1.webp', './recipes.json', './dinner-trials.json', './versions/index.json', './visual-recipes.js?v=household-week-4', './visual-recipes.css?v=household-week-4', './assets/dinners/halal-cart-plate-v3.webp', './assets/dinners/halal-cart-prep-v2.webp', './assets/dinners/halal-cart-chicken.webp',
  './assets/dinners/curry-prep-v2.webp', './assets/dinners/curry-cook.webp', './assets/dinners/curry-plate-v2.webp', './assets/dinners/kofta-prep.webp', './assets/dinners/kofta-cook-v2.webp', './assets/dinners/kofta-plate-v2.webp', './assets/dinners/roast-prep.webp', './assets/dinners/roast-cook-v3.webp', './assets/dinners/roast-plate-v4.webp', './assets/dinners/pesto-prep-sundried.webp', './assets/dinners/pesto-cook-sundried.webp', './assets/dinners/pesto-plate-sundried.webp', './assets/dinners/ajiaco-prep-v2.webp', './assets/dinners/ajiaco-cook.webp', './assets/dinners/ajiaco-plate-v2.webp',
  './assets/dinners/pepper-prep-v1.webp', './assets/dinners/pepper-cook-v1.webp', './assets/dinners/pepper-plate-v1.webp', './assets/dinners/krapao-prep-v1.webp', './assets/dinners/krapao-cook-v1.webp', './assets/dinners/krapao-plate-v1.webp', './assets/dinners/bulgogi-prep-v1.webp', './assets/dinners/bulgogi-cook-v1.webp', './assets/dinners/bulgogi-plate-v1.webp', './assets/dinners/braised-prep-v1.webp', './assets/dinners/braised-cook-v1.webp', './assets/dinners/braised-plate-v1.webp', './assets/dinners/sichuan-prep-v1.webp', './assets/dinners/sichuan-cook-v1.webp', './assets/dinners/sichuan-plate-v1.webp', './assets/dinners/aji-prep-v1.webp', './assets/dinners/aji-cook-v1.webp', './assets/dinners/aji-plate-v1.webp', './assets/dinners/souvlaki-prep-v1.webp', './assets/dinners/souvlaki-cook-v1.webp', './assets/dinners/souvlaki-plate-v1.webp', './assets/dinners/bibimbap-prep-v1.webp', './assets/dinners/bibimbap-cook-v1.webp', './assets/dinners/bibimbap-plate-v1.webp', './assets/dinners/teriyaki-prep-v1.webp', './assets/dinners/teriyaki-cook-v1.webp', './assets/dinners/teriyaki-plate-v1.webp', './assets/dinners/miso-prep-v1.webp', './assets/dinners/miso-cook-v1.webp', './assets/dinners/miso-plate-v1.webp',
  './assets/icon-192.png', './assets/icon-512.png', './assets/table-wordmark-v1.png', './assets/table-icon-32-v1.png', './assets/table-icon-180-v1.png', './assets/table-icon-192-v1.png', './assets/table-icon-512-v1.png'];

self.addEventListener('install', e=>{
  // ordered: precache the shell FIRST, then take over â€” don't skipWaiting before addAll (2.1)
  e.waitUntil(caches.open(CACHE).then(c=>Promise.all(SHELL.map(async path=>{ const url=new URL(path,self.location.href); if(path==='./'||path==='./index.html')url.searchParams.set('v',CACHE); const response=await fetch(url,{cache:'reload'}); if(!response.ok)throw new Error('Cannot cache '+path); await c.put(path,response); }))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', e=>{
  e.waitUntil(
    caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('table-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())
  );
});
self.addEventListener('fetch', e=>{
  if(e.request.method!=='GET') return;
  const url = new URL(e.request.url);
  if(e.request.headers?.has('Authorization') || e.request.headers?.has('apikey') || /^\/(auth|rest)\/v1\//.test(url.pathname)) return;
  // Google Fonts (Fraunces) â€” cache-first so the display type works offline after one online load (Batch 5)
  if(url.host==='fonts.googleapis.com' || url.host==='fonts.gstatic.com'){
    e.respondWith(caches.match(e.request).then(hit=> hit || fetch(e.request).then(res=>{ const cp=res.clone(); caches.open(CACHE).then(c=>c.put(e.request,cp)).catch(()=>{}); return res; }).catch(()=>hit)));
    return;
  }
  if(url.origin!==self.location.origin) return;   // cross-origin â†’ straight to network
  // 1.8 â€” recipes.json ships with a ?v= cache-buster (to beat GH Pages' 10-min HTTP cache).
  // Cache it under the CLEAN url and match ignoring the query, else offline never finds it
  // (and one dead cache entry leaks per launch).
  if(url.origin===self.location.origin && (url.pathname.endsWith('/recipes.json') || url.pathname.endsWith('/dinner-trials.json') || url.pathname.endsWith('/versions/index.json'))){
    const clean = url.origin + url.pathname;
    e.respondWith(
      fetch(e.request).then(r=>{
        if(r.ok){ const cp=r.clone(); caches.open(CACHE).then(c=>c.put(clean, cp)); }
        return r;
      }).catch(()=>caches.match(clean).then(r=>r||caches.match(url.pathname,{ignoreSearch:true})))
    );
    return;
  }
  // same-origin shell: network-first raced against a 2.5s timeout; cache only OK (2.1)
  e.respondWith((async ()=>{
    const cached = await caches.match(e.request);
    // Installed apps must not reuse an older HTML response from the host's HTTP cache.
    const navigationURL=new URL(e.request.url);
    navigationURL.searchParams.set('table-build',CACHE);
    const request=e.request.mode==='navigate'?fetch(navigationURL,{cache:'no-cache',credentials:'same-origin'}):fetch(e.request);
    const net = request.then(r=>{ if(r&&r.ok){ const cp=r.clone(); caches.open(CACHE).then(c=>c.put(e.request, cp)).catch(()=>{}); } return r; });
    const timeout = new Promise(res=>setTimeout(()=>res('__t__'), 2500));
    const w = await Promise.race([net.catch(()=>'__e__'), timeout]);
    if(w && w!=='__t__' && w!=='__e__' && w.ok) return w;
    if(cached) return cached;
    try{ const r = await net; if(r) return r; }catch(e2){}
    if(e.request.mode==='navigate') return (await caches.match('./index.html')) || Response.error();
    return Response.error();
  })());
});
