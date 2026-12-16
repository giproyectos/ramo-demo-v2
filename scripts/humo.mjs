// Script de humo: recorre festivo → alternativa con causa → enviar → Ajustado → Oficial → nueva versión,
// con la Fase 2 apagada y encendida, y comprueba que no hay errores de consola ni NaN en ninguna pestaña.
// Uso: node scripts/humo.mjs   (requiere Playwright, igual que test/e2e/guion.mjs)
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../', import.meta.url)), req = createRequire(import.meta.url);
let chromium;
for (const m of ['playwright', process.env.PWPATH, '/opt/node-tools/node_modules/playwright/index.js'].filter(Boolean)) { try { ({ chromium } = req(m)); break; } catch {} }
if (!chromium) { console.error('No se encontró Playwright.'); process.exit(2); }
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

async function recorrido(f2) {
  const pg = await (await b.newContext({ viewport: { width: 1800, height: 1000 }, acceptDownloads: true })).newPage();
  const errs = [], et = f2 ? 'Fase 2 encendida' : 'Fase 2 apagada';
  pg.on('pageerror', (e) => errs.push(e.message));
  pg.on('console', (m) => m.type() === 'error' && !m.location().url.endsWith('/api/salud') && errs.push(m.text() + ' ' + (m.location().url || '')));
  const sinNaN = async (donde) => ok(!/\bNaN\b|undefined|Infinity/.test(await pg.locator('#app').innerText()), `${et}: sin NaN en ${donde}`);
  try {
    await pg.goto(URL0 + '?interno=1&demo=guion'); await pg.waitForSelector('.banner'); await pg.fill('#f-autor', 'Ana Prueba'); await pg.click('#m-ok');
    if (f2) { await pg.click('[data-act="f2"]'); ok((await pg.locator('[data-act="f2"]').getAttribute('aria-checked')) === 'true', `${et}: el interruptor queda encendido`); }
    else ok((await pg.locator('[data-act="f2"]').getAttribute('aria-checked')) === 'false', `${et}: arranca apagada`);
    // festivo del martes en Bloques y tortas
    await pg.click('[data-tab="cap"]'); await pg.click('[data-act="parada"]'); await pg.fill('#f-date', '2026-12-15'); await pg.selectOption('#f-line', 'bloques'); await pg.click('#m-ok');
    await pg.click('[data-side-tab="alt"]'); await pg.selectOption('[data-alt-fam]', 'Bloques y tortas'); await pg.click('[data-act="alt-find"]'); await pg.locator('[data-alt-try]').first().click();
    await pg.click('[data-act="apply"]'); await pg.selectOption('#f-causa', 'Avería de máquina'); await pg.click('#m-ok');
    ok((await pg.locator('.draft.empty').count()) === 1, `${et}: alternativa aplicada con causa`);
    if (f2) {
      await pg.click('[data-f2-cap="esperada"]'); await sinNaN('capacidad esperada');
      ok((await pg.locator('.ia-banda').innerText()).includes('8 de cada 10 semanas'), `${et}: leyenda de la capacidad esperada`);
      await pg.click('[data-f2-cap="nominal"]');
    }
    // enviar
    await pg.click('[data-tab="plan"]'); await pg.click('[data-act="estado"]');
    const modal = await pg.locator('#modal').innerText();
    ok(f2 ? /Distribución lo bajó en 8 de las últimas 12 semanas/.test(modal) && /no bloquea el envío/.test(modal) : !/historia de ejemplo/i.test(modal), `${et}: el modal de envío ${f2 ? 'muestra el aviso de ajustes' : 'queda como siempre'}`);
    await pg.uncheck('#f-exp'); await pg.click('#m-ok');
    ok(/enviado a distribución/i.test(await pg.locator('.estado').innerText()), `${et}: pasa a Enviado`);
    await pg.click('[data-act="estado"]'); await pg.check('#f-ok').catch(() => {}); await pg.click('#m-ok');
    ok(/ajustado/i.test(await pg.locator('.estado').innerText()), `${et}: pasa a Ajustado`);
    await pg.click('[data-act="estado"]'); await pg.click('#m-ok');
    ok(/oficial/i.test(await pg.locator('.estado').innerText()), `${et}: pasa a Oficial`);
    await pg.click('.oficial-aviso [data-act="nueva-version"]');
    ok(/inicial/i.test(await pg.locator('.estado .on').innerText()), `${et}: nueva versión (vuelve a Inicial)`);
    // Pieza 0: periodos del stock tomados de la necesidad
    await pg.click('[data-tab="plan"]'); await pg.click('[data-pc="picante|0"]');
    ok(/Periodos\s+Manual/.test((await pg.locator('.side [data-so-origen]').evaluate((e) => e.parentElement.innerText)).replace(/\n/g, ' ')) || (await pg.locator('[data-so-origen]').inputValue()) === 'manual', `${et}: el stock arranca en «Manual»`);
    await pg.selectOption('[data-so-origen]', 'necesidad');
    const usados = await pg.locator('[data-so-usados]').innerText();
    ok(/Periodos usados: 5\.600, 5\.600, 5\.712/.test(usados), `${et}: «${usados}»`);
    ok(/Objetivo por cobertura: 2\.416/.test((await pg.locator('.side').innerText()).replace(/\s+/g, ' ')), `${et}: objetivo 2.416 tomando los periodos de la necesidad`);
    if (f2) { // pieza A sobre el plan: elegir una celda de Maíz Picante
      const t = await pg.locator('.side').innerText(); if (process.env.DEBUG_HUMO) console.log(t.slice(0, 1200));
      ok(/Sugerido por el modelo: 3,2 días de cobertura/.test(t) && /Calculado con el historial de ejemplo de las últimas semanas/i.test(t), `${et}: tarjeta de cobertura sugerida`);
      await pg.click('[data-act="f2-usar"]'); if (process.env.DEBUG_HUMO) console.log((await pg.locator('.side').innerText()).slice(0, 1500), '| TOAST', await pg.locator('#toast').innerText());
      ok(/Sugerido por el modelo \(historia de ejemplo\)/.test(await pg.locator('.draft, .side').allInnerTexts().then((x) => x.join(' '))), `${et}: «Usar sugerencia» entra al borrador con su nota`);
    }
    for (const tab of ['plan', 'cap', 'datos', 'plantas', 'conf', 'preg']) { await pg.click(`[data-tab="${tab}"]`); await sinNaN(`la pestaña ${tab}`); }
  } catch (e) { fallos++; console.error('Excepción:', e.message.split('\n').slice(0, 6).join(' | ')); }
  ok(errs.length === 0, `${et}: sin errores de consola${errs.length ? ': ' + errs.join(' | ') : ''}`);
  await pg.context().close();
}
await recorrido(false);
await recorrido(true);
await b.close(); srv.close();
process.exit(fallos ? 1 : 0);
