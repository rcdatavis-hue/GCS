// Summary tab: the HTML export (download) and the print/PDF report (hidden iframe) both carry the app's contract value.
// Usage: node test/export-html.js <built.html>
const fs=require('fs'),path=require('path');const {launch,openApp}=require('./harness');
const html=process.argv[2];
const results=[];const ok=(name,cond,detail)=>results.push({name,pass:!!cond,detail});
const FX=['01-flat-basic','03-multi-currency','10-sheets-headings'];
(async()=>{const b=await launch();
 for(const f of FX){
  const {page,errors}=await openApp(b,html,fs.readFileSync(path.join(__dirname,'fixtures',f+'.json'),'utf8'));
  // capture the print iframe instead of printing
  await page.evaluate(()=>{const ap=document.body.appendChild.bind(document.body);document.body.appendChild=el=>{const r=ap(el);
    if(el.tagName==='IFRAME'){el.contentWindow.print=()=>{};setTimeout(()=>{try{el.contentWindow.print=()=>{};window.__pdfHtml=el.contentDocument.documentElement.outerHTML;}catch(e){window.__pdfHtml='ERR '+e;}},100);}return r;};});
  await page.click('.pcw-nav .pcw-tab >> nth=1');await page.waitForTimeout(300);
  const header=(await page.$eval('.pcw-header-total',e=>e.innerText)).split(' ')[0];
  await page.click('.pcw-nav .pcw-tab >> nth=4');await page.waitForTimeout(400);
  const btn=page.locator('button',{hasText:'HTML'}).first();
  ok(f+': HTML export button',await btn.count());
  const [d]=await Promise.all([page.waitForEvent('download',{timeout:8000}).catch(()=>null),btn.click()]);
  const t=d?fs.readFileSync(await d.path(),'utf8'):'';
  ok(f+': HTML export downloads',!!d,d&&d.suggestedFilename());
  ok(f+': HTML export shows contract value '+header,t.includes(header)&&/contract value/i.test(t));
  await page.click('[data-hm=save]');await page.click('[data-hm=save-pdf]');await page.waitForTimeout(700);
  const p=await page.evaluate(()=>window.__pdfHtml||'');
  ok(f+': PDF report built',p.length>2000,p.length+' chars');
  ok(f+': PDF report shows TOTAL CONTRACT VALUE '+header,/TOTAL CONTRACT VALUE/.test(p)&&p.includes(header));
  ok(f+': no undefined / NaN in exports',!/>\s*(undefined|NaN)|undefined%|NaN%/.test(t+p));
  ok(f+': no page errors',errors.length===0,errors.join(' | '));
  await page.close();
 }
 await b.close();
 results.forEach(r=>console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.detail!==undefined?'  — '+r.detail:'')));
 console.log(`${results.filter(r=>r.pass).length}/${results.length} pass`);process.exit(results.every(r=>r.pass)?0:1);
})().catch(e=>{console.error(e);process.exit(1);});
