import { writeFile } from 'node:fs/promises';
import { createOrganicCircleMaze, serializeOrganicCircleMaze, hydrateOrganicCircleMaze, organicWallGeometry } from '../src/organic-maze.js';
const samples=[];
for(let seed=0;seed<20;seed++) {
  globalThis.gc?.(); const heapBefore=process.memoryUsage().heapUsed;
  const began=performance.now(),maze=createOrganicCircleMaze({seed,selectionMode:'chosen'}),generationMs=performance.now()-began;
  const started=performance.now(),payload=serializeOrganicCircleMaze(maze),cloned=structuredClone(payload),serializationAndCloneMs=performance.now()-started;
  const hydrateStart=performance.now(),hydrated=hydrateOrganicCircleMaze(cloned),hydrationMs=performance.now()-hydrateStart;
  const renderStart=performance.now(),render=organicWallGeometry(hydrated),renderPreparationMs=performance.now()-renderStart;
  const probes=10000,queryStart=performance.now();let legalQueries=0;
  for(let index=0;index<probes;index++){
    const angle=index*2.399963229728653,radius=Math.sqrt((index+.5)/probes)*.94;
    legalQueries+=Number(hydrated.geometry.isLegalPoint({x:Math.cos(angle)*radius,y:Math.sin(angle)*radius}));
  }
  const collisionQueryUs=(performance.now()-queryStart)*1000/probes;
  globalThis.gc?.(); const heapAfter=process.memoryUsage().heapUsed;
  samples.push({seed,fingerprint:maze.layoutFingerprint,generationMs,serializationAndCloneMs,hydrationMs,renderPreparationMs,collisionQueryUs,legalQueries,payloadBytes:Buffer.byteLength(JSON.stringify(payload)),wallPathCharacters:render.walls[0].length,wallPaths:render.walls.length,boundaryPaths:render.boundaries.length,retainedHeapDeltaBytes:heapAfter-heapBefore});
}
const summary={};for(const key of ['generationMs','serializationAndCloneMs','hydrationMs','renderPreparationMs','collisionQueryUs','payloadBytes','wallPathCharacters','retainedHeapDeltaBytes']){const values=samples.map(s=>s[key]).sort((a,b)=>a-b);summary[key]={mean:values.reduce((a,b)=>a+b,0)/values.length,p95:values[Math.floor((values.length-1)*.95)],max:values.at(-1)};}
const report={environment:`${process.platform} ${process.arch}; Node ${process.version}`,method:'20 sequential workstation seeds; structuredClone costs are not browser postMessage transfer measurements; heap delta uses optional explicit GC and is only an approximate runtime observation',explicitGc:typeof globalThis.gc==='function',summary,samples};
await writeFile(new URL('../docs/ORGANIC_CIRCLE_PHASE4D_PERFORMANCE.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report.summary,null,2));
