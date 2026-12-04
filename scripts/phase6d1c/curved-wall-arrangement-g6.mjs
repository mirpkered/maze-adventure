import { mkdir, writeFile } from 'node:fs/promises';

const OUT = new URL('../../docs/assets/heart-phase6d1c/g6/', import.meta.url);
const PX_PER_WORLD = 400 / 2.32;
const CSS_PER_WORLD = 22.42 / 0.15;
const TARGET_WORLD = 0.15;
const STEP = TARGET_WORLD * PX_PER_WORLD;
const WALL_WIDTH = 2.15;
const OUTER_WALL_WIDTH = 2.8;
const MARKER_RADIUS_WORLD = 0.02815;
const INK_RADIUS_WORLD = 0.0131;
const MARKER = Math.max(MARKER_RADIUS_WORLD, INK_RADIUS_WORLD) * PX_PER_WORLD;
const MIN_OPENING_WORLD = 0.085;
const MIN_REGION_AREA_PX2 = 80;
const PORTAL_HALF_WIDTH_PX = 15;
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
    id:'a',label:'A · rising under-notch sweep',offsets:[-4,-3,-2,-1,0,1,2,3,4],
    spine:[
      [p(42,261),p(98,247),p(145,191),p(194,157)],
      [p(194,157),p(246,119),p(305,105),p(359,137)],
    ],
  },
  {
    id:'b',label:'B · descending lobe-to-body sweep',offsets:[-4,-3,-2,-1,0,1,2,3,4],
    spine:[
      [p(42,128),p(105,110),p(157,174),p(204,205)],
      [p(204,205),p(251,236),p(310,265),p(359,250)],
    ],
  },
  {
    id:'c',label:'C · lower-body return sweep',offsets:[-2,-1,0,1,2],
    spine:[
      [p(42,228),p(82,246),p(116,302),p(164,321)],
      [p(164,321),p(206,338),p(252,329),p(286,303)],
      [p(286,303),p(321,277),p(342,246),p(359,226)],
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
  const excludedTinyRegions=regions.filter(r=>Math.abs(r.area)<MIN_REGION_AREA_PX2).map(r=>r.id);
  const activeIds=new Set(regions.filter(r=>Math.abs(r.area)>=MIN_REGION_AREA_PX2).map(r=>r.id));
  regions=regions.filter(r=>activeIds.has(r.id));walls=walls.filter(w=>activeIds.has(w.a)&&activeIds.has(w.b));
  const openable=walls.filter(w=>w.lengthWorld>=MIN_OPENING_WORLD);
  const adjacency=new Map(regions.map(r=>[r.id,[]]));
  for(const w of openable){adjacency.get(w.a)?.push(w);adjacency.get(w.b)?.push(w);}
  const perimeter=regions.filter(r=>r.boundaryPoint),byId=new Map(regions.map(r=>[r.id,r]));
  const start=perimeter.reduce((a,b)=>b.boundaryPoint.x<a.boundaryPoint.x?b:a,perimeter[0]??regions[0]);
  const allExceptExitConnected=exitCandidate=>{const seen=new Set([start.id]),queue=[start.id];for(let i=0;i<queue.length;i++)for(const w of adjacency.get(queue[i])){const n=w.a===queue[i]?w.b:w.a;if(n!==exitCandidate.id&&!seen.has(n)){seen.add(n);queue.push(n);}}return seen.size===regions.length-1;};
  const exitCandidates=perimeter.filter(r=>r.id!==start.id).sort((a,b)=>b.boundaryPoint.x-a.boundaryPoint.x);
  const exit=exitCandidates.find(allExceptExitConnected)??exitCandidates[0]??perimeter.at(-1)??regions.at(-1);
  const random=seeded(seed+57),tree=new Set(),treeParent=new Map([[start.id,null]]),visited=new Set([start.id]),stack=[start.id];
  while(stack.length){const id=stack.at(-1),opts=adjacency.get(id).filter(w=>{const n=w.a===id?w.b:w.a;return n!==exit.id&&!visited.has(n);});if(!opts.length){stack.pop();continue;}const w=opts[Math.floor(random()*opts.length)],n=w.a===id?w.b:w.a;tree.add(w.id);treeParent.set(n,id);visited.add(n);stack.push(n);}
  const exitLinks=adjacency.get(exit.id).filter(w=>visited.has(w.a===exit.id?w.b:w.a));
  if(exitLinks.length){const link=exitLinks[Math.floor(random()*exitLinks.length)],parentId=link.a===exit.id?link.b:link.a;tree.add(link.id);treeParent.set(exit.id,parentId);visited.add(exit.id);}
  const extras=openable.filter(w=>!tree.has(w.id)&&w.lengthWorld>0.135&&w.a!==exit.id&&w.b!==exit.id&&random()<.045);
  const open=new Set([...tree,...extras.map(w=>w.id)]),graph=new Map(regions.map(r=>[r.id,[]]));
  for(const w of walls)if(open.has(w.id)){graph.get(w.a)?.push(w.b);graph.get(w.b)?.push(w.a);}
  const parent=new Map([[start.id,null]]),queue=[start.id];for(let i=0;i<queue.length;i++)for(const n of graph.get(queue[i]))if(!parent.has(n)){parent.set(n,queue[i]);queue.push(n);}
  const route=[];if(parent.has(exit.id))for(let id=exit.id;id!=null;id=parent.get(id))route.unshift(byId.get(id));
  const solution=[];if(route.length){solution.push(route[0].probe);for(let i=1;i<route.length;i++){const prev=route[i-1].id,next=route[i].id,w=walls.find(w=>open.has(w.id)&&((w.a===prev&&w.b===next)||(w.b===prev&&w.a===next)));if(w)solution.push(w.points[Math.floor(w.points.length/2)],route[i].probe);}}
  const degree=new Map(regions.map(r=>[r.id,0]));for(const id of open) {const w=walls.find(x=>x.id===id);if(w){degree.set(w.a,(degree.get(w.a)??0)+1);degree.set(w.b,(degree.get(w.b)??0)+1);}}
  return {seed,regions,walls,openable,excludedTinyRegions,components:[...new Set(parent.keys())].length===regions.length?[regions.map(r=>r.id)]:[],unreachableRegionIds:regions.filter(r=>!parent.has(r.id)).map(r=>r.id),open,start,exit,route,solution,extras,treeParent,graph,mazeConnected:parent.size===regions.length,exitDegree:degree.get(exit.id)};
}
function pathData(points){return points.map((q,i)=>`${i?'L':'M'}${q.x.toFixed(2)},${q.y.toFixed(2)}`).join('');}
function rasterClearanceRoute(maze,gridStep=1){
  const width=400,height=410,nx=Math.floor(width/gridStep)+1,ny=Math.floor(height/gridStep)+1,count=nx*ny;
  const marginPx=.3,gridSlackPx=Math.SQRT1_2*gridStep,binSize=12,segments=[],bins=new Map(),key=(x,y)=>`${x},${y}`;
  const add=(a,b,halfWidth)=>{const s={a,b,halfWidth};segments.push(s);const pad=MARKER+marginPx+gridSlackPx+halfWidth,minX=Math.floor((Math.min(a.x,b.x)-pad)/binSize),maxX=Math.floor((Math.max(a.x,b.x)+pad)/binSize),minY=Math.floor((Math.min(a.y,b.y)-pad)/binSize),maxY=Math.floor((Math.max(a.y,b.y)+pad)/binSize);for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){const k=key(x,y);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(s);}};
  for(const w of maze.walls)if(!maze.open.has(w.id))for(let i=1;i<w.points.length;i++)add(w.points[i-1],w.points[i],WALL_WIDTH/2);
  const poly=profilePolygon,cum=[0];for(let i=1;i<=poly.length;i++)cum.push(cum[i-1]+distance(poly[(i-1)%poly.length],poly[i%poly.length]));const per=cum.at(-1),gaps=[maze.start?.boundaryPoint,maze.exit?.boundaryPoint].filter(Boolean).map(q=>{const i=nearestIndex(poly,q);return [cum[i]-PORTAL_HALF_WIDTH_PX,cum[i+1]+PORTAL_HALF_WIDTH_PX];});
  for(let i=0;i<poly.length;i++){const mid=(cum[i]+cum[i+1])/2;if(!gaps.some(([a,b])=>isWithinArc(mid,a,b,per)))add(poly[i],poly[(i+1)%poly.length],OUTER_WALL_WIDTH/2);}
  const free=new Uint8Array(count),freePoints=[];
  const centerClearancePx=MARKER+WALL_WIDTH/2+marginPx+gridSlackPx;
  const pointClear=q=>{if(!inside(q,poly))return false;for(const s of bins.get(key(Math.floor(q.x/binSize),Math.floor(q.y/binSize)))??[])if(pointSegmentDistance(q,s.a,s.b)<MARKER+s.halfWidth+marginPx+gridSlackPx)return false;return true;};
  for(let iy=0;iy<ny;iy++)for(let ix=0;ix<nx;ix++){const q=p(ix*gridStep,iy*gridStep);if(!pointClear(q))continue;const id=iy*nx+ix;free[id]=1;if((ix+2*iy)%4===0)freePoints.push(q);}
  const snap=q=>{let best=-1,bd=Infinity;for(let dy=-18;dy<=18;dy++)for(let dx=-18;dx<=18;dx++){const ix=Math.round(q.x/gridStep)+dx,iy=Math.round(q.y/gridStep)+dy;if(ix<0||iy<0||ix>=nx||iy>=ny)continue;const id=iy*nx+ix;if(!free[id])continue;const d=Math.hypot(ix*gridStep-q.x,iy*gridStep-q.y);if(d<bd){bd=d;best=id;}}return{index:best,distancePx:bd};};
  const inward=region=>{const v=unit(p(region.probe.x-region.boundaryPoint.x,region.probe.y-region.boundaryPoint.y));return p(region.boundaryPoint.x+v.x*10,region.boundaryPoint.y+v.y*10);};
  if(!maze.start?.boundaryPoint||!maze.exit?.boundaryPoint)return{passed:false,reason:'missing-perimeter-endpoint',gridStep,clearanceRadiusPx:centerClearancePx};
  const source=snap(inward(maze.start)),target=snap(inward(maze.exit));if(source.index<0||target.index<0)return{passed:false,reason:'no-legal-grid-snap',gridStep,clearanceRadiusPx:centerClearancePx,sourceSnapPx:source.distancePx,targetSnapPx:target.distancePx};
  const previous=new Int32Array(count);previous.fill(-2);previous[source.index]=-1;const queue=new Int32Array(count);let head=0,tail=0;queue[tail++]=source.index;
  while(head<tail&&previous[target.index]===-2){const id=queue[head++],ix=id%nx,iy=Math.floor(id/nx);for(const [x,y]of[[ix-1,iy],[ix+1,iy],[ix,iy-1],[ix,iy+1]]){if(x<0||y<0||x>=nx||y>=ny)continue;const n=y*nx+x;if(free[n]&&previous[n]===-2){previous[n]=id;queue[tail++]=n;}}}
  if(previous[target.index]===-2)return{passed:false,reason:'no-raster-clearance-path',gridStep,clearanceRadiusPx:centerClearancePx,freeSamples:free.reduce((a,b)=>a+b,0),freePoints,sourceSnapPx:source.distancePx,targetSnapPx:target.distancePx};
  const indices=[];for(let id=target.index;id!==-1;id=previous[id])indices.push(id);indices.reverse();const rawPoints=indices.map(id=>p((id%nx)*gridStep,Math.floor(id/nx)*gridStep));
  const visible=(a,b)=>{const steps=Math.ceil(distance(a,b)/.5);for(let i=0;i<=steps;i++){const t=steps?i/steps:0;if(!pointClear(p(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t)))return false;}return true;};
  const points=[rawPoints[0]];let at=0;while(at<rawPoints.length-1){let next=Math.min(rawPoints.length-1,at+120);for(;next>at+1;next--)if(visible(rawPoints[at],rawPoints[next]))break;points.push(rawPoints[next]);at=next;}
  return{passed:true,gridStep,clearanceRadiusPx:centerClearancePx,freeSamples:free.reduce((a,b)=>a+b,0),freePoints,sourceSnapPx:source.distancePx,targetSnapPx:target.distancePx,pathCells:rawPoints.length,pathLengthPx:lineLength(points),pathLengthWorld:lineLength(points)/PX_PER_WORLD,points};
}
function repairForRasterConnectivity(maze,maxRepairs=20){
  maze.physicalRoute=rasterClearanceRoute(maze);maze.clearanceRepairs=[];if(maze.physicalRoute.passed)return maze;
  const random=seeded(0x6d1c0000+maze.seed),candidates=maze.openable.filter(w=>!maze.open.has(w.id)&&w.a!==maze.exit.id&&w.b!==maze.exit.id);for(let i=candidates.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
  for(const w of candidates.slice(0,maxRepairs)){maze.open.add(w.id);maze.clearanceRepairs.push(w.id);maze.physicalRoute=rasterClearanceRoute(maze);if(maze.physicalRoute.passed)break;}
  return maze;
}
function renderMaze(maze,{solved=false,clearanceOnly=false,title=true,partition=false}={}){
  const boundaryStart=maze.start?.boundaryPoint??p(50,160),boundaryExit=maze.exit?.boundaryPoint??p(350,160);
  const poly=profilePolygon;const cum=[0];for(let i=1;i<=poly.length;i++)cum.push(cum[i-1]+distance(poly[(i-1)%poly.length],poly[i%poly.length]));const per=cum.at(-1),dstart=nearestIndex(poly,boundaryStart),dexit=nearestIndex(poly,boundaryExit);
  const gaps=[dstart,dexit].map(i=>{let prev=cum[i],next=cum[i+1];return [prev-PORTAL_HALF_WIDTH_PX,next+PORTAL_HALF_WIDTH_PX];});
  let border='';for(let i=0;i<poly.length;i++){const mid=(cum[i]+cum[i+1])/2;if(gaps.some(([a,b])=>isWithinArc(mid,a,b,per)))continue;border+=`${border?'L':'M'}${poly[i].x.toFixed(2)},${poly[i].y.toFixed(2)}L${poly[(i+1)%poly.length].x.toFixed(2)},${poly[(i+1)%poly.length].y.toFixed(2)}`;}
  let svg=`<svg xmlns="${NS}" width="800" height="820" viewBox="0 0 400 410"><rect width="400" height="410" fill="${COLORS.bg}"/><path d="${border}" fill="none" stroke="${COLORS.wall}" stroke-width="${OUTER_WALL_WIDTH}" stroke-linecap="round"/>`;
  for(const w of maze.walls)if(partition||!maze.open.has(w.id))svg+=`<path d="${pathData(w.points)}" fill="none" stroke="${COLORS.wall}" stroke-width="${WALL_WIDTH}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if(solved&&!clearanceOnly&&maze.solution.length>1)svg+=`<path d="${pathData(maze.solution)}" fill="none" stroke="${COLORS.route}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  if((solved||clearanceOnly)&&maze.physicalRoute?.passed)svg+=`<path d="${pathData(maze.physicalRoute.points)}" fill="none" stroke="${COLORS.measure}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>`;
  if(maze.start){svg+=`<circle cx="${boundaryStart.x}" cy="${boundaryStart.y}" r="3" fill="${COLORS.start}"/><text x="${boundaryStart.x+(boundaryStart.x<200?6:-20)}" y="${boundaryStart.y-5}" font-family="Arial" font-size="5.5" fill="${COLORS.start}">START</text>`;}if(maze.exit){svg+=`<circle cx="${boundaryExit.x}" cy="${boundaryExit.y}" r="3" fill="${COLORS.exit}"/><text x="${boundaryExit.x+(boundaryExit.x<200?6:-5)}" y="${boundaryExit.y-5}" font-family="Arial" font-size="8" fill="${COLORS.exit}">✿</text>`;}
  const caption=clearanceOnly?'Blue line: independent raster clearance path; not production-tracer validated':solved?'Orange line: graph-region route only; not a continuous pencil path':'Shared curved-wall maze prototype; static research, not production gameplay';
  if(title)svg+=`<text x="200" y="386" text-anchor="middle" font-family="Arial" font-size="7" fill="${COLORS.wall}">G6 · crossed curved-wall families · seed ${maze.seed}${solved&&!clearanceOnly?' · graph route':''}${clearanceOnly?' · raster-clearance route':''}</text><text x="200" y="398" text-anchor="middle" font-family="Arial" font-size="4.6" fill="#806d5b">${caption}</text>`;return svg+'</svg>';
}
function renderLaneTemplate(rails){let svg=`<svg xmlns="${NS}" width="800" height="820" viewBox="0 0 400 410"><rect width="400" height="410" fill="${COLORS.bg}"/><path d="${outline(profile)}" fill="none" stroke="${COLORS.wall}" stroke-width="2.8"/>`;for(const r of rails)for(const run of r.runs)svg+=`<path d="${pathData(run)}" fill="none" stroke="${r.family==='a'?'#627f96':r.family==='b'?'#bc8062':'#668b71'}" stroke-width="1.05" stroke-linecap="round"/>`;return svg+`<text x="200" y="386" text-anchor="middle" font-family="Arial" font-size="7" fill="${COLORS.wall}">G6 primary wall families · Candidate 2 outline</text><text x="200" y="398" text-anchor="middle" font-family="Arial" font-size="4.6" fill="#806d5b">Blue-gray: sweep A · terracotta: sweep B · green: lower return C · 0.15 world-unit offsets</text></svg>`;}
function renderWidthDiagnostic(samples){const targets=[{label:'Upper-left lobe',x:115,y:130},{label:'Upper-right lobe',x:285,y:130},{label:'Middle body',x:205,y:205},{label:'Lower-left body',x:145,y:275},{label:'Lower-right body',x:270,y:270}];const selected=targets.map(t=>({...t,sample:samples.reduce((a,b)=>!a||distance(p(b.x,b.y),p(t.x,t.y))<distance(p(a.x,a.y),p(t.x,t.y))?b:a,null)})).filter(x=>x.sample);let svg=`<svg xmlns="${NS}" width="800" height="820" viewBox="0 0 400 410"><rect width="400" height="410" fill="${COLORS.bg}"/><path d="${outline(profile)}" fill="none" stroke="${COLORS.wall}" stroke-width="2.8"/>`;for(const r of rails)for(const run of r.runs)svg+=`<path d="${pathData(run)}" fill="none" stroke="#cfc5b8" stroke-width=".75"/>`;for(const x of selected){const s=x.sample;svg+=`<path d="M${s.x.toFixed(2)},${s.y.toFixed(2)}L${s.opposite.x.toFixed(2)},${s.opposite.y.toFixed(2)}" stroke="${COLORS.measure}" stroke-width="1.2"/><circle cx="${s.x.toFixed(2)}" cy="${s.y.toFixed(2)}" r="1.8" fill="${COLORS.measure}"/><text x="${(s.x+4).toFixed(1)}" y="${(s.y-3).toFixed(1)}" font-family="Arial" font-size="5.2" fill="#176882">${x.label}: ${s.world.toFixed(3)} world</text>`;}return svg+`<text x="200" y="386" text-anchor="middle" font-family="Arial" font-size="7" fill="${COLORS.wall}">G6 perpendicular width samples</text><text x="200" y="398" text-anchor="middle" font-family="Arial" font-size="4.6" fill="#806d5b">Cross-sections are measured between neighboring same-family rendered polylines, away from cross-family junctions</text></svg>`;}
function renderClearanceDiagnostic(maze){const dots=maze.physicalRoute.freePoints.map(q=>`M${q.x.toFixed(1)},${q.y.toFixed(1)}h.35`).join(''),base=renderMaze(maze,{title:false});let svg=base.replace(/<rect[^>]*\/>/,`$&<path d="${dots}" fill="none" stroke="#83c1c7" stroke-width=".85" opacity=".75"/>`).replace('</svg>','');svg+=`<path d="${pathData(maze.physicalRoute.points)}" fill="none" stroke="${COLORS.measure}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><text x="200" y="386" text-anchor="middle" font-family="Arial" font-size="7" fill="${COLORS.wall}">G6 legal pencil-center raster · seed ${maze.seed}</text><text x="200" y="398" text-anchor="middle" font-family="Arial" font-size="4.6" fill="#806d5b">Blue-green dots pass a finite-radius wall-distance screen · static research, not production collision</text>`;return svg+'</svg>';}
function polygonCentroid(points){let twiceArea=0,cx=0,cy=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],cross=a.x*b.y-b.x*a.y;twiceArea+=cross;cx+=(a.x+b.x)*cross;cy+=(a.y+b.y)*cross;}if(Math.abs(twiceArea)<1e-6)return points[0]??p(200,200);return p(cx/(3*twiceArea),cy/(3*twiceArea));}
function densityZone(q){if(q.y<155)return q.x<200?'upper-left lobe':'upper-right lobe';if(q.y<210)return'upper-middle';if(q.y<265)return'central body';if(q.y<320)return'lower body';return'lower taper';}
function renderDensityDiagnostic(maze,zones){const base=renderMaze(maze,{title:false,partition:true});let svg=base.replace('</svg>','');const colors={'upper-left lobe':'#497d9c','upper-right lobe':'#b76c4c','upper-middle':'#687c46','central body':'#8c63a0','lower body':'#2e8b88','lower taper':'#a77d2f'};for(const r of maze.regions){const q=polygonCentroid(r.points);svg+=`<circle cx="${q.x.toFixed(2)}" cy="${q.y.toFixed(2)}" r="2.1" fill="${colors[densityZone(q)]}" stroke="#fffdf7" stroke-width=".55"/>`;}const labels=Object.entries(zones).map(([name,count],i)=>`<text x="${12+(i%3)*130}" y="${378+Math.floor(i/3)*11}" font-family="Arial" font-size="4.5" fill="${colors[name]}">${name}: ${count} region centroids</text>`).join('');return svg+labels+'</svg>';}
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
const mazeResults=[];for(let seed=0;seed<10;seed++){const m=makeMaze(faces,walls,seed);mazeResults.push(m);await writeFile(new URL(`g6-c2-maze-seed-${seed}.svg`,OUT),renderMaze(m));}
for(const m of mazeResults)repairForRasterConnectivity(m);
await writeFile(new URL('g6-c2-maze-solved-seed-0.svg',OUT),renderMaze(mazeResults[0],{solved:true,clearanceOnly:true}));
await writeFile(new URL('g6-c2-graph-route-seed-0.svg',OUT),renderMaze(mazeResults[0],{solved:true}));
await writeFile(new URL('g6-c2-clearance-route-seed-0.svg',OUT),renderMaze(mazeResults[0],{clearanceOnly:true}));
await writeFile(new URL('g6-c2-maze-solved-seed-1.svg',OUT),renderMaze(mazeResults[1],{solved:true,clearanceOnly:true}));
await writeFile(new URL('g6-c2-graph-route-seed-1.svg',OUT),renderMaze(mazeResults[1],{solved:true}));
const widthSamples=[];for(const family of families){const lines=rails.filter(r=>r.family===family.id);for(let i=1;i<lines.length;i++){const a=lines[i-1],b=lines[i],n=Math.min(a.points.length,b.points.length);for(let k=10;k<n-10;k+=10){const q=a.points[k];if(!inside(q,profilePolygon))continue;const tangent=unit(p(a.points[k+1].x-a.points[k-1].x,a.points[k+1].y-a.points[k-1].y)),normal=p(-tangent.y,tangent.x),r0=p(q.x-normal.x*STEP*1.8,q.y-normal.y*STEP*1.8),r1=p(q.x+normal.x*STEP*1.8,q.y+normal.y*STEP*1.8);let best=null;for(let j=Math.max(0,k-24);j<Math.min(b.points.length-1,k+24);j++){const hit=segmentIntersection(r0,r1,b.points[j],b.points[j+1]);if(hit){const d=distance(q,hit.point);if(!best||d<best.d)best={d,point:hit.point};}}if(best&&best.d<STEP*1.8){let nearOther=false;for(const rail of rails)if(rail.family!==family.id)for(let j=1;j<rail.points.length;j++)if(pointSegmentDistance(q,rail.points[j-1],rail.points[j])<STEP*.35){nearOther=true;break;}if(!nearOther)widthSamples.push({family:family.id,railA:a.id,railB:b.id,world:best.d/PX_PER_WORLD,x:q.x,y:q.y,opposite:best.point});}}}}
const measured=widthSamples.map(s=>s.world).sort((a,b)=>a-b),percent=f=>measured[Math.min(measured.length-1,Math.floor((measured.length-1)*f))];
const regionCentroidDistribution={'upper-left lobe':0,'upper-right lobe':0,'upper-middle':0,'central body':0,'lower body':0,'lower taper':0};for(const r of mazeResults[0].regions)regionCentroidDistribution[densityZone(polygonCentroid(r.points))]++;
const isolatedRegionDetails=mazeResults[0].unreachableRegionIds.map(id=>({id,areaPx2:Math.abs(faces[id]?.area??0),probe:faces[id]?.probe,adjacentWalls:walls.filter(w=>w.a===id||w.b===id).map(w=>({id:w.id,neighbor:w.a===id?w.b:w.a,lengthWorld:w.lengthWorld}))}));
const report={template:'G6 · crossed authored curved-wall families with lower return',silhouette:'Candidate 2',minimumOpenableWallWorld:MIN_OPENING_WORLD,minimumPlayableRegionAreaPx2:MIN_REGION_AREA_PX2,portals:{halfWidthPx:PORTAL_HALF_WIDTH_PX,nominalOpeningPx:2*PORTAL_HALF_WIDTH_PX,estimatedLegalCenterOpeningPx:2*PORTAL_HALF_WIDTH_PX-2*(MARKER+OUTER_WALL_WIDTH/2+.3),estimatedLegalCenterOpeningCssAt390:(2*PORTAL_HALF_WIDTH_PX-2*(MARKER+OUTER_WALL_WIDTH/2+.3))*CSS_PER_WORLD/PX_PER_WORLD,estimatedLegalCenterOpeningCssAt320:(2*PORTAL_HALF_WIDTH_PX-2*(MARKER+OUTER_WALL_WIDTH/2+.3))*CSS_PER_WORLD/PX_PER_WORLD*320/390},physicalScreening:{method:'1px raster grid; BFS of pencil-center samples inside silhouette; blockers from actual closed wall polylines and outer boundary; disk clearance includes marker envelope, rendered stroke half-width, 0.3px margin, and half-cell slack',markerRadiusWorld:MARKER_RADIUS_WORLD,inkRadiusWorld:INK_RADIUS_WORLD,internalWallStrokePx:WALL_WIDTH,outerWallStrokePx:OUTER_WALL_WIDTH,centerClearanceRadiusPx:MARKER+WALL_WIDTH/2+.3+Math.SQRT1_2,validRoutes:mazeResults.filter(m=>m.physicalRoute.passed).length,results:mazeResults.map(m=>({seed:m.seed,passed:m.physicalRoute.passed,reason:m.physicalRoute.reason,clearanceRepairs:m.clearanceRepairs.length,pathLengthWorld:m.physicalRoute.pathLengthWorld,freeSamples:m.physicalRoute.freeSamples}))},offsetsPerFamily:families.map(f=>({id:f.id,label:f.label,offsets:f.offsets,spineSegments:f.spine.length})),railCount:rails.length,railRuns:rails.reduce((n,r)=>n+r.runs.length,0),arrangement:{rawSegments:segments.length,vertices:arr.vertices.size,edges:arr.edges.size,faces:arr.faces.length,interFamilyCrossings:arr.crossings.interFamily,intraFamilyCrossings:arr.crossings.intraFamily,railBoundaryCrossings:arr.crossings.railBoundary,sameFamilyCrossingDetails:arr.crossingDetails.filter(x=>x.type==='intra-family'),interiorRegions:faces.length,smallRegionAreasPx2:faces.map(f=>Math.abs(f.area)).filter(a=>a<MIN_REGION_AREA_PX2).sort((a,b)=>a-b),sharedWallChains:walls.length,openableWallChains:mazeResults[0].openable.length,tooNarrowWallChains:walls.length-mazeResults[0].openable.length,tooNarrowChainDetails:walls.filter(w=>w.lengthWorld<MIN_OPENING_WORLD).map(w=>({id:w.id,a:w.a,b:w.b,lengthWorld:w.lengthWorld,lengthPx:w.lengthPx})),graphComponentSizes:mazeResults[0].components.map(c=>c.length),unreachableRegions:isolatedRegionDetails},width:{targetCenterlineSpacingWorld:TARGET_WORLD,samples:measured.length,minWorld:measured[0],p10World:percent(.1),medianWorld:percent(.5),meanWorld:measured.reduce((a,b)=>a+b,0)/measured.length,p90World:percent(.9),maxWorld:measured.at(-1),withinTolerancePct:100*measured.filter(v=>v>=.135&&v<=.165).length/measured.length,internalStrokeOpenWidthRangeWorld:[measured[0]-WALL_WIDTH/PX_PER_WORLD,measured.at(-1)-WALL_WIDTH/PX_PER_WORLD],legalCenterSpanRangeWorld:[measured[0]-WALL_WIDTH/PX_PER_WORLD-2*MARKER_RADIUS_WORLD,measured.at(-1)-WALL_WIDTH/PX_PER_WORLD-2*MARKER_RADIUS_WORLD],legalCenterSpanScreenCssAt390:[(measured[0]-WALL_WIDTH/PX_PER_WORLD-2*MARKER_RADIUS_WORLD)*CSS_PER_WORLD,(measured.at(-1)-WALL_WIDTH/PX_PER_WORLD-2*MARKER_RADIUS_WORLD)*CSS_PER_WORLD],legalCenterSpanScreenCssAt320:[(measured[0]-WALL_WIDTH/PX_PER_WORLD-2*MARKER_RADIUS_WORLD)*CSS_PER_WORLD*320/390,(measured.at(-1)-WALL_WIDTH/PX_PER_WORLD-2*MARKER_RADIUS_WORLD)*CSS_PER_WORLD*320/390]},openings:{minWallChainPx:Math.min(...walls.map(w=>w.lengthPx)),p10WallChainPx:[...walls].sort((a,b)=>a.lengthPx-b.lengthPx)[Math.floor(walls.length*.1)]?.lengthPx,meanWallChainPx:walls.reduce((a,w)=>a+w.lengthPx,0)/walls.length,minimumOpenableWorld:MIN_OPENING_WORLD},layouts:mazeResults.map(m=>({seed:m.seed,regions:m.regions.length,excludedTinyRegions:m.excludedTinyRegions,sharedWalls:m.walls.length,openableWalls:m.openable.length,openPassages:m.open.size,openingFingerprint:[...m.open].sort().join('|'),clearanceRepairs:m.clearanceRepairs.length,components:m.components.map(c=>c.length),mazeConnected:m.mazeConnected,unreachableRegionIds:m.unreachableRegionIds,exitDegree:m.exitDegree,startId:m.start?.id,exitId:m.exit?.id,graphRouteTransitions:m.route.length-1,graphRouteLengthWorld:lineLength(m.solution)/PX_PER_WORLD,rasterClearancePassed:m.physicalRoute.passed,rasterRouteLengthWorld:m.physicalRoute.pathLengthWorld}))};
report.regionCentroidDistribution=regionCentroidDistribution;
await writeFile(new URL('g6-c2-template-metrics.json',OUT),JSON.stringify(report,null,2)+'\n');
await writeFile(new URL('g6-c2-partition.svg',OUT),renderMaze(mazeResults[0],{title:false,partition:true}));
await writeFile(new URL('g6-c2-lane-template.svg',OUT),renderLaneTemplate(rails));
await writeFile(new URL('g6-c2-width-diagnostic.svg',OUT),renderWidthDiagnostic(widthSamples));
if(mazeResults[0].physicalRoute.passed)await writeFile(new URL('g6-c2-clearance-diagnostic.svg',OUT),renderClearanceDiagnostic(mazeResults[0]));
await writeFile(new URL('g6-c2-density-diagnostic.svg',OUT),renderDensityDiagnostic(mazeResults[0],regionCentroidDistribution));
console.log(JSON.stringify(report,null,2));
