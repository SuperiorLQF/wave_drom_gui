/* Shared by the standalone page and Node renderers. No DOM/network dependencies. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WDWaveExtensions = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  // Render-only extension. Keep standard node/edge strings intact so a stock
  // WaveDrom engine can still render the original document unchanged.
  function applyNativeNodeLabels(tree,source){
    const labels=new Map();
    for(const edge of source.edge||[]){
      if(typeof edge!=='string')continue;
      const token=edge.trim().split(/\s+/)[0];
      const id='gmark_'+token[0]+'_'+token.slice(-1);
      if(!labels.has(id))labels.set(id,[]);
      labels.get(id).push(Boolean(edge.substring(token.length).substring(1)));
    }
    function walk(node){
      if(!Array.isArray(node))return;
      if(node[0]==='g'&&/^wavearcs_/.test(node[1]?.id||'')){
        let pendingLabel=false;
        const children=[];
        for(const child of node.slice(2)){
          if(child[0]==='path'&&/^gmark_/.test(child[1]?.id||'')){
            pendingLabel=labels.get(child[1].id)?.shift()||false;
          }else if(child[0]==='g'){
            if(pendingLabel)pendingLabel=false;
            else {
              child[1]['data-node-label']='1';
              if(source.config?.showNodeLabels!==true)continue;
            }
          }
          children.push(child);
        }
        node.splice(2,node.length-2,...children);
      }else node.forEach(walk);
    }
    walk(tree);return tree;
  }
  const straightEdge = spec => ['-','->','<->'].includes(spec);
  function sideCurve(ax,ay,bx,by,index=0){
    const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy);
    const bend=Math.min(56,Math.max(14,len*.3))+Math.max(0,index)*12;
    // Canonical side, independent of edge direction: left for vertical edges,
    // above for horizontal edges. Even aligned endpoints have a visible bow.
    const sign=Math.abs(dy)>Math.abs(dx)?Math.sign(dy)||1:-(Math.sign(dx)||1);
    const nx=len?-dy/len*sign:0,ny=len?dx/len*sign:-1;
    const c1=[ax+dx*.2+nx*bend,ay+dy*.2+ny*bend];
    const c2=[ax+dx*.8+nx*bend,ay+dy*.8+ny*bend];
    if(!len){c1[0]-=bend;c2[0]+=bend;}
    const mid=[(ax+3*c1[0]+3*c2[0]+bx)/8,(ay+3*c1[1]+3*c2[1]+by)/8];
    return {c1,c2,mid,path:`M${ax} ${ay}C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${bx} ${by}`};
  }
  function applyNativeEdgeCurves(tree,source){
    if(source.config?.edgeRouting==='native')return tree;
    const edges=new Map(),seen=new Map();
    for(const edge of source.edge||[]){
      if(typeof edge!=='string')continue;
      const token=edge.trim().split(/\s+/)[0],from=token[0],to=token.slice(-1),id='gmark_'+from+'_'+to;
      if(!edges.has(id))edges.set(id,[]);
      edges.get(id).push({from,to,spec:token.slice(1,-1),label:Boolean(edge.substring(token.length).substring(1))});
    }
    function walk(node){
      if(!Array.isArray(node))return;
      if(node[0]==='g'&&/^wavearcs_/.test(node[1]?.id||'')){
        for(let i=2;i<node.length;i++){
          const child=node[i];if(child[0]!=='path')continue;
          const edge=edges.get(child[1]?.id)?.shift();if(!edge||!straightEdge(edge.spec))continue;
          const points=(child[1].d.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g)||[]).map(Number);
          if(points.length!==4)continue;
          const key=[edge.from,edge.to].sort().join(':'),index=seen.get(key)||0;seen.set(key,index+1);
          const curve=sideCurve(...points,index);child[1].d=curve.path;child[1]['data-edge-routing']='curved';
          if(edge.label&&node[i+1]?.[0]==='g')node[i+1][1].transform=`translate(${curve.mid[0]},${curve.mid[1]})`;
        }
      }else node.forEach(walk);
    }
    walk(tree);return tree;
  }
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
  function shiftAnnotationTail(text,start,count){
    if(!Number.isInteger(start)||start<0||!Number.isInteger(count)||count<0)throw Error('Invalid annotation tail shift');
    if(typeof text!=='string'||!count||start>=text.length)return text;
    // Inserting holds extends a segment crossing the boundary. All explicit
    // starts/stops at or after the boundary move with their waveform events.
    return text.slice(0,start)+(start===0?'0':'.').repeat(count)+text.slice(start);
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
  const gapTokens=new Set(['.','0','1','2','3','|','[',']','(',')',')(','((','))','s']);
  function stagePairs(gaps){
    const tokens=typeof gaps==='string'?gaps.trim().split(/\s+/).filter(Boolean):[],stack=[],pairs=[];
    const close=(type,end)=>{let i=stack.length-1;while(i>=0&&stack[i].type!==type)i--;if(i>=0){const a=stack.splice(i,1)[0];if(end>a.start)pairs.push({...a,end});}};
    tokens.forEach((v,t)=>{
      if(v===')'||v===')(')close('round',t);if(v===']')close('square',t);if(v==='))'){close('round',t);close('round',t);}
      if(v==='('||v===')(')stack.push({start:t,type:'round'});if(v==='[')stack.push({start:t,type:'square'});if(v==='((')stack.push({start:t,type:'round'},{start:t,type:'round'});
    });return pairs.sort((a,b)=>a.start-b.start||a.end-b.end);
  }
  function editStage(source,old,next){
    const tokens=typeof source.gaps==='string'?source.gaps.trim().split(/\s+/).filter(Boolean):[];
    if(tokens.some(v=>!gapTokens.has(v)))throw Error('Unsupported gaps token; preserve it in the code editor');
    const change=(t,type,side,remove)=>{
      while(tokens.length<=t)tokens.push('.');const value=tokens[t];
      const maps=type==='square'?(side==='open'?(remove?{'[':'.'}:{'.':'['}):(remove?{']':'.'}:{'.':']'})):
        side==='open'?(remove?{'(':'.','((':'(',')(':')'}:{'.':'(',')':')(','(':'(('}):
        (remove?{')':'.','))':')',')(':'('}:{'.':')','(':')(',')':'))'});
      if(!Object.hasOwn(maps,value))throw Error('A marker already occupies cycle '+t+'; choose another boundary');tokens[t]=maps[value];
    };
    if(old){change(old.start,old.type,'open',true);change(old.end,old.type,'close',true);}
    if(next){
      if(!Number.isInteger(next.start)||!Number.isInteger(next.end)||next.start<0||next.end<=next.start||next.end>100000||!['round','square'].includes(next.type)||typeof next.text!=='string'||next.text.length>2000)throw Error('Invalid stage range, style or description');
      change(next.start,next.type,'open',false);change(next.end,next.type,'close',false);
    }
    if(source.stageDescriptions!=null&&!Array.isArray(source.stageDescriptions))throw Error('stageDescriptions must be an array; preserve unsupported metadata in the code editor');
    let descriptions=Array.isArray(source.stageDescriptions)?JSON.parse(JSON.stringify(source.stageDescriptions)):[];
    const prior=old?descriptions.find(d=>d?.start===old.start&&d?.end===old.end):null;
    if(old)descriptions=descriptions.filter(d=>!(d?.start===old.start&&d?.end===old.end));
    if(next?.text.trim())descriptions.push({...prior,start:next.start,end:next.end,text:next.text});
    return {gaps:tokens.some(t=>t!=='.')?tokens.join(' '):undefined,stageDescriptions:descriptions.length?descriptions:undefined};
  }
  function shiftStageAt(source,col,remove){
    if(typeof source.gaps!=='string')return source;
    let current=source;
    if(remove)for(const p of stagePairs(source.gaps).filter(p=>p.start===col||p.end===col))current=editStage(current,p,null);
    const tokens=(current.gaps||'').trim().split(/\s+/).filter(Boolean);
    if(col<tokens.length){if(remove)tokens.splice(col,1);else tokens.splice(col,0,'.');}
    const descriptions=Array.isArray(current.stageDescriptions)?current.stageDescriptions.map(d=>{
      if(!d||!Number.isInteger(d.start)||!Number.isInteger(d.end))return d;
      const shift=n=>remove?(n>col?n-1:n):(n>=col?n+1:n);
      return {...d,start:shift(d.start),end:shift(d.end)};
    }):current.stageDescriptions;
    return {gaps:tokens.some(t=>t!=='.')?tokens.join(' '):undefined,stageDescriptions:descriptions?.length?descriptions:undefined};
  }
  function stageLabels(source,unit,shift){
    const pairs=stagePairs(source.gaps),labels=[],tracks=[];
    const entries=(Array.isArray(source.stageDescriptions)?source.stageDescriptions:[]).slice().sort((a,b)=>(a?.start||0)-(b?.start||0)||(a?.end||0)-(b?.end||0));
    for(const entry of entries){
      if(!entry||typeof entry.text!=='string'||!entry.text.trim()||entry.text.length>2000||!pairs.some(p=>p.start===entry.start&&p.end===entry.end))continue;
      const width=Math.max(16,(entry.end-entry.start)*unit-12),capacity=Math.max(2,Math.floor(width/6.5));
      const lines=[];let line='',used=0;
      for(const ch of entry.text){const n=ch.charCodeAt(0)>255?2:1;if(ch==='\n'){lines.push(line);line='';used=0;continue;}if(used+n>capacity&&line){lines.push(line);line='';used=0;}line+=ch;used+=n;}lines.push(line);
      const h=Math.max(30,lines.length*16+12),x=((entry.start+entry.end)/2+.5)*unit-shift;
      let track=tracks.findIndex(t=>t.end<=entry.start);
      if(track<0){track=tracks.length;tracks.push({end:entry.end,h});}else{tracks[track].end=entry.end;tracks[track].h=Math.max(tracks[track].h,h);}
      labels.push({x,y:0,h,lines,start:entry.start,end:entry.end,track});
    }
    let y=0;for(let i=0;i<tracks.length;i++){for(const label of labels)if(label.track===i)label.y=y;y+=tracks[i].h;}
    return {labels,height:y};
  }
  function stageMarks(gaps,unit,shift,height){
    if(typeof gaps!=='string'||height<=0)return [];
    const marks=[];
    gaps.trim().split(/\s+/).filter(Boolean).forEach((token,t)=>{
      if(!gapTokens.has(token)||token==='.')return;
      const paths=[],h=Math.max(1,height-1),square=side=>`M${side*2} 0H${-side*2}V${h}H${side*2}`;
      const round=(side,offset=0)=>`M${offset+side*2} 0Q${offset-side*2} 0 ${offset-side*2} 4V${Math.max(4,h-4)}Q${offset-side*2} ${h} ${offset+side*2} ${h}`;
      if(token==='[')paths.push(square(1));if(token===']')paths.push(square(-1));if(token==='(')paths.push(round(1));if(token===')')paths.push(round(-1));
      if(token===')(')paths.push(round(-1,-3),round(1,3));if(token==='((')paths.push(round(1,-2),round(1,2));if(token==='))')paths.push(round(-1,-2),round(-1,2));
      if(token==='1'||token==='|')paths.push(`M0 0V${h}`);if(token==='2')paths.push(`M-2 0V${h}`,`M2 0V${h}`);if(token==='3')paths.push(`M-3 0V${h}`,`M0 0V${h}`,`M3 0V${h}`);
      if(token==='s'){let d='M-2 0';for(let yy=0;yy<h;yy+=12)d+=`Q4 ${Math.min(h,yy+6)} -2 ${Math.min(h,yy+12)}`;paths.push(d);}
      marks.push({x:(t+.5)*unit-shift,token,paths,width:token.length>1||token==='s'?10:6});
    });return marks;
  }
  function applyNativeStages(tree,source,skin,escapeText=false){
    const textOf=v=>escapeText?String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'):String(v);
    if(typeof source.gaps!=='string')return tree;
    const groups=new Map();const walk=n=>{if(!Array.isArray(n))return;const a=n[1];if(a?.id)groups.set(a.id,n);for(const c of n)if(Array.isArray(c))walk(c);};walk(tree);
    const socket=skin?.[3]?.[1]?.[2]?.[1],xs=Number(socket?.width)||20,hs=Math.max(1,Math.round(Number(source.config?.hscale)||1));
    const unit=2*xs*hs,start=Number(source.config?.hbounds?.[0])||0,shift=start*2*xs;
    const gmarks=groups.get('gmarks_0'),gaps=groups.get('wavegaps_0'),lanes=groups.get('lanes_0');
    if(!gaps||!lanes)return tree;
    let height=0,width=0;const measure=n=>{if(!Array.isArray(n))return;if(n[0]==='line'&&n[1]?.id?.startsWith('gmark_')){height=Math.max(height,+n[1].y2||0);width=Math.max(width,+n[1].x1||0);}for(const c of n)if(Array.isArray(c))measure(c);};measure(gmarks);
    if(!height){const flat=[];const flatten=a=>{for(const e of a||[])Array.isArray(e)?flatten(e.slice(1)):flat.push(e);};flatten(source.signal);height=flat.length*30;}
    const clip='stage-native-clip';const originals=gaps.slice(2).filter(n=>n?.[1]?.id?.startsWith('wavegap_'));
    const marks=[['defs',{},['clipPath',{id:clip},['rect',{x:0,y:-1,width:width||+tree[1].width,height:height+2}]]]];
    for(const m of stageMarks(source.gaps,unit,shift,height))marks.push(['g',{'data-stage-marker':m.token,transform:`translate(${m.x},0)`},['rect',{x:-m.width/2,width:m.width,height,fill:'#fff','fill-opacity':.8}],...m.paths.map(d=>['path',{d,fill:'none',stroke:'#000','stroke-width':1}])]);
    gaps.splice(2,gaps.length-2,['g',{'clip-path':'url(#'+clip+')'},...marks],...originals);
    const rail=stageLabels(source,unit,shift);
    if(rail.height){
      const offset=Number(/translate\(([-+.\deE]+)/.exec(lanes[1].transform||'')?.[1])||0;
      const children=tree.splice(2),defs=children.filter(n=>['defs','style'].includes(n?.[0])),body=children.filter(n=>!['defs','style'].includes(n?.[0]));
      const oldH=+tree[1].height;tree[1].height=oldH+rail.height;tree[1].viewBox=`0 0 ${tree[1].width} ${tree[1].height}`;
      tree.push(...defs,['g',{transform:`translate(0,${rail.height})`},...body]);
      for(const l of rail.labels)tree.push(['g',{'data-stage-description':`${l.start}:${l.end}`},['title',{},textOf(source.stageDescriptions.find(d=>d?.start===l.start&&d?.end===l.end).text)],...l.lines.map((line,i)=>['text',{x:offset+l.x,y:l.y+17+i*16,style:'font-size:12px;font-family:sans-serif','text-anchor':'middle',fill:'#334155'},textOf(line)])]);
    }
    return tree;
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
  return {straightEdge,sideCurve,applyNativeEdgeCurves,applyNativeNodeLabels,stagePairs,editStage,shiftStageAt,stageLabels,stageMarks,applyNativeStages,duty,pwl,clockPath,clocks,prepare,applyNativeDuty,annotationColors,annotationRanges,annotationPaths,paintAnnotations,shiftAnnotationTail};
});
