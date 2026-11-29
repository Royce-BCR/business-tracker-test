/* Part A: the desktop layout must not change. (MAIN_ONLY=1 compares the page area only, leaving out the sidebar: Part C adds a "Viewing as" line there.) Screenshots the main screens at 1280 and 1024 px with the old and the new index.html and compares the pixels. */
const fs = require('fs'), H = require('../save-safety/harness');
const { Mock, newPage, open, chromium } = H; const http = require('http');
const OLD = process.argv[2], NEW = process.argv[3];
const serveFile = f => new Promise(res => { const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(fs.readFileSync(f)); }).listen(0, '127.0.0.1', () => res({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/' })); });
(async () => {
  const doc = await H.baseDoc(25); const b = await chromium.launch(); const out = [];
  const shots = async (file, w) => { const { srv, url } = await serveFile(file); const m = new Mock(JSON.parse(JSON.stringify(doc))); const p = await newPage(b, m, { ctx: { viewport: { width: w, height: 900 } } }); await open(p, url); await p.waitForTimeout(700);
    await p.addStyleTag({ content: '*{animation:none!important;transition:none!important;caret-color:transparent!important}' });
    const r = {}; for(const s of ['today', 'crm', 'quotations', 'contacts', 'settings']){ await p.evaluate(n => activateTab(n), s); await p.waitForTimeout(250); r[s] = (await p.screenshot(process.env.MAIN_ONLY ? { clip: { x: w >= 1100 ? 260 : 80, y: 0, width: w - (w >= 1100 ? 260 : 80), height: 900 } } : {})).toString('base64'); } await p.context().close(); srv.close(); return r; };
  for(const w of [1280, 1024]){ const a = await shots(OLD, w), c = await shots(NEW, w); for(const k of Object.keys(a)){ out.push({ w, screen: k, same: a[k] === c[k] }); if(a[k] !== c[k] && process.env.DUMP){ fs.writeFileSync(process.env.DUMP + '/old-' + w + '-' + k + '.png', Buffer.from(a[k], 'base64')); fs.writeFileSync(process.env.DUMP + '/new-' + w + '-' + k + '.png', Buffer.from(c[k], 'base64')); } } }
  await b.close(); out.forEach(o => console.log((o.same ? 'SAME ' : 'DIFF ') + o.w + ' ' + o.screen)); process.exit(out.every(o => o.same) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
