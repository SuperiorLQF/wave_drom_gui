// CHROMIUM_PATH=/usr/bin/chromium node tests/clock-period.cjs
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const doc=require('./fixtures/narrow-duty-period.json');
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync(path.join(__dirname,'../index.html')))});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:1500,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>appReady);
  await page.evaluate(d=>{storeSet('wdgui-autoscale','0');applyDocJSON(d);renderPreview();},doc);
  const measure=()=>page.evaluate(()=>{
   const svg=$('#wv0 svg'),exported=new DOMParser().parseFromString(getExportSvg().str,'image/svg+xml');
   const lanes=[0,1].map(i=>{
    const group=svg.querySelector(`#wavelane_draw_${i}_0`),out=exported.querySelector(`#wavelane_draw_${i}_0`);
    const paths=[...group.querySelectorAll('path[data-clock-duty]')];
    const xs=paths.length?paths.map(p=>Number(/^M([-\d.]+)/.exec(p.getAttribute('d'))[1])):[...group.querySelectorAll('use')].filter(e=>e.getAttribute('xlink:href')==='#pclk').map(e=>Number(/translate\(([-\d.]+)/.exec(e.getAttribute('transform')||'')?.[1]||0));
    const highs=paths.map(p=>{const d=p.getAttribute('d');return Number(/H([-\d.]+)/.exec(d)[1])-Number(/^M([-\d.]+)/.exec(d)[1])});
    const grid=document.querySelectorAll('#gridInner .lane-row')[i].querySelector('path.wtrace').getAttribute('d');
    return {xs,highs,grid,exportedPaths:out.querySelectorAll('path[data-clock-duty]').length};
   });
   return {lanes,width:svg.getAttribute('width'),cols:computeCols(),doc:buildJSON(),gridCell:gridCellW(),editor:new XMLSerializer().serializeToString(buildEditorSvg())};
  });
  const first=await measure();
  const check=(m,duties)=>{
   m.lanes.forEach((lane,i)=>{
    const count=doc.signal[i].wave.length;
    assert.equal(lane.xs.length,count,'narrow skin must retain every input cycle, including gaps');
    assert.deepEqual(lane.xs,Array.from({length:count},(_,n)=>n*80),'period 4 must stay 4 x 20px in native narrow skin');
    lane.highs.forEach(w=>assert.equal(w,80*duties[i]));
    assert.equal(lane.exportedPaths,duties[i]===.5?0:count);
    const highs=[...lane.grid.matchAll(/M([-\d.]+) 13H([-\d.]+)V35H([-\d.]+)/g)];
    assert.equal(highs.length,count,'editor grid retains all cycles');
    highs.forEach((g,n)=>{assert.equal(+g[1],n*4*m.gridCell);assert.equal(+g[2]-g[1],duties[i]*4*m.gridCell);assert.equal(+g[3]-g[1],4*m.gridCell)});
   });
  };
  check(first,[.125,.25]);
  await page.evaluate(()=>openLanePropPop(allLanes()[0],document.querySelector('.lane-head')));
  await page.getByLabel('高电平占空比（%）',{exact:true}).fill('50');await page.waitForFunction(()=>buildJSON().signal[0].duty===.5 && !document.querySelector('#wv0 #wavelane_draw_0_0 [data-clock-duty]'));
  const half=await measure();check(half,[.5,.25]);assert.equal(half.width,first.width);assert.equal(half.cols,first.cols);
  await page.getByLabel('高电平占空比（%）',{exact:true}).fill('25');await page.waitForFunction(()=>document.querySelector('#wv0 #wavelane_draw_0_0 [data-clock-duty]')?.getAttribute('data-clock-duty')==='0.25');
  const quarter=await measure();check(quarter,[.25,.25]);assert.equal(quarter.width,first.width);assert.equal(quarter.cols,first.cols);
  assert.equal(quarter.doc.signal[0].period,4);assert.deepEqual(quarter.doc.signal.slice(1),first.doc.signal.slice(1));
  assert.deepEqual(errors,[]);
  console.log('PASS: exact user fixture; narrow preview and SVG export retain period=4 for 12.5/25/50%, all cycles/gaps survive, grid edges and viewport remain fixed during UI edits');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
