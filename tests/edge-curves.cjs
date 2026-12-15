'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const E=require('../SKILL/wavedrom-render/lib/wave-extensions');
const {renderTraditional}=require('../SKILL/wavedrom-render/lib/render-traditional');
const {renderModern}=require('../SKILL/wavedrom-render/lib/render-modern');
const {chromium}=require('playwright');
const doc={signal:[{name:'clk',wave:'0.1.....',node:'..a.c...'},{name:'data',wave:'3...x...',data:['DAT0'],node:'..b.....'},{name:'valid',wave:'0...1...',node:'..d.....'}],edge:['a->b write','b<->d ack','a-c same lane','b->a reverse','a-|>d elbow','c+d range']};
for(const points of [[50,10,50,100],[50,100,50,10],[10,50,100,50],[100,50,10,50],[50,50,50,50]]){
 const curve=E.sideCurve(...points);assert(curve.path.includes('C'));assert(!/NaN|Infinity/.test(curve.path));
 if(points[0]===points[2])assert(curve.c1[0]<points[0]);else assert(curve.c1[1]<points[1]);
}
const paths=s=>[...s.matchAll(/<path id="gmark_[^"]+" d="([^"]+)"[^>]*>/g)].map(m=>m[1]);
for(const skin of ['default','narrow'])for(const period of [1,2]){
 const source=structuredClone(doc);source.config={skin,hbounds:[1,8]};source.signal.forEach(s=>{s.period=period;s.phase=.25});const before=JSON.stringify(source);
 const native=renderTraditional({...source,config:{...source.config,edgeRouting:'native'}}).svg,curved=renderTraditional(source).svg;
 assert.equal(JSON.stringify(source),before);assert.equal((curved.match(/data-edge-routing="curved"/g)||[]).length,4);
 const lines=paths(native),arcs=paths(curved);assert.equal(lines.length,6);
 for(let i=0;i<4;i++){
  const nums=p=>(p.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)/g)||[]).map(Number);const a=nums(lines[i]),b=nums(arcs[i]);
  assert(arcs[i].includes('C'));assert.deepEqual(b.slice(0,2),a.slice(0,2));assert.deepEqual(b.slice(-2),a.slice(-2),'native endpoints are unchanged');
 }
 assert.equal(arcs[4],lines[4]);assert.equal(arcs[5],lines[5],'range and orthogonal routes retain their geometry');
 for(const render of [renderModern,renderTraditional]){
  const s=render(source).svg;assert(!/NaN|Infinity/.test(s));assert(s.includes('write'));assert(s.includes('ack'));
 }
}
const engine=globalThis.window.WaveDrom,skins=require('../SKILL/wavedrom-render/vendor/waveskin');
const stock=source=>engine.stringify(engine.renderAny(0,structuredClone(source),skins));
assert.deepEqual(paths(stock({...doc,config:{edgeRouting:'curved'}})),paths(stock(doc)),'stock engine ignores extension and keeps standard routes');
const server=http.createServer((q,s)=>{s.setHeader('Content-Type','text/html; charset=utf-8');s.end(fs.readFileSync(path.join(__dirname,'../index.html')))});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
 const page=await browser.newPage({locale:'zh-CN',viewport:{width:1500,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>appReady);
 await page.evaluate(doc=>{storeSet('wdgui-autoscale','0');applyDocJSON(doc);setBrush('select');update(true);renderPreview();undoStack.length=0;redoStack.length=0;undoBase=JSON.stringify(buildJSON());lastCommitTag=null},doc);
 const readPaths=()=>page.locator('svg.mini-edges > path[fill="none"]').evaluateAll(es=>es.map(e=>e.getAttribute('d')));
 const curved=await readPaths();assert.equal(curved.filter(d=>d.includes('C')).length,4);assert.notEqual(curved[0],curved[3],'reverse edges fan out without moving the attached nodes');
 const vectors=await page.locator('svg.mini-edges > path[fill="none"]').first().evaluate(p=>({curve:p.getAttribute('d'),head:p.nextElementSibling.getAttribute('d')}));
 const numbers=s=>(s.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)/g)||[]).map(Number),v=numbers(vectors.curve),h=numbers(vectors.head),len=Math.hypot(v[6]-v[4],v[7]-v[5]);
 assert(Math.abs(h[0]-v[6]-(v[6]-v[4])/len*5.5)<1e-8);assert(Math.abs(h[1]-v[7]-(v[7]-v[5])/len*5.5)<1e-8,'arrowhead follows the final curve tangent');
 assert.equal(await page.locator('#wv0 [data-edge-routing="curved"]').count(),4);
 assert.equal(((await page.evaluate(()=>getExportSvg().str)).match(/data-edge-routing="curved"/g)||[]).length,4);
 assert((await page.evaluate(()=>buildEditorSvg().outerHTML)).includes(curved[0]),'editor export copies the actual curve');
 assert.deepEqual(await page.evaluate(()=>buildJSON().edge),doc.edge,'standard edge syntax is unchanged');
 const nativeCurve=await page.locator('#wv0 [data-edge-routing="curved"]').first().evaluate(p=>({d:p.getAttribute('d'),label:p.nextElementSibling.getAttribute('transform')}));
 const a=(nativeCurve.d.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)/g)||[]).map(Number),c=E.sideCurve(a[0],a[1],a[6],a[7]);assert.equal(nativeCurve.label,`translate(${c.mid[0]},${c.mid[1]})`,'caption follows the curve');
 await page.locator('#gridInner').screenshot({path:'/tmp/wavedrom-side-curves-editor.png'});
 await page.evaluate(()=>{settingsCatOpen='node';const m=$('#m-settings .menu');m.classList.add('open');buildSettingsMenu(m)});
 await page.locator('#m-settings .set-row').filter({hasText:'连线渲染'}).click();await page.locator('#setPop button').filter({hasText:'标准直线'}).click();await page.waitForTimeout(100);
 assert.equal(await page.evaluate(()=>buildJSON().config.edgeRouting),'native');assert.equal((await readPaths()).filter(d=>d.includes('C')).length,0);
 assert.equal(await page.locator('#wv0 [data-edge-routing="curved"]').count(),0);
 await page.evaluate(()=>doUndo());await page.waitForTimeout(100);assert.deepEqual(await readPaths(),curved);
 await page.evaluate(()=>doRedo());await page.waitForTimeout(100);assert.equal((await readPaths()).filter(d=>d.includes('C')).length,0);
 await page.reload();await page.waitForFunction(()=>appReady);assert.equal(await page.evaluate(()=>buildJSON().config.edgeRouting),'native');
 await page.evaluate(()=>{doUndo();state.cfgExtras.edgeRouting='curved';gridZoom=.25;update(true);renderPreview()});assert.equal((await readPaths()).filter(d=>d.includes('C')).length,4);
 assert.deepEqual(errors,[]);console.log('PASS: side arcs remain curved for aligned/reversed/short endpoints, preserve standard data and native attachment coordinates, follow captions and arrow tangents, fan repeated edges, export in both renderers, switch to native routes, undo/redo/persist and zoom');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
