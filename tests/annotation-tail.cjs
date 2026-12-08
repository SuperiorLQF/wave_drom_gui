// CHROMIUM_PATH=/usr/bin/chromium node tests/annotation-tail.cjs
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');const E=require('../SKILL/wavedrom-render/lib/wave-extensions');
const server=http.createServer((q,s)=>{s.setHeader('Content-Type','text/html; charset=utf-8');s.end(fs.readFileSync(path.join(__dirname,'../index.html')))});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:1500,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>appReady);
  const original={signal:[{name:'sig',wave:'0...1...0...',node:'....a...b...',over:'04.0.2.0.4.0',under:'003...0.7.0.',custom:{keep:true}},{name:'bus',wave:'3...4...5...',data:['A','B','C']}],edge:['a->b delay'],gaps:'. ( . . . )',stageDescriptions:[{start:1,end:5,text:'global phase'}]};
  const load=async(doc=original,zoom=1)=>page.evaluate(({doc,zoom})=>{storeSet('wdgui-autoscale','0');applyDocJSON(doc);setBrush('select');gridZoom=zoom;update(true);undoStack.length=0;redoStack.length=0;undoBase=JSON.stringify(buildJSON());lastCommitTag=null;}, {doc,zoom});
  const read=()=>page.evaluate(()=>buildJSON());
  const shift=async(i,t,counts,{cancel=false,alt=true}={})=>{
   const id=await page.evaluate(i=>allLanes()[i].id,i),box=await page.locator(`.cell[data-lane="${id}"][data-t="${t}"]`).boundingBox(),step=await page.evaluate(i=>gridCellW()*(allLanes()[i].period||1),i),x=box.x+(t===0?6:1),y=box.y+24;
   if(alt)await page.keyboard.down('Alt');await page.mouse.move(x,y);await page.mouse.down();
   for(const count of counts)await page.mouse.move(x+count*step,y,{steps:5});
   if(cancel)await page.keyboard.press('Escape');await page.mouse.up();if(alt)await page.keyboard.up('Alt');
  };
  await load();await shift(0,4,[3]);const moved=await read();
  assert.equal(moved.signal[0].wave,'0......1...0...');
  for(const side of ['over','under'])assert.equal(moved.signal[0][side],E.shiftAnnotationTail(original.signal[0][side],4,3));
  assert.deepEqual(E.annotationRanges(moved.signal[0].over).map(r=>[r.start,r.end]),[[1,3],[8,10],[12,14]],'earlier closed annotations stay fixed, later ranges shift');
  assert.deepEqual(E.annotationRanges(moved.signal[0].under).map(r=>[r.start,r.end]),[[2,9],[11,13]],'crossing annotations extend through inserted holds');
  assert.equal(moved.signal[0].node,'.......a...b...');assert.deepEqual(moved.signal[0].custom,original.signal[0].custom);
  assert.deepEqual(moved.signal[1],original.signal[1]);assert.equal(moved.gaps,original.gaps);assert.deepEqual(moved.stageDescriptions,original.stageDescriptions);
  assert.equal(await page.evaluate(()=>undoStack.length),1);await page.evaluate(()=>doUndo());assert.deepEqual(await read(),original);await page.evaluate(()=>doRedo());assert.deepEqual(await read(),moved);
  await page.evaluate(()=>renderPreview());const svg=await page.evaluate(()=>getExportSvg().str);assert(svg.includes('data-handshake="over"'));assert(svg.includes('data-handshake="under"'));
  await load();await shift(0,4,[1,3,2]);for(const side of ['over','under'])assert.equal((await read()).signal[0][side],E.shiftAnnotationTail(original.signal[0][side],4,2),'moves use the original snapshot, never accumulate shifts');
  await load();await shift(0,4,[3],{cancel:true});assert.deepEqual(await read(),original);assert.equal(await page.evaluate(()=>undoStack.length),0);
  await load();await shift(0,4,[2,0]);assert.deepEqual(await read(),original);assert.equal(await page.evaluate(()=>undoStack.length),0);
  await load();await shift(0,0,[2]);for(const side of ['over','under'])assert.equal((await read()).signal[0][side],E.shiftAnnotationTail(original.signal[0][side],0,2));
  await load();await shift(1,4,[2]);const bus=(await read()).signal[1];assert(!Object.hasOwn(bus,'over'));assert(!Object.hasOwn(bus,'under'));assert.deepEqual(bus.data,['A','B','C']);
  await load();await shift(0,4,[1],{alt:false});assert.equal((await read()).signal[0].over,original.signal[0].over);assert.equal((await read()).signal[0].under,original.signal[0].under);
  const timing=JSON.parse(JSON.stringify(original));timing.signal[0].period=2;timing.signal[0].phase=.5;
  await load(timing,.25);await shift(0,4,[2]);for(const side of ['over','under'])assert.equal((await read()).signal[0][side],E.shiftAnnotationTail(original.signal[0][side],4,2));
  assert.deepEqual(errors,[]);console.log('PASS: Alt waveform-tail dragging shifts both annotation sides, preserves earlier/completed ranges and other lanes, handles spanning ranges, origin, repeated moves, period/phase/zoom, undo/redo/Escape and SVG export');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
