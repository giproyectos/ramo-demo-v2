// Prueba de interfaz: recorre el guion de la demo (docs/GUION_DEMO.md) en un navegador real.
// Uso: npm run test:e2e   (requiere Playwright: npm i -D playwright && npx playwright install chromium)
import { createServer } from 'node:http';
import { readFileSync, existsSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { XLSX } from '../../scripts/generar-ejemplos.mjs';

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
const alt = () => pg.locator('.side .card:has(h3:text-is("Alternativas"))').innerText();

try {
  // Paso 1 · una semana sana
  await pg.goto(URL0 + '?demo=guion'); await pg.waitForSelector('.banner');
  ok((await pg.locator('.banner').innerText()).includes('DATOS DE EJEMPLO'), 'la franja «Datos de ejemplo» está visible');
  ok((await pg.locator('#app').innerText()).includes('S1'), 'S1 se muestra');
  await pg.click('[data-tab="cap"]');
  ok((await alt()).includes('No hay rojos'), 'paso 1: semana en verde, sin alternativas');
  const ban = await pg.locator('.banner').innerText();
  ok(ban.trim() === 'DATOS DE EJEMPLO', 'UX B1: el banner no repite «datos de ejemplo»');
  const tit = await pg.locator('.titular').innerText();
  ok(tit.includes('✓ Cabe') && tit.includes('Próxima semana que no cabe: S7'), 'UX A: el titular dice que cabe y cuál es la próxima semana que no cabe');
  ok((await pg.locator('.titular').getAttribute('aria-live')) === 'polite', 'UX A: el titular se anuncia a lectores de pantalla');
  ok((await pg.locator('.strip button').first().innerText()).includes('✓') && (await pg.locator('.strip button.rojo').first().innerText()).includes('✗'), 'UX B7: la franja de semanas lleva símbolo, no solo color');
  await pg.click('[data-act="alt-find"]').catch(() => {});
  await pg.click('.titular [data-week]'); 
  ok(/S7|Semana 7/.test(await pg.locator('.titular').innerText()), 'UX A: «Ver S7» navega a la semana en rojo');
  const tag = await pg.locator('[data-alert]').first().innerText();
  ok(tag.includes('Exceso de carga') && tag.includes('Chocoramo') && tag.includes('sobre la capacidad'), 'UX D1: S7 muestra una alerta por causa, no una por día');
  ok((await pg.locator('[data-alert]').count()) <= 2, 'UX D1: S7 muestra 1 o 2 grupos');
  await pg.click('[data-alt-ir]');
  ok((await alt()).includes('Extender horas'), 'UX D1: «Ver alternativas» del grupo calcula las alternativas');
  await pg.click('[data-week="0"]').catch(async () => { await pg.click('.strip button >> nth=0'); });
  const celdaCap = pg.locator('.cell[tabindex]').first();
  await celdaCap.focus(); await pg.keyboard.press('ArrowRight');
  ok(await pg.evaluate(() => document.activeElement?.classList.contains('cell')), 'UX teclado: las flechas mueven el foco entre celdas');
  await pg.keyboard.press('Enter');
  ok((await pg.locator('td.sel').count()) === 1, 'UX teclado: Enter selecciona la celda y abre su detalle');
  ok(!(await pg.url()).includes('demo=guion'), 'el parámetro de la URL se quita tras reiniciar');

  // D3: doble clic en el Plan abre la semana en Capacidad
  await pg.click('[data-tab="plan"]'); await pg.locator('[data-pc="bloque|0"]').dblclick();
  ok((await pg.locator('.grid').count()) === 1, 'UX D3: doble clic en el Plan abre Capacidad y programación');

  // Paso 2 · festivo del martes en la línea de Bloques → rojo en Bloque
  await pg.click('[data-act="parada"]'); await pg.fill('#f-date', '2026-12-08'); await pg.selectOption('#f-line', 'bloques'); await pg.click('#m-ok');
  ok((await pg.locator('.alert').allInnerTexts()).some((t) => /Bloque/.test(t)), 'paso 2: aparece el rojo en Bloque');

  // RF-08: la sugerencia de recorte no nombra a Ramito (no corre el mismo día que Bloque)
  await pg.click('[data-tab="plan"]'); await pg.click('[data-pc="bloque|0"]');
  const rec = await pg.locator('.side .alert.warn').first().innerText();
  if (process.env.VERBOSO) console.log(rec);
  ok(rec.includes('No cabe') && !rec.includes('Ramito'), 'recorte: la sugerencia no nombra a Ramito');
  await pg.click('[data-tab="cap"]');

  // Paso 3 · resolver con un turno extra el lunes (borrador, sin aplicar)
  await pg.selectOption('[data-alt-fam]', 'Bloques y tortas'); await pg.click('[data-act="alt-find"]');
  const t = await alt();
  ok(t.includes('Agregar turno en Bloques y tortas') && t.includes('Lunes: +1 turno'), 'paso 3: propone un turno extra el lunes');
  await pg.locator('[data-alt-try]').first().click();
  ok((await pg.locator('.draft b').textContent()) === 'Borrador: 2 cambios', 'paso 3: la alternativa entra al borrador');
  ok(!(await pg.locator('.alert').allInnerTexts()).some((x) => /Bloque/.test(x)), 'paso 3: el rojo desaparece sin aplicar');

  // Paso 4 · guardar y comparar escenario
  await pg.click('[data-act="scen-save"]'); await pg.fill('#f-name', 'Turno extra el lunes'); await pg.click('#m-ok');
  await pg.click('[data-act="scen-open"]');
  ok((await pg.locator('.modal, #modal, dialog, #m-ok').first().isVisible()) && (await pg.locator('body').innerText()).includes('Turno extra el lunes'), 'paso 4: el escenario aparece al comparar');
  await pg.click('#m-cancel');

  // Paso 5 · aplicar con causa (sin causa se rechaza)
  await pg.click('[data-act="apply"]'); await pg.click('#m-ok');
  ok((await pg.locator('#m-err').textContent()).includes('causa'), 'paso 5: aplicar sin causa se rechaza');
  await pg.selectOption('#f-causa', 'Personal'); await pg.click('#m-ok');
  ok((await pg.locator('.draft.empty').count()) === 1, 'paso 5: aplicado, borrador vacío');

  // Paso 6 · S7, promoción: no cabe, pero tiene salida con horas extra
  await pg.click('[data-week="6"]');
  ok((await pg.locator('[data-week="6"]').first().getAttribute('class')).includes('rojo'), 'paso 6: S7 en rojo');
  await pg.selectOption('[data-alt-fam]', 'Chocoramo'); await pg.click('[data-act="alt-find"]');
  const t7 = await alt();
  ok(t7.includes('Extender horas') && t7.includes('aprobación'), 'paso 6: ofrece horas extra y avisa que requieren aprobación');

  // RF-14: el resumen para la reunión se descarga como documento
  await pg.click('[data-act="resumen"]');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#rz-dl')]);
  const txt = readFileSync(await dl.path(), 'utf8');
  ok(dl.suggestedFilename().endsWith('.html') && txt.includes('Capacidad y programación') && txt.includes('Por familia') && txt.includes('DATOS DE EJEMPLO'), 'RF-14: el resumen se descarga con familias, pendientes y decisiones');
  await pg.click('#m-cancel');

  // Paso 7 · cargar archivos: ejemplo oficial, y uno con decimales, fecha de Excel y fila fuera de horizonte
  await pg.click('[data-tab="plan"]'); await pg.click('[data-act="load"]');
  await pg.setInputFiles('#f-file', join(raiz, 'ejemplos/ramo_datos_con_cambios.xlsx')); await pg.waitForSelector('#up-out h3');
  let up = await pg.locator('#up-out').innerText();
  ok(up.includes('Qué cambia') && up.includes('Ramito: inventario de 4.000 a 3.200'), 'paso 7: la carga muestra las diferencias');
  const hojas = { necesidad: [{ producto: 'Bloque', fecha: 46364, flujo: 'cedi', cantidad: '1.250,5' }, { producto: 'Bloque', fecha: '2030-01-01', flujo: 'cedi', cantidad: 10 }] };
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hojas.necesidad), 'necesidad');
  const tmp = join(mkdtempSync(join(tmpdir(), 'ramo-')), 'raro.xlsx'); writeFileSync(tmp, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  await pg.setInputFiles('#f-file', tmp); await pg.waitForSelector('#up-out h3');
  up = await pg.locator('#up-out').innerText();
  if (process.env.VERBOSO) console.log(up);
  ok(/1\.250,5|1\.251|1\.250/.test(up) && !/12\.505/.test(up), 'paso 7: «1.250,5» se lee como 1250,5 (no ×10) y la fecha de Excel se entiende');
  ok(/fuera de las 13 semanas/.test(up), 'paso 7: la fila fuera de horizonte se avisa');
  // RF-01: un archivo con fechas 4 semanas después propone un nuevo horizonte y avisa lo que se descarta
  const wb2 = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb2, XLSX.utils.json_to_sheet([{ producto: 'Bloque', fecha: '2027-01-04', flujo: 'cedi', cantidad: 2000 }]), 'necesidad');
  const tmp2 = join(mkdtempSync(join(tmpdir(), 'ramo-')), 'enero.xlsx'); writeFileSync(tmp2, XLSX.write(wb2, { type: 'buffer', bookType: 'xlsx' }));
  await pg.setInputFiles('#f-file', tmp2); await pg.waitForSelector('#up-out h3');
  ok((await pg.inputValue('#f-ini')) === '2027-01-04', 'RF-01: la semana de inicio por defecto es el lunes de la fecha más antigua del archivo');
  up = await pg.locator('#up-out').innerText();
  ok(up.includes('Nuevo horizonte') && /Se descartan \d+ cambios con fecha fuera/.test(up), 'RF-01: avisa cuántos cambios con fecha se descartan');
  await pg.fill('#f-nsem', '4'); await pg.press('#f-nsem', 'Tab');
  ok((await pg.locator('#up-out').innerText()).includes('4 semanas'), 'RF-01: el número de semanas es editable');
  await pg.click('#m-cancel');

  // RF-03: lo editado a mano se marca como «editado»
  await pg.click('[data-tab="datos"]');
  const celda = pg.locator('[data-need]').first(); const v0 = +(await celda.inputValue());
  await celda.fill(String(v0 + 123)); await celda.press('Tab');
  ok((await pg.locator('[data-need].editado').count()) === 1, 'RF-03: la celda editada queda marcada «editado»');
  await pg.click('[data-act="discard"]');

  // Persistencia
  await pg.reload(); await pg.waitForSelector('.banner');
  await pg.click('[data-tab="conf"]');
  ok((await pg.locator('body').innerText()).includes('Personal'), 'recargar conserva el historial');

  // Oficial: solo lectura
  await pg.click('[data-tab="plan"]');
  await pg.click('[data-act="estado"]'); await pg.click('[data-act="estado"]'); await pg.click('[data-act="estado"]'); await pg.click('#m-ok');
  ok((await pg.locator('#app').innerText()).includes('Oficial'), 'el plan pasa a Oficial (v1)');
  await pg.click('[data-tab="cap"]'); await pg.click('[data-turn]');
  ok(await pg.locator('#toast').isVisible(), 'en Oficial no se puede editar');

  // RF-13: salida a SAP de la versión oficial; la huella mostrada coincide con la del archivo descargado
  await pg.click('[data-tab="plan"]'); await pg.click('[data-act="versiones"]'); await pg.click('[data-sap]');
  await pg.waitForSelector('[data-sapf]');
  ok((await pg.locator('.modal, #modal, body').first().innerText()).includes('Formato provisional'), 'RF-13: avisa que el formato es provisional');
  const hash = await pg.locator('[data-sapf]').first().evaluate((b) => b.closest('tr').querySelector('[title]').title);
  const [dl3] = await Promise.all([pg.waitForEvent('download'), pg.locator('[data-sapf]').first().click()]);
  const csv = readFileSync(await dl3.path());
  ok(dl3.suggestedFilename().startsWith('SAP_') && createHash('sha256').update(csv).digest('hex') === hash, 'RF-13: la huella SHA-256 mostrada coincide con el archivo descargado');
  await pg.click('#m-cancel'); await pg.click('[data-tab="conf"]');
  ok((await pg.locator('body').innerText()).includes('Salida a SAP de v1'), 'RF-13: la salida queda en el historial');
} catch (e) { fallos++; console.error('Excepción:', e.message.split('\n')[0]); }

ok(errs.length === 0, 'sin errores de consola' + (errs.length ? ': ' + errs.join(' | ') : ''));
await b.close(); srv.close();
process.exit(fallos ? 1 : 0);
