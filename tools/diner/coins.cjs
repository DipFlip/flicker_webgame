// Saves the game's own coin faces, for scene.py to put on 3D coins. Needs Playwright.
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path');
const R=path.join(__dirname,'../../');
(async()=>{const s=http.createServer((q,r)=>{const f=R+(q.url.split('?')[0].slice(1)||'index.html');try{const b=fs.readFileSync(f);r.setHeader('content-type',{'.js':'text/javascript','.html':'text/html','.css':'text/css'}[path.extname(f)]||'application/octet-stream');r.end(b)}catch{r.statusCode=404;r.end()}}).listen(0);
const b=await chromium.launch(),p=await b.newPage();await p.goto(`http://localhost:${s.address().port}/`);await p.waitForTimeout(500);
const o=await p.evaluate(async()=>{const {SKINS}=await import('/js/skins.js');const r={};for(const k of SKINS.coin.list){const c=document.createElement('canvas');c.width=c.height=512;const g=c.getContext('2d');g.fillStyle='#555';g.translate(256,256);k.paint(g,248);r[k.id]=c.toDataURL().split(',')[1]}return r});
for(const k in o)fs.writeFileSync(`${__dirname}/tex/coin-${k}.png`,Buffer.from(o[k],'base64'));console.log(Object.keys(o));await b.close();s.close()})()
