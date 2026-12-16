// Prueba de interfaz del modo presentación (lo que ve Ramo). Uso: node test/e2e/presentacion.mjs   (requiere Playwright: npm i -D playwright && npx playwright install chromium)
import { createServer } from 'node:http';
import { readFileSync, existsSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const req = createRequire(import.meta.url);
let chromium;
for (const m of ['playwright', process.env.PWPATH, '/opt/node-tools/node_modules/playwright/index.js'].filter(Boolean)) {
  try { ({ chromium } = req(m)); break; } catch {}
}
if (!chromium) { console.error('No se encontró Playwright. Instálalo con: npm i -D playwright && npx playwright install chromium'); process.exit(2); }

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png' };
const srv = createServer((q, s) => {
  const u = new URL(q.url, 'http://x').pathname, f = normalize(join(raiz, u === '/' ? 'index.html' : u));
  if (!f.startsWith(raiz) || !existsSync(f) || !TIPOS[extname(f)]) { s.writeHead(404).end(); return; }
  s.writeHead(200, { 'content-type': TIPOS[extname(f)] }).end(readFileSync(f));
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${srv.address().port}/`;

let fallos = 0;
const ok = (c, m) => { console.log(c ? 'OK  ' : 'FALLA', m); if (!c) fallos++; };
const b = await chromium.launch();
const pg = await (await b.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true })).newPage();
const errs = [];
pg.on('pageerror', (e) => errs.push(e.message));
pg.on('console', (m) => m.type() === 'error' && !m.location().url.endsWith('/api/salud') && errs.push(m.text() + ' ' + (m.location().url || '')));

const entrar = async (q) => { await pg.goto(URL0 + q); await pg.waitForSelector('.banner'); if (await pg.locator('#f-autor').count()) { await pg.fill('#f-autor', 'Ana Prueba'); await pg.click('#m-ok'); } };
const txt = () => pg.locator('body').innerText();
try {
  await entrar('?demo=guion');
  const t = await txt();
  ok(!(await pg.locator('[data-tab="preg"]').count()) && !(await pg.locator('[data-tab="plantas"]').count()), 'Presentación: sin pestañas «Por confirmar con Ramo» ni «Confirmación de plantas»');
  ok(await pg.locator('[data-tab="conf"]').count() === 1, 'Presentación: Configuración sigue visible');
  ok(!/\bSAP\b/.test(t) && !/Fase 2/.test(t), 'Presentación: no aparece SAP ni «Fase 2»');
  ok(!/Gala|Gansito|Achiras|Tostacos|Ponqu|Pasabocas/.test(t), 'Presentación: ningún nombre real de producto');
  await pg.click('[data-act="versiones"]');
  ok(!/SAP/.test(await pg.locator('#modal').innerText()), 'Presentación: «Versiones oficiales» sin Salida a SAP');
  await pg.keyboard.press('Escape');
  await pg.click('[data-tab="conf"]');
  ok(!/Usuarios|inicio de sesión/i.test(await txt()), 'Presentación: Configuración sin usuarios ni roles');
  await pg.setViewportSize({ width: 1280, height: 900 });
  await pg.click('[data-tab="cap"]'); await pg.waitForTimeout(600);
  const m = await pg.evaluate(() => { const e = document.querySelector('.card.scroll'); const ths = [...e.querySelectorAll('thead th')].map((x) => x.innerText.trim()); return { cw: e.clientWidth, sw: e.scrollWidth, ths }; });
  ok(m.sw <= m.cw + 1 && /^D\b/.test(m.ths[7] || '') && /SEMANA/i.test(m.ths[8] || ''), `1.280 px: siete días y columna «Semana» completos (${m.cw}/${m.sw})`);
  ok((await pg.locator('.layout .side').boundingBox()).y > (await pg.locator('.layout .card.scroll').boundingBox()).y, '1.280 px: el panel de alertas queda debajo de la tabla');
  await entrar('?interno=1&demo=guion');
  ok(await pg.locator('[data-tab="preg"]').count() === 1 && await pg.locator('[data-tab="plantas"]').count() === 1, 'Interno: con ?interno=1 vuelven las dos pestañas');
} catch (e) { fallos++; console.error('Excepción:', e.message.split('\n').slice(0, 14).join(' | ')); }
ok(errs.length === 0, 'sin errores de consola' + (errs.length ? ': ' + errs.join(' | ') : ''));
await b.close(); srv.close();
process.exit(fallos ? 1 : 0);
