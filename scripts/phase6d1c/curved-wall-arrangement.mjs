import { mkdir, writeFile } from 'node:fs/promises';

const OUT = new URL('../../docs/assets/heart-phase6d1c/', import.meta.url);
const PX_PER_WORLD = 400 / 2.32;
const CSS_PER_WORLD = 22.42 / 0.15;
const TARGET_WORLD = 0.15;
const STEP = TARGET_WORLD * PX_PER_WORLD;
const WALL_WIDTH = 1.65;
const MARKER = 0.03248 * PX_PER_WORLD;
const MIN_OPENING_WORLD = 0.085;
const COLORS = { bg:'#fffdf7', wall:'#493e34', route:'#b75d38', start:'#4e8064', exit:'#bd5963', measure:'#2f8caf' };
const NS='http://www.w3.org/2000/svg';
const p=(x,y)=>({x,y});

const profile={
  id:'candidate2',
  segments:[
    [p(200,112),p(207,72),p(242,47),p(282,56)],
    [p(282,56),p(335,65),p(368,104),p(361,159)],
    [p(361,159),p(352,242),p(270,321),p(200,362)],
    [p(200,362),p(130,321),p(48,242),p(39,159)],
    [p(39,159),p(32,104),p(65,65),p(118,56)],
    [p(118,56),p(158,47),p(193,72),p(200,112)],
  ],
};
const families=[
  {
    id:'a',label:'A · paired lobe arches',offsets:[-2,-1,0,1,2],
    spine:[
      [p(42,184),p(92,100),p(148,138),p(200,174)],
      [p(200,174),p(252,210),p(308,100),p(359,184)],
    ],
  },
  {
    id:'b',label:'B · lower-body return',offsets:[-2,-1,0,1,2],
    spine:[
      [p(42,145),p(69,238),p(153,334),p(200,336)],
      [p(200,336),p(247,338),p(331,238),p(359,145)],
    ],
  },
];

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function pointSegmentDistance(q,a,b){const dx=b.x-a.x,dy=b.y-a.y,d2=dx*dx+dy*dy,t=d2?Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/d2)):0;return Math.hypot(q.x-a.x-dx*t,q.y-a.y-dy*t);}
function cubic(b,t){const u=1-t;return p(u**3*b[0].x+3*u*u*t*b[1].x+3*u*t*t*b[2].x+t**3*b[3].x,u**3*b[0].y+3*u*u*t*b[1].y+3*u*t*t*b[2].y+t**3*b[3].y);}
function samplePath(segments,n=100){const out=[];segments.forEach((b,bi)=>{for(let i=bi?1:0;i<=n;i++)out.push(cubic(b,i/n));});return out;}
function outline(profile){const q=profile.segments[0][0];return `M${q.x},${q.y}`+profile.segments.map(b=>`C${b[1].x},${b[1].y} ${b[2].x},${b[2].y} ${b[3].x},${b[3].y}`).join('')+'Z';}
function polygon(profile){const out=[];profile.segments.forEach((b,bi)=>{for(let i=bi?1:0;i<100;i++)out.push(cubic(b,i/100));});return out;}
function inside(q,poly){let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a.y>q.y)!==(b.y>q.y)&&q.x<(b.x-a.x)*(q.y-a.y)/(b.y-a.y)+a.x)hit=!hit;}return hit;}
function unit(v){const d=Math.hypot(v.x,v.y)||1;return p(v.x/d,v.y/d);}
function offset(points,amount){return points.map((q,i)=>{const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],t=unit(p(b.x-a.x,b.y-a.y)),n=p(-t.y,t.x);return p(q.x+n.x*amount,q.y+n.y*amount);});}
function cross(a,b){return a.x*b.y-a.y*b.x;}
function segmentIntersection(a,b,c,d){const r=p(b.x-a.x,b.y-a.y),s=p(d.x-c.x,d.y-c.y),den=cross(r,s);if(Math.abs(den)<1e-8)return null;const ca=p(c.x-a.x,c.y-a.y),t=cross(ca,s)/den,u=cross(ca,r)/den;if(t< -1e-8||t>1+1e-8||u< -1e-8||u>1+1e-8)return null;return {t:Math.max(0,Math.min(1,t)),u:Math.max(0,Math.min(1,u)),point:p(a.x+t*r.x,a.y+t*r.y)};}
function clipRail(points,poly){const border=[];for(let i=0;i<poly.length;i++)border.push([poly[i],poly[(i+1)%poly.length]]);const runs=[];let run=[];for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],ts=[0,1];for(const [c,d] of border){const hit=segmentIntersection(a,b,c,d);if(hit)ts.push(hit.t);}ts.sort((x,y)=>x-y);for(let j=1;j<ts.length;j++){const lo=ts[j-1],hi=ts[j];if(hi-lo<1e-7)continue;const mid=(lo+hi)/2,m=p(a.x+(b.x-a.x)*mid,a.y+(b.y-a.y)*mid);if(inside(m,poly)){const q0=p(a.x+(b.x-a.x)*lo,a.y+(b.y-a.y)*lo),q1=p(a.x+(b.x-a.x)*hi,a.y+(b.y-a.y)*hi);if(!run.length)run.push(q0);else if(distance(run.at(-1),q0)>.5){if(run.length>1)runs.push(run);run=[q0];}run.push(q1);}else if(run.length>1){runs.push(run);run=[];}else run=[];}}if(run.length>1)runs.push(run);return runs;}
function quant(q){return `${Math.round(q.x*20)},${Math.round(q.y*20)}`;}
function keyUndir(a,b){return a<b?`${a}|${b}`:`${b}|${a}`;}
function sourceRails(poly){return families.flatMap(f=>{const spine=samplePath(f.spine,120);return f.offsets.map((o,i)=>({id:`${f.id}-${i}`,family:f.id,offset:o,points:offset(spine,o*STEP)}));}).map(r=>({...r,runs:clipRail(r.points,poly)}));}
function rawSegments(poly,rails){const list=[];for(let i=0;i<poly.length;i++)list.push({a:poly[i],b:poly[(i+1)%poly.length],source:'boundary',seq:i,pathLength:poly.length});for(const rail of rails)for(const run of rail.runs)for(let i=1;i<run.length;i++)list.push({a:run[i-1],b:run[i],source:rail.id,family:rail.family,seq:i,pathLength:run.length});return list;}
function indexSegments(segments,size=14){const bins=new Map();segments.forEach((s,i)=>{const x0=Math.floor(Math.min(s.a.x,s.b.x)/size),x1=Math.floor(Math.max(s.a.x,s.b.x)/size),y0=Math.floor(Math.min(s.a.y,s.b.y)/size),y1=Math.floor(Math.max(s.a.y,s.b.y)/size);for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const k=x+','+y;if(!bins.has(k))bins.set(k,[]);bins.get(k).push(i);}});return {bins,size};}
function arrangement(segments){
  const split=segments.map(()=>[0,1]),index=indexSegments(segments),seenPairs=new Set(),crossings={interFamily:0,intraFamily:0,railBoundary:0},crossingDetails=[];
  for(const ids of index.bins.values())for(let ii=0;ii<ids.length;ii++)for(let jj=ii+1;jj<ids.length;jj++){
    let i=ids[ii],j=ids[jj];if(i===j)continue;if(i>j)[i,j]=[j,i];const pk=i+':'+j;if(seenPairs.has(pk))continue;seenPairs.add(pk);
    const a=segments[i],b=segments[j];if(a.source===b.source&&Math.abs(a.seq-b.seq)<=1)continue;
    const hit=segmentIntersection(a.a,a.b,b.a,b.b);if(!hit)continue;
    if(hit.t<1e-7&&hit.u<1e-7&&distance(a.a,b.a)<.02)continue;
    split[i].push(hit.t);split[j].push(hit.u);
    if(a.source==='boundary'||b.source==='boundary')crossings.railBoundary++;
    else if(a.family===b.family){crossings.intraFamily++;crossingDetails.push({type:'intra-family',a:a.source,b:b.source,point:hit.point});}
    else {crossings.interFamily++;crossingDetails.push({type:'inter-family',a:a.source,b:b.source,point:hit.point});}
  }
  const vertices=new Map(),edges=new Map(),getVertex=q=>{const k=quant(q);if(!vertices.has(k))vertices.set(k,{id:k,q:p(Math.round(q.x*20)/20,Math.round(q.y*20)/20),neighbors:new Set()});return vertices.get(k);};
  segments.forEach((s,i)=>{const ts=[...new Set(split[i].filter(t=>t>=0&&t<=1).map(t=>Math.round(t*1e8)/1e8))].sort((a,b)=>a-b);for(let k=1;k<ts.length;k++){const t0=ts[k-1],t1=ts[k];if(t1-t0<1e-7)continue;const a=getVertex(p(s.a.x+(s.b.x-s.a.x)*t0,s.a.y+(s.b.y-s.a.y)*t0)),b=getVertex(p(s.a.x+(s.b.x-s.a.x)*t1,s.a.y+(s.b.y-s.a.y)*t1));if(a.id===b.id)continue;const key=keyUndir(a.id,b.id);if(!edges.has(key))edges.set(key,{key,a:a.id,b:b.id,sources:new Set([s.source]),families:new Set(s.family?[s.family]:[])});else{edges.get(key).sources.add(s.source);if(s.family)edges.get(key).families.add(s.family);}vertices.get(a.id).neighbors.add(b.id);vertices.get(b.id).neighbors.add(a.id);}});
  for(const v of vertices.values())v.neighbors=[...v.neighbors].sort((a,b)=>Math.atan2(vertices.get(a).q.y-v.q.y,vertices.get(a).q.x-v.q.x)-Math.atan2(vertices.get(b).q.y-v.q.y,vertices.get(b).q.x-v.q.x));
  const faces=[],faceOf=new Map(),used=new Set();
  for(const e of edges.values())for(const [u,v] of [[e.a,e.b],[e.b,e.a]]){
    const dk=`${u}>${v}`;if(used.has(dk))continue;const start=[u,v],loop=[],directed=[];let [a,b]=start,guard=0;
    while(guard++<10000){const k=`${a}>${b}`;if(used.has(k)&&!(a===start[0]&&b===start[1]))break;used.add(k);directed.push(k);loop.push(a);const out=vertices.get(b).neighbors,rev=out.indexOf(a);if(rev<0||!out.length)break;const c=out[(rev-1+out.length)%out.length];a=b;b=c;if(a===start[0]&&b===start[1])break;}
    if(loop.length<3||!(a===start[0]&&b===start[1]))continue;
    const pts=loop.map(id=>vertices.get(id).q),area=pts.reduce((sum,q,i)=>sum+q.x*pts[(i+1)%pts.length].y-pts[(i+1)%pts.length].x*q.y,0)/2;
    const q0=pts[0],q1=pts[1],t=unit(p(q1.x-q0.x,q1.y-q0.y)),probe=p((q0.x+q1.x)/2-t.y*.5,(q0.y+q1.y)/2+t.x*.5);
    const onlyExteriorBoundary=directed.every(k=>{const [a,b]=k.split('>'),edge=edges.get(keyUndir(a,b));return edge?.sources.size===1&&edge.sources.has('boundary');});
    const face={id:faces.length,vertices:loop,points:pts,area,probe,inside:!onlyExteriorBoundary&&inside(probe,profilePolygon),onlyExteriorBoundary};faces.push(face);for(const k of directed)faceOf.set(k,face.id);
  }
  return {vertices,edges,faces,faceOf,crossings,crossingDetails};
}
let profilePolygon;
function lineLength(points){let s=0;for(let i=1;i<points.length;i++)s+=distance(points[i-1],points[i]);return s;}
function sharedWalls(graph){
  const groups=new Map();
  for(const edge of graph.edges.values()){
    const f1=graph.faceOf.get(`${edge.a}>${edge.b}`),f2=graph.faceOf.get(`${edge.b}>${edge.a}`);if(f1==null||f2==null||f1===f2)continue;
    const a=graph.faces[f1],b=graph.faces[f2];if(!a.inside||!b.inside)continue;
    const common=[...edge.sources].filter(s=>s!=='boundary');if(!common.length)continue;
    for(const source of common){const key=`${Math.min(f1,f2)}:${Math.max(f1,f2)}:${source}`;if(!groups.has(key))groups.set(key,{key,a:Math.min(f1,f2),b:Math.max(f1,f2),source,edges:[]});groups.get(key).edges.push(edge);}
  }
  const walls=[];
  for(const group of groups.values()){
    const remaining=new Set(group.edges.map(e=>e.key));
    while(remaining.size){const seed=group.edges.find(e=>remaining.has(e.key)),component=[],queue=[seed];remaining.delete(seed.key);for(let i=0;i<queue.length;i++){const e=queue[i];component.push(e);for(const v of [e.a,e.b])for(const n of group.edges){if(!remaining.has(n.key))continue;if(n.a===v||n.b===v){remaining.delete(n.key);queue.push(n);}}}
      const adj=new Map();for(const e of component)for(const [a,b] of [[e.a,e.b],[e.b,e.a]]){if(!adj.has(a))adj.set(a,[]);adj.get(a).push(b);}let start=[...adj.keys()].find(v=>adj.get(v).length===1)??adj.keys().next().value,prev=null,cur=start,points=[graph.vertices.get(cur).q],used=new Set();
      while(true){const next=(adj.get(cur)??[]).find(v=>v!==prev&&!used.has(keyUndir(cur,v)));if(!next)break;used.add(keyUndir(cur,next));prev=cur;cur=next;points.push(graph.vertices.get(cur).q);if(cur===start)break;}
      const length=lineLength(points);walls.push({id:`wall-${walls.length}`,a:group.a,b:group.b,source:group.source,points,lengthPx:length,lengthWorld:length/PX_PER_WORLD});
    }
  }
  return walls;
}
function seeded(seed){let x=(seed+1)>>>0||0x9e3779b9;return()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};}
function makeMaze(regions,walls,seed){
  const openable=walls.filter(w=>w.lengthWorld>=MIN_OPENING_WORLD);
  const adjacency=new Map(regions.map(r=>[r.id,[]]));
  for(const w of openable){adjacency.get(w.a)?.push(w);adjacency.get(w.b)?.push(w);}
  const perimeter=regions.filter(r=>r.boundaryPoint),byId=new Map(regions.map(r=>[r.id,r]));
  const start=perimeter.reduce((a,b)=>b.boundaryPoint.x<a.boundaryPoint.x?b:a,perimeter[0]??regions[0]);
  const exit=perimeter.reduce((a,b)=>b.boundaryPoint.x>a.boundaryPoint.x?b:a,perimeter.at(-1)??regions.at(-1));
  const random=seeded(seed+57),tree=new Set(),treeParent=new Map([[start.id,null]]),visited=new Set([start.id]),stack=[start.id];
  while(stack.length){const id=stack.at(-1),opts=adjacency.get(id).filter(w=>!visited.has(w.a===id?w.b:w.a));if(!opts.length){stack.pop();continue;}const w=opts[Math.floor(random()*opts.length)],n=w.a===id?w.b:w.a;tree.add(w.id);treeParent.set(n,id);visited.add(n);stack.push(n);}
  const extras=openable.filter(w=>!tree.has(w.id)&&w.lengthWorld>0.135&&w.a!==exit.id&&w.b!==exit.id&&random()<.045);
  const open=new Set([...tree,...extras.map(w=>w.id)]),graph=new Map(regions.map(r=>[r.id,[]]));
  for(const w of walls)if(open.has(w.id)){graph.get(w.a)?.push(w.b);graph.get(w.b)?.push(w.a);}
  const parent=new Map([[start.id,null]]),queue=[start.id];for(let i=0;i<queue.length;i++)for(const n of graph.get(queue[i]))if(!parent.has(n)){parent.set(n,queue[i]);queue.push(n);}
  const route=[];if(parent.has(exit.id))for(let id=exit.id;id!=null;id=parent.get(id))route.unshift(byId.get(id));
  const solution=[];if(route.length){solution.push(route[0].probe);for(let i=1;i<route.length;i++){const prev=route[i-1].id,next=route[i].id,w=walls.find(w=>open.has(w.id)&&((w.a===prev&&w.b===next)||(w.b===prev&&w.a===next)));if(w)solution.push(w.points[Math.floor(w.points.length/2)],route[i].probe);}}
  const degree=new Map(regions.map(r=>[r.id,0]));for(const id of open) {const w=walls.find(x=>x.id===id);if(w){degree.set(w.a,(degree.get(w.a)??0)+1);degree.set(w.b,(degree.get(w.b)??0)+1);}}
  return {seed,regions,walls,openable,components:[...new Set(parent.keys())].length===regions.length?[regions.map(r=>r.id)]:[],open,start,exit,route,solution,extras,treeParent,graph,mazeConnected:parent.size===regions.length,exitDegree:degree.get(exit.id)};
}
function pathData(points){return points.map((q,i)=>`${i?'L':'M'}${q.x.toFixed(2)},${q.y.toFixed(2)}`).join('');}
function renderMaze(maze,{solved=false,title=true}={}){
  const boundaryStart=maze.start?.boundaryPoint??p(50,160),boundaryExit=maze.exit?.boundaryPoint??p(350,160);
  const poly=profilePolygon;const cum=[0];for(let i=1;i<=poly.length;i++)cum.push(cum[i-1]+distance(poly[(i-1)%poly.length],poly[i%poly.length]));const per=cum.at(-1),dstart=nearestIndex(poly,boundaryStart),dexit=nearestIndex(poly,boundaryExit);
  const gaps=[dstart,dexit].map(i=>{let prev=cum[i],next=cum[i+1];return [prev-9,next+9];});
  let border='';for(let i=0;i<poly.length;i++){const mid=(cum[i]+cum[i+1])/2;if(gaps.some(([a,b])=>isWithinArc(mid,a,b,per)))continue;border+=`${border?'L':'M'}${poly[i].x.toFixed(2)},${poly[i].y.toFixed(2)}L${poly[(i+1)%poly.length].x.toFixed(2)},${poly[(i+1)%poly.length].y.toFixed(2)}`;}
  let svg=`<svg xmlns="${NS}" width="800" height="820" viewBox="0 0 400 410"><rect width="400" height="410" fill="${COLORS.bg}"/><path d="${border}" fill="none" stroke="${COLORS.wall}" stroke-width="2.2" stroke-linecap="round"/>`;
  for(const w of maze.walls)if(!maze.open.has(w.id))svg+=`<path d="${pathData(w.points)}" fill="none" stroke="${COLORS.wall}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>`;
  if(solved&&maze.solution.length>1)svg+=`<path d="${pathData(maze.solution)}" fill="none" stroke="${COLORS.route}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  if(maze.start)svg+=`<circle cx="${boundaryStart.x}" cy="${boundaryStart.y}" r="3" fill="${COLORS.start}"/>`;if(maze.exit)svg+=`<circle cx="${boundaryExit.x}" cy="${boundaryExit.y}" r="3" fill="${COLORS.exit}"/>`;
  if(title)svg+=`<text x="200" y="386" text-anchor="middle" font-family="Arial" font-size="7" fill="${COLORS.wall}">G5 · lobe arches + lower return · seed ${maze.seed}${solved?' · graph-derived route':''}</text><text x="200" y="398" text-anchor="middle" font-family="Arial" font-size="4.6" fill="#806d5b">Shared-face maze prototype · orange line is logical, not tracer-validated</text>`;return svg+'</svg>';
}
function nearestIndex(poly,q){let best=Infinity,index=0;poly.forEach((p,i)=>{const d=distance(p,q);if(d<best){best=d;index=i;}});return index;}
function isWithinArc(x,a,b,per){const norm=v=>(v%per+per)%per;x=norm(x);a=norm(a);b=norm(b);return a<=b?(x>=a&&x<=b):(x>=a||x<=b);}

await mkdir(OUT,{recursive:true});
profilePolygon=polygon(profile);
const rails=sourceRails(profilePolygon),segments=rawSegments(profilePolygon,rails),arr=arrangement(segments),faces=[],originalFaceToRegion=new Map();
for(const f of arr.faces)if(f.inside&&Math.abs(f.area)>12){const id=faces.length;faces.push({...f,originalId:f.id,id});originalFaceToRegion.set(f.id,id);}
const walls=sharedWalls(arr).filter(w=>originalFaceToRegion.has(w.a)&&originalFaceToRegion.has(w.b)).map(w=>({...w,a:originalFaceToRegion.get(w.a),b:originalFaceToRegion.get(w.b)}));
// Select a boundary contact for each region by inspecting its boundary-adjacent faces.
const borderTouches=new Map();for(const edge of arr.edges.values())if(edge.sources.has('boundary')){const a=arr.faceOf.get(`${edge.a}>${edge.b}`),b=arr.faceOf.get(`${edge.b}>${edge.a}`);for(const [insideFace,outsideFace]of[[a,b],[b,a]])if(insideFace!=null&&arr.faces[insideFace]?.inside){const id=originalFaceToRegion.get(insideFace);if(id==null)continue;const q=p((arr.vertices.get(edge.a).q.x+arr.vertices.get(edge.b).q.x)/2,(arr.vertices.get(edge.a).q.y+arr.vertices.get(edge.b).q.y)/2);if(!borderTouches.has(id))borderTouches.set(id,[]);borderTouches.get(id).push(q);}}
faces.forEach((f,i)=>{const pts=borderTouches.get(i)??[];if(pts.length){f.boundaryPoint=pts.reduce((a,b)=>a.x< b.x?a:b,pts[0]);}});
const mazeResults=[];for(let seed=0;seed<10;seed++){const m=makeMaze(faces,walls,seed);mazeResults.push(m);await writeFile(new URL(`g5-c2-maze-seed-${seed}.svg`,OUT),renderMaze(m));if(seed===0)await writeFile(new URL('g5-c2-maze-solved-seed-0.svg',OUT),renderMaze(m,{solved:true}));}
const widthSamples=[];for(const family of families){const lines=rails.filter(r=>r.family===family.id);for(let i=1;i<lines.length;i++){const a=lines[i-1],b=lines[i],n=Math.min(a.points.length,b.points.length);for(let k=8;k<n-8;k+=10){const q=a.points[k];if(!inside(q,profilePolygon))continue;let best=Infinity;for(let j=Math.max(0,k-18);j<Math.min(b.points.length-1,k+18);j++)best=Math.min(best,pointSegmentDistance(q,b.points[j],b.points[j+1]));if(best<STEP*1.8)widthSamples.push({family:family.id,railA:a.id,railB:b.id,world:best/PX_PER_WORLD,x:q.x,y:q.y});}}}
const measured=widthSamples.map(s=>s.world).sort((a,b)=>a-b),percent=f=>measured[Math.min(measured.length-1,Math.floor((measured.length-1)*f))];
const report={template:'G5 · paired lobe arches and lower-body return',silhouette:'Candidate 2',minimumOpenableWallWorld:MIN_OPENING_WORLD,offsetsPerFamily:families.map(f=>({id:f.id,label:f.label,offsets:f.offsets,spineSegments:f.spine.length})),railCount:rails.length,railRuns:rails.reduce((n,r)=>n+r.runs.length,0),arrangement:{rawSegments:segments.length,vertices:arr.vertices.size,edges:arr.edges.size,faces:arr.faces.length,interFamilyCrossings:arr.crossings.interFamily,intraFamilyCrossings:arr.crossings.intraFamily,railBoundaryCrossings:arr.crossings.railBoundary,sameFamilyCrossingDetails:arr.crossingDetails.filter(x=>x.type==='intra-family'),interiorRegions:faces.length,sharedWallChains:walls.length,openableWallChains:mazeResults[0].openable.length,tooNarrowWallChains:walls.length-mazeResults[0].openable.length,graphComponentSizes:mazeResults[0].components.map(c=>c.length),isolatedRegions:mazeResults[0].components.filter(c=>c.length===1).map(c=>{const f=faces[c[0]];return{id:f.id,originalId:f.originalId,areaPx2:Math.abs(f.area),probe:f.probe,adjacencyDegree:walls.filter(w=>w.a===f.id||w.b===f.id).length,vertices:f.vertices.length};})},width:{targetWorld:TARGET_WORLD,samples:measured.length,minWorld:measured[0],p10World:percent(.1),medianWorld:percent(.5),meanWorld:measured.reduce((a,b)=>a+b,0)/measured.length,p90World:percent(.9),maxWorld:measured.at(-1),withinTolerancePct:100*measured.filter(v=>v>=.135&&v<=.165).length/measured.length},openings:{minWallChainPx:Math.min(...walls.map(w=>w.lengthPx)),p10WallChainPx:[...walls].sort((a,b)=>a.lengthPx-b.lengthPx)[Math.floor(walls.length*.1)]?.lengthPx,meanWallChainPx:walls.reduce((a,w)=>a+w.lengthPx,0)/walls.length},layouts:mazeResults.map(m=>({seed:m.seed,regions:m.regions.length,sharedWalls:m.walls.length,openableWalls:m.openable.length,openPassages:m.open.size,components:m.components.map(c=>c.length),mazeConnected:m.mazeConnected,exitDegree:m.exitDegree,startId:m.start?.id,exitId:m.exit?.id,solutionTransitions:m.route.length-1,solutionLengthWorld:lineLength(m.solution)/PX_PER_WORLD}))};
await writeFile(new URL('g5-c2-template-metrics.json',OUT),JSON.stringify(report,null,2)+'\n');
await writeFile(new URL('g5-c2-partition.svg',OUT),renderMaze(mazeResults[0],{title:false}));
console.log(JSON.stringify(report,null,2));
