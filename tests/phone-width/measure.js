/* Part A (phone page width). Opens every main screen at 360/390/430 px and reports document.documentElement.scrollWidth against the viewport width,
   plus the widest offending element. All Supabase calls are mocked (../save-safety/harness.js). Fake sign-in only.
   Run: NODE_PATH=<global node_modules> HTML=index.html DOCID=2 PREFIX=bt-test- node measure.js [--strict] [out.md]
   --strict exits 1 if any main screen scrolls sideways. */
const fs = require('fs'), H = require('../save-safety/harness');
const { Mock, newPage, open, serve, chromium } = H;
const STRICT = process.argv.includes('--strict'), OUT = process.argv.filter(a => /\.md$/.test(a))[0] || null;
const WIDTHS = [360, 390, 430];
const SCREENS = ['today', 'dashboard', 'leads', 'salespipeline', 'projectpipeline', 'crm', 'crmprojects', 'contacts', 'companies', 'quotations', 'suppliers', 'capacity', 'capreport', 'purchaseorders', 'supplierinvoices', 'invoicing', 'transactions', 'cashflow', 'pnl', 'reports', 'balance', 'reconciliation', 'pricing', 'revenue', 'businessplan', 'assets', 'actions', 'monthsummary', 'settings'];
const clone = o => JSON.parse(JSON.stringify(o));
(async () => {
  const doc = await H.baseDoc(25);
  const browser = await chromium.launch(), { srv, url } = await serve();
  const res = [];
  for(const w of WIDTHS){
    const m = new Mock(clone(doc)), p = await newPage(browser, m, { ctx: { viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
    await open(p, url); await p.waitForTimeout(600);
    const measure = async (label) => {
      await p.waitForTimeout(250);
      const r = await p.evaluate(() => {
        const de = document.documentElement, vw = de.clientWidth, over = [];
        document.querySelectorAll('body *').forEach(el => { const b = el.getBoundingClientRect(); if(b.width > 0 && b.right > vw + 1 && !el.closest('.table-scroll,.bt-scroller,[class*="scroll"],.pj-tablewrap')){ const cs = getComputedStyle(el); if(cs.position === 'fixed') return; over.push({ tag: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''), right: Math.round(b.right), w: Math.round(b.width) }); } });
        over.sort((a, b) => b.right - a.right);
        return { scrollWidth: de.scrollWidth, bodyScroll: document.body.scrollWidth, inner: window.innerWidth, client: vw, over: over.slice(0, 3) };
      });
      res.push(Object.assign({ w, screen: label }, r));
    };
    // realistic stress: a quote and a contact with long unbroken text, then every Settings section and the Today views
    await p.evaluate(() => { const LONG = 'Extraordinarilylongcustomernamewithoutanyspacesatall-and-more Ltd'; try{ const q = qNewBlank(); q.customer = LONG; q.project = LONG + ' kitchen'; q.address = LONG; state.quotes.push(q); window.__qid = q.id; cxNewContact({ firstName: LONG, lastName: LONG, email: 'averyveryverylongemailaddressthatgoeson@example-with-a-long-domain-name.example.com' }); renderQuotes && renderQuotes(); }catch(e){ console.error(e); } });
    for(const s of SCREENS){
      const ok = await p.evaluate(n => { const t = document.querySelector('.tab[data-tab="' + n + '"]'); if(!t) return false; try{ activateTab(n); }catch(e){ return false; } return true; }, s);
      if(!ok){ res.push({ w, screen: s, skipped: true }); continue; }
      await measure(s);
    }
    await p.evaluate(() => activateTab('quotations'));
    await p.evaluate(() => { try{ qUi.openId = window.__qid; qUi.tab = 'quotes'; renderQuotes(); }catch(e){} }); await measure('quote:open (long text)');
    await p.evaluate(() => { try{ qUi.openId = 0; renderQuotes(); }catch(e){} });
    await p.evaluate(() => activateTab('settings'));
    const secs = await p.evaluate(() => SET_SECTIONS.map(x => x.id));
    for(const id of secs){ await p.evaluate(x => settingsShow(x, false), id); await measure('settings:' + id); }
    await p.evaluate(() => activateTab('today'));
    for(const v of [1, 2, 3]){ await p.evaluate(i => { const b = document.querySelectorAll('.tdp-vs button')[i]; if(b) b.click(); }, v - 1); await measure('today:view' + v); }
    await p.evaluate(() => { const c = document.getElementById('tdpCtl'); if(c) c.classList.add('stuck'); }); await measure('today:sticky bar');
    await p.evaluate(() => { const c = document.getElementById('tdpCtl'); if(c) c.classList.remove('stuck'); });
    await p.evaluate(() => { const b = document.querySelector('#menuBtn,.menu-btn,[data-menu="open"],.bb-more'); if(b) b.click(); }); await measure('menu open');
    // record pages: a contact, a lead/quote/project if the seed has any
    const rec = await p.evaluate(() => { const o = []; try{ if(state.contacts && state.contacts.length) o.push(['contact', state.contacts[0].id]); }catch(e){} return o; });
    for(const [k, id] of rec){
      await p.evaluate(([k, id]) => { try{ if(k === 'contact' && typeof cxOpenContact === 'function') cxOpenContact(id); else if(typeof navGo === 'function') navGo(k + ':' + id); }catch(e){} }, [k, id]);
      await measure('record:' + k);
      await p.evaluate(() => { try{ document.querySelectorAll('.lp-backdrop,.dr-backdrop,.tk-backdrop,.pj-backdrop').forEach(b => b.click()); }catch(e){} });
    }
    await p.context().close();
  }
  await browser.close(); srv.close();
  const bad = res.filter(r => !r.skipped && r.scrollWidth > r.client + 1);
  const lines = ['| viewport | screen | scrollWidth | viewport (clientWidth) | innerWidth | widest overflow |', '|---|---|---|---|---|---|'];
  res.forEach(r => { if(r.skipped) return; lines.push(`| ${r.w} | ${r.screen} | ${r.scrollWidth} | ${r.client} | ${r.inner} | ${r.over.map(o => o.tag + ' →' + o.right).join('; ') || '–'} |`); });
  const out = lines.join('\n') + `\n\nScreens measured: ${res.filter(r => !r.skipped).length}; sideways-scrolling: ${bad.length}\n` + (res.some(r => r.skipped) ? 'Skipped (no such tab): ' + [...new Set(res.filter(r => r.skipped).map(r => r.screen))].join(', ') + '\n' : '');
  console.log(out); if(OUT) fs.writeFileSync(OUT, out);
  if(STRICT && bad.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(2); });
