/* Shared by the standalone page and Node renderers. No DOM/network dependencies. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WDWaveExtensions = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function duty(value) {
    if (value == null) return .5;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) throw Error('duty must be a number from 0 to 1');
    return value;
  }
  function pwl(wave) {
    if (!Array.isArray(wave) || wave.length !== 2 || wave[0] !== 'pw' || !wave[1] || typeof wave[1] !== 'object') throw Error("PWL wave must be ['pw', {d: 'SVG path'}]");
    const raw = wave[1].d;
    const text = Array.isArray(raw) ? raw.join(' ') : raw;
    if (typeof text !== 'string' || text.length > 200000) throw Error('PWL d must be an SVG path (maximum 200000 characters)');
    const tokens = text.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g) || [];
    if (text.replace(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g, '').replace(/[\s,]/g, '')) throw Error('Invalid PWL path');
    const counts = {m:2,l:2,h:1,v:1,q:4,t:2,c:6,s:4,a:7,z:0};
    let i=0, command, x=0, y=0, sx=0, sy=0, maxX=0, previous=null, controlX=0;
    const commands=[];
    while(i<tokens.length){
      if (/^[a-zA-Z]$/.test(tokens[i])) command=tokens[i++];
      if (!command || counts[command.toLowerCase()]===undefined) throw Error('Unsupported PWL path command');
      const c=command.toLowerCase(),relative=c===command,n=counts[c];
      if (!commands.length && c!=='m') throw Error('PWL path must start with M');
      if(c==='z'){commands.push(command);x=sx;y=sy;command=null;previous='z';continue;}
      if(i+n>tokens.length) throw Error('Incomplete PWL path command '+command);
      const values=tokens.slice(i,i+n).map(Number);
      if(values.some(v=>!Number.isFinite(v))) throw Error('Invalid PWL coordinate');
      i+=n; commands.push(command,...values);
      const ox=relative?x:0,oy=relative?y:0;
      if(c==='t'){
        controlX=previous==='q'||previous==='t'?2*x-controlX:x;
        maxX=Math.max(maxX,controlX);
      }
      if(c==='s'&&(previous==='c'||previous==='s'))maxX=Math.max(maxX,2*x-controlX);
      if(c==='q'||c==='c'||c==='s')controlX=ox+values[c==='c'?2:0];
      if(c==='h'){x=ox+values[0];maxX=Math.max(maxX,x);}
      else if(c==='v') y=oy+values[0];
      else {
        if(c==='a'){
          if(values[0]<0||values[1]<0||![0,1].includes(values[3])||![0,1].includes(values[4]))throw Error('Invalid SVG arc radii/flags');
          // Conservative bounds: allow radii corrected by SVG for distant endpoints.
          const nx=ox+values[5],ny=oy+values[6];
          const radius=Math.max(Math.hypot(values[0],values[1]),Math.hypot(nx-x,ny-y));
          maxX=Math.max(maxX,x+2*radius,nx+2*radius);
        }else for(let k=0;k<values.length;k+=2)maxX=Math.max(maxX,ox+values[k]);
        x=ox+values[n-2];y=oy+values[n-1];
      }
      if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(maxX)||maxX>100000)throw Error('PWL coordinates overflow or horizontal span exceeds 100000 cycles');
      previous=c;
      if(c==='m'){sx=x;sy=y;command=relative?'l':'L';}
      if(i<tokens.length && /^[a-zA-Z]$/.test(tokens[i])===false && !command)throw Error('Missing PWL command');
    }
    if(!commands.length)throw Error('Empty PWL path');
    return {d:commands.join(' '),end:Math.max(1,maxX)};
  }
  function clockPath(x,w,kind,value,hi,lo,noLead){
    const r=duty(value),pos=kind==='p'||kind==='P';
    if(r===0||r===1)return `M${x} ${r===1?hi:lo}H${x+w}`;
    const a=pos?hi:lo,b=pos?lo:hi,split=x+w*(pos?r:1-r);
    return `${noLead?'':`M${x} ${lo}V${hi}`}M${x} ${a}H${split}V${b}H${x+w}`;
  }
  function clocks(wave,unit,subunit,shift){
    let x=-shift,sub=false,kind=null,noLead=false,previous=null;const out=[];
    for(const g of wave||''){
      if(g==='<'){sub=true;continue;}if(g==='>'){sub=false;continue;}
      const w=sub?subunit:unit;
      if('pnPN'.includes(g)){kind=g;noLead=!!previous&&['hp','Hp','ln','Ln'].includes(previous+g);}
      else if(g!=='.'&&g!=='|')kind=null;
      if(kind)out.push({x,w,kind,noLead});
      if(g!=='.'&&g!=='|')previous=g;
      x+=w;
    }
    return out;
  }
  const annotationColors = {1:'#000000',2:'#e90000',3:'#3edd00',4:'#0074cd',5:'#ff15db',6:'#af9800',7:'#00864f',8:'#a076ff'};
  function annotationRanges(text){
    if(typeof text!=='string')return [];
    const ranges=[];let start=null,color=null;
    for(let i=0;i<text.length;i++){
      const ch=text[i];if(ch==='.')continue;
      if(start!==null)ranges.push({start,end:i,color,closed:true});
      start=ch==='0'?null:i;color=annotationColors[ch]||annotationColors[1];
    }
    if(start!==null)ranges.push({start,end:text.length,color,closed:false});
    return ranges;
  }
  function annotationPaths(text,side,unit,shift,y){
    return annotationRanges(text).map(r=>{
      const a=r.start*unit-shift,b=r.end*unit-shift;
      const gap=Math.min(12,(b-a)*.3),serif=Math.min(7,(b-a)*.25);
      return {color:r.color,line:`M${a+gap} ${y}H${b}`,
        serif:side==='over'&&r.closed?`M${b-serif} ${y}L${b} ${y+serif}V${y}Z`:null};
    });
  }
  function paintAnnotations(original,indices,color){
    const text=original==null?'':original;
    if(typeof text!=='string'||/[^0-8.]/.test(text))throw Error('Edit annotations using 0, ., or colors 1–8');
    if(!/^[0-8]$/.test(String(color)))throw Error('Invalid annotation color');
    const selected=[...new Set(indices)].filter(t=>Number.isInteger(t)&&t>=0).sort((a,b)=>a-b);
    if(!selected.length)return original;
    const n=Math.max(text.length,selected[selected.length-1]+2),chars=text.padEnd(n,'.').split('');
    const values=[];let value='0';for(let t=0;t<n;t++){if(text[t]&&text[t]!=='.')value=text[t];values.push(value);}
    if(selected.every(t=>values[t]===String(color)))return original;
    for(let i=0;i<selected.length;){
      const a=selected[i];let b=a+1;i++;while(i<selected.length&&selected[i]===b){b++;i++;}
      chars[a]=String(color);for(let t=a+1;t<b;t++)chars[t]='.';
      // Restore the original state after the painted interval, never erase its tail.
      if(!text[b]||text[b]==='.')chars[b]=values[b];
    }
    const result=chars.join('');return annotationRanges(result).length?result:undefined;
  }
  function prepare(source){
    const copy=JSON.parse(JSON.stringify(source));
    function walk(items){for(const e of items||[]){if(Array.isArray(e))walk(e.slice(1));else if(e&&typeof e==='object'){
      duty(e.duty);
      if(Array.isArray(e.wave))e.wave='x'+'.'.repeat(Math.max(0,Math.ceil(pwl(e.wave).end)-1));
    }}}walk(copy.signal);return copy;
  }
  function applyNativeDuty(tree,source,skin){
    const lanes=[];function flatten(items){for(const e of items||[]){if(Array.isArray(e))flatten(e.slice(1));else lanes.push(e||{});}}flatten(source.signal);
    // Native rendering removes the skin's socket metadata from its SVG tree.
    // Read the same socket the engine uses BEFORE layout: narrow has width=10,
    // default width=20. Assuming 20 doubles the narrow-skin clock period.
    const socket=skin?.[3]?.[1]?.[2]?.[1];
    const xs=Number(socket?.width);
    if(!Number.isFinite(xs)||xs<=0)throw Error('Missing native skin geometry for duty/PWL rendering');
    const groups=new Map();
    function visit(node){if(!Array.isArray(node))return;const a=node[1];if(a&&typeof a==='object'&&!Array.isArray(a)){
      if(a.id)groups.set(a.id,node);
    }for(const c of node.slice(a&&typeof a==='object'&&!Array.isArray(a)?2:1))visit(c);}visit(tree);
    const hs=Math.max(1,Math.round(Number(source.config?.hscale)||1));
    const hb=source.config?.hbounds;const start=Array.isArray(hb)?Number(hb[0])||0:0;
    lanes.forEach((lane,i)=>{
      const isPwl=Array.isArray(lane.wave);
      if(typeof lane.over==='string'||typeof lane.under==='string'){
        const row=[...groups].find(([id])=>new RegExp('^wavelane_'+i+'_\\d+$').test(id))?.[1];
        if(row){
          // Replace native over/under geometry, which omits hscale and crop offsets.
          const children=row.slice(2).filter(n=>!(Array.isArray(n)&&n[0]==='g'&&n[1]?.style==='stroke-width:3'));
          const unit=2*xs*(Number(lane.period)||1)*hs,shift=2*xs*((Number(lane.phase)||0)+start);
          const marks=[...groups].find(([id])=>/^gmarks_\d+$/.test(id))?.[1];
          let limit=0;
          const markWidth=n=>{if(!Array.isArray(n))return;if(n[0]==='line')limit=Math.max(limit,Number(n[1]?.x1)||0);for(const c of n)if(Array.isArray(c))markWidth(c);};markWidth(marks);
          const clip='handshake-clip-'+i;
          if(limit>0)children.push(['defs',{},['clipPath',{id:clip},['rect',{x:0,y:-4,width:limit,height:30}]]]);

          for(const side of ['over','under'])for(const shape of annotationPaths(lane[side],side,unit,shift,side==='over'?0:20)){
            const attrs={'data-handshake':side,fill:'none',stroke:shape.color,'stroke-width':3,...(limit>0?{'clip-path':'url(#'+clip+')'}:{})};
            children.push(['path',{...attrs,d:shape.line}]);
            if(shape.serif)children.push(['path',{'data-handshake':side,fill:shape.color,stroke:'none',d:shape.serif,...(limit>0?{'clip-path':'url(#'+clip+')'}:{})}]);
          }
          row.splice(2,row.length-2,...children);
        }
      }
      if(!isPwl&&(lane.duty==null||duty(lane.duty)===.5||typeof lane.wave!=='string'))return;
      const group=[...groups].find(([id])=>new RegExp('^wavelane_draw_'+i+'_\\d+$').test(id))?.[1];if(!group)return;
      const a=group[1],offset=Number(/translate\(([-+.\deE]+)/.exec(a.transform||'')?.[1])||0;
      const period=Number(lane.period)||1;
      const cycles=isPwl?[]:clocks(lane.wave,2*xs*period*hs,xs,2*xs*((Number(lane.phase)||0)+start));
      const uses=group.slice(2).filter(n=>Array.isArray(n)&&n[0]==='use');
      const ux=n=>(Number(/translate\(([-+.\deE]+)/.exec(n[1]?.transform||'')?.[1])||0)+offset;
      const end=uses.length?Math.max(...uses.map(ux))+xs:0;
      if(isPwl){
        const info=pwl(lane.wave),w=2*xs*period*hs;
        const id='pwl-clip-'+i;
        group.splice(2,group.length-2,
          ['defs',{},['clipPath',{id},['rect',{x:-offset,y:-1000,width:end,height:2000}]]],
          ['g',{'clip-path':'url(#'+id+')'},['path',{'data-pwl':'true',d:info.d,transform:`translate(${-offset-(Number(lane.phase)||0)*w-start*2*xs},20) scale(${w},-20)`,fill:'none',stroke:'#000','stroke-width':1,'vector-effect':'non-scaling-stroke'}]]);
        return;
      }
      const kept=group.slice(2).filter(n=>!(Array.isArray(n)&&n[0]==='use'&&cycles.some(c=>ux(n)+xs/2>=c.x&&ux(n)+xs/2<c.x+c.w)));
      for(const c of cycles){
        if(c.x+c.w<=0||c.x>=end)continue;
        // Clip the whole path, including a partially visible pulse after phase/crop.
        const id='duty-clip-'+i;
        if(!kept.some(n=>n[0]==='defs'))kept.push(['defs',{},['clipPath',{id},['rect',{x:-offset,y:-1,width:end,height:22}]]]);
        kept.push(['path',{class:'s1','data-clock-duty':lane.duty,'clip-path':'url(#'+id+')',d:clockPath(c.x-offset,c.w,c.kind,lane.duty,0,20,c.noLead)}]);
        if(lane.duty>0&&lane.duty<1&&!c.noLead&&(c.kind==='P'||c.kind==='N')&&c.x>=0){const x=c.x-offset;kept.push(['path',{class:'s6',d:c.kind==='P'?`M${x-3} 12L${x} 3L${x+3} 12Z`:`M${x-3} 8L${x} 17L${x+3} 8Z`}]);}
      }
      group.splice(2,group.length-2,...kept);
    });return tree;
  }
  return {duty,pwl,clockPath,clocks,prepare,applyNativeDuty,annotationColors,annotationRanges,annotationPaths,paintAnnotations};
});
