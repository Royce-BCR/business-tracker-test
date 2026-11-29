/* Stage 3, Part C tests: roles (admin, member, finance, technical), the People screen and the one-time temporary password.
   Every Supabase call is mocked (../save-safety/harness.js). The admin_* database functions DO NOT EXIST YET: the admin writes them. This file contains a LOCAL STUB
   of their contract (admin_create_member, admin_set_member, admin_reset_password, and app_whoami returning the four roles) so the portal can be tested against it.
   The stub is test code only; it is not SQL and is not part of the product. All emails, names and passwords are obviously fake.
   Run:  NODE_PATH=<global node_modules> HTML=index.html DOCID=2 PREFIX=bt-test- node run.js [results.md]
   Test 9 (existing tests still pass): run ../auth/run.js, ../save-safety/run.js and ../activity-log/run.js on the same build. */
const fs = require('fs'), path = require('path'), H = require('../save-safety/harness');
const { Mock, newPage, open, serve, chromium, SB } = H;
const OUT = process.argv[2] || null, SHOTS = process.env.SHOTS || null;
const rows = [];
const rec = (id, name, pass, note) => { rows.push({ id, name, pass, note }); console.log((pass ? 'PASS ' : 'FAIL ') + id + ' ' + name + (note ? ' — ' + note : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clone = o => JSON.parse(JSON.stringify(o));

const { addRoleUsers, installStub, EMAIL } = require('./stub');

/* ----- the expected screens for each role, written out independently of the portal's ROLE_ACCESS ----- */
const ALL_TABS_HIDDEN_BY_DEFAULT = ['monthsummary'];   // a tab the sidebar never lists (it has the hidden attribute in the page itself)
const EXPECT = {
  finance: ['today', 'dashboard', 'reports', 'contacts', 'companies', 'quotations', 'invoicing', 'supplierinvoices', 'cashflow', 'transactions', 'reconciliation', 'pnl', 'balance', 'revenue', 'ageing', 'classify', 'pricing', 'settings'],
  technical: ['today', 'capacity', 'capreport', 'contacts', 'companies', 'crmprojects', 'crm', 'quotations', 'projectpipeline', 'suppliers', 'purchaseorders', 'assets', 'settings']
};
const EXPECT_VIEW = { finance: ['contacts', 'companies'], technical: ['contacts', 'companies', 'quotations'] };

async function main(){
  const doc = await H.baseDoc(8);
  const browser = await chromium.launch(); const { srv, url } = await serve();
  const mk = () => { const m = new Mock(clone(doc)); addRoleUsers(m); return m; };
  const guard = async (id, name, fn) => { try{ await fn(); }catch(e){ rec(id, name, false, 'ERROR: ' + String(e.message || e).split('\n')[0]); } };
  const chkr = () => { const notes = []; let ok = true; return { chk: (c, t) => { if(!c) ok = false; notes.push((c ? '✓ ' : '✗ ') + t); }, done: () => ({ ok, text: notes.join('; ') }) }; };
  const as = async (role, o) => { const m = (o && o.m) || mk(); const p = await newPage(browser, m, Object.assign({ user: role === 'admin' ? 'admin' : role === 'member' ? 'member' : EMAIL[role] }, (o && o.page) || {})); await installStub(p, m); await open(p, url); await sleep(500); return { m, p }; };
  const visTabs = p => p.evaluate(() => [...document.querySelectorAll('#sidebar .tab[data-tab]')].filter(t => !t.hidden).map(t => t.dataset.tab));
  const reqs = m => m.reqLog.map(r => r.path);
  const roleOK = (role, t) => EXPECT[role].includes(t);

  /* ---------- 1 ---------- */
  await guard('1', 'Each role sees only its screens (sidebar, rail, phone bar and More sheet); admin and member see everything', async () => {
    const { chk, done } = chkr();
    const base = await (async () => { const { p } = await as('admin'); const t = await visTabs(p); await p.context().close(); return t; })();
    for(const role of ['admin', 'member']){ const { p } = await as(role); const t = await visTabs(p); chk(JSON.stringify(t) === JSON.stringify(base) && !(await p.evaluate(() => document.querySelectorAll('[data-role-hid],[data-role-hide]').length)), role + ': every screen (' + t.length + '), none hidden by role'); await p.context().close(); }
    for(const role of ['finance', 'technical']){
      const { p, m } = await as(role); const t = await visTabs(p);
      chk(JSON.stringify(t.slice().sort()) === JSON.stringify(EXPECT[role].slice().sort()), role + ': exactly ' + EXPECT[role].length + ' screens (' + t.filter(x => !EXPECT[role].includes(x)).join(',') + ' unexpected; ' + EXPECT[role].filter(x => !t.includes(x)).join(',') + ' missing)');
      const gone = base.filter(x => !EXPECT[role].includes(x)); const go = await p.evaluate(g => g.filter(tab => [...document.querySelectorAll('[data-go="' + tab + '"]')].some(e => getComputedStyle(e).display !== 'none' && e.offsetParent !== null)), gone);
      chk(go.length === 0, role + ': no menu button anywhere (rail, favourites, sheet, bar) for a hidden screen' + (go.length ? ' [' + go.join(',') + ']' : ''));
      // direct links: every hidden screen is refused and the page stays on Today
      const refused = await p.evaluate(g => { const bad = []; g.forEach(tab => { try{ activateTab(tab); }catch(e){} const cur = (document.querySelector('.panel.active') || {}).id; if(cur !== 'panel-today') bad.push(tab + '→' + cur); }); return bad; }, gone);
      chk(refused.length === 0, role + ': ' + gone.length + ' hidden screens refused as direct links, back on Today' + (refused.length ? ' [' + refused.join(' ') + ']' : ''));
      const rec1 = await p.evaluate(() => { const out = {}; try{ openLeadPanel(state.leads[0].id, '', false); out.lead = !!(typeof lp !== 'undefined' && lp && lp.kind === 'lead' && !document.getElementById('lpPanel').hidden); }catch(e){ out.lead = 'err'; } try{ navOpen('quote:' + state.quotes[0].id); out.quote = (document.querySelector('.panel.active') || {}).id; }catch(e){ out.quote = 'err'; } try{ activateTab('today'); navOpen('project:' + state.projects[0].id); out.project = pwUi.id === state.projects[0].id; }catch(e){ out.project = 'err'; } try{ activateTab('today'); navOpen('contact:' + state.contacts[0].id); out.contact = (document.querySelector('.panel.active') || {}).id; }catch(e){ out.contact = 'err'; } return out; });
      chk(rec1.lead === false, role + ': a lead cannot be opened (lead panel stays shut)');
      chk(role === 'finance' ? rec1.project === false : rec1.project === true, role + ': project records ' + (role === 'finance' ? 'cannot be opened' : 'open (Operations)'));
      chk(rec1.quote === 'panel-quotations' && rec1.contact === 'panel-contacts', role + ': quote and contact records open (they are on this role’s screens)');
      const lab = await p.evaluate(() => ({ settings: settingsVisible().map(s => s.id), line: (document.getElementById('roleLine') || {}).textContent, who: (document.querySelector('#logoutBar .who .role') || {}).textContent }));
      chk(JSON.stringify(lab.settings) === '["general"]', role + ': Settings shows General only (' + lab.settings.join(',') + ')');
      chk(lab.line === 'Viewing as ' + (role === 'finance' ? 'Finance' : 'Technical') && lab.who === role, role + ': account menu says "' + lab.line + '"');
      chk(m.reqLog.every(r => !/admin_|app_members|tracker_snapshots|activity_log/.test(r.path)) , role + ': no request to an admin-only table or function');
      await p.context().close();
    }
    // the phone: the bottom bar and More sheet hold only allowed screens
    for(const role of ['finance', 'technical']){
      const { p } = await as(role, { page: { ctx: { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true } } });
      const r = await p.evaluate(() => { const bar = [...document.querySelectorAll('#bottomBar .bb-btn[data-go]')].filter(b => b.offsetParent !== null).map(b => b.dataset.go); return { bar, cat: menuCatalog().flatMap(g => g.tabs.map(t => t.tab)) }; });
      chk(r.bar.length >= 3 && r.bar.every(t => roleOK(role, t)) && r.cat.every(t => roleOK(role, t)), role + ' on a phone: bottom bar [' + r.bar.join(',') + '] and the menu list only allowed screens');
      if(SHOTS && role === 'finance'){ await p.screenshot({ path: path.join(SHOTS, 'finance-phone.png') }); }
      await p.context().close();
    }
    const r = done(); rec('1', 'Each role sees only its screens', r.ok, r.text);
  });

  /* ---------- 2 ---------- */
  await guard('2', 'View-only screens are read-only (note shown, fields disabled, add/change/delete buttons refused); edit screens are not', async () => {
    const { chk, done } = chkr();
    for(const [role, scr, openIt] of [['finance', 'contacts', "activateTab('contacts')"], ['technical', 'quotations', "navOpen('quote:' + state.quotes[0].id)"], ['technical', 'companies', "activateTab('companies')"]]){
      const { p } = await as(role); await p.evaluate(openIt); await sleep(700);
      const s = await p.evaluate(sc => { const pn = document.getElementById('panel-' + sc); const ins = [...pn.querySelectorAll('input,select,textarea')].filter(e => !e.matches('[type=search],.crm-search,.crm-filters *,.cx-filters *,.pj-filters *,.view-toggle *,[data-cxq],[data-cf],[data-qf],[data-filter]') && e.type !== 'hidden'); return { banner: !!pn.querySelector(':scope > .role-ro-banner'), n: ins.length, enabled: ins.filter(e => !e.disabled).length, txt: (pn.querySelector('.role-ro-banner') || {}).textContent || '' }; }, scr);
      chk(s.banner && /View only/.test(s.txt), role + ' / ' + scr + ': "View only" note shown');
      chk(s.enabled === 0, role + ' / ' + scr + ': all ' + s.n + ' edit fields disabled (search and filters stay usable)');
      const n0 = await p.evaluate(() => state.contacts.length);
      const hit = await p.evaluate(sc => { const pn = document.getElementById('panel-' + sc); window.__hit = 0; const labels = ['+ New contact', 'Delete record', 'Save changes', 'Add company', 'Send quote']; labels.forEach(t => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.addEventListener('click', () => { window.__hit++; cxNewContact({ firstName: 'Hacked' }); }); b.dataset.probe = '1'; pn.appendChild(b); }); pn.querySelectorAll('[data-probe]').forEach(b => b.click()); return window.__hit; }, scr);
      chk(hit === 0 && (await p.evaluate(() => state.contacts.length)) === n0, role + ' / ' + scr + ': add / delete / save / send buttons are refused (5 tried, 0 ran)');
      const ok = await p.evaluate(sc => { const pn = document.getElementById('panel-' + sc); window.__ok = 0; const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Open record'; b.addEventListener('click', () => window.__ok++); pn.appendChild(b); b.click(); return window.__ok; }, scr);
      chk(ok === 1, role + ' / ' + scr + ': a button that only looks (Open record) still works');
      await p.context().close();
    }
    const { p } = await as('technical'); await p.evaluate(() => activateTab('projectpipeline')); await sleep(600);
    const e = await p.evaluate(() => ({ banner: !!document.querySelector('#panel-projectpipeline > .role-ro-banner'), dis: document.querySelectorAll('#panel-projectpipeline [data-role-dis]').length })); chk(!e.banner && e.dis === 0, 'technical / project pipeline (edit screen): no note, nothing disabled');
    const { p: pf } = await as('finance'); await pf.evaluate(() => activateTab('quotations')); await sleep(600);
    chk(await pf.evaluate(() => !document.querySelector('#panel-quotations > .role-ro-banner') && !document.querySelectorAll('#panel-quotations [data-role-dis]').length), 'finance / quotes (edit screen): no note, nothing disabled');
    await pf.evaluate(() => activateTab('contacts')); await sleep(500); await pf.evaluate(() => activateTab('quotations')); await sleep(500);
    chk(await pf.evaluate(() => !document.querySelectorAll('#panel-quotations [data-role-dis]').length && !document.body.classList.contains('role-ro')), 'leaving a view-only screen lifts the lock again');
    await p.context().close(); await pf.context().close();
    const r = done(); rec('2', 'View-only screens are read-only; edit screens are not', r.ok, r.text);
  });

  /* ---------- 3 ---------- */
  await guard('3', 'Searches, pickers, dashboards and cross-links leave out records from hidden screens', async () => {
    const { chk, done } = chkr();
    for(const role of ['finance', 'technical', 'member']){
      const { p } = await as(role);
      const codes = await p.evaluate(() => activeRecordCodes().map(r => r.code[0]));
      const want = role === 'finance' ? [] : role === 'technical' ? ['P'] : ['L', 'S', 'P'];
      chk(JSON.stringify([...new Set(codes)].sort()) === JSON.stringify(want.sort()), role + ': the task "linked records" picker lists ' + (want.join(',') || 'nothing') + ' records only (' + [...new Set(codes)].join(',') + ')');
      const inj = await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div id="roleProbe"><button data-nav="project:1" id="pr1">P</button><button data-nav="quote:1" id="pr2">Q</button><button data-nav="contact:x" id="pr3">C</button><button data-nav="invoicing:i:1" id="pr4">I</button><button data-nav="txn:t" id="pr5">T</button></div>'); return true; }); void inj;
      await sleep(300);
      const live = await p.evaluate(() => ['pr1', 'pr2', 'pr3', 'pr4', 'pr5'].map(i => { const b = document.getElementById(i); return b.hasAttribute('data-nav') ? 1 : 0; }).join(''));
      const exp = role === 'finance' ? '01111' : role === 'technical' ? '11100' : '11111';
      chk(live === exp, role + ': cross-links to hidden screens go dead, the others stay live (' + live + ' vs ' + exp + ')');
      await p.evaluate(() => document.getElementById('roleProbe').remove());
      await p.evaluate(() => activateTab('today')); await sleep(900);
      const t = await p.evaluate(() => { const heads = [...document.querySelectorAll('#tdpBody .tdp-card2 .tdp-ch span')].map(s => s.textContent.replace(/\s·.*/, '')); return heads; });
      chk(role === 'finance' ? !t.includes('Jobs behind') && t.includes('Cash today') : role === 'technical' ? t.includes('Jobs behind') && !t.includes('Cash today') : t.includes('Jobs behind') && t.includes('Cash today'), role + ': Today side cards (' + t.join(' | ') + ')');
      if(role !== 'technical'){
        await p.evaluate(() => activateTab('dashboard')); await sleep(900);
        const d = await p.evaluate(() => { const vis = id => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none'; }; return { pipe: vis('dbPipe'), funnel: vis('dbFunnel'), lost: vis('dbLost'), soon: vis('dbSoon'), att: vis('dbAttention'), kpis: [...document.querySelectorAll('#dbKpis .db-kpi')].map(k => k.dataset.tab), rows: document.querySelectorAll('[data-dash="open-lead"],[data-dash="open-sales"],[data-dash="open-proj"]').length }; });
        if(role === 'finance') chk(!d.pipe && !d.funnel && !d.lost && !d.soon && !d.att && d.rows === 0 && d.kpis.every(k => ['reconciliation', 'today'].includes(k)), 'finance: dashboard has no pipeline, lead, project or "needs attention" widgets, no lead/sales/project links; KPI tiles ' + d.kpis.join(','));
        else chk(d.pipe && d.funnel && d.att && d.kpis.length === 6, 'member: the dashboard is complete (6 tiles, pipeline, funnel, attention)');
      }
      await p.context().close();
    }
    const r = done(); rec('3', 'Pickers, dashboards and cross-links leave out hidden records', r.ok, r.text);
  });

  /* ---------- 4 ---------- */
  await guard('4', 'Admin People screen: add a person (role), change role, turn sign-in off/on, reset password; errors are shown as messages', async () => {
    const { chk, done } = chkr(); const { p, m } = await as('admin');
    await p.evaluate(() => { activateTab('settings'); settingsShow('admin', true); }); await p.waitForSelector('#peAddForm', { timeout: 8000 });
    const list = await p.evaluate(() => [...document.querySelectorAll('.mem-table tbody tr')].map(r => ({ email: r.children[1].textContent, role: r.querySelector('.mem-role').value, active: r.querySelector('.mem-active').checked, selfLocked: r.querySelector('.mem-role').disabled })));
    chk(list.length === 5 && list.some(r => r.email === EMAIL.finance && r.role === 'finance') && list.find(r => r.email === EMAIL.admin).selfLocked, 'people listed with name, email, role and sign-in state (' + list.length + '); your own role is locked');
    chk(!(await p.evaluate(() => /instructions only|Supabase dashboard/.test(document.getElementById('setAdminSec').textContent))), 'the old "instructions only" text is gone');
    // add
    await p.fill('#peEmail', 'new.person@example.invalid'); await p.fill('#peName', 'New Person'); await p.selectOption('#peRole', 'technical'); await p.click('#peAddForm .pe-go');
    await p.waitForSelector('#peTpOverlay', { timeout: 6000 });
    const dlg = await p.evaluate(() => ({ val: document.getElementById('peTpField').value, ro: document.getElementById('peTpField').readOnly, copy: !!document.getElementById('peTpCopy'), text: document.getElementById('peTpOverlay').textContent }));
    chk(/^fake-temp-pass-\d{4}$/.test(dlg.val) && dlg.ro && dlg.copy, 'the temporary password is shown in a read-only field with a Copy button');
    chk(/Ask them to sign in and use Change password straight away\./.test(dlg.text), 'the line "Ask them to sign in and use Change password straight away." is shown');
    const call = m.adminCalls.find(c => c.fn === 'admin_create_member'); chk(call && call.body.p_email === 'new.person@example.invalid' && call.body.p_display_name === 'New Person' && call.body.p_role === 'technical' && call.by === 'admin', 'admin_create_member called with the email, name and role (by the admin)');
    const temp1 = dlg.val; await p.click('#peTpDone'); await sleep(200);
    chk(!(await p.evaluate(() => document.getElementById('peTpOverlay'))), 'Done closes and removes the dialog');
    await p.waitForFunction(() => [...document.querySelectorAll('.mem-table tbody tr')].length === 6, null, { timeout: 5000 });
    // the new person can really sign in with that password (the stub made the account)
    chk(m.users['new.person@example.invalid'] && m.users['new.person@example.invalid'].pw === temp1 && m.users['new.person@example.invalid'].role === 'technical', 'the account exists with that role');
    // errors
    await p.fill('#peEmail', 'new.person@example.invalid'); await p.fill('#peName', 'Dup'); await p.click('#peAddForm .pe-go'); await sleep(500);
    chk(/already has an account/.test(await p.evaluate(() => document.getElementById('usersMsg').textContent)) && !(await p.evaluate(() => !!document.getElementById('peTpOverlay'))), '"email already exists" is shown as a message and no password dialog opens');
    await p.evaluate(() => { const s = document.getElementById('peRole'); const o = document.createElement('option'); o.value = 'wizard'; o.textContent = 'x'; s.appendChild(o); }); await p.fill('#peEmail', 'bad.role@example.invalid'); await p.selectOption('#peRole', 'wizard'); await p.click('#peAddForm .pe-go'); await sleep(500);
    chk(/isn.t recognised/.test(await p.evaluate(() => document.getElementById('usersMsg').textContent)), '"bad role" is shown as a message');
    // change role / sign-in
    const sel = '.mem-table tbody tr:has(td:nth-child(2):text("' + EMAIL.member + '"))';
    await p.selectOption(sel + ' .mem-role', 'finance'); await sleep(600);
    const setCall = m.adminCalls.filter(c => c.fn === 'admin_set_member').pop(); chk(setCall && setCall.body.p_user_id === 'u-member' && setCall.body.p_role === 'finance' && setCall.body.p_active === true && setCall.body.p_display_name === 'Test Member' && m.users[EMAIL.member].role === 'finance', 'changing a role calls admin_set_member with the user, role, active and name');
    await p.uncheck(sel + ' .mem-active'); await sleep(600); chk(m.users[EMAIL.member].active === false && m.adminCalls.filter(c => c.fn === 'admin_set_member').pop().body.p_active === false, 'turning sign-in off calls admin_set_member (active false)');
    await p.check(sel + ' .mem-active'); await sleep(600); chk(m.users[EMAIL.member].active === true, 'and back on');
    // self-protection: the stub refuses, and the portal says so (the controls are also disabled for yourself)
    const selfErr = await p.evaluate(async () => { try{ await peRpc('admin_set_member', { p_user_id: session.userId, p_role: 'member', p_active: true, p_display_name: 'x' }); return 'accepted'; }catch(e){ return e.userMsg; } });
    chk(/cannot demote or deactivate yourself/.test(selfErr), 'the database refusing a self-demotion comes back as a message: "' + selfErr + '"');
    // reset (object-shaped result this time: both shapes are accepted)
    m.objectForm = true; await p.click(sel + ' .mem-reset'); await p.waitForSelector('#peTpOverlay', { timeout: 5000 });
    const temp2 = await p.evaluate(() => document.getElementById('peTpField').value); chk(/^fake-temp-pass-\d{4}$/.test(temp2) && temp2 !== temp1 && m.users[EMAIL.member].pw === temp2, 'Reset password shows a new temporary password once (' + (m.adminCalls.filter(c => c.fn === 'admin_reset_password').length) + ' call)');
    await p.keyboard.press('Escape'); await sleep(200); chk(!(await p.evaluate(() => !!document.getElementById('peTpOverlay'))), 'Escape also closes it');
    const r = done(); rec('4', 'Admin People screen', r.ok, r.text); await p.context().close();
  });

  /* ---------- 5 ---------- */
  await guard('5', 'A temporary password never appears after the dialog closes: not in the page, storage, console, activity log, backup export or later requests', async () => {
    const { chk, done } = chkr(); const { p, m } = await as('admin');
    const logs = []; p.on('console', c => logs.push(c.text())); p.on('pageerror', e => logs.push(String(e)));
    await p.evaluate(() => { activateTab('settings'); settingsShow('admin', true); }); await p.waitForSelector('#peAddForm', { timeout: 8000 });
    await p.fill('#peEmail', 'secret.test@example.invalid'); await p.fill('#peName', 'Secret Test'); await p.click('#peAddForm .pe-go'); await p.waitForSelector('#peTpOverlay');
    const pw1 = await p.evaluate(() => document.getElementById('peTpField').value);
    const during = await p.evaluate(() => ({ storage: JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage)), queue: JSON.stringify(alQueueRead()) }));
    chk(!during.storage.includes(pw1) && !during.queue.includes(pw1), 'even while the dialog is open it is in neither local storage, session storage nor the activity queue');
    await p.click('#peTpCopy'); await sleep(300);
    await p.click('#peTpDone'); await sleep(300);
    // reset flow as well
    await p.click('.mem-table tbody tr:has(td:nth-child(2):text("' + EMAIL.finance + '")) .mem-reset'); await p.waitForSelector('#peTpOverlay'); const pw2 = await p.evaluate(() => document.getElementById('peTpField').value); await p.click('#peTpDone'); await sleep(300);
    // do other things afterwards: save the document, export a backup, change a setting
    await p.evaluate(() => { state.settings.leadStaleDays = (state.settings.leadStaleDays || 14) + 1; saveState(); }); await sleep(2500);
    const after = await p.evaluate(() => ({ html: document.documentElement.outerHTML, text: document.body.innerText, storage: JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage)), queue: JSON.stringify(alQueueRead()), hold: JSON.stringify(al.hold), doc: JSON.stringify(state), fields: [...document.querySelectorAll('input,textarea')].map(e => e.value).join('|') }));
    for(const [lab, pw] of [['add', pw1], ['reset', pw2]]){
      chk(!after.html.includes(pw) && !after.text.includes(pw) && !after.fields.includes(pw), lab + ': not anywhere in the page after the dialog closes (DOM, text, fields)');
      chk(!after.storage.includes(pw) && !after.queue.includes(pw) && !after.hold.includes(pw) && !after.doc.includes(pw), lab + ': not in storage, the activity queue/hold or the saved document');
      chk(!logs.join('\n').includes(pw), lab + ': never written to the console');
      chk(!JSON.stringify(m.activity).includes(pw), lab + ': never in the activity log (' + m.activity.filter(a => /person|password|role|sign-in/i.test(a.summary)).map(a => a.summary).join(' / ') + ')');
      chk(!JSON.stringify(m.patchBodies).includes(pw), lab + ': never sent in a document save');
    }
    chk(m.activity.some(a => a.action === 'system' && /Added a person: Secret Test \(member\)/.test(a.summary)) && m.activity.some(a => /Reset the password for Test Finance/.test(a.summary)), 'the activity log records WHO was added or reset, never the password');
    const dl = await p.evaluate(() => { const o = []; try{ o.push(JSON.stringify(state)); }catch(e){} return o.join('').includes('fake-temp-pass'); }); chk(!dl, 'nothing of it can reach an exported backup (it is not in the document)');
    const r = done(); rec('5', 'Temporary password never persists after the dialog closes', r.ok, r.text); await p.context().close();
  });

  /* ---------- 6 ---------- */
  await guard('6', 'A non-admin never triggers an admin call, sees no People screen, and the database refuses them anyway', async () => {
    const { chk, done } = chkr();
    for(const role of ['member', 'finance', 'technical']){
      const { p, m } = await as(role);
      await p.evaluate(() => { try{ activateTab('settings'); settingsShow('admin', true); }catch(e){} }); await sleep(500);
      await p.evaluate(() => { try{ renderUsers(); renderAdminSection(); }catch(e){} }); await sleep(300);
      const ui = await p.evaluate(() => ({ people: !!document.getElementById('peAddForm') || !!document.getElementById('usersWrap') && !!document.getElementById('usersWrap').firstChild, sec: settingsVisible().map(s => s.id) }));
      chk(!ui.people && !ui.sec.includes('admin') && !ui.sec.includes('activity'), role + ': no People screen, no Admin or Activity section');
      await p.evaluate(() => { try{ peAdd(); peSet('u-admin', { role: 'member' }, 'x'); peReset('u-admin'); }catch(e){} }); await sleep(400);   // even if something tried: the handlers are admin-gated
      const bad = m.reqLog.filter(r => /admin_|app_members/.test(r.path)); chk(bad.length === 0 && m.adminCalls.length === 0, role + ': zero requests to admin_* or app_members (' + m.reqLog.length + ' requests made in total)');
      // and the database (the stub) refuses them if they ever do ask
      const refused = await p.evaluate(async () => { const r = await ssFetch(cloudBase() + '/rest/v1/rpc/admin_create_member', { method: 'POST', headers: sbHeaders(), body: JSON.stringify({ p_email: 'x@example.invalid', p_display_name: 'X', p_role: 'member' }) }); return { status: r.status, t: await r.text() }; });
      chk(refused.status === 400 && /not allowed/.test(refused.t) && !m.users['x@example.invalid'], role + ': a direct call is refused by the database ("not allowed"), nothing is created');
      await p.context().close();
    }
    const r = done(); rec('6', 'Non-admin never triggers an admin call', r.ok, r.text);
  });

  /* ---------- 7 ---------- */
  await guard('7', 'Role changes take effect at the next sign-in; unknown or old roles are members; the existing admin-only screens are unchanged', async () => {
    const { chk, done } = chkr();
    const m = mk(); m.users[EMAIL.member].role = 'user';   // an old value
    const { p } = await as('member', { m }); chk(await p.evaluate(() => session.role === 'member' && !roleRestricted()), 'an old role value ("user") is treated as a member');
    chk(await p.evaluate(() => !settingsVisible().some(s => s.id === 'admin' || s.id === 'activity') && settingsVisible().length >= 12), 'a member still lacks Activity and Admin but sees the other Settings sections (' + (await p.evaluate(() => settingsVisible().length)) + ')');
    await p.context().close();
    const { p: pa } = await as('admin'); chk(await pa.evaluate(() => settingsVisible().some(s => s.id === 'admin') && settingsVisible().some(s => s.id === 'activity') && !!document.getElementById('ssHist') && !document.getElementById('ssHist').hidden), 'the admin still has Activity, Admin and Version history'); await pa.context().close();
    const r = done(); rec('7', 'Roles: old values, members and admin unchanged', r.ok, r.text);
  });

  await browser.close(); srv.close();
  const pass = rows.filter(r => r.pass).length; console.log('\n' + pass + '/' + rows.length + ' passed');
  if(OUT){ fs.writeFileSync(OUT, '# Stage 3 Part C tests\n\n| # | Test | Result | Notes |\n|---|---|---|---|\n' + rows.map(r => `| ${r.id} | ${r.name} | ${r.pass ? 'PASS' : 'FAIL'} | ${String(r.note || '').replace(/\|/g, '\\|')} |`).join('\n') + `\n\n${pass}/${rows.length} passed\n`); }
  process.exit(pass === rows.length ? 0 : 1);
}
main().catch(e => { console.error(e); process.exit(2); });
