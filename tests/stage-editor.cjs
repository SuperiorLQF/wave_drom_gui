// CHROMIUM_PATH=/usr/bin/chromium node tests/stage-editor.cjs
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');const E=require('../SKILL/wavedrom-render/lib/wave-extensions');
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync(path.join(__dirname,'../index.html')))});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:1500,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>appReady);
  const doc={signal:[{name:'clk',wave:'p...........'},{name:'valid',wave:'0.1......0..'},{name:'data',wave:'x.=...=...x.',data:['A','B']}],head:{tick:0},config:{skin:'narrow',hscale:2}};
  await page.evaluate(d=>{storeSet('wdgui-autoscale','0');applyDocJSON(d);renderPreview();undoStack.length=0;redoStack.length=0;undoBase=JSON.stringify(buildJSON());lastCommitTag=null;},doc);
  const read=()=>page.evaluate(()=>buildJSON());const before=await read();
  const baseHeight=await page.locator('#wv0 svg').getAttribute('height');
  const drag=async(a,b,cancel=false)=>{
   const aa=await page.locator(`.time-cell[data-t="${a}"]`).boundingBox(),bb=await page.locator(`.time-cell[data-t="${b}"]`).boundingBox();
   await page.mouse.move(aa.x+aa.width/2,aa.y+aa.height/2);await page.mouse.down();await page.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2,{steps:10});if(cancel)await page.keyboard.press('Escape');await page.mouse.up();
  };
  await page.locator('#stageToolBtn').click();await drag(1,5);
  await page.locator('#stageMask').waitFor({state:'visible'});assert.equal(await page.locator('#stageStart').inputValue(),'1');assert.equal(await page.locator('#stageEnd').inputValue(),'5');
  await page.locator('#stageText').fill('地址准备\n等待接受');await page.locator('#stageSave').click();
  const first=await read();assert.equal(first.gaps,'. ( . . . )');assert.deepEqual(first.stageDescriptions,[{start:1,end:5,text:'地址准备\n等待接受'}]);
  assert.deepEqual(first.signal,before.signal);assert.deepEqual(first.config,before.config);assert.equal(await page.evaluate(()=>undoStack.length),1);
  assert.equal(await page.locator('#gridInner [data-stage-marker]').count(),2);assert.equal(await page.locator('#gridInner [data-stage-description]').count(),1);
  await page.waitForFunction(()=>document.querySelector('#wv0 [data-stage-description]'));assert(Number(await page.locator('#wv0 svg').getAttribute('height'))>Number(baseHeight));
  const exported=await page.evaluate(()=>getExportSvg().str);assert(exported.includes('data-stage-marker'));assert(exported.includes('地址准备'));
  const editor=await page.evaluate(()=>new XMLSerializer().serializeToString(buildEditorSvg()));assert(editor.includes('data-stage-description'));assert(editor.includes('等待接受'));assert(editor.includes('data-stage-marker'));
  await page.evaluate(()=>doUndo());assert.deepEqual(await read(),before);await page.evaluate(()=>doRedo());assert.deepEqual(await read(),first);
  await page.locator('#gridInner [data-stage-description]').click();await page.locator('#stageStyle').selectOption('square');await page.locator('#stageText').fill('ADDR <tag> & description');await page.locator('#stageSave').click();
  const edited=await read();assert.equal(E.stagePairs(edited.gaps)[0].type,'square');assert.equal(edited.stageDescriptions[0].text,'ADDR <tag> & description');assert.equal(await page.locator('#gridInner script').count(),0);
  await drag(7,10);await page.locator('#stageText').fill('数据阶段');await page.locator('#stageSave').click();const two=await read();assert.equal(E.stagePairs(two.gaps).length,2);
  await drag(2,8,true);assert.deepEqual(await read(),two,'Escape cancels drag without a modal or mutation');
  await drag(3,8);await page.locator('#stageCancel').click();assert.deepEqual(await read(),two,'canceling description dialog does not alter source');
  await page.locator('#stageManageBtn').click();await page.locator('#stageList button').first().click();await page.locator('#stageDelete').click();const removed=await read();assert.deepEqual(E.stagePairs(removed.gaps).map(p=>[p.start,p.end]),[[7,10]]);assert.equal(removed.stageDescriptions[0].text,'数据阶段');
  await page.evaluate(()=>doUndo());assert.deepEqual(await read(),two);
  await page.evaluate(()=>{insertCycleAt(3);update(true)});const shifted=await read();assert.deepEqual(E.stagePairs(shifted.gaps).map(p=>[p.start,p.end]),[[1,6],[8,11]]);await page.evaluate(()=>doUndo());assert.deepEqual(await read(),two);
  await page.evaluate(()=>{removeCycleAt(1);update(true)});assert.equal(E.stagePairs((await read()).gaps).length,1);await page.evaluate(()=>doUndo());assert.deepEqual(await read(),two);
  const imports={signal:doc.signal,gaps:'. [ . . ] ( . . ) . . .',stageDescriptions:[{start:1,end:4,text:'导入阶段',extra:'keep'},{start:5,end:8,text:'数据'}],config:doc.config};
  await page.evaluate(d=>applyDocJSON(d),imports);assert.deepEqual(await read(),imports);
  if(process.env.STAGE_SCREENSHOT){await page.waitForTimeout(120);await page.screenshot({path:process.env.STAGE_SCREENSHOT,fullPage:true});}
  assert.deepEqual(errors,[]);
  console.log('PASS: timeline drag, official center coordinates, stage descriptions, styles, click editing, list deletion, cancel/undo/redo, native/GUI exports, escaping, source preservation, insert/delete shifts and imported metadata round-trip');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
