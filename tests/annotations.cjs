'use strict';
const assert=require('node:assert/strict');
const E=require('../SKILL/wavedrom-render/lib/wave-extensions');
const {renderTraditional}=require('../SKILL/wavedrom-render/lib/render-traditional');
const {renderModern}=require('../SKILL/wavedrom-render/lib/render-modern');
const {validate}=require('../SKILL/wavedrom-author/scripts/validate.cjs');
assert.deepEqual(E.annotationRanges('03.4.0..'),[{start:1,end:3,color:E.annotationColors[3],closed:true},{start:3,end:5,color:E.annotationColors[4],closed:true}]);
assert.deepEqual(E.annotationRanges('04..'),[{start:1,end:4,color:E.annotationColors[4],closed:false}]);
assert.equal(E.paintAnnotations(undefined,[2,3,4],4),'..4..0');
assert.equal(E.paintAnnotations('04..0',[8,9],0),'04..0');
assert.equal(E.paintAnnotations(undefined,[4,3,2],4),'..4..0');
assert.equal(E.paintAnnotations('04...0',[2,3],0),'040.40');
assert.equal(E.paintAnnotations('04...0',[1,2,3,4],0),undefined);
assert.throws(()=>E.paintAnnotations('bad',[1],4));
assert.throws(()=>E.paintAnnotations('04.0',[1],9));
for(const side of ['over','under'])for(const skin of ['default','narrow'])for(const hscale of [1,2]){
 const doc={signal:[{name:'clk',wave:'p.....',period:4,[side]:'04.0..'}],config:{skin,hscale}};
 const before=JSON.stringify(doc),unit=(skin==='narrow'?20:40)*hscale*4;
 const svg=renderTraditional(doc).svg;
 assert.equal(JSON.stringify(doc),before);
 const shapes=E.annotationPaths('04.0..',side,unit,0,side==='over'?0:20);
 assert(svg.includes('d="'+shapes[0].line+'"'),'native annotation aligns with scaled clock cycles');
 assert.equal((svg.match(new RegExp('data-handshake="'+side+'"','g'))||[]).length,side==='over'?2:1,'no duplicate stock annotations');
 const modern=renderModern(doc).svg;assert(modern.includes('handshake-annotation'));assert(modern.includes(E.annotationColors[4]));
}
assert.deepEqual(validate({signal:[{wave:'0...',over:'04.0',under:'0300'}]}).errors,[]);
assert(validate({signal:[{wave:'0...',over:[]}]}).errors.length);
assert(validate({signal:[{wave:'0...',under:'09'}]}).errors.length);
console.log('PASS: native annotation grammar/colors, continuous interval painting, partial/full erasing, tail preservation, both renderers, period/skin/hscale alignment and source immutability');
