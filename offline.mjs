import { readdirSync, writeFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const paths = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile() && d.name !== 'sw.js')
  .map((d) => (d.parentPath + '/' + d.name).replaceAll('\\', '/').slice(4))
const hash = createHash('sha256')
for (const path of paths) hash.update(readFileSync('dist' + path))
writeFileSync(
  'dist/sw.js',
  `
const cacheName='hanimeli-${hash.digest('hex').slice(0, 16)}'
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(${JSON.stringify(paths)}))))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('hanimeli-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
  if(e.request.method==='GET' && new URL(e.request.url).origin === self.location.origin) {
    const key=e.request.mode==='navigate'?'/index.html':e.request
    e.respondWith(caches.open(cacheName).then(async c=>(await c.match(key,{ignoreVary:true}))||fetch(e.request)))
  }
})
`,
)
