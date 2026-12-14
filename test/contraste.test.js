import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const v = (n) => { const h = css.match(new RegExp(`--${n}:(#[0-9a-fA-F]{3,6})\\b`))[1]; return h.length === 4 ? '#' + [...h.slice(1)].map((c) => c + c).join('') : h; };
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('Contraste: los pares texto/fondo de la interfaz cumplen 4,5:1 (WCAG AA)', () => {
  const pares = [['mut', 'bg'], ['mut', 'card'], ['ok', 'okbg'], ['warn', 'warnbg'], ['bad', 'badbg'], ['gray', 'graybg'], ['ink', 'bg'], ['brand', 'card']];
  for (const [t, f] of pares) assert.ok(ratio(v(t), v(f)) >= 4.5, `${t} sobre ${f}: ${ratio(v(t), v(f)).toFixed(2)}`);
  assert.ok(ratio('#7f1d1d', '#f6b8b8') >= 4.5, 'rojo medio');
  assert.ok(ratio('#ffffff', '#c62828') >= 4.5, 'rojo fuerte');
});

test('Tamaño: ningún texto de la hoja de estilos baja de 12 px', () => {
  const chicos = [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].filter((m) => +m[1] < 12);
  assert.deepEqual(chicos.map((m) => m[0]), []);
});
