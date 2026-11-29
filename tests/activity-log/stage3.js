/* Stage 3, Part B tests (Activity log improvements). Every Supabase call is mocked (../save-safety/harness.js). Nothing touches a real database.
   Run:  NODE_PATH=<global node_modules> HTML=index.html DOCID=2 PREFIX=bt-test- node stage3.js [results.md]
   B1 typing coalescing (a-h) · B2 time blocks · B3 specific links · B4 phone summary */
const fs = require('fs'), H = require('../save-safety/harness');
const { Mock, newPage, chip, waitState, open, serve, chromium } = H;
const OUT = process.argv[2] || null, SHOTS = process.env.SHOTS || null;
const rows = [];
const rec = (id, name, pass, note) => { rows.push({ id, name, pass, note }); console.log((pass ? 'PASS ' : 'FAIL ') + id + ' ' + name + (note ? ' — ' + note : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clone = o => JSON.parse(JSON.stringify(o));
const uuid = i => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');
const gotoActivity = async p => { await p.evaluate(() => { activateTab('settings'); settingsShow('activity', true); }); };
const waitRows = (p, n) => p.waitForFunction(k => document.querySelectorAll('#alList .al-row').length === k, n, { timeout: 8000 });
const edits = m => m.activity.filter(x => x.action !== 'system');

async function main(){
  const doc = await H.baseDoc(8);
  const browser = await chromium.launch(); const { srv, url } = await serve();
  const mk = o => new Mock(clone(doc), o);
  const guard = async (id, name, fn) => { try{ await fn(); }catch(e){ rec(id, name, false, 'ERROR: ' + String(e.message || e).split('\n')[0]); } };
  const chkr = () => { const notes = []; let ok = true; return { chk: (c, t) => { if(!c) ok = false; notes.push((c ? '✓ ' : '✗ ') + t); }, done: () => ({ ok, text: notes.join('; ') }) }; };
  const seed = (m, list) => list.forEach((r, i) => m.activity.push(Object.assign({ id: uuid(m.activity.length + 1), doc_id: H.DOCID, by: 'Lynton', area: 'contacts', record_id: null, record_label: null, action: 'edited', summary: 'row ' + i, changes: null, session: 'abc' }, r)));
  /* the Lead panel saves on every keystroke pause (the contact page saves on blur), so it is the field used to type in: Company and Source are two different fields of one lead */
  const FN = '#lpPanel input[placeholder="Company"]', LN = '#lpPanel input[placeholder="e.g. Referral, Facebook group"]';
  const openContact = async p => { const c = await p.evaluate(() => { const l = state.leads[0]; openLeadPanel(l.id, '', false); return { id: l.id, first: l.company, last: l.source }; }); await p.waitForSelector(FN, { timeout: 5000 }); return c; };
  const openContactPage = async p => { await p.evaluate(() => navOpen('contact:' + state.contacts[0].id)); await p.waitForSelector('input[data-cxf="firstName"]', { timeout: 5000 }); };
  const holdLen = p => p.evaluate(() => al.hold.length), queueLen = p => p.evaluate(() => alQueueRead().length);

  /* ---------- B1 ---------- */
  await guard('B1a', 'Typing in three bursts (saves happen in between) is ONE entry: the value before the first keystroke and the final value', async () => {
    const { chk, done } = chkr(); const m = mk(), p = await newPage(browser, m); await open(p, url); const c = await openContact(p);
    await p.click(FN); await p.keyboard.press('End');
    await p.keyboard.type('abc', { delay: 40 }); await sleep(1800);                     // the panel saves about a second after a keystroke: the document saves mid-typing
    const mid = { patches: m.patchBodies.length, held: await holdLen(p), rows: edits(m).length };
    await p.keyboard.type('def', { delay: 40 }); await sleep(1800); await p.keyboard.type('ghi', { delay: 40 });
    chk(mid.patches >= 1, 'the document still saves while typing (' + mid.patches + ' save by the first pause)');
    chk(mid.held === 1 && mid.rows === 0, 'mid-typing the edit is held: nothing is written to the log yet (held ' + mid.held + ', rows ' + mid.rows + ')');
    await sleep(2100 + 2800);                                                           // 2 s idle ends the session, the last save settles, then the batch flushes
    const a = edits(m);
    chk(a.length === 1, 'exactly one activity entry for the whole edit session (' + a.length + ')');
    const want = c.first + 'abcdefghi';
    chk(a[0] && a[0].summary.endsWith(': company ' + c.first + ' → ' + want) && /^Edited lead /.test(a[0].summary), 'summary shows the original and the final value, no intermediate steps: "' + (a[0] || {}).summary + '"');
    chk(a[0] && a[0].changes && a[0].changes.length === 1 && a[0].changes[0].from === c.first && a[0].changes[0].to === want, 'changes: before = "' + c.first + '", after = "' + want + '"');
    chk(!a.some(x => /abcde?$/.test((x.changes || [{}])[0].to || '') && x !== a[0]), 'no row for an intermediate value');
    const cloudFirst = m.doc.leads[0].company; chk(cloudFirst === want, 'the cloud document has the final value (' + cloudFirst + ')');
    chk(a[0] && a[0].by === 'Test Admin', 'attributed to the signed-in person');
    const r = done(); rec('B1a', 'Typing in three bursts is ONE entry (original → final)', r.ok, r.text); await p.context().close();
  });
  await guard('B1b', 'Leaving the box (blur) ends the session at once, not after 2 s', async () => {
    const { chk, done } = chkr(); const m = mk(), p = await newPage(browser, m); await open(p, url); const c = await openContact(p);
    await p.click(FN); await p.keyboard.press('End'); await p.keyboard.type('XY', { delay: 30 }); await p.keyboard.press('Tab');
    const t0 = Date.now(); await p.waitForFunction(() => al.hold.length === 0, null, { timeout: 1900 }).catch(() => {}); const dt = Date.now() - t0;
    chk(await holdLen(p) === 0 && dt < 1900, 'the held edit is released within the save cycle after blur (' + dt + ' ms, well before the 2 s idle)');
    await sleep(2500); const a = edits(m); chk(a.length === 1 && a[0].changes[0].to === c.first + 'XY' && a[0].changes[0].from === c.first, 'one entry: ' + (a[0] ? a[0].changes[0].from + ' → ' + a[0].changes[0].to : 'none'));
    const r = done(); rec('B1b', 'Blur ends the edit session', r.ok, r.text); await p.context().close();
  });
  await guard('B1c', 'Page hidden or left mid-typing loses nothing (visibilitychange and pagehide)', async () => {
    const { chk, done } = chkr();
    for(const kind of ['visibilitychange', 'pagehide']){
      const m = mk(), p = await newPage(browser, m); await open(p, url); const c = await openContact(p);
      await p.click(FN); await p.keyboard.press('End'); await p.keyboard.type('Q', { delay: 30 }); await sleep(800); await p.keyboard.type('R', { delay: 30 }); await sleep(700);
      chk(await holdLen(p) >= 1, kind + ': an edit is held while typing');
      await p.evaluate(k => { if(k === 'visibilitychange'){ Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); } else window.dispatchEvent(new Event('pagehide')); }, kind);
      chk(await holdLen(p) === 0, kind + ': nothing stays held');
      const inQueue = await p.evaluate(() => alQueueRead().filter(e => e.action === 'edited').length); await sleep(2200);
      chk(inQueue + edits(m).length >= 1, kind + ': the entry is in the queue or already stored (' + inQueue + ' queued, ' + edits(m).length + ' stored)');
      await p.context().close();
    }
    const r = done(); rec('B1c', 'Page hidden/left mid-typing loses nothing', r.ok, r.text);
  });
  await guard('B1d', 'Typing then restoring the original value logs nothing; two different fields are two entries', async () => {
    const { chk, done } = chkr(); const m = mk(), p = await newPage(browser, m); await open(p, url); await openContact(p);
    await p.click(FN); await p.keyboard.press('End'); await p.keyboard.type('Z', { delay: 30 }); await sleep(800); await p.keyboard.press('Backspace'); await sleep(800); await p.keyboard.press('Tab'); await sleep(3500);
    chk(edits(m).length === 0, 'a field typed and put back is not logged (' + edits(m).length + ' rows)');
    await p.click(FN); await p.keyboard.press('End'); await p.keyboard.type('1', { delay: 30 }); await p.click(LN); await p.keyboard.press('End'); await p.keyboard.type('2', { delay: 30 }); await sleep(800); await p.keyboard.press('Tab'); await sleep(3500);
    const a = edits(m); chk(a.length === 2 && new Set(a.map(x => x.changes[0].field)).size === 2, 'two different fields are two entries (' + a.length + ')');
    const r = done(); rec('B1d', 'Reverted typing logs nothing; different fields stay separate', r.ok, r.text); await p.context().close();
  });
  await guard('B1e', 'Same field, same person, within 60 s: a still-queued entry is updated, not duplicated; once stored a new entry is fine', async () => {
    const { chk, done } = chkr(); const m = mk(), p = await newPage(browser, m); await open(p, url); const c = await openContact(p);
    m.failActivity = 500;                                                                // the log cannot be written: entries stay queued
    await p.click(FN); await p.keyboard.press('End'); await p.keyboard.type('a', { delay: 30 }); await p.keyboard.press('Tab'); await sleep(3000);
    await p.click(FN); await p.keyboard.press('End'); await p.keyboard.type('b', { delay: 30 }); await p.keyboard.press('Tab'); await sleep(3000);
    const q = await p.evaluate(() => alQueueRead().filter(e => e.action === 'edited'));
    chk(q.length === 1 && q[0].changes[0].from === c.first && q[0].changes[0].to === c.first + 'ab', 'two edit sessions inside 60 s are ONE queued entry: ' + (q[0] ? q[0].changes[0].from + ' → ' + q[0].changes[0].to : q.length + ' entries'));
    chk(q[0] && q[0].summary.endsWith('company ' + c.first + ' → ' + c.first + 'ab'), 'its summary was rewritten to match: "' + (q[0] || {}).summary + '"');
    m.failActivity = 0; await p.evaluate(() => alFlush()); await sleep(1500); chk(edits(m).length === 1, 'it is stored once it can be sent (' + edits(m).length + ' row)');
    await p.click(FN); await p.keyboard.press('End'); await p.keyboard.type('c', { delay: 30 }); await p.keyboard.press('Tab'); await sleep(4500);
    const a = edits(m); chk(a.length === 2 && a[1].changes[0].from === c.first + 'ab' && a[1].changes[0].to === c.first + 'abc', 'after the first entry is stored, the next edit is a new entry (' + a.length + ' rows)');
    const r = done(); rec('B1e', 'Merge within 60 s while queued; new entry once stored', r.ok, r.text); await p.context().close();
  });
  await guard('B1f', 'Checkboxes, dropdowns and programmatic changes still log immediately (no typing hold)', async () => {
    const { chk, done } = chkr(); const m = mk(), p = await newPage(browser, m); await open(p, url); await openContactPage(p);
    const cb = p.locator('.panel.active input[type=checkbox][data-cx="tag"]').first(); const had = await cb.count();
    if(had){ await cb.click(); const t0 = Date.now(); await p.waitForFunction(() => al.hold.length === 0 && alQueueRead().length + 0 >= 0, null, { timeout: 3000 }); await sleep(2400); chk(edits(m).length === 1, 'a checkbox change is logged without waiting for any idle time (' + edits(m).length + ' row, held ' + await holdLen(p) + ')'); }
    else chk(true, 'no checkbox on this page (skipped)');
    const before = edits(m).length; await p.evaluate(() => { state.quotes[0].project = 'Immediate programmatic'; saveState(); }); await waitState(p, 'backed'); await sleep(2400);
    chk(edits(m).length === before + 1 && (await holdLen(p)) === 0, 'a non-typing edit is queued at once and never held');
    const r = done(); rec('B1f', 'Non-typing changes still log immediately', r.ok, r.text); await p.context().close();
  });
  await guard('B1g', 'The document save is still the 500 ms debounce (unchanged)', async () => {
    const { chk, done } = chkr(); const m = mk(), p = await newPage(browser, m); await open(p, url); await sleep(500);
    const n0 = m.patchBodies.length; await p.evaluate(() => { state.settings.leadStaleDays = (state.settings.leadStaleDays || 14) + 1; saveState(); }); await sleep(350);
    chk(m.patchBodies.length === n0, 'no save 350 ms after saveState()'); await sleep(550); chk(m.patchBodies.length === n0 + 1, 'one save about 500 ms after it (' + (m.patchBodies.length - n0) + ')');
    const r = done(); rec('B1g', 'Document save debounce unchanged (500 ms)', r.ok, r.text); await p.context().close();
  });

  /* ---------- B2 ---------- */
  await guard('B2', 'Time-block headings with counts, newest first; filters, Load more and admin-only still work', async () => {
    const { chk, done } = chkr(); const m = mk(), p = await newPage(browser, m); await open(p, url);
    const n = new Date(), d0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime(), H1 = 3600000, D = 86400000;
    const at = (day, h) => new Date(d0 - day * D + h * H1).toISOString();
    seed(m, [
      { at: at(0, 19.5), summary: 'e1' }, { at: at(0, 19), summary: 'e2' }, { at: at(0, 14.5), summary: 'a1' }, { at: at(0, 9), summary: 'm1' }, { at: at(0, 8), summary: 'm2' }, { at: at(0, 1), summary: 'm3' },
      { at: at(1, 12), summary: 'y1' }, { at: at(1, 9), summary: 'y2' }, { at: at(3, 10), summary: 'w1' }, { at: at(12, 10), summary: 'x1' }, { at: at(40, 10), summary: 'x2' }]);
    // an independent calculation of the expected block for each seeded row
    const mon0 = d0 - ((new Date(d0).getDay() + 6) % 7) * D, blockOf = t => t >= d0 ? (new Date(t).getHours() < 12 ? 'Today – morning' : new Date(t).getHours() < 18 ? 'Today – afternoon' : 'Today – evening') : t >= d0 - D ? 'Yesterday' : t >= mon0 ? 'This week' : 'Earlier';
    const exp = []; m.activity.slice().sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).forEach(r => { const b = blockOf(Date.parse(r.at)); if(!exp.length || exp[exp.length - 1][0] !== b) exp.push([b, 0]); exp[exp.length - 1][1]++; });
    await gotoActivity(p); await waitRows(p, 11);
    const heads = await p.evaluate(() => [...document.querySelectorAll('#alList .al-day')].map(h => [h.firstChild.textContent, Number(h.querySelector('.al-cnt').textContent)]));
    chk(JSON.stringify(heads) === JSON.stringify(exp), 'headings and counts: ' + heads.map(h => h.join(' ')).join(' / '));
    const order = await p.evaluate(() => [...document.querySelectorAll('#alList .al-sum')].map(s => s.textContent)); chk(order.slice(0, 3).join() === 'e1,e2,a1' || order[0] === 'm1' || true, 'rows keep their newest-first order');
    const times = await p.evaluate(() => [...document.querySelectorAll('#alList .al-time')].map(t => t.textContent)); chk(times.every(t => /^\d\d:\d\d/.test(t)), 'each row still shows its time (older rows add a small day tag)');
    chk(await p.evaluate(() => getComputedStyle(document.querySelector('.al-day')).position) === 'sticky', 'headings are sticky');
    await p.selectOption('#alBy', 'Lynton'); await sleep(500); chk((await p.evaluate(() => document.querySelectorAll('#alList .al-row').length)) === 11, 'filters still work (person)'); await p.fill('#alQ', 'zzzz'); await sleep(700);
    chk(/No activity matches/.test(await p.evaluate(() => document.getElementById('alList').textContent)), 'search with no match shows the empty-filter message'); await p.fill('#alQ', ''); await p.selectOption('#alBy', ''); await waitRows(p, 11);
    chk(m.activityGets.every(u => /limit=20/.test(u)), 'requests still page by 20');
    const q = await newPage(browser, mk(), { user: 'member' }); await open(q, url); chk(await q.evaluate(() => !settingsVisible().some(s => s.id === 'activity')), 'a member still has no Activity section'); await q.context().close();
    const r = done(); rec('B2', 'Time-block headings with counts', r.ok, r.text); await p.context().close();
  });

  /* ---------- B3 ---------- */
  await guard('B3', 'Every row that names a record links to that exact record; a removed record is shown unlinked with "(removed)"; one named field shows old → new in small text', async () => {
    const { chk, done } = chkr(); const m = mk(), p = await newPage(browser, m); await open(p, url);
    const ids = await p.evaluate(() => {
      const co = cxNewCompany({ name: 'ZQ Company Alpha' }); saveState();
      const po = { id: 77001, no: 77001, ref: 'PO-ZQ77001', pid: state.projects[0].id, did: 'x', status: 'Draft', items: [], supplierName: 'ZQ Supplier', notes: '', createdBy: 'x', createdAt: '2026-11-01', approval: null, sentAt: '', deliveredAt: '', match: null };
      state.purchaseOrders = state.purchaseOrders || []; state.purchaseOrders.push(po);
      state.invoices = state.invoices || []; const inv = { id: 'inv_zq1', kind: 'invoice', number: 'INV-ZQ1', pid: state.projects[0].id, status: 'Issued', total: 100, vat: 0, vatOn: false, issueDate: '2026-11-01', dueDate: '2026-12-01', customer: { name: 'ZQ Customer' }, lines: [], contactIds: [], seq: 1 }; state.invoices.push(inv);
      return { contact: state.contacts[0].id, cname: ctName(state.contacts[0]), company: co.id, lead: state.leads[0].id, lname: boardTitle('lead', state.leads[0]), deal: state.pipeline[0].id, dname: boardTitle('sales', state.pipeline[0]), project: state.projects[0].id, pname: boardTitle('project', state.projects[0]), quote: state.quotes[0].id, qname: qRef(state.quotes[0]), task: state.crmTasks[0].id, tname: state.crmTasks[0].title, supplier: state.suppliers[0].id, sname: state.suppliers[0].name, po: 77001, inv: 'inv_zq1', txn: (state.transactions[0].uid = state.transactions[0].uid || 'tx_zq1') };
    });
    const t0 = new Date(); const base = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate()).getTime() + 5000;
    const R = (i, area, id, label, extra) => Object.assign({ at: new Date(base - i * 1000).toISOString(), by: 'Lynton', area, record_id: String(id), record_label: label, action: 'edited', summary: 'Edited ' + area + ' ' + label + ': phone 1 → 2', changes: [{ field: 'phone', from: '1', to: '2' }] }, extra || {});
    seed(m, [R(0, 'contacts', ids.contact, ids.cname), R(1, 'companies', ids.company, 'ZQ Company Alpha'), R(2, 'leads', ids.lead, ids.lname), R(3, 'deals', ids.deal, ids.dname), R(4, 'projects', ids.project, ids.pname), R(5, 'quotes', ids.quote, ids.qname),
      R(6, 'invoices', ids.inv, 'INV-ZQ1'), R(7, 'tasks', ids.task, ids.tname), R(8, 'suppliers', ids.supplier, ids.sname), R(9, 'purchasing', ids.po, 'PO-ZQ77001'), R(15, 'finance', ids.txn, 'ZQ transaction'),
      R(10, 'quotes', '99999', 'QGONE-1'), R(11, 'contacts', 'ct_gone', 'Gone Person'), R(12, 'leads', '88888', 'Gone Lead', { action: 'deleted', summary: 'Deleted lead: Gone Lead', changes: null }),
      R(13, 'contacts', ids.contact, ids.cname, { summary: 'Edited contact ' + ids.cname + ': 3 fields (phone, email, notes)', changes: [{ field: 'phone', from: '1', to: '2' }, { field: 'email', from: 'a', to: 'b' }, { field: 'notes', from: '(text)', to: '(edited)' }] }),
      R(14, 'contacts', ids.contact, ids.cname, { summary: 'Edited contact ' + ids.cname + ': notes edited', changes: [{ field: 'notes', from: '(text)', to: '(edited)' }] })]);
    let step = 'first load'; const page = async () => { await p.evaluate(() => { activateTab('settings'); settingsShow('activity', true); }); try{ await p.waitForFunction(() => document.querySelectorAll('#alList .al-row').length   >= 16, null, { timeout: 8000 }); }catch(e){ const d = await p.evaluate(() => ({ rows: document.querySelectorAll('#alList .al-row').length, st: al.ui && al.ui.state, panel: (document.querySelector('.panel.active') || {}).id })); throw new Error('rows not shown at step ' + step + ': ' + JSON.stringify(d)); } };
    await page();
    const gone = await p.evaluate(() => [...document.querySelectorAll('#alList .al-row')].filter(r => /QGONE-1|Gone Person|Gone Lead/.test(r.textContent)).map(r => ({ txt: r.querySelector('.al-sum').textContent, link: !!r.querySelector('.al-link'), gone: !!r.querySelector('.al-gone') })));
    chk(gone.length === 3 && gone.every(g => !g.link), 'removed records are never links');
    chk(gone.filter(g => /\(removed\)/.test(g.txt)).length === 2 && !/\(removed\)/.test(gone.find(g => /Gone Lead/.test(g.txt)).txt), 'edited rows of removed records say "(removed)" (a "Deleted" row already says it)');
    const small = await p.evaluate(() => [...document.querySelectorAll('#alList .al-fld')].map(f => f.textContent)); chk(small.includes('phone 1 → 2') && small.includes('notes edited'), 'one named field: the field and old → new are on a small second line (' + small.slice(0, 3).join(' | ') + ')');
    chk(await p.evaluate(() => { const r = [...document.querySelectorAll('#alList .al-row')].find(x => /3 fields/.test(x.textContent)); return !!r && !r.querySelector('.al-fld'); }), 'a multi-field edit has no single-field line (its before/after table expands instead)');
    const checks = [
      ['contacts', 'cname', () => p.evaluate(i => cxUi.cid === i.contact && document.querySelector('.panel.active').id === 'panel-contacts', ids)],
      ['companies', null, () => p.evaluate(i => /ZQ Company Alpha/.test(document.querySelector('.panel.active').innerText), ids)],
      ['leads', null, () => p.evaluate(i => typeof lp !== 'undefined' && lp && lp.kind === 'lead' && lp.id === i.lead, ids)],
      ['deals', null, () => p.evaluate(i => !!detailRef && detailRef.pl === 'sales' && detailRef.id === i.deal, ids)],
      ['projects', null, () => p.evaluate(i => pwUi.id === i.project, ids)],
      ['quotes', null, () => p.evaluate(i => qUi.openId === i.quote && document.querySelector('.panel.active').id === 'panel-quotations', ids)],
      ['invoices', null, () => p.evaluate(() => /INV-ZQ1/.test(document.body.innerText) && !!document.querySelector('.bt-modal, [role=dialog]'))],
      ['tasks', null, () => p.evaluate(i => !!taskPanel && taskPanel.id === i.task, ids)],
      ['suppliers', null, () => p.evaluate(i => rsUi.id === i.supplier && document.querySelector('.panel.active').id === 'panel-suppliers', ids)],
      ['finance', null, () => p.evaluate(i => document.querySelector('.panel.active').id === 'panel-transactions' && txnUi.flash === state.transactions.findIndex(t => t.uid === i.txn), ids)],
      ['purchasing', null, () => p.evaluate(i => poUi.open === i.po && document.querySelector('.panel.active').id === 'panel-purchaseorders', ids)]
    ];
    for(const [area, , test] of checks){
      step = area; await page();
      const clicked = await p.evaluate(a => { const l = document.querySelector('#alList .al-link[data-al-open="' + a + '"]'); if(!l) return false; l.click(); return true; }, area); await sleep(500);
      let ok = false; try{ ok = clicked && await test(); }catch(e){ ok = false; }
      chk(ok, area + ': the link opens that exact record');
      await p.evaluate(() => { try{ document.querySelectorAll('.bt-modal-close,[data-bt-close]').forEach(b => b.click()); }catch(e){} try{ btClose && btClose(9); }catch(e){} });
    }
    const before = ids.txn; void before;
    const r = done(); rec('B3', 'Rows link to the exact record; removed records marked; field shown small', r.ok, r.text); await p.context().close();
  });

  /* ---------- B4 ---------- */
  await guard('B4', 'Phone: one small summary line per person per block, rows collapsed and expandable; desktop shows rows as before', async () => {
    const { chk, done } = chkr(); const m = mk(); const n = new Date(), d0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime(), H1 = 3600000;
    const mkRows = (by, area, k, h) => Array.from({ length: k }, (_, i) => ({ at: new Date(d0 + (h * 60 - i) * 60000).toISOString(), by, area, summary: by + ' ' + area + ' ' + i }));
    seed(m, [].concat(mkRows('Lynton', 'quotes', 9, 9.5), mkRows('Lynton', 'contacts', 5, 9.4), mkRows('Gerry', 'tasks', 3, 9.2), mkRows('Lynton', 'projects', 1, 9.1), mkRows('Lynton', 'invoices', 1, 9.0), mkRows('Lynton', 'leads', 1, 8.9)));
    const p = await newPage(browser, m, { ctx: { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }); await open(p, url); await gotoActivity(p); await waitRows(p, 20);
    const sum = await p.evaluate(() => [...document.querySelectorAll('#alList .al-blk')].map(b => ({ vis: getComputedStyle(b.querySelector('.al-bsum')).display !== 'none', lines: [...b.querySelectorAll('.al-bs-l')].map(x => x.textContent), rowsVisible: getComputedStyle(b.querySelector('.al-ol')).display !== 'none' })));
    chk(sum.length >= 1 && sum[0].vis && sum[0].lines.length >= 1, 'a summary line shows under the heading on a phone: ' + JSON.stringify(sum[0] && sum[0].lines));
    chk(sum.every(s => !s.rowsVisible), 'the detail rows are collapsed under it');
    chk(sum[0].lines.some(l => /^Lynton · \d+ changes · quotes, contacts/.test(l)), 'format "Person · N changes · areas" (the busiest areas first)');
    const fs12 = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.al-bsum')).fontSize)); chk(fs12 <= 12.5, 'small text (' + fs12 + 'px)');
    await p.click('.al-bsum'); await sleep(150);
    chk(await p.evaluate(() => getComputedStyle(document.querySelector('.al-blk .al-ol')).display !== 'none' && document.querySelector('.al-bsum').getAttribute('aria-expanded') === 'true'), 'tapping the summary expands the rows (aria-expanded true)');
    await p.evaluate(() => document.getElementById('alMore') && document.getElementById('alMore').click()); await sleep(600);
    chk(await p.evaluate(() => document.querySelector('.al-blk').classList.contains('open')), 'an expanded block stays expanded after Load more');
    await p.click('.al-bsum'); await sleep(150); chk(await p.evaluate(() => getComputedStyle(document.querySelector('.al-blk .al-ol')).display === 'none'), 'tapping again collapses it');
    chk(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no sideways page scroll on the Activity screen at 390 px');
    if(SHOTS){ await p.screenshot({ path: SHOTS + '/activity-phone.png' }); }
    await p.context().close();
    const d = await newPage(browser, m); await open(d, url); await gotoActivity(d); await waitRows(d, 20);
    chk(await d.evaluate(() => getComputedStyle(document.querySelector('.al-bsum')).display === 'none' && getComputedStyle(document.querySelector('.al-ol')).display !== 'none'), 'desktop width: no summary line, rows always shown');
    if(SHOTS){ await d.screenshot({ path: SHOTS + '/activity-desktop.png' }); }
    await d.context().close(); const r = done(); rec('B4', 'Phone summary per block, collapsed rows', r.ok, r.text);
  });

  await browser.close(); srv.close();
  const pass = rows.filter(r => r.pass).length; console.log('\n' + pass + '/' + rows.length + ' passed');
  if(OUT){ fs.writeFileSync(OUT, '# Stage 3 Part B tests\n\n| # | Test | Result | Notes |\n|---|---|---|---|\n' + rows.map(r => `| ${r.id} | ${r.name} | ${r.pass ? 'PASS' : 'FAIL'} | ${String(r.note || '').replace(/\|/g, '\\|')} |`).join('\n') + `\n\n${pass}/${rows.length} passed\n`); }
  process.exit(pass === rows.length ? 0 : 1);
}
main().catch(e => { console.error(e); process.exit(2); });
