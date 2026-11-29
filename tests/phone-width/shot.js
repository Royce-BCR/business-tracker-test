const H = require('../save-safety/harness'); const { Mock, newPage, open, serve, chromium } = H;
(async () => { const doc = await H.baseDoc(5); const b = await chromium.launch(), { srv, url } = await serve();
  for(const w of [360, 430]){ const m = new Mock(JSON.parse(JSON.stringify(doc))); const p = await newPage(b, m, { ctx: { viewport: { width: w, height: 700 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }); await open(p, url); await p.waitForTimeout(800);
    await p.screenshot({ path: process.argv[2] + '/today-' + w + '.png' }); await p.context().close(); }
  await b.close(); srv.close(); })();
