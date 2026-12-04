import { writeFile } from 'node:fs/promises';
import { heartBoundaryPoint } from '../src/heart-maze-structured.js';
const TAU=Math.PI*2, W=560, H=520, VIEW=1.16, scale=W/(2*VIEW), boundary=Array.from({length:2048},(_,i)=>heartBoundaryPoint(TAU*i/2048));
function inside(p){let a=false;for(let i=0,j=boundary.length-1;i<boundary.length;j=i++){const p1=boundary[i],p2=boundary[j];if((p1.y>p.y)!==(p2.y>p.y)&&p.x<(p2.x-p1.x)*(p.y-p1.y)/(p2.y-p1.y)+p1.x)a=!a}return a}
function rng(seed){let s=seed>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}}
const panels=[];
function renderPanel({dx,dy,ax,ay,seed},index){
 const ox=10+(index%2)*580, oy=12+Math.floor(index/2)*530, rnd=rng(seed), phase=rnd()*6.28, phase2=rnd()*6.28;
 const map=(u,v)=>({x:u+ax*Math.sin(3.7*v+phase)+0.006*Math.sin(7.1*v+phase2),y:v+ay*Math.sin(3.1*u+phase2)+0.005*Math.sin(6.3*u+phase)});
 const to=(p)=>({x:ox+30+(p.x+VIEW)*scale,y:oy+24+(p.y+VIEW)*scale});
 const path=(pts)=>pts.map((p,i)=>{p=to(p);return`${i?'L':'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`}).join('');
 let body=`<rect x="${ox}" y="${oy}" width="568" height="520" rx="10" class="card"/><text x="${ox+284}" y="${oy+20}" class="title">Curvilinear region mesh · ${dx.toFixed(2)} × ${dy.toFixed(2)} · warp ${ax.toFixed(2)}/${ay.toFixed(2)}</text>`;
 body+=`<path d="${path([...boundary,boundary[0]])}Z" class="rim"/>`;
 // Use a stable mix of wall openings; gap sequence varies per whole row or column.
 const drawCurve=(fn,tMin,tMax,step,gaps,axis)=>{
  const n=Math.ceil((tMax-tMin)/step), segments=[];let current=[];
  for(let i=0;i<=n;i++){const t=tMin+(tMax-tMin)*i/n;const p=fn(t), legal=inside(p);const open=legal&&gaps.some(g=>Math.abs(t-g)<0.075);
   if(legal&&!open)current.push(p);else{if(current.length>1)segments.push(path(current));current=[]}}
  if(current.length>1)segments.push(path(current));
  return segments.map(d=>`<path d="${d}" class="wall"/>`).join('');
 };
 const xmin=-0.95,xmax=0.95,ymin=-0.73,ymax=0.77;
 let row=0;
 for(let v=Math.ceil(ymin/dy)*dy;v<ymax;v+=dy,row++){
  const offset=(rnd()-0.5)*dy;const gaps=[];for(let u=xmin+0.18+offset;u<xmax;u+=dx*1.7)gaps.push(u+(rnd()-0.5)*dx*0.55);
  body+=drawCurve(u=>map(u,v),xmin,xmax,0.006,gaps,'h');
 }
 let col=0;
 for(let u=Math.ceil(xmin/dx)*dx;u<xmax;u+=dx,col++){
  const offset=(rnd()-0.5)*dx;const gaps=[];for(let v=ymin+0.14+offset;v<ymax;v+=dy*1.9)gaps.push(v+(rnd()-0.5)*dy*0.5);
  body+=drawCurve(v=>map(u,v),ymin,ymax,0.006,gaps,'v');
 }
 return `<g>${body}</g>`;
}
const profiles=[{dx:.20,dy:.15,ax:.022,ay:.017,seed:991},{dx:.22,dy:.15,ax:.032,ay:.024,seed:422},{dx:.24,dy:.16,ax:.045,ay:.03,seed:174},{dx:.22,dy:.15,ax:.06,ay:.045,seed:812}];
for(let i=0;i<profiles.length;i++)panels.push(renderPanel(profiles[i],i));
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1160" height="1080" viewBox="0 0 1160 1080"><style>text{font:18px system-ui;fill:#302a25}.card{fill:#fffdf7;stroke:#d5cbb9;stroke-width:1}.title{font:13px system-ui;fill:#473a2e}.wall{fill:none;stroke:#51483e;stroke-width:2.25;stroke-linecap:round;stroke-linejoin:round}.rim{fill:none;stroke:#302920;stroke-width:3.1;stroke-linecap:round;stroke-linejoin:round}</style><rect width="100%" height="100%" fill="#e8dfce"/>${panels.join('')}</svg>`;
await writeFile('docs/assets/heart-phase6c-curvilinear-grid-prototype.svg',svg);console.log(JSON.stringify({file:'docs/assets/heart-phase6c-curvilinear-grid-prototype.svg',profiles},null,2));
