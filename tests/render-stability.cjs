'use strict';
const assert=require('node:assert/strict');
const {renderTraditional}=require('../SKILL/wavedrom-render/lib/render-traditional');
const doc=require('./fixtures/gui-performance.json');
const source=JSON.stringify(doc);let baseline;
for(let i=0;i<15;i++){
 const result=renderTraditional(doc);
 assert.equal((result.svg.match(/id="waves_0"/g)||[]).length,1,'each preview must contain exactly one waveform scene, after any number of edits');
 assert.equal((result.svg.match(/data-stage-description=/g)||[]).length,1,'stage descriptions must never accumulate across renders');
 if(!baseline)baseline={svg:result.svg,height:result.height,width:result.width};
 else assert.deepEqual(result.svg,baseline.svg,'identical renders must stay identical, without nesting/retaining old scenes');
 assert.equal(JSON.stringify(doc),source);
}
const skin=require('../SKILL/wavedrom-render/vendor/waveskin').default;
assert(!JSON.stringify(skin).includes('data-stage-description'),'adapters must not alter the engine’s reusable skin template');
console.log('PASS: 15 consecutive full-feature renders retain one scene/description, identical dimensions/markup and an unmodified native skin template');
