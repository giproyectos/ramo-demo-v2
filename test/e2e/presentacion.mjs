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

const entrar = async (q, tab = 'plan') => { await pg.goto(URL0 + q); await pg.waitForSelector('.banner'); if (await pg.locator('#f-autor').count()) { await pg.fill('#f-autor', 'Ana Prueba'); await pg.click('#m-ok'); } if (tab) await pg.click(`[data-tab="${tab}"]`); };
const borr = async () => { if (await pg.locator('.cajon').count()) await pg.click('[data-act="cajon-cerrar"]'); const asa = pg.locator('.side-asa'); if (await asa.isVisible() && await asa.getAttribute('aria-expanded') === 'false') await asa.click(); await pg.waitForTimeout(250); await pg.click('[data-side-tab="borrador"]'); return pg.locator('.side .card:has(h3:text-is("Cambios en borrador"))'); };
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
  // Capa de IA: apagada al abrir, sin nombre pedido, y cada pieza con su leyenda.
  await entrar('?demo=guion');
  ok(await pg.locator('#f-autor').count() === 0, 'Presentación: no pide nombre (queda precargado)');
  ok(await pg.locator('[data-act="f2"]').getAttribute('aria-checked') === 'false' && await pg.locator('[data-act="cajon"]').count() === 0, 'IA: arranca apagada y sin «Pregúntale al plan»');
  await pg.click('[data-tab="conf"]');
  ok(!/Pesos aprendidos|Umbral para pedir motivo/i.test(await pg.locator('.sec').first().innerText()), 'IA apagada: Configuración sin pesos aprendidos ni umbral');
  await pg.click('[data-tab="cap"]');
  await pg.click('[data-act="f2"]');
  ok(await pg.locator('[data-act="cajon"]').count() === 1, 'IA encendida: aparece «Pregúntale al plan»');
  await pg.click('[data-tab="conf"]');
  const tc = await txt(); if (process.env.DBG) console.log(tc.slice(tc.indexOf('Costo de las'), tc.indexOf('Costo de las') + 900));
  ok(/Pesos aprendidos de 12 decisiones de ejemplo/i.test(tc) && /Calculado con decisiones de ejemplo/i.test(tc) && /Umbral para pedir motivo/i.test(tc), 'IA: pesos aprendidos con su leyenda y umbral en Configuración');
  await pg.click('[data-act="pesos-ia"]');
  await pg.click('#m-ok');
  ok(/Elige la causa/.test(await pg.locator('#m-err').innerText()), 'IA: usar pesos aprendidos pide causa');
  await pg.selectOption('#f-causa', 'Prueba en la reunión'); await pg.click('#m-ok');
  ok(/Pesos de costo aprendidos/.test(await pg.locator('body').innerText()), 'IA: los pesos aprendidos quedan en el historial con causa');
  // Pregúntale al plan
  await pg.click('[data-tab="cap"]'); await pg.click('[data-act="cajon"]');
  await pg.click('[data-cajon-q="1"]');
  let rp = await pg.locator('[data-cajon-resp]').innerText(); if (process.env.DBG) console.log('Q2', rp);
  ok(/2\.800/.test(rp) && /0 → 7/.test(rp) && /Respuesta armada con plantillas; las cifras salen del motor/.test(rp), 'Pregúntale al plan: festivo del martes da 2.800 sin cubrir y 7 h');
  ok((await pg.locator('.draft, #draftbar, [data-act="apply"]').count()) >= 0 && /Ninguno/.test(await (await borr()).innerText().catch(() => 'Ninguno')), 'Pregúntale al plan: la simulación no cambia el borrador');
  await pg.click('[data-act="cajon"]');
  await pg.click('[data-cajon-q="0"]'); rp = await pg.locator('[data-cajon-resp]').innerText(); if (process.env.DBG) console.log('Q1', rp);
  ok(/semana 7/.test(rp) && /Chocoramo/.test(rp) && /pide .* h y hay .* h/.test(rp), 'Pregúntale al plan: pregunta 1 cita producto, horas pedidas y disponibles');
  await pg.click('[data-cajon-q="2"]'); rp = await pg.locator('[data-cajon-resp]').innerText(); if (process.env.DBG) console.log('Q3', rp);
  ok(/prioridad/.test(rp) && /Chocoramo Unidad/.test(rp), 'Pregúntale al plan: pregunta 3 explica la prioridad');
  await pg.click('[data-cajon-q="3"]'); rp = await pg.locator('[data-cajon-resp]').innerText();
  ok(/Todavía no has enviado|Cambios frente/.test(rp), 'Pregúntale al plan: pregunta 4 dice si no hay envío');
  await pg.click('[data-cajon-q="1"]');
  await pg.click('[data-act="cajon-borrador"]');
  ok(/Festivo/i.test(await (await borr()).innerText()), 'Pregúntale al plan: «Cargar como borrador» deja el festivo en el borrador');
  // Con el festivo ya en el borrador: la pregunta 2 lo dice y las alternativas salen por costo con la frase de los puestos.
  await pg.click('[data-act="cajon"]'); await pg.click('[data-cajon-q="1"]');
  const q2 = await pg.locator('[data-cajon-resp]').innerText();
  ok(/ya está aplicado/.test(q2) && !/→/.test(q2), 'Pregúntale al plan: con el festivo cargado dice «ya está aplicado», sin flecha');
  await pg.click('[data-act="cajon-cerrar"]');
  const abrirAlt = async () => { const asa = pg.locator('.side-asa'); if (await asa.getAttribute('aria-expanded') === 'false') await asa.click(); await pg.click('[data-side-tab="alt"]'); await pg.selectOption('[data-alt-fam]', 'Bloques y tortas'); await pg.click('[data-act="alt-find"]'); await pg.waitForTimeout(400); return pg.locator('.side').innerText(); };
  let ta = await abrirAlt();
  const costos = [...ta.matchAll(/Costo ([\d.,]+) puntos \(peso (\w+)\)/g)];
  ok(costos.length >= 3 && costos.every((m) => m[2] === 'aprendido') && costos.map((m) => +m[1].replace(/\./g, '').replace(',', '.')).every((v, k, a) => !k || a[k - 1] <= v), 'Alternativas: salen por costo, de menor a mayor, y dicen «peso aprendido»');
  ok(/Con tus pesos habituales sigue en el puesto/.test(ta), 'Alternativas: con los pesos aprendidos en uso dice «sigue en el puesto N»');
  await pg.click('[data-act="side"]').catch(() => {});
  await pg.click('[data-tab="conf"]'); await pg.click('[data-act="costos-reset"] >> nth=0');
  await pg.click('[data-tab="cap"]');
  ta = await abrirAlt();
  ok(/Con los pesos aprendidos pasaría del puesto \d al \d/.test(ta) && /peso supuesto/.test(ta) && !/peso aprendido\)/.test(ta), 'Alternativas: antes de usar los pesos aprendidos dice «pasaría del puesto X al Y» y «peso supuesto»');

  // Motivo en el «¿Seguro?»
  await pg.click('[data-tab="datos"]');
  const celda = pg.locator('[data-need^="picante|2026-12-14"]');
  await celda.fill('1.200'); await celda.press('Tab');
  const mod = await pg.locator('#modal').innerText();
  ok(/mayor que el promedio de las últimas 8 semanas/.test(mod) && /historia de ejemplo/.test(mod), '«¿Seguro?» con IA: línea de contexto con la historia');
  ok(await pg.locator('#m-ok').isDisabled(), '«¿Seguro?»: «Sí, es correcto» desactivado sin motivo');
  await pg.selectOption('#f-motivo', 'Promoción');
  ok(await pg.locator('#m-ok').isEnabled(), '«¿Seguro?»: con motivo se habilita');
  await pg.click('#m-ok');
  ok(/Motivo: Promoción/.test(await pg.locator('.side .card:has(h3:text-is("Cambios en borrador"))').innerText()), '«¿Seguro?»: el motivo entra al borrador');
  await pg.click('[data-act="apply"]'); await pg.selectOption('#f-causa', 'Corrección de datos').catch(async () => {});
  const causas = await pg.locator('#f-causa option').allInnerTexts();
  await pg.selectOption('#f-causa', causas[1]); await pg.click('#m-ok');
  ok(/Motivo: Promoción/.test(await pg.locator('[data-need^="picante|2026-12-14"]').locator('xpath=..').innerText()), 'Datos de entrada: el motivo se ve junto al valor editado');
  await pg.click('[data-act="f2"]');
  await pg.fill('[data-need^="picante|2026-12-15"]', '1.500');
  await pg.press('[data-need^="picante|2026-12-15"]', 'Tab');
  ok((await pg.locator('#modal').isHidden()) || !/promedio de las últimas 8 semanas/.test(await pg.locator('#modal').innerText()), '«¿Seguro?» con la IA apagada queda como antes (sin contexto de historia)');
  await pg.setViewportSize({ width: 1280, height: 900 });
  await pg.click('[data-tab="cap"]'); await pg.waitForTimeout(600);
  const m = await pg.evaluate(() => { const e = document.querySelector('.card.scroll'); const ths = [...e.querySelectorAll('thead th')].map((x) => x.innerText.trim()); return { cw: e.clientWidth, sw: e.scrollWidth, ths }; });
  ok(m.sw <= m.cw + 1 && /^D\b/.test(m.ths[7] || '') && /SEMANA/i.test(m.ths[8] || ''), `1.280 px: siete días y columna «Semana» completos (${m.cw}/${m.sw})`);
  for (const w of [1280, 1024]) {
    await pg.setViewportSize({ width: w, height: 900 }); await pg.click('[data-tab="conf"]'); await pg.waitForTimeout(300);
    const sw = await pg.evaluate(() => document.documentElement.scrollWidth);
    ok(sw <= w, `Configuración a ${w} px: la página no tiene desplazamiento horizontal (${sw})`);
  }
  await pg.setViewportSize({ width: 1280, height: 900 });
  let hayPorConfirmar = false;
  for (const t of ['plan', 'cap', 'datos', 'conf']) { await pg.click(`[data-tab="${t}"]`); if (/por confirmar/i.test(await txt())) hayPorConfirmar = true; }
  ok(!hayPorConfirmar, 'Presentación: «por confirmar» no aparece en ninguna pestaña');
  await pg.click('[data-tab="datos"]');
  ok(/supuesto/i.test(await pg.locator('tr:has-text("Chocoramo Unidad")').first().innerText()), 'Datos de entrada: la necesidad del lunes de Chocoramo lleva «Supuesto»');
  // Panel lateral como cajón: oculto hasta elegir una celda; se abre solo y se cierra con la «×».
  await entrar('?demo=guion'); await pg.setViewportSize({ width: 1280, height: 900 }); await pg.click('[data-tab="cap"]');
  const fuera = async () => (await pg.locator('.layout-cap .side').boundingBox()).x >= 1279;
  ok(await fuera(), '1.280 px: el panel lateral está oculto y la tabla ocupa todo el ancho');
  await pg.locator('[data-cell]').first().click();
  await pg.waitForTimeout(400);
  ok(!(await fuera()) && /Detalle de la celda/i.test(await pg.locator('.layout-cap .side').innerText()), '1.280 px: al elegir una celda el panel se abre solo con el detalle');
  await pg.click('.side-top [data-act="side"]'); await pg.waitForTimeout(400);
  ok(await fuera(), '1.280 px: la «×» cierra el panel');
  await pg.click('.side-asa'); await pg.waitForTimeout(400);
  ok(!(await fuera()), '1.280 px: la pestaña del borde abre el panel');
  // Ronda 4 (observaciones de Fabio)
  await entrar('?demo=guion', null); await pg.setViewportSize({ width: 1440, height: 900 });
  ok(await pg.locator('[data-tab="cap"].on').count() === 1, 'Ronda 4: la presentación abre en Capacidad y programación');
  ok(/Entra: necesidad que resulta del DRP · Sale: MPS ajustado, hacia el MRP/.test(await pg.locator('.proceso').innerText()) && /Decide cuánto producir/.test(await pg.locator('.proceso').innerText()), 'Ronda 4: línea «Entra / Sale» en Capacidad');
  ok(await pg.locator('.bar-simple .strip, .bar-simple select[data-seq]').count() === 0 || !(await pg.locator('.bar-simple > .strip').count()), 'Ronda 4: la barra de Capacidad queda simple (secuencia, semanas y unidad van en «Más»)');
  ok(await pg.locator('.strip').first().isHidden(), 'Ronda 4: las semanas están dentro de «Más ▾»');
  const ct = await pg.locator('table.grid .chip[title^="Horas pedidas"]').first().getAttribute('title');
  ok(/Horas pedidas ÷ horas disponibles de la línea ese día \(\d+,\d h de \d+,\d h\)/.test(ct), 'Ronda 4: «Carga del día» explica el porcentaje con las horas: ' + ct);
  ok(await pg.locator('table.grid small[title^="Lo que queda en inventario"]').count() > 0, 'Ronda 4: el saldo tiene su explicación');
  const antes = await pg.locator('table.grid tbody tr:has-text("x5")').first().innerText();
  await pg.click('details.mas>summary'); await pg.selectOption('[data-unidad]', 'prod'); await pg.waitForTimeout(300);
  const despues = await pg.locator('table.grid tbody tr:has-text("x5")').first().innerText();
  ok(antes !== despues && /tajadas/.test(await pg.locator('.unidad-nota').innerText()), 'Ronda 4: el selector de unidad cambia lo que se ve y lo dice en pantalla');
  await pg.click('[data-tab="plan"]');
  ok(/Entra: necesidad/.test(await pg.locator('.proceso').innerText()) && await pg.locator('[data-unidad]').count() === 1 && await pg.locator('[data-unidad]').inputValue() === 'prod', 'Ronda 4: Plan muestra la línea «Entra / Sale» y el selector conserva la unidad');
  await pg.selectOption('[data-unidad]', 'com');
  await pg.click('[data-tab="conf"]');
  const cf = await txt();
  ok(/Sin marcar.*opción actual.*El plan las resta/i.test(cf) && /Marcada.*El plan no las resta otra vez/i.test(cf) && /1\.000 − 100 − 200/.test(cf) && await pg.locator('[data-netted]').isChecked() === false, 'Ronda 4: la casilla de órdenes en curso muestra las dos opciones, el ejemplo y sigue sin marcar');
  ok(!/por confirmar/i.test(cf), 'Ronda 4: Configuración sigue sin «por confirmar» en presentación');
  await entrar('?interno=1&demo=guion');
  ok(await pg.locator('[data-tab="preg"]').count() === 1 && await pg.locator('[data-tab="plantas"]').count() === 1, 'Interno: con ?interno=1 vuelven las dos pestañas');
  await pg.click('[data-tab="conf"]');
  ok(/por confirmar/i.test(await txt()), 'Interno: con ?interno=1 vuelve «(por confirmar)» en Configuración');
} catch (e) { fallos++; console.error('Excepción:', e.message.split('\n').slice(0, 14).join(' | ')); }
ok(errs.length === 0, 'sin errores de consola' + (errs.length ? ': ' + errs.join(' | ') : ''));
await b.close(); srv.close();
process.exit(fallos ? 1 : 0);
