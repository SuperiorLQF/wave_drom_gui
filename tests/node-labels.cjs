'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {renderTraditional}=require('../SKILL/wavedrom-render/lib/render-traditional');
const {chromium}=require('playwright');
const source={signal:[['group',{name:'sig',wave:'0...1...',node:'a.c.A...'},{name:'bus',wave:'3...x...',data:["8'hFF & < > \""],node:'..b.....'}]],edge:['a->b a','a~>b text & < > "','b->c','A->c c','q->b missing']};
for(const skin of ['default','narrow'])for(const show of [undefined,false,true]){
 const doc=structuredClone(source);doc.config={skin,hbounds:[0,7],...(show===undefined?{}:{showNodeLabels:show})};
 const before=JSON.stringify(doc),result=renderTraditional(doc);
 assert.equal(JSON.stringify(doc),before);
 assert.equal((result.svg.match(/data-node-label=/g)||[]).length,show===true?3:0);
 assert.equal((result.svg.match(/<path id="gmark_/g)||[]).length,4);
 assert(result.svg.includes('text &amp; &lt; &gt; &quot;'));
 assert(result.svg.includes('<tspan>a</tspan>'),'edge label equal to a node name is preserved');
}
const server=http.createServer((q,s)=>{s.setHeader('Content-Type','text/html; charset=utf-8');s.end(fs.readFileSync(path.join(__dirname,'../index.html')))});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
 const page=await browser.newPage({locale:'zh-CN',viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>appReady);
 const load=()=>page.evaluate(doc=>{storeSet('wdgui-autoscale','0');applyDocJSON(doc);update(true);renderPreview();undoStack.length=0;redoStack.length=0;undoBase=JSON.stringify(buildJSON());lastCommitTag=null;},source);
 await load();
 const check=async(show)=>{
  assert.equal(await page.locator('#wv0 [data-node-label]').count(),show?3:0);
  assert.equal(await page.locator('#wv0 path[id^="gmark_"]').count(),4);
  assert((await page.locator('#wv0').textContent()).includes('text & < > "'),'native rich text entities decode exactly once');
  assert((await page.locator('#gridInner').textContent()).includes('a'),'editing node letters remain visible');
  const svg=await page.evaluate(()=>getExportSvg().str);assert.equal((svg.match(/data-node-label=/g)||[]).length,show?3:0);
  assert(svg.includes('text &amp; &lt; &gt; "'),'export escapes literal text');
 };
 await check(false);
 await page.evaluate(()=>{settingsCatOpen='node';const m=$('#m-settings .menu');m.classList.add('open');buildSettingsMenu(m)});
 await page.locator('#m-settings .set-row').filter({hasText:'传统渲染节点字母'}).click();
 await page.locator('#setPop button').filter({hasText:'开'}).click();
 await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>buildJSON().config.showNodeLabels),true);await check(true);
 await page.evaluate(()=>doUndo());await page.waitForTimeout(100);await check(false);
 await page.evaluate(()=>doRedo());await page.waitForTimeout(100);await check(true);
 await page.reload();await page.waitForFunction(()=>appReady);await check(true);
 await page.evaluate(()=>{const doc=buildJSON();doc.gaps='. [ . . ]';doc.stageDescriptions=[{start:1,end:4,text:'literal &amp; < >'}];doc.signal[0][1].duty=.25;applyDocJSON(doc);update(true);renderPreview()});await check(true);
 assert.equal(await page.locator('#wv0 [data-stage-description] title').textContent(),'literal &amp; < >','stage descriptions retain literal entities');
 assert.deepEqual(errors,[]);console.log('PASS: default-hidden traditional node letters, real settings toggle, persistence/undo/redo, grouped lanes, mixed/duplicate/unlabelled edges, both skins, SVG export and escaped text; editor markers remain visible');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
