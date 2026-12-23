// Visual smoke test: BROWSER=/path/to/chromium node tools/shoot.mjs <script.mjs> [url]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
const b = await chromium.launch({ executablePath: process.env.BROWSER || '/usr/bin/brave-origin', headless: true, args: ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, ...(process.env.TOUCH ? { hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } } : {}) });
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', (e) => errs.push('PAGEERR ' + e.stack)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ' ' + m.text().slice(0, 600)); });
const t0 = Date.now(); await p.goto(process.argv[3] || 'http://localhost:5199/#debug');
try { await p.waitForFunction(() => window.game && document.querySelector('#load').classList.contains('off'), null, { timeout: 90000 }); console.log('boot ms', Date.now() - t0); const { default: run } = await import(pathToFileURL(process.argv[2]).href); await run(p); } catch (e) { console.log('FAIL', e.message); } finally { console.log([...new Set(errs)].slice(0, 12).join('\n') || 'no console errors'); await b.close(); }
