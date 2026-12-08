// CHROMIUM_PATH=/usr/bin/chromium node tests/edit-performance.cjs
// Counts/structure are asserted; hardware-dependent timings are reported only.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');const doc=require('./fixtures/gui-performance.json');
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync(path.join(__dirname,'../index.html')))});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:1500,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>appReady);
  await page.evaluate(d=>{storeSet('wdgui-autoscale','0');applyDocJSON(d);if(autoChain)exitAutoChain();setBrush('select');renderPreview();},doc);
  const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');await cdp.send('HeapProfiler.collectGarbage');
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
  const before=await metrics(),initial=await page.evaluate(()=>({nodes:$('#wv0 svg').querySelectorAll('*').length,height:$('#wv0 svg').getAttribute('height'),width:$('#wv0 svg').getAttribute('width')}));
  const timings=[];
  for(let i=0;i<15;i++){
   const t=await page.evaluate(()=>{const t=performance.now();renderPreview();return performance.now()-t});timings.push(t);
   const shape=await page.evaluate(()=>({scenes:$('#wv0').querySelectorAll('[id="waves_0"]').length,descriptions:$('#wv0').querySelectorAll('[data-stage-description]').length,nodes:$('#wv0 svg').querySelectorAll('*').length,height:$('#wv0 svg').getAttribute('height'),width:$('#wv0 svg').getAttribute('width')}));
   assert.equal(shape.scenes,1,'previews must not retain old scenes');assert.equal(shape.descriptions,1);assert.equal(shape.nodes,initial.nodes);assert.equal(shape.height,initial.height);assert.equal(shape.width,initial.width);
  }
  for(let i=0;i<10;i++){
   const id=await page.evaluate(()=>allLanes()[3].id),cell=page.locator(`.cell[data-lane="${id}"][data-t="4"]`),r=await cell.boundingBox();
   await page.mouse.move(r.x+6,r.y+24);await page.mouse.down();await page.mouse.move(r.x+46,r.y+24,{steps:5});await page.mouse.up();
   assert.equal(await page.evaluate(()=>allLanes()[3].slots[5]?.glyph),'1','real left-button edge dragging must still work');
   await page.evaluate(()=>{renderPreview();doUndo();renderPreview()});
   const counts=await page.evaluate(()=>({scenes:$('#wv0').querySelectorAll('[id="waves_0"]').length,nodes:$('#wv0 svg').querySelectorAll('*').length}));
   assert.equal(counts.scenes,1);assert.equal(counts.nodes,initial.nodes,'node count must stay fixed after repeated edits/undo');
  }
  // Annotation/stage pointer jitter within one cell must not repaint the chart.
  await page.evaluate(()=>{window.previewCalls=0;const original=renderPreview;window.renderPreview=function(...a){previewCalls++;return original(...a)}});
  await page.locator('#annotationBrushBtn').click();
  const lane=await page.evaluate(()=>allLanes()[3].id),r=await page.locator(`.cell[data-lane="${lane}"][data-t="6"]`).boundingBox();
  await page.mouse.move(r.x+15,r.y+24);await page.mouse.down();const first=await page.evaluate(()=>previewCalls);
  await page.mouse.move(r.x+19,r.y+24,{steps:20});assert.equal(await page.evaluate(()=>previewCalls),first,'same-cell annotation moves must not redraw');await page.keyboard.press('Escape');await page.mouse.up();
  await cdp.send('HeapProfiler.collectGarbage');const after=await metrics();
  await page.evaluate(()=>{for(let i=0;i<40;i++)renderPreview()});await cdp.send('HeapProfiler.collectGarbage');const settled=await metrics();
  assert.equal(await page.locator('#wv0 [id="waves_0"]').count(),1);assert.equal(await page.locator('#wv0 svg *').count(),initial.nodes);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({fixture:'gui-performance.json',previewNodes:initial.nodes,previewMs:timings.map(n=>+n.toFixed(1)),heapMB:{before:+(before.JSHeapUsedSize/1048576).toFixed(2),after:+(after.JSHeapUsedSize/1048576).toFixed(2),after40MoreRefreshes:+(settled.JSHeapUsedSize/1048576).toFixed(2)},layoutSeconds:+(after.LayoutDuration-before.LayoutDuration).toFixed(3)},null,2));
  console.log('PASS: 55 refreshes and 10 real left-button drag/undo cycles have constant scene/node count and dimensions; pointer jitter does not repaint');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
