import { heartBoundaryPoint } from '../src/heart-maze.js';
import { writeFile } from 'node:fs/promises';

const width = 1200, height = 760, tile = 380, pad = 18;
const outline = t => heartBoundaryPoint(t * Math.PI * 2);
const revisedSegments = [
  [{ x: 0, y: -0.52 }, { x: 0, y: -0.52 }, { x: 0.30, y: -0.84 }, { x: 0.90, y: -0.10 }],
  [{ x: 0.90, y: -0.10 }, { x: 0.88, y: 0.40 }, { x: 0.45, y: 0.75 }, { x: 0, y: 0.78 }],
  [{ x: 0, y: 0.78 }, { x: -0.45, y: 0.75 }, { x: -0.88, y: 0.40 }, { x: -0.90, y: -0.10 }],
  [{ x: -0.90, y: -0.10 }, { x: -0.30, y: -0.84 }, { x: 0, y: -0.52 }, { x: 0, y: -0.52 }],
];
const bezier = ([a,b,c,d], t) => ({ x: (1-t)**3*a.x + 3*(1-t)**2*t*b.x + 3*(1-t)*t*t*c.x + t**3*d.x,
  y: (1-t)**3*a.y + 3*(1-t)**2*t*b.y + 3*(1-t)*t*t*c.y + t**3*d.y });
const revised = t => { const wrapped=((t%1)+1)%1, scaled=wrapped*4; return bezier(revisedSegments[Math.floor(scaled)], scaled%1); };
function polygonContains(point, polygon) { let inside = false; for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) { const a=polygon[i],b=polygon[j]; if ((a.y>point.y)!==(b.y>point.y) && point.x < (b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x) inside=!inside; } return inside; }
const copy = p => ({x:p.x,y:p.y});
function normalOffset(curve, t, inset, polygon) {
  const delta=1e-5, p=curve(t), before=curve(t-delta), after=curve(t+delta), dx=after.x-before.x,dy=after.y-before.y,len=Math.hypot(dx,dy);
  const normals=[{x:-dy/len,y:dx/len},{x:dy/len,y:-dx/len}];
  const n=normals.find(v=>polygonContains({x:p.x+v.x*.002,y:p.y+v.y*.002},polygon)) ?? normals[0];
  return {x:p.x+n.x*inset,y:p.y+n.y*inset};
}
function path(points, transform) { return points.map((p,i)=>{const q=transform(p);return `${i?'L':'M'}${q.x.toFixed(1)},${q.y.toFixed(1)}`}).join(''); }
const currentPoints=Array.from({length:4096},(_,i)=>outline(i/4096));
const revisedPoints=Array.from({length:4096},(_,i)=>revised(i/4096));
const profiles=[
  {name:'Current homothetic reference',curve:outline,poly:currentPoints,insets:[0,.13,.26],scales:[1,.68,.36]},
  {name:'Current boundary · normal offsets',curve:outline,poly:currentPoints,insets:[0,.13,.26,.39]},
  {name:'Proportionate boundary · normal offsets',curve:revised,poly:revisedPoints,insets:[0,.15,.30,.45]},
];
const cells=[];
for(let index=0;index<profiles.length;index++){
  const profile=profiles[index], x=pad+index*tile, y=pad, map=p=>({x:x+tile/2+p.x*160,y:y+tile/2+p.y*160});
  const paths=[];
  for(const inset of profile.insets){
    const points=Array.from({length:600},(_,i)=>normalOffset(profile.curve,i/600,inset,profile.poly));
    paths.push(`<path d="${path(points,map)}"/>`);
  }
  cells.push(`<g><rect x="${x}" y="${y}" width="${tile-pad}" height="${tile-pad}" rx="8" fill="#fffdf7"/><text x="${x+12}" y="${y+20}" class="title">${profile.name}</text><g class="offsets">${paths.join('')}</g></g>`);
}
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><style>.title{font:600 13px system-ui;fill:#44392d}.offsets path{fill:none;stroke:#493e32;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}</style><rect width="100%" height="100%" fill="#e8dfce"/>${cells.join('')}</svg>`;
await writeFile(new URL('../docs/assets/heart-phase6b-offset-prototype.svg',import.meta.url),svg);
console.log('wrote docs/assets/heart-phase6b-offset-prototype.svg');
