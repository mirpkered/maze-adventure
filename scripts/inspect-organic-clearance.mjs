import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createOrganicCircleMaze, organicWallGeometry } from '../src/organic-maze.js';
import { measureOrganicRegions } from '../src/organic-quality.js';
const folder = await mkdtemp(join(tmpdir(), 'maze-clearance-'));
try {
  const file=join(folder,'baseline.mjs');
  await writeFile(file,execFileSync('git',['show','adafeecc13eb72453d426ba21eedf4b90219f706:src/organic-maze.js'],{encoding:'utf8'}));
  const baseline=await import(pathToFileURL(file));
  const historical=[];
  for(let seed=0;seed<20;seed++) {
    const maze=baseline.createOrganicCircleMaze({seed});
    historical.push({seed,fingerprint:maze.layoutFingerprint,...measureOrganicRegions(maze,224)});
  }
  const old=baseline.createOrganicCircleMaze({seed:0}),current=createOrganicCircleMaze({seed:0});
  function pointDistance(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l)):0;return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);}
  function wallQuery(maze){
    if(maze.geometry.wallClearance)return p=>maze.geometry.wallClearance(p);
    const binSize=.1,bins=new Map();
    const walls=[...maze.geometry.wallPaths[0],...maze.geometry.boundaryPaths.flatMap(points=>points.slice(1).map((p,i)=>[points[i],p]))];
    for(const [a,b] of walls)for(let x=Math.floor((Math.min(a.x,b.x)-.1)/binSize);x<=Math.floor((Math.max(a.x,b.x)+.1)/binSize);x++)for(let y=Math.floor((Math.min(a.y,b.y)-.1)/binSize);y<=Math.floor((Math.max(a.y,b.y)+.1)/binSize);y++){const key=`${x},${y}`;if(!bins.has(key))bins.set(key,[]);bins.get(key).push([a,b]);}
    return p=>{let nearest=Infinity;for(const[a,b]of bins.get(`${Math.floor(p.x/binSize)},${Math.floor(p.y/binSize)}`)??[])nearest=Math.min(nearest,pointDistance(p,a,b));return nearest;};
  }
  const panels=[],measurements=[];
  for(const [index,maze]of [old,current].entries()){
    const wallDistance=wallQuery(maze),world=maze.geometry.worldViewRadius,scale=400/(world*2),map=p=>({x:(p.x+world)*scale,y:(p.y+world)*scale});
    const cells=[],step=.012;let blockedWithRoom=0,legal=0,visible=0,example=null;
    for(let y=-.94;y<=.94;y+=step)for(let x=-.94;x<=.94;x+=step){const p={x,y};if(Math.hypot(x,y)>.94||maze.geometry.distanceToPassage(p)>maze.geometry.halfWidth)continue;visible++;
      const allowed=maze.geometry.isLegalPoint(p),clear=wallDistance(p),fits=clear>=maze.geometry.pencilRadius+maze.geometry.inkRadius+.004;
      if(allowed)legal++;if(!allowed&&fits){blockedWithRoom++;example??={position:p,wallDistance:clear,passageDistance:maze.geometry.distanceToPassage(p)};}
      const q=map(p);if(allowed||fits)cells.push(`<rect x="${q.x}" y="${q.y}" width="${step*scale+.1}" height="${step*scale+.1}" fill="${allowed?'#83b9a1':'#e6a54a'}"/>`);
    }
    const render=index?organicWallGeometry(maze):baseline.organicWallGeometry(maze);
    const paths=[...render.boundaries,...render.walls].map(d=>`<path d="${d}" fill="none" stroke="#263c35" stroke-width="2.15"/>`).join('');
    let footprint='';if(example){const q=map(example.position);footprint=`<circle cx="${q.x}" cy="${q.y}" r="${(maze.geometry.pencilRadius+maze.geometry.inkRadius)*scale}" fill="none" stroke="#a83828" stroke-width="1.5"/>`;}
    panels.push(`<g transform="translate(${index*430+15},45)">${cells.join('')}${paths}${footprint}<text x="200" y="416" text-anchor="middle" font-size="15">${index?'Phase 4D: contour clearance':'Phase 4C: individual tube shrinkage'}</text></g>`);
    measurements.push({phase:index?'4D':'4C',seed:0,visibleRasterPoints:visible,legalRasterPoints:legal,blockedDespiteContourFootprintRoom:blockedWithRoom,example});
  }
  await writeFile(new URL('../docs/assets/ORGANIC_CIRCLE_PHASE4D_CLEARANCE.svg',import.meta.url),`<svg xmlns="http://www.w3.org/2000/svg" width="860" height="520" viewBox="0 0 860 520"><rect width="100%" height="100%" fill="#f5efdf"/><g font-family="sans-serif" fill="#263c35"><text x="20" y="28" font-size="19">Seed 0: actual legal pencil-center region and visible walls</text>${panels.join('')}<text x="20" y="492" font-size="13">Green: accepted center positions. Amber: footprint fits contour, but old collision rejects.</text><text x="20" y="511" font-size="13">Red circle: full reserved pencil + ink footprint at one rejected position. Sampling is diagnostic.</text></g></svg>`);
  await writeFile(new URL('../docs/ORGANIC_CIRCLE_PHASE4D_CLEARANCE.json',import.meta.url),JSON.stringify({baselineRevision:'adafeecc13eb72453d426ba21eedf4b90219f706',method:'20 historical seeds at 224-resolution with eight-connected complement regions; seed 0 .012-world-unit raster and contour-footprint probe',measurements,historical},null,2)+'\n');
  console.log(JSON.stringify(measurements,null,2));
} finally {
  if(dirname(resolve(folder))!==resolve(tmpdir()))throw new Error('Unexpected temporary directory');
  await rm(folder,{recursive:true});
}
