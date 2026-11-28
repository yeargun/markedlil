import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,existsSync} from 'node:fs';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyComparison} from '../scripts/build-comparison.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
test('three independently targeted builds have current artifact and config hashes',()=>{
 const data=verifyComparison(root);
 assert.deepEqual(data.objectives.map(row=>row.objective),['raw','gzip','brotli']);
 for(const row of data.objectives){
  assert.equal(row.metric,{raw:'raw',gzip:'gzip9',brotli:'brotli11'}[row.objective]);
  assert.equal(row.ratio,row.lilscript.sizes[row.metric]/row.original.sizes[row.metric]);
  assert.equal(row.original.sizes[row.metric],Math.min(...data.minifiers.map(m=>m.sizes[row.metric])));
  assert.ok(row.lilscript.buildSeconds>0);assert.ok(row.original.buildSeconds>0);
 }
});
test('public comparison describes current versus original and distinguishes build stages',()=>{
 const html=readFileSync(join(root,'site/index.html'),'utf8');
 const module=readFileSync(join(root,'site/objective-comparison.js'),'utf8');
 assert.match(html,/id="compression-comparison"/);assert.match(html,/id="objective-build-times"/);
 assert.match(module,/separate compilation targeting/);assert.match(module,/upstream package from its original TypeScript sources/);
 assert.doesNotMatch(html,/previous release|previous version|old compiler|earlier compiler|last release/i);
 const data=JSON.parse(readFileSync(join(root,'site/comparison.json'),'utf8'));
 assert.equal(data.schemaVersion,4);assert.ok(data.validation.checks>0);
 assert.ok(data.upstream.sharedExports.length>0);assert.ok(data.minifiers.length>=2);
});
test('built Pages artifact contains the current data and measured downloads',()=>{
 const data=JSON.parse(readFileSync(join(root,'site/comparison.json'),'utf8'));
 assert.equal(readFileSync(join(root,'_site/comparison.json'),'utf8'),readFileSync(join(root,'site/comparison.json'),'utf8'));
 for(const row of data.objectives)for(const item of [row.lilscript,row.original])assert.ok(existsSync(join(root,'_site',item.artifact)));
 for(const file of ['app.js','styles.css','objective-comparison.js','objective-comparison.css','runtime-comparison.js','runtime.json','.nojekyll'])assert.ok(existsSync(join(root,'_site',file)),file);
});

test('recorded runtime summaries match the original/current samples and timed artifacts',()=>{
 const data=verifyComparison(root);
 const runtime=JSON.parse(readFileSync(join(root,'site/runtime.json'),'utf8'));
 const median=values=>{
  const sorted=[...values].sort((a,b)=>a-b);const middle=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;
 };
 assert.ok(runtime.rows.length>=2);
 assert.equal(new Set(runtime.rows.map(row=>`${row.workload}/${row.engine}`)).size,runtime.rows.length);
 for(const row of runtime.rows){
  assert.equal(row.runs.length,runtime.method.freshPages);
  for(const run of row.runs){
   assert.equal(run.verifiedCases,660);
   for(const mode of ['standard','extendedWarmup']){
    for(const lane of ['original','lilscript']){
     const measured=run[mode][lane];
     assert.equal(measured.samples.length,mode==='standard'?7:16);
     // Batched samples are normalized after the median; allow floating-point rounding.
     assert.ok(Math.abs(measured.ms-median(measured.samples))<1e-10);
     assert.equal(measured.min,Math.min(...measured.samples));
     assert.equal(measured.max,Math.max(...measured.samples));
    }
   }
  }
  for(const mode of ['standard','extendedWarmup']){
   assert.equal(row[mode].originalMs,median(row.runs.map(run=>run[mode].original.ms)));
   assert.equal(row[mode].lilscriptMs,median(row.runs.map(run=>run[mode].lilscript.ms)));
   assert.equal(row[mode].timeReductionPercent,100*(1-row[mode].lilscriptMs/row[mode].originalMs));
  }
 }
 assert.equal(data.validation.checks,38127);
 const html=readFileSync(join(root,'site/index.html'),'utf8');
 assert.match(html,/id="recorded-runtime"/);
 assert.doesNotMatch(readFileSync(join(root,'site/app.js'),'utf8'),/name: "Official parse path"/);
});

test('live verification retains its controls and the checked corpus',()=>{
 const html=readFileSync(join(root,'site/index.html'),'utf8');
 for(const id of ['verify-run','verify-status','verify-out'])assert.ok(html.includes(`id="${id}"`));
 const corpus=JSON.parse(readFileSync(join(root,'_site/corpus.json'),'utf8'));
 assert.equal(corpus.cases.length,660);assert.equal(corpus.pass,corpus.total);
});
