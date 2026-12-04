// The GCS fork ignores the PCW's browser data and leaves it untouched, and still opens a PCW .pcw file.
// Usage: node test/isolation.js <built.html>
const fs=require('fs'),os=require('os'),path=require('path');const {launch,openApp}=require('./harness');
const html=process.argv[2];
const results=[];const ok=(name,cond,detail)=>results.push({name,pass:!!cond,detail});
const pcwState=fs.readFileSync(__dirname+'/fixtures/02-nested-bom.json','utf8');
const total=p=>p.$eval('.pcw-header-total',e=>e.innerText).catch(()=>'');
(async()=>{const b=await launch();
 // reference: the same project loaded as GCS state
 const ref=await openApp(b,html,pcwState);await ref.page.click('.pcw-nav .pcw-tab >> nth=1');await ref.page.waitForTimeout(300);
 const refTotal=await total(ref.page);await ref.page.close();
 const extra={'pcw-state-v1':pcwState,'pcw-dark-mode':'true','pcw-col-order':'["partNo"]'};
 const {page,errors}=await openApp(b,html,'',{extraStorage:extra});
 await page.click('.pcw-nav .pcw-tab >> nth=1');await page.waitForTimeout(300);
 const openTotal=await total(page);
 ok('starts empty (does not load the PCW project)',openTotal!==refTotal,openTotal+' vs PCW '+refTotal);
 ok('PCW dark mode not applied',!(await page.evaluate(()=>document.documentElement.outerHTML.includes('pcw-dark')||/dark/.test(document.body.className))));
 await page.click('.pcw-nav .pcw-tab >> nth=0');
 await page.fill('input[placeholder^="e.g. Riceland"]','Fork project');await page.waitForTimeout(31500); // browser autosave runs after 30 s
 const keys=await page.evaluate(()=>Object.keys(localStorage).sort());
 ok('autosave writes only gcs-* keys (plus the 3 PCW keys)',keys.filter(k=>!k.startsWith('gcs-')).join()==='pcw-col-order,pcw-dark-mode,pcw-state-v1',keys.join(','));
 ok('autosave saved the edit under gcs-state-v1',await page.evaluate(()=>(localStorage.getItem('gcs-state-v1')||'').includes('Fork project')));
 ok('PCW state untouched',await page.evaluate(s=>localStorage.getItem('pcw-state-v1')===s,pcwState));
 ok('PCW dark mode / column order untouched',await page.evaluate(()=>localStorage.getItem('pcw-dark-mode')==='true'&&localStorage.getItem('pcw-col-order')==='["partNo"]'));
 const tmp=path.join(os.tmpdir(),'Q-PARTS.pcw');fs.writeFileSync(tmp,pcwState);
 await page.click('[data-hm=save]');
 const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.click('[data-hm=save-open]')]);
 const accepts=await chooser.element().evaluate(e=>e.accept);
 ok('Open accepts .gcs and .pcw',/\.gcs/.test(accepts)&&/\.pcw/.test(accepts),accepts);
 await chooser.setFiles(tmp);await page.waitForTimeout(1200);
 await page.click('.pcw-nav .pcw-tab >> nth=1').catch(()=>{});await page.waitForTimeout(300);
 const after=await total(page);
 ok('opened .pcw file gives the same total',after===refTotal,after+' vs '+refTotal);
 ok('no page errors',errors.length===0,errors.join(' | '));
 await b.close();
 results.forEach(r=>console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.detail!==undefined?'  — '+r.detail:'')));
 console.log(`${results.filter(r=>r.pass).length}/${results.length} pass`);process.exit(results.every(r=>r.pass)?0:1);
})().catch(e=>{console.error(e);process.exit(1);});
