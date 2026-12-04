import { writeFile } from 'node:fs/promises';

const STEP=.008,MIN_X=-1.05,MIN_Y=-.78,WIDTH=263,HEIGHT=220,BIN=.06;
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
const outline=Array.from({length:2048},(_,i)=>cubic(SEGMENTS[Math.floor(i/256)],(i%256)/256));
const segments=outline.map((a,i)=>{const b=outline[(i+1)%outline.length];return{a,b,minX:Math.min(a.x,b.x),maxX:Math.max(a.x,b.x),minY:Math.min(a.y,b.y),maxY:Math.max(a.y,b.y)};});
const bins=new Map();for(const s of segments){for(let x=Math.floor(s.minX/BIN);x<=Math.floor(s.maxX/BIN);x++)for(let y=Math.floor(s.minY/BIN);y<=Math.floor(s.maxY/BIN);y++){const k=`${x},${y}`;if(!bins.has(k))bins.set(k,[]);bins.get(k).push(s);}}
function distance(p){const bx=Math.floor(p.x/BIN),by=Math.floor(p.y/BIN);let best=Infinity;const tested=new Set();for(let ring=0;ring<20;ring++){for(let dx=-ring;dx<=ring;dx++)for(let dy=-ring;dy<=ring;dy++){if(ring&&Math.max(Math.abs(dx),Math.abs(dy))!==ring)continue;for(const s of bins.get(`${bx+dx},${by+dy}`)??[]){if(tested.has(s))continue;tested.add(s);const vx=s.b.x-s.a.x,vy=s.b.y-s.a.y,l2=vx*vx+vy*vy,t=Math.max(0,Math.min(1,((p.x-s.a.x)*vx+(p.y-s.a.y)*vy)/l2)),x=s.a.x+vx*t,y=s.a.y+vy*t;best=Math.min(best,Math.hypot(p.x-x,p.y-y));}}if(best<(ring+1)*BIN)break;}return best;}
const values=Array.from({length:HEIGHT+1},()=>new Float32Array(WIDTH+1));
for(let y=0;y<=HEIGHT;y++){const py=MIN_Y+y*STEP,cross=[];for(const s of segments)if((s.a.y>py)!==(s.b.y>py))cross.push(s.a.x+(s.b.x-s.a.x)*(py-s.a.y)/(s.b.y-s.a.y));cross.sort((a,b)=>a-b);let inside=false,k=0;for(let x=0;x<=WIDTH;x++){const px=MIN_X+x*STEP;while(k<cross.length&&cross[k]<=px){inside=!inside;k++;}const dist=distance({x:px,y:py});values[y][x]=inside?dist:-dist;}}
function contoursAt(level){const lines=[];const edge=(x1,y1,v1,x2,y2,v2)=>{const t=(level-v1)/(v2-v1);return{x:MIN_X+(x1+(x2-x1)*t)*STEP,y:MIN_Y+(y1+(y2-y1)*t)*STEP};};for(let y=0;y<HEIGHT;y++)for(let x=0;x<WIDTH;x++){const vs=[values[y][x],values[y][x+1],values[y+1][x+1],values[y+1][x]],xy=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]],hits=[];for(let e=0;e<4;e++){const n=(e+1)%4;if((vs[e]>=level)!==(vs[n]>=level))hits.push({e,p:edge(...xy[e],vs[e],...xy[n],vs[n])});}if(hits.length===2)lines.push([hits[0].p,hits[1].p]);else if(hits.length===4){const center=vs.reduce((a,b)=>a+b,0)/4>=level;if(center){lines.push([hits[0].p,hits[1].p],[hits[2].p,hits[3].p]);}else lines.push([hits[0].p,hits[3].p],[hits[1].p,hits[2].p]);}}
  const key=p=>`${Math.round(p.x/1e-5)},${Math.round(p.y/1e-5)}`,adj=new Map(),points=new Map();for(let i=0;i<lines.length;i++){for(const p of lines[i]){const k=key(p);points.set(k,p);if(!adj.has(k))adj.set(k,[]);adj.get(k).push(i);}}
  const used=new Set(),loops=[];for(let start=0;start<lines.length;start++){if(used.has(start))continue;const loop=[],first=lines[start][0];let prev=null,current=key(first),edgeId=start;loop.push(first);for(let guard=0;guard<lines.length+2;guard++){if(used.has(edgeId))break;used.add(edgeId);const line=lines[edgeId],next=key(line[0])===current?line[1]:line[0];loop.push(next);const nk=key(next);if(nk===key(first))break;const candidate=(adj.get(nk)??[]).find(i=>i!==edgeId&&!used.has(i));if(candidate===undefined)break;prev=current;current=nk;edgeId=candidate;}if(loop.length>30&&key(loop[0])===key(loop.at(-1)))loops.push(loop.slice(0,-1));}
  return loops;}
const levels=[.15,.30,.45,.60],found=levels.map(level=>{const loops=contoursAt(level).map(points=>({points,area:Math.abs(points.reduce((sum,p,i)=>sum+p.x*points[(i+1)%points.length].y-points[(i+1)%points.length].x*p.y,0)/2)})).sort((a,b)=>b.area-a.area);return{level,loops:loops.map(l=>({count:l.points.length,area:+l.area.toFixed(4)})),largest:loops[0]?.points};});
function path(points,cx){return points.map((p,i)=>`${i?'L':'M'}${(cx+p.x*212).toFixed(2)},${(270+p.y*212).toFixed(2)}`).join('')+'Z';}
let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="540" viewBox="0 0 1050 540"><style>.bg{fill:#e7dfcf}.card{fill:#fffdf7;stroke:#d8cebd}.outline{fill:none;stroke:#302820;stroke-width:3.4}.offset{fill:none;stroke:#98775d;stroke-width:1.7;stroke-linejoin:round}.title{font:16px system-ui;fill:#40362d}</style><rect class="bg" width="100%" height="100%"/><rect class="card" x="12" y="12" width="508" height="516" rx="10"/><rect class="card" x="530" y="12" width="508" height="516" rx="10"/><text class="title" x="266" y="38" text-anchor="middle">True inward distance offsets</text><text class="title" x="784" y="38" text-anchor="middle">Offset topology, levels .15 / .30 / .45 / .60</text><path class="outline" d="${path(outline,266)}"/>`;
for(const item of found){if(item.largest)svg+=`<path class="offset" d="${path(item.largest,266)}"/>`;}
svg+=`<path class="outline" d="${path(outline,784)}"/>`;for(const item of found){if(item.largest)svg+=`<path class="offset" d="${path(item.largest,784)}"/>`;}
svg+='</svg>';
await writeFile('docs/assets/heart-phase6c-distance-offsets.svg',svg);
console.log(JSON.stringify(found.map(({level,loops})=>({level,loops})),null,2));
