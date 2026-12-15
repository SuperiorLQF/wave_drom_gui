'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const server=http.createServer((q,s)=>{s.setHeader('Content-Type','text/html; charset=utf-8');s.end(fs.readFileSync(path.join(__dirname,'../index.html')))});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>appReady);
 const load=async(wave)=>page.evaluate(wave=>{storeSet('wdgui-autoscale','0');applyDocJSON({signal:[{name:'bus',wave,data:['DATA']}]});setBrush('select');autoChain=false;update(true);undoStack.length=0;redoStack.length=0;undoBase=JSON.stringify(buildJSON());lastCommitTag=null},wave);
 const wheel=async(t,delta,alt)=>{
  const id=await page.evaluate(()=>allLanes()[0].id),r=await page.locator(`.cell[data-lane="${id}"][data-t="${t}"]`).boundingBox();await page.mouse.move(r.x+r.width/2,r.y+r.height/2);
  if(alt)await page.keyboard.down('Alt');await page.mouse.wheel(0,delta);if(alt)await page.keyboard.up('Alt');await page.waitForTimeout(90);
 };
 for(const alt of [false,true])for(const color of ['=','2','5','9']){
  await load(color+'...x...');const before=await page.evaluate(()=>buildJSON());
  await wheel(5,-120,alt);assert.equal(await page.evaluate(()=>effectiveSlotAt(allLanes()[0],5).glyph),'2',`unknown continuation after ${color} restarts at 2`);
  if(alt)assert.equal(await page.evaluate(()=>effectiveSlotAt(allLanes()[0],6).glyph),'x','Alt only edits one cell');
  await page.evaluate(()=>doUndo());assert.deepEqual(await page.evaluate(()=>buildJSON()),before);await page.evaluate(()=>doRedo());
  await wheel(5,120,alt);assert.equal(await page.evaluate(()=>effectiveSlotAt(allLanes()[0],5).glyph),'x');
  await wheel(5,-120,alt);assert.equal(await page.evaluate(()=>effectiveSlotAt(allLanes()[0],5).glyph),'2','repeated down/up does not inherit old color');
 }
 await load('5...x...');await wheel(1,-120,false);assert.equal(await page.evaluate(()=>effectiveSlotAt(allLanes()[0],1).glyph),'6','ordinary bus increments are unchanged');
 await load('0...x...');await wheel(5,-120,false);assert.equal(await page.evaluate(()=>effectiveSlotAt(allLanes()[0],5).glyph),'1','binary context retains its prior behavior');
 assert.deepEqual(errors,[]);console.log('PASS: ordinary/Alt wheel restart unknown buses at 2 for every prior color, unknown continuation cells, repeated down/up, undo/redo and unchanged ordinary increments/binary context');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
