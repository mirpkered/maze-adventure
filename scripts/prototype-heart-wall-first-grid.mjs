import { writeFile } from 'node:fs/promises';
import { createPolarRandom } from '../src/polar-maze.js';

const TAU = Math.PI * 2, SCALE = 212, STEP = .15;
const SEGMENTS = [
  [{ x: 0, y: -.40 }, { x: .12, y: -.60 }, { x: .24, y: -.68 }, { x: .45, y: -.68 }],
  [{ x: .45, y: -.68 }, { x: .76, y: -.69 }, { x: .99, y: -.55 }, { x: .96, y: -.30 }],
  [{ x: .96, y: -.30 }, { x: .97, y: -.02 }, { x: .80, y: .30 }, { x: .55, y: .48 }],
  [{ x: .55, y: .48 }, { x: .34, y: .67 }, { x: .12, y: .83 }, { x: 0, y: .86 }],
  [{ x: 0, y: .86 }, { x: -.12, y: .83 }, { x: -.34, y: .67 }, { x: -.55, y: .48 }],
  [{ x: -.55, y: .48 }, { x: -.80, y: .30 }, { x: -.97, y: -.02 }, { x: -.96, y: -.30 }],
  [{ x: -.96, y: -.30 }, { x: -.99, y: -.55 }, { x: -.76, y: -.69 }, { x: -.45, y: -.68 }],
  [{ x: -.45, y: -.68 }, { x: -.24, y: -.68 }, { x: -.12, y: -.60 }, { x: 0, y: -.40 }],
];
const bezier = (s,t) => { const [a,b,c,d]=s,q=1-t; return {x:q**3*a.x+3*q*q*t*b.x+3*q*t*t*c.x+t**3*d.x,y:q**3*a.y+3*q*q*t*b.y+3*q*t*t*c.y+t**3*d.y}; };
const outline = Array.from({length:2048},(_,i)=>bezier(SEGMENTS[Math.floor(i/256)],(i%256)/256));
const d = (a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function inside(p) { let v=false; for(let i=0,j=outline.length-1;i<outline.length;j=i++){const a=outline[i],b=outline[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)v=!v;}return v; }
function clip(points) {
  const pieces=[]; let current=[];
  const cut=(a,b,ia)=>{let lo=0,hi=1;for(let k=0;k<28;k++){const t=(lo+hi)/2,p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};if(inside(p)===ia)lo=t;else hi=t;}const t=(lo+hi)/2;return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};};
  for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],ia=inside(a),ib=inside(b);
    if(ia&&ib){if(!current.length)current.push(a);current.push(b);}
    else if(ia&&!ib){if(!current.length)current.push(a);current.push(cut(a,b,true));if(current.length>1)pieces.push(current);current=[];}
    else if(!ia&&ib){current=[cut(a,b,false),b];}
    else if(current.length){if(current.length>1)pieces.push(current);current=[];}
  }
  if(current.length>1)pieces.push(current); return pieces;
}
const len=ps=>ps.slice(1).reduce((s,p,i)=>s+d(ps[i],p),0);
function subpath(ps,from,to){const out=[];let ran=0;for(let i=1;i<ps.length;i++){const a=ps[i-1],b=ps[i],q=d(a,b),end=ran+q;if(end>=from&&ran<=to&&q>0){const at=t=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}),p=at(Math.max(0,(from-ran)/q)),n=at(Math.min(1,(to-ran)/q));if(!out.length||d(out.at(-1),p)>1e-8)out.push(p);if(d(out.at(-1),n)>1e-8)out.push(n);}ran=end;}return out;}
function path(ps,x0,y0){return ps.map((p,i)=>`${i?'L':'M'}${(x0+250+p.x*SCALE).toFixed(2)},${(y0+250+p.y*SCALE).toFixed(2)}`).join('');}
function make(seed){const rng=createPolarRandom(seed),phase=rng()*TAU,phase2=rng()*TAU;
  const map=(x,y)=>({x:x+.012*Math.sin(2.5*y+phase)+.004*Math.sin(5.1*y+phase2),y:y+.012*Math.sin(2.1*x+phase2)+.004*Math.sin(4.8*x+phase)});
  const cells=new Map(),nodes=[];
  for(let r=-5;r<=5;r++)for(let c=-7;c<=7;c++){const p=map(c*STEP,r*STEP);if(inside(p)){const n={id:nodes.length,c,r,p};nodes.push(n);cells.set(`${c},${r}`,n);}}
  const edges=[];for(const n of nodes)for(const [dc,dr] of [[1,0],[0,1]]){const m=cells.get(`${n.c+dc},${n.r+dr}`);if(!m)continue;
    const cx=(n.c+m.c)*STEP/2,cy=(n.r+m.r)*STEP/2,key=seed*1699+n.c*127+n.r*311+dc*43+dr*89;
    const vertical=dc===1,segment=vertical?n.r:n.c,polarity=segment%2?-1:1;
    const bend=polarity*(.0065+(Math.sin(key*12.9898)+1)*.00125),asym=Math.sin(key*78.233)*.0008;
    const pts=Array.from({length:19},(_,i)=>{const t=i/18,x=cx+(vertical?0:(t-.5)*STEP),y=cy+(vertical?(t-.5)*STEP:0),base=map(x,y),off=bend*Math.sin(Math.PI*t)+asym*Math.sin(2*Math.PI*t);return vertical?{x:base.x+off,y:base.y}:{x:base.x,y:base.y+off};});
    if(!pts.every(inside))continue;edges.push({id:edges.length,a:n.id,b:m.id,pts,length:len(pts),kind:vertical?'column':'row'});
  }
  const links=nodes.map(()=>[]);for(const e of edges){links[e.a].push({id:e.b,e});links[e.b].push({id:e.a,e});}
  const root=Math.floor(rng()*nodes.length),seen=new Set([root]),stack=[root],open=[],degree=nodes.map(()=>0);
  while(stack.length){const at=stack.at(-1),opts=links[at].filter(x=>!seen.has(x.id));if(!opts.length){stack.pop();continue;}const q=opts[Math.floor(rng()*opts.length)];seen.add(q.id);stack.push(q.id);open.push(q.e);degree[at]++;degree[q.id]++;}
  if(seen.size!==nodes.length)return null;
  const opened=new Set(open.map(e=>e.id));for(const e of [...edges].sort(()=>rng()-.5))if(!opened.has(e.id)&&open.length<nodes.length+2&&degree[e.a]<4&&degree[e.b]<4){open.push(e);opened.add(e.id);degree[e.a]++;degree[e.b]++;}
  const boundaryDistance=p=>Math.min(...outline.map((a,i)=>{const b=outline[(i+1)%outline.length],dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));return d(p,{x:a.x+dx*t,y:a.y+dy*t});}));
  const leaves=nodes.filter(n=>degree[n.id]===1&&boundaryDistance(n.p)<.24);let pair=null,best=0;for(let i=0;i<leaves.length;i++)for(let j=i+1;j<leaves.length;j++){const sep=d(leaves[i].p,leaves[j].p);if(sep>best){best=sep;pair=[leaves[i],leaves[j]];}}
  return {seed,map,nodes,edges,open,pair};
}
function render(seed,index){const maze=make(seed);if(!maze)return `<text x="20" y="30">seed ${seed}: disconnected</text>`;
  const x0=12+index%2*520,y0=12+Math.floor(index/2)*520,opened=new Set(maze.open.map(e=>e.id));let s=`<rect x="${x0}" y="${y0}" width="508" height="508" rx="10" class="card"/><text x="${x0+254}" y="${y0+20}" text-anchor="middle" class="title">Curved shared-wall maze · seed ${seed} · ${maze.nodes.length} regions · ${maze.open.length-maze.nodes.length+1} loops</text>`;
  const portals=maze.pair?.map(n=>outline.reduce((best,p)=>d(p,n.p)<d(best,n.p)?p:best,outline[0]))??[];let rim=[];for(const p of [...outline,outline[0]]){if(portals.some(q=>d(p,q)<.075)){if(rim.length>1)s+=`<path d="${path(rim,x0,y0)}" class="rim"/>`;rim=[];}else rim.push(p);}if(rim.length>1)s+=`<path d="${path(rim,x0,y0)}" class="rim"/>`;
  for(const e of maze.edges){if(opened.has(e.id))continue;for(const piece of clip(e.pts))if(len(piece)>.012)s+=`<path d="${path(piece,x0,y0)}" class="wall"/>`;}
  if(maze.pair){const g=maze.nodes.map(()=>[]);for(const e of maze.open)g[e.a].push(e.b),g[e.b].push(e.a);const par=new Map([[maze.pair[0].id,null]]),q=[maze.pair[0].id];for(let k=0;k<q.length&&!par.has(maze.pair[1].id);k++)for(const v of g[q[k]])if(!par.has(v)){par.set(v,q[k]);q.push(v);}const route=[];for(let at=maze.pair[1].id;at!==null;at=par.get(at))route.push(maze.nodes[at].p);route.reverse();if(index===0)s+=`<path d="${path(route,x0,y0)}" class="route"/>`;for(const [i,p]of portals.entries()){const x=x0+250+p.x*SCALE,y=y0+250+p.y*SCALE;s+=`<circle cx="${x}" cy="${y}" r="4" class="${i?'exit':'start'}"/><text x="${x}" y="${y-9}" class="portal" text-anchor="middle">${i?'EXIT':'START'}</text>`;}}
  return s;
}
const seeds=[0,7,11,17],panels=seeds.map(render);
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="1050" viewBox="0 0 1050 1050"><style>.card{fill:#fffdf7;stroke:#ddd2c0;stroke-width:1}.title{font:12px system-ui;fill:#40362d}.wall{fill:none;stroke:#4b4034;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}.rim{fill:none;stroke:#302820;stroke-width:3.3;stroke-linecap:round;stroke-linejoin:round}.start{fill:#467857;stroke:white;stroke-width:1.4}.exit{fill:#a1474f;stroke:white;stroke-width:1.4}.portal{font:10px system-ui;fill:#594637}.route{fill:none;stroke:#bc7147;stroke-width:2;opacity:.65;stroke-linecap:round;stroke-linejoin:round}</style><rect width="100%" height="100%" fill="#e7dfcf"/>${panels.join('')}</svg>`;
await writeFile('docs/assets/heart-phase6c-wall-first-grid.svg',svg);
console.log(JSON.stringify(seeds.map(seed=>{const m=make(seed);return{seed,regions:m?.nodes.length,walls:m?.edges.length,opened:m?.open.length,loops:m?m.open.length-m.nodes.length+1:null};}),null,2));
