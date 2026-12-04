import { writeFile } from 'node:fs/promises';
import { createPolarRandom } from '../src/polar-maze.js';

const TAU=2*Math.PI,SCALE=212,SECTORS=14,OFFSETS=[0,.15,.30,.45];
const SEGMENTS=[
  [{x:0,y:-.40},{x:.12,y:-.60},{x:.24,y:-.68},{x:.45,y:-.68}],
  [{x:.45,y:-.68},{x:.76,y:-.69},{x:.99,y:-.55},{x:.96,y:-.30}],
  [{x:.96,y:-.30},{x:.97,y:-.02},{x:.80,y:.30},{x:.55,y:.48}],
  [{x:.55,y:.48},{x:.34,y:.67},{x:.12,y:.83},{x:0,y:.86}],
  [{x:0,y:.86},{x:-.12,y:.83},{x:-.34,y:.67},{x:-.55,y:.48}],
  [{x:-.55,y:.48},{x:-.80,y:.30},{x:-.97,y:-.02},{x:-.96,y:-.30}],
  [{x:-.96,y:-.30},{x:-.99,y:-.55},{x:-.76,y:-.69},{x:-.45,y:-.68}],
  [{x:-.45,y:-.68},{x:-.24,y:-.68},{x:-.12,y:-.60},{x:0,y:-.40}],
];
const cubic=(s,t)=>{const[a,b,c,d]=s,q=1-t;return{x:q**3*a.x+3*q*q*t*b.x+3*q*t*t*c.x+t**3*d.x,y:q**3*a.y+3*q*q*t*b.y+3*q*t*t*c.y+t**3*d.y};};
const outer=Array.from({length:2048},(_,i)=>cubic(SEGMENTS[Math.floor(i/256)],(i%256)/256));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),len=ps=>ps.slice(1).reduce((s,p,i)=>s+dist(ps[i],p),0);
const area=outer.reduce((s,p,i)=>s+p.x*outer[(i+1)%outer.length].y-outer[(i+1)%outer.length].x*p.y,0)/2;
const inwardSign=area>0?1:-1;
function offset(level){return outer.map((p,i)=>{const prev=outer[(i+outer.length-1)%outer.length],next=outer[(i+1)%outer.length],tx=next.x-prev.x,ty=next.y-prev.y,l=Math.hypot(tx,ty),nx=inwardSign*(-ty/l),ny=inwardSign*(tx/l);return{x:p.x+nx*level,y:p.y+ny*level};});}
const contours=OFFSETS.map(offset);
function simple(poly){const step=4,n=poly.length/step,segments=[];for(let i=0;i<n;i++)segments.push([poly[i*step],poly[((i+1)%n)*step]]);const cross=(a,b,c)=>((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x));for(let i=0;i<n;i++)for(let j=i+2;j<n;j++){if(i===0&&j===n-1)continue;const[a,b]=segments[i],[c,d]=segments[j];if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)return false;}return true;}
const validOffsets=contours.map((c,i)=>({offset:OFFSETS[i],simple:simple(c),area:Math.abs(c.reduce((s,p,j)=>s+p.x*c[(j+1)%c.length].y-c[(j+1)%c.length].x*p.y,0)/2)}));
function pointAtArc(poly,target){let sofar=0;for(let i=1;i<poly.length;i++){const q=dist(poly[i-1],poly[i]);if(sofar+q>=target){const t=(target-sofar)/q;return i-1+t;}sofar+=q;}return poly.length-1;}
const outerLen=len([...outer,outer[0]]),sectorIndices=Array.from({length:SECTORS},(_,j)=>Math.round(pointAtArc(outer,j*outerLen/SECTORS))%outer.length);
function arc(poly,start,end){const result=[poly[start]];let i=start;while(i!==end){i=(i+1)%poly.length;result.push(poly[i]);if(result.length>poly.length+2)break;}return result;}
function cutArc(poly,start,end,gap=.15){const points=arc(poly,start,end),full=len(points);if(full<=gap)return[];const sub=(from,to)=>{const out=[];let acc=0;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],q=dist(a,b),hi=acc+q;if(hi>=from&&acc<=to&&q){const at=t=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});const p=at(Math.max(0,(from-acc)/q)),n=at(Math.min(1,(to-acc)/q));if(!out.length||dist(out.at(-1),p)>1e-7)out.push(p);if(dist(out.at(-1),n)>1e-7)out.push(n);}acc=hi;}return out;};const mid=full/2;return[sub(0,mid-gap/2),sub(mid+gap/2,full)].filter(p=>p.length>1);}
function path(ps,x0,y0){return ps.map((p,i)=>`${i?'L':'M'}${(x0+250+p.x*SCALE).toFixed(2)},${(y0+250+p.y*SCALE).toFixed(2)}`).join('');}
const nodeId=(ring,j)=>ring*SECTORS+j;
function create(seed){const rng=createPolarRandom(seed),nodes=Array.from({length:SECTORS*3+1},(_,i)=>({id:i,ring:i===SECTORS*3?3:Math.floor(i/SECTORS),sector:i===SECTORS*3?-1:i%SECTORS})),core=nodes.at(-1),edges=[];
  for(let r=0;r<3;r++)for(let j=0;j<SECTORS;j++){const id=edges.length;edges.push({id,a:nodeId(r,j),b:nodeId(r,(j+1)%SECTORS),type:'divider',ring:r,boundary:(j+1)%SECTORS});}
  for(let r=0;r<2;r++)for(let j=0;j<SECTORS;j++){const id=edges.length;edges.push({id,a:nodeId(r,j),b:nodeId(r+1,j),type:'arc',contour:r+1,sector:j});}
  for(let j=0;j<SECTORS;j++)edges.push({id:edges.length,a:nodeId(2,j),b:core.id,type:'arc',contour:3,sector:j});
  const links=nodes.map(()=>[]);for(const e of edges){links[e.a].push({id:e.b,e});links[e.b].push({id:e.a,e});}
  const start=Math.floor(rng()*SECTORS),seen=new Set([nodeId(0,start)]),stack=[nodeId(0,start)],opened=[],degree=nodes.map(()=>0);
  while(stack.length){const u=stack.at(-1),options=links[u].filter(v=>!seen.has(v.id));if(!options.length){stack.pop();continue;}const pick=options[Math.floor(rng()*options.length)];seen.add(pick.id);stack.push(pick.id);opened.push(pick.e);degree[u]++;degree[pick.id]++;}
  const openIds=new Set(opened.map(e=>e.id));for(const e of [...edges].sort(()=>rng()-.5))if(!openIds.has(e.id)&&opened.length<nodes.length+1&&degree[e.a]<5&&degree[e.b]<5){opened.push(e);openIds.add(e.id);degree[e.a]++;degree[e.b]++;}
  const leaves=nodes.filter(n=>n.ring===0&&degree[n.id]===1);let pair=null,far=0;for(let i=0;i<leaves.length;i++)for(let j=i+1;j<leaves.length;j++){const a=contours[0][sectorIndices[leaves[i].sector]],b=contours[0][sectorIndices[leaves[j].sector]],q=dist(a,b);if(q>far){far=q;pair=[leaves[i],leaves[j]];}}
  return{seed,nodes,edges,opened,pair,cycle:opened.length-nodes.length+1};
}
function render(seed,index){const maze=create(seed),open=new Set(maze.opened.map(e=>e.id)),x0=12+index%2*520,y0=12+Math.floor(index/2)*520;let s=`<rect x="${x0}" y="${y0}" width="508" height="508" rx="10" class="card"/><text x="${x0+254}" y="${y0+20}" text-anchor="middle" class="title">Constant-distance wall maze · seed ${seed} · 43 regions · ${maze.cycle} loops</text>`;
  const portals=maze.pair?.map(n=>sectorIndices[n.sector])??[];for(let j=0;j<SECTORS;j++){const start=sectorIndices[j],end=sectorIndices[(j+1)%SECTORS];const gap=maze.pair?.some(i=>Math.min((start-portals[i]+outer.length)%outer.length,(portals[i]-start+outer.length)%outer.length)<30);if(!gap)s+=`<path d="${path(arc(contours[0],start,end),x0,y0)}" class="rim"/>`;}
  for(const e of maze.edges){if(open.has(e.id))continue;let parts=[];if(e.type==='divider'){const j=e.boundary,outerP=contours[e.ring][sectorIndices[j]],innerP=contours[e.ring+1][sectorIndices[j]],pts=Array.from({length:17},(_,i)=>{const t=i/16;return{x:outerP.x+(innerP.x-outerP.x)*t,y:outerP.y+(innerP.y-outerP.y)*t};});parts=[pts];}
    else{const c=contours[e.contour],j=e.sector;parts=cutArc(c,sectorIndices[j],sectorIndices[(j+1)%SECTORS]);}
    for(const p of parts)if(p.length>1)s+=`<path d="${path(p,x0,y0)}" class="wall"/>`;
  }
  if(index===0){const graph=maze.nodes.map(()=>[]);for(const e of maze.opened)graph[e.a].push(e.b),graph[e.b].push(e.a);const from=maze.pair?.[0]?.id??0,to=maze.pair?.[1]?.id??1,parents=new Map([[from,null]]),q=[from];for(let k=0;k<q.length&&!parents.has(to);k++)for(const v of graph[q[k]])if(!parents.has(v)){parents.set(v,q[k]);q.push(v);}const ids=[];for(let at=to;at!==null;at=parents.get(at))ids.push(at);ids.reverse();const route=ids.map(id=>{const n=maze.nodes[id];if(n.ring===3)return{x:0,y:0};const a=contours[n.ring][sectorIndices[n.sector]],b=contours[n.ring+1][sectorIndices[n.sector]],m=arc(contours[n.ring+1],sectorIndices[n.sector],sectorIndices[(n.sector+1)%SECTORS]);const mid=m[Math.floor(m.length/2)];return{x:(a.x+b.x+mid.x)/3,y:(a.y+b.y+mid.y)/3};});s+=`<path d="${path(route,x0,y0)}" class="route"/>`;}
  if(maze.pair)for(const[n,i]of maze.pair.map((n,i)=>[n,i])){const p=contours[0][sectorIndices[n.sector]],x=x0+250+p.x*SCALE,y=y0+250+p.y*SCALE;s+=`<circle cx="${x}" cy="${y}" r="4" class="${i?'exit':'start'}"/>`;}
  // Full contours, measured offset paths, are overlaid subtly to show spacing.
  for(let i=1;i<3;i++)s+=`<path d="${path([...contours[i],contours[i][0]],x0,y0)}" class="guide"/>`;
  return s;
}
const seeds=[0,7,11,17],panels=seeds.map(render),svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="1050" viewBox="0 0 1050 1050"><style>.card{fill:#fffdf7;stroke:#ddd2c0;stroke-width:1}.title{font:12px system-ui;fill:#40362d}.wall{fill:none;stroke:#4b4034;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}.rim{fill:none;stroke:#302820;stroke-width:3.3;stroke-linecap:round;stroke-linejoin:round}.start{fill:#467857;stroke:white;stroke-width:1.4}.exit{fill:#a1474f;stroke:white;stroke-width:1.4}.route{fill:none;stroke:#bc7147;stroke-width:2;opacity:.65;stroke-linecap:round;stroke-linejoin:round}.guide{fill:none;stroke:#8e806e;stroke-width:.75;stroke-dasharray:2 4;opacity:.5}</style><rect width="100%" height="100%" fill="#e7dfcf"/>${panels.join('')}</svg>`;
await writeFile('docs/assets/heart-phase6c-offset-walls.svg',svg);
console.log(JSON.stringify({orientation:area>0?'positive':'negative',validOffsets,examples:seeds.map(seed=>{const m=create(seed);return{seed,regions:m.nodes.length,edges:m.edges.length,openings:m.opened.length,loops:m.cycle,start:m.pair?.[0].sector,exit:m.pair?.[1].sector};})},null,2));
