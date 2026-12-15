import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { XLSX } from '../scripts/generar-ejemplos.mjs';
import { parseUpload } from '../src/upload.js';
import { buildExample } from '../src/data.js';

function leer(f) {
  const wb = XLSX.read(readFileSync(new URL('../ejemplos/' + f, import.meta.url)), { type: 'buffer' });
  const rowsOf = (n) => (wb.Sheets[n] ? XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: null, raw: true }) : null);
  return { necesidad: rowsOf('necesidad'), inventario_y_ordenes: rowsOf('inventario_y_ordenes'), ritmos_y_turnos: rowsOf('ritmos_y_turnos'), calendario: rowsOf('calendario') };
}

test('el archivo modelado carga sin errores y sin diferencias (reproduce los datos de la demo)', () => {
  const r = parseUpload(leer('ramo_datos_modelados.xlsx'), buildExample());
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.diff, []);
});

test('el archivo con cambios carga sin errores y los cambios aparecen en el resumen', () => {
  const r = parseUpload(leer('ramo_datos_con_cambios.xlsx'), buildExample());
  assert.deepEqual(r.errors, []);
  const t = r.diff.join('\n');
  assert.match(t, /Chocoramo paquete x 5/);
  assert.match(t, /Gansito x 37 g: inventario/);
  assert.match(t, /Ponqué Gala Natural x 60 g: cambian las órdenes/);
  assert.match(t, /Calendario: 2 eventos/);
});
