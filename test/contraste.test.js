import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const v = (n) => { const h = css.match(new RegExp(`--${n}:(#[0-9a-fA-F]{3,6})\\b`))[1]; return h.length === 4 ? '#' + [...h.slice(1)].map((c) => c + c).join('') : h; };
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('Contraste: los pares texto/fondo cumplen 4,5:1 (WCAG AA)', () => {
  const pares = [
    ['humo', 'hueso'], ['humo', 'papel'], ['grafito', 'hueso'], ['grafito', 'papel'], ['ok', 'verde-tenue'], ['warn', 'warnbg'],
    ['vino', 'vino-tenue'], ['vino', 'papel'], ['gray', 'graybg'], ['pino', 'papel'], ['pino', 'hueso'], ['pizarra', 'papel'], ['pizarra', 'brand2'],
    ['hueso', 'pino'], ['sobre-pino-aprox', 'pino'], ['laton', 'pino'], ['laton-tenue', 'grafito'], ['hueso', 'grafito'], ['grafito', 'laton'],
    ['#ffffff', 'vino'], ['#2B0A0F', '#D99AA1'], ['grafito', 'laton-tenue'], ['hueso', 'pino2'], ['laton', 'grafito'],
  ];
  const c = (x) => (x === 'sobre-pino-aprox' ? '#C9CBC1' : x.startsWith('#') ? x : v(x));
  for (const [t, f] of pares) assert.ok(ratio(c(t), c(f)) >= 4.5, `${t} sobre ${f}: ${ratio(c(t), c(f)).toFixed(2)}`);
});

test('Tamaño: ningún texto de la hoja de estilos baja de 12 px', () => {
  const chicos = [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].filter((m) => +m[1] < 12);
  assert.deepEqual(chicos.map((m) => m[0]), []);
});
