import { mkdir, writeFile } from 'node:fs/promises';

const OUT = new URL('../../docs/assets/heart-phase6d1c/', import.meta.url);
const PX_PER_WORLD = 400 / 2.32;
const TARGET_PX = 0.15 * PX_PER_WORLD;
const WIDTH_BAND = [0.135 * PX_PER_WORLD, 0.165 * PX_PER_WORLD];
const BG = '#fffdf7';
const WALL = '#493e34';
const ACCENT = '#b75d38';
const NS = 'http://www.w3.org/2000/svg';
const p = (x, y) => ({ x, y });

const profiles = {
  c2: {
    id: 'c2',
    name: 'Candidate 2 · rounder lobes',
    segments: [
      [p(200,112),p(207,72),p(242,47),p(282,56)],
      [p(282,56),p(335,65),p(368,104),p(361,159)],
      [p(361,159),p(352,242),p(270,321),p(200,362)],
      [p(200,362),p(130,321),p(48,242),p(39,159)],
      [p(39,159),p(32,104),p(65,65),p(118,56)],
      [p(118,56),p(158,47),p(193,72),p(200,112)],
    ],
  },
  c3: {
    id: 'c3',
    name: 'Candidate 3 · fuller lower body',
    segments: [
      [p(200,105),p(208,77),p(240,62),p(273,67)],
      [p(273,67),p(322,74),p(358,111),p(352,165)],
      [p(352,165),p(344,229),p(262,294),p(200,347)],
      [p(200,347),p(138,294),p(56,229),p(48,165)],
      [p(48,165),p(42,111),p(78,74),p(127,67)],
      [p(127,67),p(160,62),p(192,77),p(200,105)],
    ],
  },
};

const templates = [
  {
    id: 'g1',
    title: 'G1 · broad under-notch sweep',
    note: 'One gently bowed S spine crosses both body halves; lanes are authored as normal offsets, not inward Heart copies.',
    spines: [{id:'under-notch',segments:[
      [p(40,170),p(95,114),p(145,132),p(200,217)],
      [p(200,217),p(255,302),p(313,227),p(360,170)],
    ],offsets:[-2,-1,0,1,2]}],
    cuts: [0.17,0.34,0.52,0.70,0.86],
  },
  {
    id: 'g2',
    title: 'G2 · diagonal body-to-lobe sweep',
    note: 'A broad diagonal return changes the principal lane direction; its manually authored curve is kept clear of the notch.',
    spines: [{id:'diagonal',segments:[
      [p(49,265),p(119,247),p(197,122),p(351,119)],
    ],offsets:[-5,-4,-3,-2,-1,0,1,2,3,4,5]}],
    cuts: [0.15,0.33,0.51,0.69,0.85],
  },
  {
    id: 'g3',
    title: 'G3 · counter-diagonal return',
    note: 'The alternate curve crosses from the left lobe toward the lower-right body; it tests an opposing flow without repeating the silhouette.',
    spines: [{id:'counter-diagonal',segments:[
      [p(49,132),p(129,146),p(217,272),p(351,264)],
    ],offsets:[-5,-4,-3,-2,-1,0,1,2,3,4,5]}],
    cuts: [0.13,0.29,0.46,0.63,0.80,0.92],
  },
];

function cubic(b, t) {
  const u = 1 - t;
  return p(
    u ** 3 * b[0].x + 3 * u * u * t * b[1].x + 3 * u * t * t * b[2].x + t ** 3 * b[3].x,
    u ** 3 * b[0].y + 3 * u * u * t * b[1].y + 3 * u * t * t * b[2].y + t ** 3 * b[3].y,
  );
}
function samplePath(segments, nPer = 100) {
  const out = [];
  segments.forEach((b, bi) => {
    for (let i = bi ? 1 : 0; i <= nPer; i++) out.push(cubic(b, i / nPer));
  });
  return out;
}
function heartPolygon(profile) {
  const pts = [];
  profile.segments.forEach((b, bi) => {
    for (let i = bi ? 1 : 0; i < 100; i++) pts.push(cubic(b, i / 100));
  });
  return pts;
}
function inside(q, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > q.y) !== (b.y > q.y) && q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}
function dist(a,b) { return Math.hypot(a.x-b.x,a.y-b.y); }
function pointSegmentDistance(q,a,b) {
  const dx=b.x-a.x,dy=b.y-a.y,d2=dx*dx+dy*dy;
  const t=d2?Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/d2)):0;
  return Math.hypot(q.x-a.x-dx*t,q.y-a.y-dy*t);
}
function nearestPolylineDistance(q,points,window=Infinity,index=0) {
  let best=Infinity;
  const lo=Number.isFinite(window)?Math.max(0,index-window):0,hi=Number.isFinite(window)?Math.min(points.length-2,index+window):points.length-2;
  for(let j=lo;j<=hi;j++)best=Math.min(best,pointSegmentDistance(q,points[j],points[j+1]));
  return best;
}
function wallBuckets(polylines,bucketSize=14) {
  const buckets=new Map();let id=0;
  for(const points of polylines)for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],segment={id:id++,a,b};
    const x0=Math.floor(Math.min(a.x,b.x)/bucketSize),x1=Math.floor(Math.max(a.x,b.x)/bucketSize);
    const y0=Math.floor(Math.min(a.y,b.y)/bucketSize),y1=Math.floor(Math.max(a.y,b.y)/bucketSize);
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const key=x+','+y;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(segment);}
  }
  return {buckets,bucketSize};
}
function nearbyWallDistance(q,index) {
  const x=Math.floor(q.x/index.bucketSize),y=Math.floor(q.y/index.bucketSize);let best=Infinity;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)for(const s of index.buckets.get((x+dx)+','+(y+dy))??[])best=Math.min(best,pointSegmentDistance(q,s.a,s.b));
  return best;
}
function screenRoute(item,maze) {
  if(maze.solution.length<2)return {checked:false,reason:'No graph solution'};
  const walls=[[...item.polygon,item.polygon[0]]];
  for(const edge of maze.edges)if(!maze.opened.has(edge.id))walls.push(...clipWallToHeart(edge.points,item.polygon));
  const index=wallBuckets(walls);
  const clearance=0.03248*PX_PER_WORLD+1.65/2+0.5;
  let samples=0,minDistance=Infinity,failedSegments=0;
  for(let i=1;i<maze.solution.length;i++){
    const a=maze.solution[i-1],b=maze.solution[i],n=Math.max(1,Math.ceil(dist(a,b)/2));let segmentFailed=false;
    for(let j=0;j<=n;j++){
      const t=j/n,q=p(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t),d=nearbyWallDistance(q,index);
      samples++;minDistance=Math.min(minDistance,d);if(d<clearance)segmentFailed=true;
    }
    if(segmentFailed)failedSegments++;
  }
  return {checked:true,clearanceThresholdPx:clearance,samples,minWallCenterlineDistancePx:minDistance,failedSegments,routeSegments:maze.solution.length-1,geometricRoutePasses:failedSegments===0};
}
function norm(v) { const d = Math.hypot(v.x,v.y) || 1; return p(v.x/d,v.y/d); }
function pathData(points, close = false) {
  return points.map((q,i) => `${i?'L':'M'}${q.x.toFixed(2)},${q.y.toFixed(2)}`).join('') + (close ? 'Z' : '');
}
function outline(profile) {
  const b0 = profile.segments[0][0];
  return `M${b0.x},${b0.y}` + profile.segments.map(b => `C${b[1].x},${b[1].y} ${b[2].x},${b[2].y} ${b[3].x},${b[3].y}`).join('') + 'Z';
}
function arcLengthTable(points) {
  const sums = [0];
  for (let i=1;i<points.length;i++) sums.push(sums[i-1]+dist(points[i-1],points[i]));
  return { sums, total:sums.at(-1) };
}
function pointAtFraction(points, table, f) {
  const d = f * table.total;
  let lo=0, hi=table.sums.length-1;
  while(lo+1<hi){const m=(lo+hi)>>1;if(table.sums[m]<d)lo=m;else hi=m;}
  const span=table.sums[hi]-table.sums[lo] || 1;
  const t=(d-table.sums[lo])/span;
  return p(points[lo].x+(points[hi].x-points[lo].x)*t, points[lo].y+(points[hi].y-points[lo].y)*t);
}
function offsetPoints(points, amount) {
  return points.map((q,i) => {
    const before=points[Math.max(0,i-1)], after=points[Math.min(points.length-1,i+1)];
    const tangent=norm(p(after.x-before.x,after.y-before.y));
    const normal=p(-tangent.y,tangent.x);
    return p(q.x+normal.x*amount,q.y+normal.y*amount);
  });
}
function contiguousInside(points, polygon) {
  const runs=[]; let run=[];
  for(const q of points){
    if(inside(q,polygon)){run.push(q);}else if(run.length>1){runs.push(run);run=[];}else run=[];
  }
  if(run.length>1)runs.push(run);
  return runs;
}
function build(profile, template) {
  const polygon=heartPolygon(profile);
  const families=template.spines.map(family=>{
    const spine=samplePath(family.segments,150),table=arcLengthTable(spine);
    const rails=family.offsets.map(i=>({index:i,points:offsetPoints(spine,i*TARGET_PX)}));
    const crossSections=template.cuts.map(f=>{
      const center=pointAtFraction(spine,table,f);
      const before=pointAtFraction(spine,table,Math.max(0,f-0.002));
      const after=pointAtFraction(spine,table,Math.min(1,f+0.002));
      const tangent=norm(p(after.x-before.x,after.y-before.y));
      return {fraction:f,center,normal:p(-tangent.y,tangent.x)};
    });
    return {id:family.id,spine,table,rails:rails.map(r=>({...r,runs:contiguousInside(r.points,polygon)})),crossSections,offsets:family.offsets};
  });
  const adjacent=[];
  const widths=[];
  const nearestWidths=[];
  for(const family of families) for(let i=0;i<family.offsets.length-1;i++) {
    const a=family.rails[i].points,b=family.rails[i+1].points;
    for(let k=10;k<family.spine.length-10;k+=5){
      const q=family.spine[k]; if(!inside(q,polygon)) continue;
      widths.push(dist(a[k],b[k])/PX_PER_WORLD);
      const measured=nearestPolylineDistance(a[k],b,18,k)/PX_PER_WORLD;
      if(Number.isFinite(measured))nearestWidths.push(measured);
    }
    adjacent.push({family:family.id,from:family.offsets[i],to:family.offsets[i+1],targetWorld:0.15});
  }
  const widthsSorted=[...widths].sort((a,b)=>a-b);
  return {profile,template,polygon,families,widths,widthsSorted,nearestWidths,nearestWidthsSorted:[...nearestWidths].sort((a,b)=>a-b),adjacent};
}
function rng(seed) {
  let x=(seed+1)>>>0 || 0x9e3779b9;
  return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
}
function cellSample(rails,lane,f0,f1,polygon) {
  const n=rails[0].points.length, at=(r,f)=>r.points[Math.round(f*(n-1))];
  const a=at(rails[lane],f0),b=at(rails[lane+1],f0),c=at(rails[lane+1],f1),d=at(rails[lane],f1);
  const samples=[];
  for(let y=0;y<=6;y++)for(let x=0;x<=6;x++){
    const u=x/6,v=y/6;
    samples.push(p(a.x*(1-u)*(1-v)+b.x*u*(1-v)+c.x*u*v+d.x*(1-u)*v,a.y*(1-u)*(1-v)+b.y*u*(1-v)+c.y*u*v+d.y*(1-u)*v));
  }
  const legal=samples.filter(q=>inside(q,polygon));
  if(legal.length/samples.length<0.38)return null;
  const center=legal.reduce((m,q)=>p(m.x+q.x/legal.length,m.y+q.y/legal.length),p(0,0));
  return {corners:[a,b,c,d],center,insideFraction:legal.length/samples.length};
}
function wallInsideFraction(points,polygon) {
  let total=0,valid=0;
  for(let i=1;i<points.length;i++)for(let s=0;s<8;s++){
    const t=(s+.5)/8,q=p(points[i-1].x+(points[i].x-points[i-1].x)*t,points[i-1].y+(points[i].y-points[i-1].y)*t);
    total++;if(inside(q,polygon))valid++;
  }
  return total?valid/total:0;
}
function clipWallToHeart(points,polygon) {
  const runs=[];let run=[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],n=Math.max(1,Math.ceil(dist(a,b)));
    for(let j=0;j<=n;j++){
      const t=j/n,q=p(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
      if(inside(q,polygon))run.push(q);else if(run.length>1){runs.push(run);run=[];}else run=[];
    }
  }
  if(run.length>1)runs.push(run);
  return runs;
}
function makeMaze(item,seed) {
  const family=item.families[0],rails=family.rails,polygon=item.polygon;
  const fractions=[0.04,0.16,0.28,0.40,0.52,0.64,0.76,0.88,0.96];
  const cells=[],by=new Map();
  for(let lane=0;lane<rails.length-1;lane++) for(let col=0;col<fractions.length-1;col++){
    const shape=cellSample(rails,lane,fractions[col],fractions[col+1],polygon);
    if(!shape) continue;
    const cell={id:`${lane}:${col}`,lane,col,shape,edges:[]}; cells.push(cell);by.set(cell.id,cell);
  }
  const edges=[];
  for(const cell of cells) {
    const side=by.get(`${cell.lane}:${cell.col+1}`);
    if(side) {
      const f=fractions[cell.col+1],i=cell.lane,n=rails[i].points.length,k=Math.round(f*(n-1));
      const a=rails[i].points[k],b=rails[i+1].points[k];
      const points=[a,b];
      if(wallInsideFraction(points,polygon)>.35){const e={id:'x'+edges.length,a:cell,b:side,type:'cross',points,lane:i,fraction:f};cell.edges.push(e);side.edges.push(e);edges.push(e);}
    }
    const above=by.get(`${cell.lane+1}:${cell.col}`);
    if(above) {
      const n=rails[cell.lane+1].points.length,start=Math.round(fractions[cell.col]*(n-1)),end=Math.round(fractions[cell.col+1]*(n-1));
      const pts=rails[cell.lane+1].points.slice(start,end+1);
      if(wallInsideFraction(pts,polygon)>.35){const e={id:'l'+edges.length,a:cell,b:above,type:'lane',points:pts,lane:cell.lane+1,col:cell.col};cell.edges.push(e);above.edges.push(e);edges.push(e);}
    }
  }
  const seen=new Set(),components=[];
  for(const root of cells) if(!seen.has(root.id)){
    const comp=[],q=[root];seen.add(root.id);
    for(let i=0;i<q.length;i++){const c=q[i];comp.push(c);for(const e of c.edges){const n=e.a===c?e.b:e.a;if(!seen.has(n.id)){seen.add(n.id);q.push(n);}}}
    components.push(comp);
  }
  const random=rng(seed+item.template.id.charCodeAt(0)*131+(item.profile.id==='c2'?41:89));
  const tree=new Set(),visited=new Set(),stack=[];
  const root=cells.reduce((a,b)=>a.shape.center.x<b.shape.center.x?a:b,cells[0]);
  if(root){stack.push(root);visited.add(root.id);while(stack.length){const c=stack.at(-1),options=c.edges.filter(e=>!visited.has((e.a===c?e.b:e.a).id));if(!options.length){stack.pop();continue;}const e=options[Math.floor(random()*options.length)],n=e.a===c?e.b:e.a;tree.add(e.id);visited.add(n.id);stack.push(n);}}
  const extras=edges.filter(e=>!tree.has(e.id)&&random()<0.055);const opened=new Set([...tree,...extras.map(e=>e.id)]);
  const start=cells.reduce((a,b)=>b.shape.center.x<a.shape.center.x?b:a,cells[0]);
  const exit=cells.reduce((a,b)=>b.shape.center.x>a.shape.center.x?b:a,cells[0]);
  const parent=new Map([[start.id,null]]),queue=[start];
  for(let i=0;i<queue.length;i++){const c=queue[i];if(c===exit)break;for(const e of c.edges)if(opened.has(e.id)){const n=e.a===c?e.b:e.a;if(!parent.has(n.id)){parent.set(n.id,{cell:c,edge:e});queue.push(n);}}}
  const routeCells=[];if(parent.has(exit.id))for(let c=exit;c;){routeCells.unshift(c);const prev=parent.get(c.id);c=prev?.cell??null;}
  const solution=[];
  if(routeCells.length){solution.push(routeCells[0].shape.center);for(let i=1;i<routeCells.length;i++){const info=parent.get(routeCells[i].id),pts=info.edge.points;solution.push(pts[Math.floor(pts.length/2)],routeCells[i].shape.center);}}
  return {seed,family,cells,edges,components:components.map(c=>c.length),opened,extras,start,exit,routeCells,solution};
}
function mazeSvg(item,maze,{solved=false,templateLabel=true}={}) {
  const {profile,template,polygon}=item;
  let svg=`<svg xmlns="${NS}" width="800" height="820" viewBox="0 0 400 410"><rect width="400" height="410" fill="${BG}"/><path d="${outline(profile)}" fill="none" stroke="${WALL}" stroke-width="2.2" stroke-linejoin="round"/><defs><clipPath id="heart-clip"><path d="${outline(profile)}"/></clipPath></defs><g clip-path="url(#heart-clip)">`;
  svg+='<g fill="none" stroke="'+WALL+'" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">';
  for(const e of maze.edges) if(!maze.opened.has(e.id)) svg+=`<path d="${pathData(e.points)}"/>`;
  svg+='</g>';
  if(solved&&maze.solution.length>1)svg+=`<path d="${pathData(maze.solution)}" fill="none" stroke="${ACCENT}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  if(maze.start&&maze.exit){const s=maze.start.shape.center,e=maze.exit.shape.center;svg+=`<circle cx="${s.x}" cy="${s.y}" r="3" fill="#4e8064"/><circle cx="${e.x}" cy="${e.y}" r="3" fill="#bd5963"/>`}
  if(templateLabel)svg+=`<text x="200" y="386" text-anchor="middle" font-family="Arial" font-size="7" fill="${WALL}">${template.title} · ${profile.name} · seed ${maze.seed}${solved?' · graph route':''}</text><text x="200" y="398" text-anchor="middle" font-family="Arial" font-size="4.6" fill="#806d5b">Curved-wall shared-region prototype · graph solution is not a production-tracer route</text>`;
  svg+='</g></svg>';return svg;
}
function renderCase(item, {labels=true, cuts=true, route=null, widthMarks=false, svgWidth=800, svgHeight=820}={}) {
  const {profile,template,polygon,families}=item;
  let svg=`<svg xmlns="${NS}" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 400 410"><rect width="400" height="410" fill="${BG}"/>`;
  svg+=`<path d="${outline(profile)}" fill="none" stroke="${WALL}" stroke-width="2.2" stroke-linejoin="round"/>`;
  const clip='heart-clip';
  svg+=`<defs><clipPath id="${clip}"><path d="${outline(profile)}"/></clipPath></defs><g clip-path="url(#${clip})">`;
  families.forEach(family=>family.rails.forEach(rail=>{
    for(const run of rail.runs) svg+=`<path d="${pathData(run)}" fill="none" stroke="${WALL}" stroke-width="1.8" stroke-linecap="round"/>`;
  }));
  if(cuts) {
    for(const family of families) for(const section of family.crossSections) {
      for(let i=0;i<family.offsets.length-1;i++) {
        const d1=family.offsets[i]*TARGET_PX,d2=family.offsets[i+1]*TARGET_PX;
        const a=p(section.center.x+section.normal.x*d1,section.center.y+section.normal.y*d1);
        const b=p(section.center.x+section.normal.x*d2,section.center.y+section.normal.y*d2);
        if(inside(a,polygon)&&inside(b,polygon)) svg+=`<path d="M${a.x.toFixed(2)},${a.y.toFixed(2)}L${b.x.toFixed(2)},${b.y.toFixed(2)}" stroke="${WALL}" stroke-width="1.8" stroke-linecap="round"/>`;
      }
    }
  }
  if(widthMarks) {
    const section=item.widths.filter((_,i)=>i%Math.max(1,Math.floor(item.widths.length/24))===0).slice(0,24);
    for(let i=0;i<section.length;i++) {
      const family=families[0],spine=family.spine;
      const index=Math.min(spine.length-2,20+i*Math.floor(spine.length/section.length));
      const q=spine[index];
      if(!inside(q,polygon)) continue;
      const tan=norm(p(spine[index+1].x-spine[Math.max(0,index-1)].x,spine[index+1].y-spine[Math.max(0,index-1)].y));
      const n=p(-tan.y,tan.x);
      svg+=`<line x1="${q.x-n.x*TARGET_PX/2}" y1="${q.y-n.y*TARGET_PX/2}" x2="${q.x+n.x*TARGET_PX/2}" y2="${q.y+n.y*TARGET_PX/2}" stroke="#2f8caf" stroke-width="1.2"/>`;
    }
  }
  if(route?.length) svg+=`<path d="${pathData(route)}" fill="none" stroke="${ACCENT}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  svg+='</g>';
  if(labels) svg+=`<text x="200" y="386" text-anchor="middle" font-family="Arial" font-size="7" fill="#493e34">${template.title} · ${profile.name}</text><text x="200" y="398" text-anchor="middle" font-family="Arial" font-size="4.6" fill="#806d5b">Hand-authored curved template · 0.150 world-unit nominal lane spacing</text>`;
  svg+='</svg>';
  return svg;
}
function gridSvg(cases) {
  const w=1300,h=900,cardW=410,cardH=425,gap=20;
  let s=`<svg xmlns="${NS}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="${BG}"/><text x="24" y="35" font-family="Arial" font-size="24" fill="${WALL}">Design-first curved wall templates · lane structures before carving</text>`;
  cases.forEach((x,i)=>{
    const cx=20+(i%3)*(cardW+gap),cy=55+Math.floor(i/3)*(cardH+gap);
    s+=`<rect x="${cx}" y="${cy}" width="${cardW}" height="${cardH}" rx="12" fill="#fffefa" stroke="#d9cdbb"/>`;
    s+=`<text x="${cx+16}" y="${cy+24}" font-family="Arial" font-size="13" fill="${WALL}">${x.template.title} · ${x.profile.id.toUpperCase()}</text>`;
    s+=`<g transform="translate(${cx+5},${cy+32}) scale(.98,.90)">${renderCase(x,{labels:false,cuts:false,svgWidth:400,svgHeight:410})}</g>`;
    s+=`<text x="${cx+16}" y="${cy+408}" font-family="Arial" font-size="9" fill="#806d5b">${x.template.note}</text>`;
  });
  s+='</svg>'; return s;
}
await mkdir(OUT,{recursive:true});
const results=[];
for(const template of templates) for(const profile of [profiles.c2,profiles.c3]) {
  const built=build(profile,template); results.push(built);
  const id=`${template.id}-${profile.id}`;
  await writeFile(new URL(`${id}-lane-template.svg`,OUT),renderCase(built,{cuts:false}));
  await writeFile(new URL(`${id}-partition-candidate.svg`,OUT),renderCase(built,{cuts:true}));
  await writeFile(new URL(`${id}-width-diagnostic.svg`,OUT),renderCase(built,{cuts:false,widthMarks:true}));
  for(let seed=0;seed<4;seed++){
    const maze=makeMaze(built,seed);
    await writeFile(new URL(`${id}-maze-seed-${seed}.svg`,OUT),mazeSvg(built,maze));
    if(seed===0)await writeFile(new URL(`${id}-maze-solved-seed-${seed}.svg`,OUT),mazeSvg(built,maze,{solved:true}));
    built.prototypeSummary??=[];
    built.prototypeSummary.push({seed,regions:maze.cells.length,sharedAdjacencies:maze.edges.length,connectedComponents:maze.components,openPassages:maze.opened.size,solutionTransitions:maze.routeCells.length?maze.routeCells.length-1:0,geometricRouteScreening:screenRoute(built,maze)});
  }
}
const comparison=gridSvg(results);
await writeFile(new URL('heart-phase6d1c-template-comparison.svg',OUT),comparison);
const stats=results.map(x=>{
    const a=x.widthsSorted;
  const m=x.nearestWidthsSorted;
  const q=(f)=>a[Math.min(a.length-1,Math.floor((a.length-1)*f))];
  const mq=(f)=>m[Math.min(m.length-1,Math.floor((m.length-1)*f))];
  return {template:x.template.id,silhouette:x.profile.id,constructedOffsetSpanWorld:{samples:a.length,min:a[0],median:q(.5),max:a.at(-1),withinTolerancePct:100*a.filter(v=>v>=.135&&v<=.165).length/a.length},independentNearestWallWidthWorld:{samples:m.length,min:m[0],p10:mq(.1),median:mq(.5),mean:m.reduce((s,v)=>s+v,0)/m.length,p90:mq(.9),max:m.at(-1),withinTolerancePct:100*m.filter(v=>v>=.135&&v<=.165).length/m.length},railRuns:x.families.reduce((s,f)=>s+f.rails.reduce((z,r)=>z+r.runs.length,0),0),offsetTracks:x.families.reduce((s,f)=>s+f.rails.length,0),prototypeLayouts:x.prototypeSummary};
});
await writeFile(new URL('heart-phase6d1c-template-widths.json',OUT),JSON.stringify({targetWorld:.15,toleranceWorld:[.135,.165],sourcePxPerWorld:PX_PER_WORLD,results:stats},null,2)+'\n');
console.log(JSON.stringify({templates:templates.map(t=>t.id),layouts:results.length,widths:stats,prototypeGraphs:results.map(x=>({template:x.template.id,silhouette:x.profile.id,layouts:x.prototypeSummary}))},null,2));
