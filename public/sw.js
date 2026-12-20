const PREFIX='gt-rally-shell-';
const CACHE=PREFIX+'3';
const SHELL=[
  './','./index.html','./style.css','./game.js','./sim.js','./view.js','./touch.js',
  './vendor/three.module.min.js','./vendor/simplex-noise.js','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png',
];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL.map(file=>new Request(file,{cache:'reload'})))));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(
    keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key))
  )));
});
self.addEventListener('fetch',event=>{
  const request=event.request, url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==location.origin||!url.href.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(CACHE).then(async cache=>{
    if(request.mode==='navigate') return (await cache.match('./index.html'))||fetch(request);
    return (await cache.match(request))||fetch(request);
  }));
});
