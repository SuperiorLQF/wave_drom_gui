'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const E=require('../SKILL/wavedrom-render/lib/wave-extensions');
const {renderModern}=require('../SKILL/wavedrom-render/lib/render-modern');
const {renderTraditional}=require('../SKILL/wavedrom-render/lib/render-traditional');
const {validate}=require('../SKILL/wavedrom-author/scripts/validate.cjs');
const page=fs.readFileSync(require.resolve('../index.html'),'utf8');
const inline=page.split('/* BEGIN WAVE EXTENSIONS */\n')[1].split('/* END WAVE EXTENSIONS */')[0];
assert.equal(inline,fs.readFileSync(require.resolve('../SKILL/wavedrom-render/lib/wave-extensions'),'utf8'));
for(const script of page.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(script[1]);
for(const v of [-1,1.1,'0.5',NaN,Infinity])assert.throws(()=>E.duty(v));
assert.equal(E.duty(),.5);assert.equal(E.duty(0),0);
assert.equal(E.clockPath(0,40,'p',.25,0,20,false),'M0 20V0M0 0H10V20H40');
assert.equal(E.clockPath(0,40,'n',.75,0,20,false),'M0 20V0M0 20H10V0H40');
assert.equal(E.clockPath(0,40,'P',1,0,20,false),'M0 0H40');
for(const d of ['M0,0 L8,1','M0 0 h1 l.5 1 H8','M0,0 Q.4,1 2,1 T4,0','M0 0 C1 1 2 0 3 1 S4 0 5 1','M0 0 A1 1 0 0 1 2 0','M0 0 v1 l2 -1 z'])assert(E.pwl(['pw',{d}]).end>0);
for(const d of ['', 'L0 0', 'M0', 'M0 0 L1', 'M0 0 X2 2', 'M0 0 LNaN 1', 'M0 0 A-1 1 0 0 1 2 0'])assert.throws(()=>E.pwl(['pw',{d}]));
const pw=['pw',{d:'M0,0 Q.4,1 2,1 Q2.4,0 4,0'}];assert.equal(E.pwl(pw).end,4);
assert(E.pwl(['pw',{d:'M0 0 Q0 1 4 1 T4 0'}]).end>=6);
assert.throws(()=>E.pwl(['pw',{d:'M0 0 L1e308 1'}]));
assert.equal(E.pwl(['pw',{d:['M',0,0,'L',8,1]}]).end,8);
for(const f of [renderModern,renderTraditional]){
 for(const duty of [0,.001,.25,.333,.5,.75,.999,1]){
  const doc={signal:[['clocks',{name:'p',wave:'P..0p...',duty},{name:'n',wave:'N.......',duty}],{name:'rc',wave:pw}],head:{tick:0}};
  const before=JSON.stringify(doc),out=f(doc);assert.equal(JSON.stringify(doc),before);assert(out.width>300);assert(out.svg.includes('Q 0.4 1 2 1'));assert(!out.svg.includes('[object Object]'));
 }
 assert(f({signal:[{name:'only_analog',wave:['pw',{d:'M0 0 L12 1'}]}]}).width>400);
 assert.throws(()=>f({signal:[{name:'bad',wave:['pw',{d:'bad'}]}]}));
}
const native=renderTraditional({signal:[{name:'clk',wave:'p...',duty:.25}]}).svg;
assert(native.includes('M0 20V0M0 0H10V20H40'));
assert(!/xlink:href="#(?:pclk|nclk)"/.test(native),'50% clock bricks must be removed');
assert(renderTraditional({signal:[{name:'x',wave:'0.p...0.',duty:.2}]}).svg.includes('xlink:href="#000"'));
for(const skin of ['default','narrow'])for(const period of [1,2])for(const phase of [0,.25,.5])for(const hscale of [1,2]){
 const doc={signal:[{name:'c',wave:'p.......',duty:.3,period,phase}],config:{skin,hscale,hbounds:[1,6]}};
 const svg=renderTraditional(doc).svg;assert(svg.includes('data-clock-duty="0.3"'));assert(!svg.includes('NaN'));assert(!svg.includes('Infinity'));
}
assert.deepEqual(validate({signal:[{name:'rc',wave:pw}]}).errors,[]);
assert(validate({signal:[{wave:'p.',duty:5}]}).errors.length);
assert(validate({signal:[{wave:['pw',{d:null}]}]}).errors.length);
console.log('PASS: shared helper parity, page syntax, fractional/inverse/constant clocks, gated intervals, PWL path validation/curves/array data, standalone analog width, native crops/scales, and immutable input');

// The unmodified engine must ignore our annotation and retain its 50% geometry.
const engine=globalThis.window.WaveDrom,skins=require('../SKILL/wavedrom-render/vendor/waveskin');
const raw=doc=>engine.stringify(engine.renderAny(0,JSON.parse(JSON.stringify(doc)),skins));
assert.equal(raw({signal:[{name:'clk',wave:'P...',duty:.25}]}),raw({signal:[{name:'clk',wave:'P...'}]}));
const pwClock=['pw',{d:'M0 0 V1 H.25 V0 H1 V1 H1.25 V0 H2'}];
for(const f of [renderModern,renderTraditional])assert(f({signal:[{name:'pwl_25_percent_clock',wave:pwClock}]}).svg.includes('H 0.25'));
console.log('PASS: stock engine ignores duty and renders unchanged 50% clock; official PWL can draw a portable 25% clock');

// Regression: the narrow skin uses 10px half-bricks, not the default 20px.
// Occupancy changes must never move period=4 cycle boundaries or lose cycles.
for(const skin of ['default','narrow'])for(const hscale of [1,2]){
 const step=(skin==='narrow'?20:40)*hscale,cycle=4*step;
 const base={signal:[{name:'clk',wave:'p...',period:4}],head:{tick:0},config:{skin,hscale}};
 const stock=renderTraditional(base);
 for(const duty of [.125,.25,.5,.75]){
  const svg=renderTraditional({...base,signal:[{...base.signal[0],duty}]}).svg;
  assert.equal(Number(/\bwidth="([\d.]+)"/.exec(svg)[1]),stock.width,'changing duty must preserve viewport width');
  if(duty===.5){
   const starts=[...svg.matchAll(/<use\b([^>]*xlink:href="#pclk"[^>]*)\/>/g)].map(m=>Number(/translate\(([-\d.]+)/.exec(m[1])?.[1]||0));
   assert.deepEqual(starts,[0,cycle,2*cycle,3*cycle]);
  }else{
   const paths=[...svg.matchAll(/<path\b[^>]*data-clock-duty="[^\"]+"[^>]*\bd="([^"]+)"/g)].map(m=>m[1]);
   assert.equal(paths.length,4,'each source character must retain its clock cycle');
   paths.forEach((d,i)=>assert.equal(d,E.clockPath(i*cycle,cycle,'p',duty,0,20,false),`${skin}, hscale=${hscale}: retain cycle width; adjust high time only`));
  }
 }
}
console.log('PASS: period=4 stays constant across 12.5/25/50/75% duty in both skins, including zoomed native exports');
