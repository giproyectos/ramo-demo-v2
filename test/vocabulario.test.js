import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Términos retirados de los textos de usuario (ver docs/VOCABULARIO.md). Una sola palabra por concepto.
const RETIRADOS = [
  [/\bfuera\b(?! de)/i, '«fuera» → «sin cubrir»'],
  [/\bpendientes\b/i, '«pendientes» → «sin cubrir»'],
  [/\bfaltan\b/i, '«faltan» → «sin cubrir»'],
  [/\bno alcanza\b/i, '«no alcanza» → «no cabe»'],
  [/\bcaben\b/i, '«caben» → «cabe»'],
  [/\bplan final\b/i, '«plan final» → «cabe»'],
  [/\bpor encima\b/i, '«por encima» → «sobre la capacidad»'],
  [/\bhoras necesarias\b/i, '«horas necesarias» → «horas pedidas»'],
];
const sinComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '')).join('\n');

test('Vocabulario: ningún texto de usuario usa un término retirado', () => {
  const dir = new URL('../src/', import.meta.url), malos = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    sinComentarios(readFileSync(new URL(f, dir), 'utf8')).split('\n').forEach((linea, i) => {
      for (const [re, msg] of RETIRADOS) if (re.test(linea)) malos.push(`${f}:${i + 1} ${msg}: ${linea.trim().slice(0, 90)}`);
    });
  }
  assert.deepEqual(malos, []);
});
