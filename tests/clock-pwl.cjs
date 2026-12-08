// CHROMIUM_PATH=/usr/bin/chromium node tests/clock-pwl.cjs
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync(path.join(__dirname,'../index.html')))});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:1500,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>appReady);
  const doc={signal:[{name:'clk30',wave:'P.......',duty:.3},{name:'clk75',wave:'n.......',duty:.75},
   {name:'slew',wave:['pw',{d:'M0,0 h1 l.5,1 h2 l.5,-1 h1 l.5,1 h2.5'}]},
   {name:'rc',wave:['pw',{d:'M0,0 Q .4,1 2,1 Q2.4,0 4,0 Q4.4,1 6,1 Q6.4,0 8,0'}]},
   {name:'ramp',wave:['pw',{d:'M0,0 L2,1 2,0 4,1 4,0 6,1 6,0 8,1'}]},
   {name:'sine',wave:['pw',{d:'M0,.5 q.5,1 1,0 t1,0 1,0 1,0 1,0 1,0 1,0 1,0 1,0'}]}]};
  const load=async d=>{await page.evaluate(d=>applyDocJSON(d),d);await page.waitForTimeout(100)};
  await load(doc);assert.equal(await page.locator('#gridInner .pwl-trace').count(),4);assert.equal(await page.locator('#wv0 [data-pwl]').count(),4);assert.equal(await page.locator('#wv0 [data-clock-duty]').count(),16);
  assert.deepEqual(await page.evaluate(()=>buildJSON()),doc);
  assert.equal(await page.evaluate(()=>buildEditorSvg().querySelectorAll('.pwl-trace').length),4);
  assert((await page.evaluate(()=>getExportSvg().str)).includes('data-pwl'));
  await page.evaluate(()=>{undoStack.length=0;redoStack.length=0;undoBase=JSON.stringify(buildJSON());lastCommitTag=null;openLanePropPop(allLanes()[0],document.querySelector('.lane-head'))});
  const duty=page.getByLabel('高电平占空比（%）',{exact:true});await duty.fill('33.3');await page.waitForTimeout(100);assert(Math.abs(await page.evaluate(()=>buildJSON().signal[0].duty)-.333)<1e-12);
  await duty.fill('101');await page.waitForTimeout(100);assert(Math.abs(await page.evaluate(()=>buildJSON().signal[0].duty)-.333)<1e-12);
  await page.evaluate(()=>{closePop();openLanePropPop(allLanes()[2],document.querySelector('.lane-head'))});
  await page.getByLabel('PWL SVG path',{exact:true}).fill('M0,0 L2,1 L4,0');await page.getByText('应用 PWL 路径',{exact:true}).click();
  assert.equal(await page.evaluate(()=>buildJSON().signal[2].wave[1].d),'M0,0 L2,1 L4,0');
  await page.evaluate(()=>doUndo());assert.deepEqual(await page.evaluate(()=>buildJSON().signal[2].wave),doc.signal[2].wave);
  await page.evaluate(()=>doRedo());assert.equal(await page.evaluate(()=>buildJSON().signal[2].wave[1].d),'M0,0 L2,1 L4,0');
  await page.evaluate(()=>{closePop();openLanePropPop(allLanes()[2],document.querySelector('.lane-head'))});
  const before=await page.evaluate(()=>JSON.stringify(buildJSON()));await page.getByLabel('PWL SVG path',{exact:true}).fill('M0,0 L');await page.getByText('应用 PWL 路径',{exact:true}).click();assert.equal(await page.evaluate(()=>JSON.stringify(buildJSON())),before,'invalid path must not alter source');
  await page.evaluate(()=>closePop());await load({signal:[{name:'only_analog',wave:['pw',{d:'M0 0 L12 1'}]}]});
  assert(await page.evaluate(()=>Number(document.querySelector('#wv0 svg').getAttribute('width')))>400);
  assert(await page.evaluate(()=>Number(buildEditorSvg().getAttribute('width')))>400);
  await page.evaluate(()=>addLane('pwl'));assert.equal(await page.locator('#gridInner .pwl-trace').count(),2);
  await page.getByText('切换为数字波形',{exact:true}).click();assert.equal(await page.locator('#gridInner .pwl-trace').count(),1);
  await page.evaluate(()=>doUndo());assert.equal(await page.locator('#gridInner .pwl-trace').count(),2);
  assert.deepEqual(errors,[]);console.log('PASS: tutorial import, PWL grid/native preview, immutable round-trip, both SVG exports, fractional duty/invalid rejection, path apply/undo/redo, pure analog width and adding/converting PWL lanes');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
