import { writeFile } from 'node:fs/promises';
import { heartBoundaryPoint } from '../src/heart-maze-structured.js';
import { createPolarRandom } from '../src/polar-maze.js';
const TAU=Math.PI*2, VIEW=1.16, SIZE=520, SCALE=SIZE/(2*VIEW), boundary=Array.from({length:1024},(_,i)=>heartBoundaryPoint(TAU*i/1024));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y), mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
function inside(p){let flag=false;for(let i=0,j=boundary.length-1;i<boundary.length;j=i++){const a=boundary[i],b=boundary[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)flag=!flag}return flag}
function segDist(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l)):0;return dist(p,{x:a.x+dx*t,y:a.y+dy*t})}
function boundaryDistance(p){let m=Infinity;for(let i=0;i<boundary.length;i++)m=Math.min(m,segDist(p,boundary[i],boundary[(i+1)%boundary.length]));return m}
function polyLength(pts){return pts.slice(1).reduce((s,p,i)=>s+dist(pts[i],p),0)}
function subpath(pts,start,end){let out=[],passed=0;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],len=dist(a,b),lo=passed,hi=passed+len;if(hi>=start&&lo<=end&&len>0){const t0=Math.max(0,(start-lo)/len),t1=Math.min(1,(end-lo)/len),p0=mix(a,b,t0),p1=mix(a,b,t1);if(!out.length||dist(out.at(-1),p0)>1e-7)out.push(p0);if(!out.length||dist(out.at(-1),p1)>1e-7)out.push(p1)}passed=hi}return out}
function rng(seed){let s=seed>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}}
const WIDTH=.15, PITCH=.24, BASE_Y=-.60, ROWS=11;
function createMaze(seed, warp=.04){
  const rand=createPolarRandom(seed), phase=rand()*TAU, phase2=rand()*TAU, rowPhase=rand()*TAU;
 // Shared smooth coordinate deformation. It bends the lattice while keeping
 // neighbor spacing nearly constant and all intersections exactly joined.
 const map=(u,v)=>({x:u+warp*Math.sin(2.7*v+phase)+.004*Math.sin(5.3*v+phase2), y:v+warp*.72*Math.sin(3.15*u+phase2)+.003*Math.sin(6.1*u+phase)});
 const nodes=[], rows=[];
 for(let row=0;row<ROWS;row++){
  const vc=BASE_Y+row*WIDTH, offset=.055*Math.sin(row*1.35+rowPhase), intervals=[];
  for(let col=-5;col<=5;col++){
   const left=offset+col*PITCH,right=left+PITCH,center=map((left+right)/2,vc);
   if(!inside(center)||boundaryDistance(center)<.055)continue;
   const node={id:nodes.length,row,col,left,right,u:(left+right)/2,v:vc,center};nodes.push(node);intervals.push(node);
  }
  rows.push(intervals);
 }
 const candidates=[];
 function wallPoints(a,b,n=8){const pts=[];for(let i=0;i<=n;i++)pts.push(map(a.u+(b.u-a.u)*i/n,a.v+(b.v-a.v)*i/n));return pts}
 function add(a,b,kind,uv0,uv1){if(!a||!b)return;const pts=wallPoints(uv0,uv1,8);if(pts.some((p,i)=>i>0&&!inside(p)))return;const length=pts.slice(1).reduce((s,p,i)=>s+dist(pts[i],p),0);if(length<.135)return;candidates.push({id:candidates.length,a:a.id,b:b.id,kind,uv0,uv1,points:pts,length})}
 for(let row=0;row<ROWS;row++){
  const list=rows[row];
  for(let i=0;i<list.length-1;i++){const a=list[i],b=list[i+1];if(Math.abs(a.col-b.col)!==1)continue;const u=(a.right+b.left)/2;add(a,b,'side',{u,v:BASE_Y+row*WIDTH-WIDTH/2},{u,v:BASE_Y+row*WIDTH+WIDTH/2});}
 }
 for(let row=0;row<ROWS-1;row++){
  for(const a of rows[row])for(const b of rows[row+1]){
   const lo=Math.max(a.left,b.left),hi=Math.min(a.right,b.right);
   if(hi-lo<.135)continue;
   const v=BASE_Y+(row+.5)*WIDTH;add(a,b,'band',{u:lo,v},{u:hi,v});
  }
 }
 // Randomized Kruskal creates a spanning maze; three extra shared-wall
 // openings add limited alternate routes without flooding the structure.
 const parent=nodes.map((_,i)=>i),find=x=>parent[x]===x?x:(parent[x]=find(parent[x]));
 const order=[...candidates];for(let i=order.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
 const opened=[];for(const e of order){const aa=find(e.a),bb=find(e.b);if(aa!==bb){parent[aa]=bb;opened.push(e)}}
 if(opened.length!==nodes.length-1)return null;
 const extra=order.filter(e=>!opened.includes(e));for(const e of extra.slice(0,3))opened.push(e);
 const graph=nodes.map(()=>[]);for(const e of opened){graph[e.a].push(e.b);graph[e.b].push(e.a)}
 const boundaryNodes=nodes.filter(n=>boundaryDistance(n.center)<.22 && graph[n.id].length===1);
 let pair=null,best=-1;for(let i=0;i<boundaryNodes.length;i++)for(let j=i+1;j<boundaryNodes.length;j++){const d=dist(boundaryNodes[i].center,boundaryNodes[j].center);if(d>best){best=d;pair=[boundaryNodes[i],boundaryNodes[j]]}}
 return {seed,warp,map,nodes,candidates,opened,graph,pair,boundaryDistance};
}
function pathData(points,offsetX=0,offsetY=0){return points.map((p,i)=>{const x=(p.x+VIEW)*SCALE+offsetX,y=(p.y+VIEW)*SCALE+offsetY;return`${i?'L':'M'}${x.toFixed(2)},${y.toFixed(2)}`}).join('')}
function panel(seed,index,warp){const maze=createMaze(seed,warp);if(!maze)return `<text x="0" y="0">generation failed ${seed}</text>`;const ox=10+(index%2)*560,oy=8+Math.floor(index/2)*560,dx=20,dy=30;
 let out=`<rect x="${ox}" y="${oy}" width="548" height="548" rx="9" class="card"/><text x="${ox+274}" y="${oy+20}" text-anchor="middle" class="title">Curved band maze · seed ${seed} · ${maze.nodes.length} regions · ${maze.opened.length-maze.nodes.length+1} loops</text>`;
 const b=boundary;
 const portals=maze.pair?.map(n=>nearestBoundary(n.center))??[];
 let rim=[];for(let i=0;i<b.length;i++){const a=b[i],z=b[(i+1)%b.length],mid=mix(a,z,.5),open=portals.some(p=>dist(p,mid)<.072);if(!open)rim.push(a);else if(rim.length>1){out+=`<path d="${pathData(rim,ox+14,oy+26)}" class="rim"/>`;rim=[]}}
 if(rim.length>1)out+=`<path d="${pathData(rim,ox+14,oy+26)}" class="rim"/>`;
 const opened=new Set(maze.opened.map(e=>e.id));for(const edge of maze.candidates){
  const length=polyLength(edge.points);let pieces=[edge.points];
  if(opened.has(edge.id)){const gap=Math.min(WIDTH,length),start=(length-gap)/2;pieces=[subpath(edge.points,0,start),subpath(edge.points,start+gap,length)].filter(part=>part.length>1)}
  for(const points of pieces)out+=`<path d="${pathData(points,ox+14,oy+26)}" class="wall"/>`;
 }
 if(maze.pair){const a=maze.pair[0].center,b=maze.pair[1].center;for(const [p,label,color] of [[portals[0],'START','#467857'],[portals[1],'EXIT','#a1474f']]){const x=(p.x+VIEW)*SCALE+ox+14,y=(p.y+VIEW)*SCALE+oy+26;out+=`<circle cx="${x}" cy="${y}" r="4" class="${color==='#467857'?'start':'finish'}"/><text x="${x}" y="${y-8}" text-anchor="middle" class="portal">${label}</text>`}
  if(seed===0){const prev=new Map([[maze.pair[0].id,null]]),q=[maze.pair[0].id];for(let i=0;i<q.length&&!prev.has(maze.pair[1].id);i++)for(const v of maze.graph[q[i]])if(!prev.has(v)){prev.set(v,q[i]);q.push(v)}const ids=[];for(let at=maze.pair[1].id;at!==null;at=prev.get(at))ids.push(at);ids.reverse();const route=ids.map(id=>maze.nodes[id].center);out+=`<path d="${pathData(route,ox+14,oy+26)}" class="route"/>`}}
 return out;
}
function nearestBoundary(p){return boundary.reduce((best,q)=>dist(q,p)<dist(best,p)?q:best,boundary[0])}
const specs=[[0,.07],[1,.08],[2,.09],[3,.10]];const panels=specs.map(([seed,warp],i)=>panel(seed,i,warp));
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="1120" viewBox="0 0 1120 1120"><style>.card{fill:#fffdf7;stroke:#ddd2c0;stroke-width:1}.title{font:13px system-ui;fill:#40362d}.wall{fill:none;stroke:#4b4034;stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round}.rim{fill:none;stroke:#302820;stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round}.start{fill:#467857;stroke:#fff;stroke-width:1.2}.finish{fill:#a1474f;stroke:#fff;stroke-width:1.2}.portal{font:10px system-ui;fill:#594637}.route{fill:none;stroke:#b36a3d;stroke-width:2.4;opacity:.7;stroke-linecap:round;stroke-linejoin:round}</style><rect width="100%" height="100%" fill="#e7dfcf"/>${panels.join('')}</svg>`;
await writeFile('docs/assets/heart-phase6c-curved-band-prototype.svg',svg);
console.log(JSON.stringify(specs.map(([seed,warp])=>{const m=createMaze(seed,warp);return{seed,warp,regions:m?.nodes.length,sharedWalls:m?.candidates.length,openings:m?.opened.length,loops:m?.opened.length-m?.nodes.length+1}}),null,2));
