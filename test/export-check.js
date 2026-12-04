// Excel export from the Costing tab (Tools menu): the app's contract value, the GCS Summary sheet and the
// Summary sheet's TOTAL CONTRACT VALUE agree, for several fixtures; the Costing sheet has the lines.
// Usage: node test/export-check.js <built.html>
const fs=require('fs'),path=require('path');const {launch,openApp}=require('./harness');
const XLSX=require(path.join(process.env.NM||path.join(process.env.HOME,'tools/node_modules'),'xlsx'));
const html=process.argv[2];
const results=[];const ok=(name,cond,detail)=>results.push({name,pass:!!cond,detail});
const num=s=>parseFloat(String(s).replace(/[^0-9.\-]/g,''));
const tcvIn=rows=>{for(const r of rows){const i=r.findIndex(c=>typeof c==='string'&&/^TOTAL CONTRACT VALUE/.test(c));if(i>=0){const v=r.slice(i+1).find(c=>c!==''&&c!=null);if(v!==undefined)return typeof v==='number'?v:num(v);}}};
const FX=['01-flat-basic','02-nested-bom','03-multi-currency','06-outbound-distributed','10-sheets-headings'];
(async()=>{const b=await launch();
 for(const f of FX){
  const st=fs.readFileSync(path.join(__dirname,'fixtures',f+'.json'),'utf8');
  const {page,errors}=await openApp(b,html,st);
  await page.click('.pcw-nav .pcw-tab >> nth=1');await page.waitForTimeout(400);
  const header=num(await page.$eval('.pcw-header-total',e=>e.innerText));
  await page.click('[data-tool=menu]');await page.waitForTimeout(150);
  const [dl]=await Promise.all([page.waitForEvent('download',{timeout:20000}),page.click('[data-tool=excel]')]);
  const file='/tmp/gcs-export-'+f+'.xlsx';await dl.saveAs(file);
  const wb=XLSX.readFile(file);
  const rows=n=>XLSX.utils.sheet_to_json(wb.Sheets[n]||{},{header:1});
  const gcs=tcvIn(rows('GCS Summary')),sum=tcvIn(rows('Summary'));
  const lines=rows('Costing').length-1;
  const items=JSON.parse(st).items.filter(i=>i.type!=='heading').length;
  ok(f+': GCS Summary contract value = app header',Math.abs(gcs-header)<0.01,`${gcs} vs ${header}`);
  ok(f+': Summary sheet contract value = app header',Math.abs(sum-header)<0.01,`${sum} vs ${header}`);
  ok(f+': Costing sheet has every line',lines>=items,`${lines} rows, ${items} items`);
  const dealer=rows('Summary').find(r=>r[0]==='Dealer Margin %');
  const bad=[];wb.SheetNames.forEach(n=>rows(n).forEach(r=>r.forEach(c=>{if(/undefined|NaN|\[object|Infinity/.test(String(c)))bad.push(n+': '+c);})));
  ok(f+': no undefined / NaN cells in any sheet',bad.length===0,bad.slice(0,3).join(' | ')||'dealer '+(dealer&&dealer[1]));
  ok(f+': no page errors',errors.length===0,errors.join(' | '));
  await page.close();
 }
 await b.close();
 results.forEach(r=>console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.detail!==undefined?'  — '+r.detail:'')));
 console.log(`${results.filter(r=>r.pass).length}/${results.length} pass`);process.exit(results.every(r=>r.pass)?0:1);
})().catch(e=>{console.error(e);process.exit(1);});
