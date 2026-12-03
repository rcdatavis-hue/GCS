// v0.28 fixes from the external review: one contract total in every export, CIT line taxes removed, markup range,
// approval hash v2, undated quotes, excluded options and project freight, pinned cost location, same-date
// tie-break, cost jumps, nested lines' markup.
// Usage: node test/review-fixes.js <built.html>
const fs = require('fs'), path = require('path'); const { launch, openApp } = require('./harness');
const XLSX = require(path.join(process.env.NM || path.join(process.env.HOME, 'tools/node_modules'), 'xlsx'));
const html = process.argv[2];
const results = []; const ok = (name, cond, detail) => results.push({ name, pass: !!cond, detail });
const base = JSON.parse(fs.readFileSync(__dirname + '/fixtures/01-flat-basic.json', 'utf8'));
const mk = (o = {}) => { const st = JSON.parse(JSON.stringify(base)); st.gcsFormat = 1; Object.assign(st, o); return st; };
const line = (id, o) => ({ id, type: 'item', parentId: null, sheetId: 'main', partNumber: 'P' + id, description: 'Line ' + id, supplier: 'S', qty: 1, unitCost: 100, ccy: 'USD', source: 'Quotation', costDate: '2026-11-01', ...o });
const num = t => parseFloat(String(t).replace(/[^\d.\-]/g, ''));

(async () => {
  const b = await launch();
  // ── 1. one contract total: header, report, approval email, XLSX ──
  {
    const st = mk({ costingSheets: [{ id: 'main', name: 'Plant Section 1' }] });
    st.items = [line('A', { unitCost: 1234 }), line('B', { unitCost: 567 })];
    const { page, errors } = await openApp(b, html, JSON.stringify(st));
    const header = num(await page.$eval('.pcw-header-total', e => e.innerText));
    await page.click('.pcw-nav .pcw-tab >> text=Summary'); await page.waitForSelector('[data-summary=actions]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-summary=actions] button[title^="Self-contained HTML"]')]);
    const rep = fs.readFileSync(await dl.path(), 'utf8');
    const m = rep.match(/TOTAL CONTRACT VALUE<\/strong><\/td><td class="mono right">([\d,\.]+)/);
    ok('report: Financial Summary total equals the header contract value', m && num(m[1]) === header, `${m && m[1]} vs ${header}`);
    ok('report: no "GRAND TOTAL" row; line sales labelled as such', !/>GRAND TOTAL</.test(rep) && /LINE SALES TOTAL/.test(rep) && /Contract value<\/strong><\/td><td class="mono"><strong>[\d,\.]+/.test(rep));
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-summary=actions] button[title^="Draft approval email"]')]);
    const eml = fs.readFileSync(await dl2.path(), 'utf8');
    const em = eml.match(/Contract value: \w+ ([\d,\.]+)/);
    ok('approval email: contract value matches, subject too', em && num(em[1]) === header && !/Grand Total:/.test(eml) && new RegExp(`Subject:[^\\n]*${em && em[1].replace(/\./g, '\\.')}`).test(eml), em && em[1]);
    const xbytes = await page.evaluate(async () => { const r = await window.__gcsExportExcelBytes(); return r ? Array.from(new Uint8Array(r)) : null; }).catch(() => null);
    if (xbytes) {
      const wb = XLSX.read(Buffer.from(xbytes));
      const sumRows = XLSX.utils.sheet_to_json(wb.Sheets['Summary'], { header: 1 });
      const tcv = sumRows.find(r => r[0] === 'TOTAL CONTRACT VALUE');
      const gs = XLSX.utils.sheet_to_json(wb.Sheets['GCS Summary'], { header: 1 }).find(r => r[0] === 'TOTAL CONTRACT VALUE');
      ok('XLSX: Summary and GCS Summary sheets carry the same contract value', tcv && gs && num(tcv[1]) === header && num(gs[1]) === header, JSON.stringify([tcv, gs && gs[1]]));
      ok('XLSX: no "Grand Total" row left in the Summary sheet', !sumRows.some(r => r[0] === 'Grand Total'));
    } else ok('XLSX export reachable', false, 'no __gcsExportExcelBytes hook');
    ok('no page errors (exports)', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  // ── 2. CIT: no line-level Brazilian taxes ──
  {
    const st = mk({ costingSheets: [{ id: 'main', name: 'Plant Section 1' }] }); st.project = { ...st.project, bu: 'CIT' };
    st.items = [line('A')];
    const { page, errors } = await openApp(b, html, JSON.stringify(st));
    const tabs = await page.$$eval('.pcw-nav .pcw-tab', x => x.map(e => e.innerText).join('|'));
    ok('CIT project: no Brazilian import / sales tax tabs', !/Brazil|Import Tax|Sales Tax/i.test(tabs), tabs);
    await page.click('.pcw-nav .pcw-tab >> nth=1'); await page.waitForSelector('[data-cell="A-partNo"]');
    const th = await page.$$eval('thead th', x => x.map(e => e.innerText).join('|'));
    ok('CIT project: no Imported / AFRMM / w-Tax columns', !/AFRMM|W\/ TAX|IMPORTED/i.test(th), th);
    ok('CIT project: no "with sales taxes" figure in the header', !/w\/ ?Tax|with tax/i.test(await page.$eval('header', e => e.innerText)));
    await page.click('.pcw-nav .pcw-tab >> nth=0');
    ok('Setup explains CIT taxes are not calculated yet', !!(await page.$('[data-setup=cit-note]')));
    ok('no page errors (CIT)', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  // ── 3. markup range, hash v2, nested markup ──
  {
    const st = mk({ costingSheets: [{ id: 'main', name: 'Plant Section 1' }] });
    st.items = [line('A', { markupLevel: 'CUSTOM', margin: 30 }), line('B', { markupLevel: 'CUSTOM', margin: 120 }), line('C'), line('D', { parentId: 'C', margin: 50, markupLevel: 'CUSTOM' })];
    const { page, errors } = await openApp(b, html, JSON.stringify(st));
    await page.click('.pcw-nav .pcw-tab >> nth=1'); await page.waitForSelector('[data-cell="A-margin"]');
    const tryPct = async v => { await page.click('[data-cell="A-margin"]'); await page.waitForTimeout(150); await page.keyboard.press('Control+A'); await page.keyboard.type(String(v)); await page.keyboard.press('Tab'); await page.waitForTimeout(250); return page.$eval('[data-cell="A-margin"]', e => e.value); };
    const v100 = await tryPct(100);
    const note = await page.$eval('#gcs-notify', e => e.textContent).catch(() => '');
    const vNeg = await tryPct(-5);
    const v45 = await tryPct(45);
    ok('custom markup 100% refused with a message (value kept)', num(v100) === 30 && /0% to 99\.99%/.test(note), `${v100} / ${note}`);
    ok('negative custom markup refused', num(vNeg) === 30, vNeg);
    ok('a valid markup still goes in', num(v45) === 45, v45);
    await page.waitForTimeout(1500);
    const errs = await page.evaluate(() => [...document.querySelectorAll('tr[data-item-id="B"]')].map(e => getComputedStyle(e).borderLeftColor).join());
    ok('existing 120% line flagged as an error (red bar)', /239, 68, 68/.test(errs), errs);
    ok('nested line shows "on parent" instead of a markup box', !!(await page.$('[data-markup-on-parent="D"]')) && !(await page.$('[data-cell="D-margins"]')));
    const tabTable = await page.evaluate(async () => {
      if (!crypto.subtle) Object.defineProperty(crypto, 'subtle', { value: { digest: async (alg, data) => new Uint8Array(data).buffer } }); // test origin is http: stand-in digest (identity) keeps payload differences visible
      const proj = { rev: '0', sellCcy: 'USD', rates: { USD: 1, EUR: 0.9 } };
      const items = [{ id: 'x', type: 'item', partNumber: 'P', qty: 1, unitCost: 10, supplier: 'A', ccy: 'USD', source: 'Quotation' }];
      const h1 = await computeApprovalHash(proj, items, 100, []);
      const h2 = await computeApprovalHash(proj, [{ ...items[0], supplier: 'B' }], 100, []);
      const h3 = await computeApprovalHash(proj, [{ ...items[0], ccy: 'EUR' }], 100, []);
      const h4 = await computeApprovalHash(proj, [{ ...items[0], source: 'Estimate' }], 100, []);
      const h5 = await computeApprovalHash({ ...proj, rates: { USD: 1, EUR: 0.8 } }, items, 100, []);
      const o1 = await computeApprovalHash(proj, items, 100, [], 1), o2 = await computeApprovalHash(proj, [{ ...items[0], supplier: 'B' }], 100, [], 1);
      const old = await checkApprovalIntegrity({ stateHash: o1 }, proj, items, 100, []);
      return { sup: h1 !== h2, ccy: h1 !== h3, src: h1 !== h4, rates: h1 !== h5, v1same: o1 === o2, old, cur: APPROVAL_HASH_VERSION };
    });
    ok('approval hash v2 changes with supplier, currency, source and rates', tabTable.sup && tabTable.ccy && tabTable.src && tabTable.rates && tabTable.cur === 2, JSON.stringify(tabTable));
    ok('approvals made before v0.28 still verify with the v1 hash', tabTable.v1same && tabTable.old === 'match', JSON.stringify(tabTable));
    // tab markup table refuses 100
    await page.click('[data-gcs="tab-strip"]'); await page.waitForSelector('[data-markup-level]');
    const lvl = await page.$eval('[data-markup-level]', e => e.getAttribute('data-markup-level'));
    const before = await page.$eval(`[data-markup-level="${lvl}"]`, e => e.value);
    await page.click(`[data-markup-level="${lvl}"]`); await page.waitForTimeout(150); await page.keyboard.press('Control+A'); await page.keyboard.type('100'); await page.keyboard.press('Tab'); await page.waitForTimeout(250);
    ok('tab markup table refuses 100%', (await page.$eval(`[data-markup-level="${lvl}"]`, e => e.value)) === before, before);
    ok('no page errors (markup)', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  // ── 4. excluded options and project freight ──
  {
    const st = mk({ costingSheets: [{ id: 'main', name: 'Plant Section 1' }, { id: 'opt', name: 'Option A', type: 'option', include: false }] });
    st.items = [line('A', { unitCost: 100, costDate: '' })];
    st.freight = { ...(st.freight || {}), inbound: [{ id: 'f1', desc: 'Sea', cost: 40, ccy: 'USD' }], outbound: [] };
    const landedA = async st2 => { const { page } = await openApp(b, html, JSON.stringify(st2)); const v = await page.evaluate(() => new Promise(r => setTimeout(r, 300))).then(() => page.evaluate(() => { const fn = window.__gcsLanded; return fn ? fn('A') : null; })); await page.close(); return v; };
    const l1 = await landedA(st);
    const st2 = JSON.parse(JSON.stringify(st)); st2.items.push({ ...line('O', { unitCost: 100, costDate: '' }), sheetId: 'opt' });
    const l2 = await landedA(st2);
    const st3 = JSON.parse(JSON.stringify(st2)); st3.costingSheets[1].include = true;
    const l3 = await landedA(st3);
    ok('base line landed 140 with $40 freight', l1 === 140, l1);
    ok('adding an excluded option leaves the base at 140', l2 === 140, l2);
    ok('an included option shares the freight (base 120)', l3 === 120, l3);
  }
  // ── 4b. scorecard: undated quotations are not "recent" ──
  {
    const st = mk({ costingSheets: [{ id: 'main', name: 'Plant Section 1' }] });
    st.items = [line('A', { unitCost: 900, costDate: '' }), line('B', { unitCost: 100, costDate: '' })];
    const { page } = await openApp(b, html, JSON.stringify(st)); await page.waitForTimeout(300);
    const sg = await page.evaluate(() => window.__gcsScorecardSuggest());
    ok('scorecard: undated quotations do not count as recently quoted (no "High")', sg && sg.recentQuotedPct === 0 && sg.undatedQuotedPct === 100 && sg.costingConfidence !== 'High', JSON.stringify(sg && { r: sg.recentQuotedPct, u: sg.undatedQuotedPct, c: sg.costingConfidence }));
    await page.close();
    const st2 = JSON.parse(JSON.stringify(st)); st2.items.forEach(i => { i.costDate = '2026-10-01'; });
    const p2 = (await openApp(b, html, JSON.stringify(st2))).page; await p2.waitForTimeout(300);
    const sg2 = await p2.evaluate(() => window.__gcsScorecardSuggest());
    ok('scorecard: dated recent quotations still give High', sg2 && sg2.costingConfidence === 'High', JSON.stringify(sg2 && sg2.costingConfidence));
    await p2.close();
  }
  // ── 5. feed: same-date tie-break, cost jumps, pinned cost location, undated quotes ──
  {
    const st = mk({ costingSheets: [{ id: 'main', name: 'Plant Section 1' }] }); st.items = [line('A')];
    const { page, errors } = await openApp(b, html, JSON.stringify(st));
    const FEED = {
      purchaseOrders: [
        { itemNo: 'TIE', unitPrice: 10, date: '2026-03-01', supplierName: 'First row', poNo: '4500100', qty: 1, db: 'CIW' },
        { itemNo: 'TIE', unitPrice: 12, date: '2026-03-01', supplierName: 'Higher doc', poNo: '4500200', qty: 1, db: 'CIW' },
        { itemNo: 'JUMP', unitPrice: 50, date: '2025-01-01', supplierName: 'Old', poNo: '4500001', qty: 1, db: 'CIW' },
        { itemNo: 'JUMP', unitPrice: 400, date: '2026-02-01', supplierName: 'New', poNo: '4500002', qty: 8, db: 'CIW' },
        { itemNo: 'PIN', unitPrice: 100, date: '2026-01-01', supplierName: 'Ciw Co', poNo: '4500010', qty: 1, db: 'CIW' },
        { itemNo: 'PIN', unitPrice: 150, date: '2026-06-01', supplierName: 'Cit Co', poNo: '4500011', qty: 1, db: 'CIT' },
      ],
      purchaseQuotes: [],
    };
    const r = await page.evaluate(async FEED => {
      DataService.__seedSheets(FEED); DataService.isConnected = () => true;
      const tie = await DataService.getLatestCost('TIE');
      const jump = await DataService.getLatestCost('JUMP');
      const jp = gcsCostFillPatch({ unitCost: 0, ccy: 'USD' }, jump, null, {});
      const jItem = { unitCost: jp.unitCost, _autoCost: true, costRef: jp.costRef };
      const byBu = await DataService.getLatestCostByBU('PIN');
      const ciw = byBu.find(x => x.bu === 'CIW');
      const picked = { partNumber: 'PIN', unitCost: 0, ccy: 'USD', ...gcsCostFillPatch({ partNumber: 'PIN', unitCost: 0, ccy: 'USD' }, ciw, null, { force: true, explicit: true }) };
      const lcRefresh = await gcsFeedLatestCost('PIN', picked);
      const afterRefresh = gcsCostFillPatch(picked, lcRefresh, null, { force: true });
      const strayLatest = await DataService.getLatestCost('PIN');
      const stray = gcsCostFillPatch(picked, strayLatest, null, { force: true });
      const typed = gcsManualCostPatch(picked, { unitCost: 99 });
      return { tie, jump: gcsCostJump(jItem), picked: { pin: picked.costPinBu, cost: picked.unitCost }, refresh: afterRefresh && afterRefresh.unitCost, stray, typedPin: typed.costPinBu };
    }, FEED);
    ok('same date, same sheet: highest document number wins', r.tie && r.tie.docNo === '4500200' && r.tie.unitCost === 12, JSON.stringify(r.tie));
    ok('8× jump on the previous PO is flagged', r.jump && r.jump.ratio === 8 && r.jump.prev.cost === 50, JSON.stringify(r.jump));
    ok('picking CIW pins it', r.picked.pin === 'CIW' && r.picked.cost === 100, JSON.stringify(r.picked));
    ok('refresh keeps the pinned CIW cost (not the newer CIT 150)', r.refresh === 100 && r.stray === null, JSON.stringify(r));
    ok('typing a cost clears the pin', r.typedPin === null);
    ok('no page errors (feed)', errors.length === 0, errors.join(' | '));
    await page.close();
  }
  await b.close();
  results.forEach(r => console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.detail !== undefined ? '  — ' + r.detail : '')));
  console.log(`${results.filter(r => r.pass).length}/${results.length} pass`); process.exit(results.every(r => r.pass) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
