/* Screenshots for the Part C PR (admin People screen with the one-time dialog, finance and technical menus). Mocked data only. Run: SHOTS=dir node shots.js */
const path = require('path'), H = require('../save-safety/harness');
const { Mock, newPage, open, serve, chromium } = H;
const { addRoleUsers, installStub, EMAIL } = require('./stub');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const out = process.env.SHOTS || '.';
  const doc = await H.baseDoc(8);
  const b = await chromium.launch(), { srv, url } = await serve();
  const mk = () => { const m = new Mock(JSON.parse(JSON.stringify(doc))); addRoleUsers(m); return m; };
  {
    const m = mk(), p = await newPage(b, m, { user: 'admin', ctx: { viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1 } });
    await installStub(p, m); await open(p, url); await sleep(500);
    await p.evaluate(() => { activateTab('settings'); settingsShow('admin', true); }); await p.waitForSelector('#peAddForm');
    await p.evaluate(() => document.getElementById('usersWrap').scrollIntoView());
    await sleep(300); await p.screenshot({ path: path.join(out, 'people-admin.png') });
    await p.fill('#peEmail', 'new.person@example.invalid'); await p.fill('#peName', 'New Person'); await p.selectOption('#peRole', 'finance'); await p.click('#peAddForm .pe-go');
    await p.waitForSelector('#peTpOverlay'); await sleep(300); await p.screenshot({ path: path.join(out, 'people-temp-password.png') });
    await p.context().close();
  }
  for (const role of ['finance', 'technical']) {
    const m = mk(), p = await newPage(b, m, { user: EMAIL[role], ctx: { viewport: { width: 1280, height: 800 } } });
    await open(p, url); await sleep(700);
    await p.evaluate(() => { document.querySelectorAll('#sidebar .nav-gbtn').forEach(g => { if(g.getAttribute('aria-expanded') !== 'true') g.click(); }); });
    await sleep(300); await p.screenshot({ path: path.join(out, role + '-desktop.png') });
    await p.evaluate(() => activateTab('contacts')); await sleep(700); await p.screenshot({ path: path.join(out, role + '-contacts-viewonly.png') });
    await p.context().close();
  }
  await b.close(); srv.close();
})();
