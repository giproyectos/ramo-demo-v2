import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, applyOps, alternativas, familiasConRojo, scheduleSet, describeOp, weekSummary, addDays, LIMITES, costoAlternativa } from '../src/engine.js';
import { buildExample, START } from '../src/data.js';

const D = (n) => addDays(START, n);
const festivoMartes = () => applyOps(buildExample(), [{ t: 'cal', entry: { date: D(1), line: '*', tipo: 'festivo' } }]);
const BLOQUES = 'Ponqués';

test('Sin rojo no hay alternativas', () => {
  const r = alternativas(buildExample(), 0);
  assert.equal(r.familia, null);
  assert.deepEqual(r.lista, []);
});

test('Martes festivo en Bloques: la primera alternativa es +1 turno el lunes y lo resuelve (ejemplo 6.6)', () => {
  const cfg = festivoMartes();
  const r = alternativas(cfg, 0, { familia: BLOQUES });
  assert.equal(r.familia, BLOQUES);
  const a = r.lista[0];
  assert.equal(a.tipo, 'turno');
  assert.deepEqual(a.ops, [{ t: 'turnos', line: 'bloques', date: D(0), turnos: 2 }]);
  assert.equal(a.resuelve, true);
  assert.deepEqual(a.antes, { redDays: 4, over: 7, unmet: 2800 });
  assert.deepEqual(a.despues, { redDays: 0, over: 0, unmet: 0 });
  // aplicarla de verdad deja a la familia en verde
  const res = compute(applyOps(cfg, a.ops));
  assert.equal(familiasConRojo(res, 0).includes(BLOQUES), false);
});

test('Cada alternativa mejora a su familia y no empeora el resto del horizonte (se verifica aplicándola)', () => {
  const cfg = festivoMartes(), base = compute(cfg);
  const horizonte = (res) => { let r = 0, o = 0; for (let i = 0; i < 13; i++) { const w = weekSummary(res, i); r += w.redDays; o += w.over; } return [r, o]; };
  const [r0, o0] = horizonte(base);
  for (const fam of familiasConRojo(base, 0)) {
    const { lista } = alternativas(cfg, 0, { familia: fam, max: 10 });
    for (const a of lista) {
      const res = compute(applyOps(cfg, a.ops)), [r, o] = horizonte(res);
      assert.ok(r <= r0 && o <= o0 + 1e-6, `${a.titulo} empeora el horizonte`);
      assert.ok(a.despues.redDays < a.antes.redDays || a.despues.over < a.antes.over, `${a.titulo} no mejora`);
    }
  }
});

test('Máximo tres alternativas y de tipos distintos', () => {
  const { lista } = alternativas(festivoMartes(), 0, { familia: BLOQUES });
  assert.ok(lista.length >= 2 && lista.length <= 3);
  assert.equal(new Set(lista.map((a) => a.tipo)).size, lista.length);
});

test('Límites físicos: nunca más de 24 h por día ni más de 4 h de extensión', () => {
  const cfg = buildExample(), sem = 6; // semana de la promoción de Chocoramo
  const { lista } = alternativas(cfg, sem, { familia: 'Chocoramo', max: 10 });
  assert.ok(lista.length > 0);
  assert.equal(lista.some((a) => a.tipo === 'turno'), false); // 19 h + otro turno de 6,33 h pasa de 24 h
  for (const a of lista) {
    const c = applyOps(cfg, a.ops), res = compute(c);
    for (const x of res.lineDay.choco) assert.ok(x.avail <= LIMITES.horasDia + 1e-6);
    for (const o of a.ops) if (o.t === 'cal') assert.ok(o.entry.horas <= LIMITES.extensionDia);
  }
});

test('Extender horas pide aprobación', () => {
  const { lista } = alternativas(festivoMartes(), 0, { familia: BLOQUES, max: 10 });
  const h = lista.find((a) => a.tipo === 'horas');
  assert.ok(h && h.requiereAprobacion === true);
  assert.equal(h.ops[0].entry.tipo, 'extension');
});

test('Mover tiempo entre líneas de la misma cuadrilla', () => {
  const cfg = festivoMartes();
  cfg.lines.maiz.cuadrilla = cfg.lines.bloques.cuadrilla;
  cfg.lines.maiz.turnos = [2, 2, 2, 2, 2, 2, 0]; // maíz con holgura
  const { lista } = alternativas(cfg, 0, { familia: BLOQUES, max: 10 });
  const c = lista.find((a) => a.tipo === 'cuadrilla');
  assert.ok(c, 'debe ofrecer pasar un turno de maíz a bloques');
  assert.deepEqual(c.ops.map((o) => [o.line, o.turnos]), [['maiz', 1], ['bloques', 2]]);
});

test('Repartir la recuperación: sube el stock objetivo de forma escalonada en semanas anteriores', () => {
  const cfg = buildExample(), sem = 6;
  // Promoción mucho más fuerte que la de la demo (que sí tiene solución): ya no alcanza ni con horas extra razonables.
  for (const id of ['choco-u', 'choco-x5']) for (const [d, f] of Object.entries(cfg.need[id])) if (d >= addDays(START, 42) && d < addDays(START, 49)) for (const k of Object.keys(f)) f[k] = Math.round(f[k] * 1.35 / 1.18);
  const { lista } = alternativas(cfg, sem, { familia: 'Chocoramo', max: 10 });
  const a = lista.find((x) => x.tipo === 'adelantar');
  assert.ok(a, 'debe ofrecer repartir la recuperación');
  const semanas = a.ops.map((o) => o.week);
  assert.ok(semanas.every((w) => w < addDays(START, sem * 7)), 'solo semanas anteriores');
  const cant = a.ops.map((o) => o.val.cantidad);
  assert.deepEqual(cant, [...cant].sort((x, y) => x - y)); // escalonado creciente
  assert.ok(a.despues.over < a.antes.over);
});

test('En la primera semana no se ofrece repartir hacia atrás', () => {
  const { lista } = alternativas(festivoMartes(), 0, { familia: 'Chocoramo', max: 10 });
  assert.equal(lista.some((a) => a.tipo === 'adelantar'), false);
});

test('Corrida adicional: agrega un día de producción sin quitar los existentes', () => {
  const cfg = applyOps(buildExample(), [{ t: 'addRun', prod: 'bloque', date: D(3) }]);
  const s = scheduleSet(cfg, 'bloque');
  assert.ok(s.has(D(0)) && s.has(D(1)) && s.has(D(3)));
  assert.match(describeOp({ t: 'addRun', prod: 'bloque', date: D(3) }, cfg), /Ponqué Ramo Tradicional x 230 g: corrida adicional el jueves/);
});

test('Costo comparable: +1 turno de 8 h = 8 × 3 = 24 con los pesos por defecto, y cambia con los pesos editados', () => {
  const cfg = festivoMartes();
  const a = alternativas(cfg, 0, { familia: BLOQUES }).lista[0];
  assert.deepEqual(a.costo, { extra: 8, sinCubrir: 0, adelantado: 0, secuencia: 0, total: 24 });
  const b = alternativas({ ...cfg, costos: { extra: 10 } }, 0, { familia: BLOQUES }).lista[0];
  assert.equal(b.costo.total, 80);
});

test('Costo: cambios de secuencia pesan 0,5 y días adelantados 1 (cada semana de stock objetivo = 7 días)', () => {
  const alt = { personalHoras: 0, ops: [{ t: 'move' }, { t: 'invert' }, { t: 'stock' }, { t: 'stock' }] };
  assert.deepEqual(costoAlternativa(buildExample(), alt, 2), { extra: 0, sinCubrir: 2, adelantado: 14, secuencia: 2, total: 2 * 12 + 14 + 1 });
});

test('Con más tipos que lugares, la lista combina criterios distintos (A, B, C) y marca el de menor costo', () => {
  const cfg = festivoMartes();
  const completa = alternativas(cfg, 0, { familia: BLOQUES, max: 10 }).lista;
  assert.ok(completa.length >= 3, 'hay al menos 3 tipos para escoger');
  const r = alternativas(cfg, 0, { familia: BLOQUES, max: 2 }).lista;
  assert.equal(r.length, 2);
  assert.equal(new Set(r.map((x) => JSON.stringify(x.ops))).size, 2, 'sin duplicados');
  const letras = r.flatMap((x) => x.criterios.map((c) => c.letra));
  assert.ok(letras.includes('A') && letras.includes('B') && letras.includes('C') && letras.includes('$'));
});

test('Reglas de planta: ninguna alternativa viola una regla vigente (prueba de mutación de RF-07)', () => {
  // Bloque corre lunes y martes; con el martes festivo, «correr Bloque también el jueves» es una alternativa válida...
  const sinRegla = alternativas(festivoMartes(), 0, { familia: BLOQUES, max: 10 }).lista;
  assert.ok(sinRegla.some((a) => a.ops.some((o) => o.t === 'addRun' && o.prod === 'bloque' && o.date === D(3))), 'sin regla se ofrece el jueves');
  // ...pero con «Bloque no corre el jueves» ya no debe ofrecerse ni mover producción a ese día.
  const cfg = applyOps(festivoMartes(), []);
  cfg.rules = [{ tipo: 'dia_no_permitido', prod: 'bloque', dia: 3 }];
  const conRegla = alternativas(cfg, 0, { familia: BLOQUES, max: 10 }).lista;
  assert.ok(conRegla.length > 0);
  for (const a of conRegla) {
    const res = compute(applyOps(cfg, a.ops));
    const viola = res.rows.bloque.some((r) => r.run && new Date(r.date + 'T00:00:00Z').getUTCDay() === 4);
    assert.equal(viola, false, a.titulo);
  }
  assert.equal(conRegla.some((a) => a.ops.some((o) => o.t === 'addRun' && o.date === D(3))), false);
});

test('Reglas de planta: «no el mismo día» también se respeta', () => {
  const cfg = festivoMartes();
  cfg.rules = [{ tipo: 'no_mismo_dia', prods: ['bloque', 'ramito'] }];
  for (const a of alternativas(cfg, 0, { familia: BLOQUES, max: 10 }).lista) {
    const res = compute(applyOps(cfg, a.ops));
    assert.equal(res.rows.bloque.some((r, t) => r.run && res.rows.ramito[t].run), false, a.titulo);
  }
});

test('B5: cada alternativa dice qué queda sin cubrir y avisa si solo traslada el faltante a otro producto', () => {
  const cfg = festivoMartes();
  const r = alternativas(cfg, 0, { familia: BLOQUES, max: 8 });
  assert.ok(r.lista.length > 0);
  for (const a of r.lista) {
    assert.ok(Array.isArray(a.quedan) && Array.isArray(a.trasladaA));
    const total = a.quedan.reduce((s, x) => s + x.qty, 0);
    assert.ok(Math.abs(total - weekSummary(compute(applyOps(cfg, a.ops)), 0).unmet) < 1e-6 || a.quedan.every((x) => cfg.products.find((p) => p.id === x.id).familia === BLOQUES), 'lo que queda es de la familia');
    if (a.resuelve) assert.deepEqual(a.quedan, []);
  }
  const base = compute(cfg), antes = new Set(Object.entries(base.rows).filter(([, rs]) => rs.slice(0, 7).some((x) => x.sinCubrir > 0)).map(([id]) => id));
  for (const a of r.lista) for (const nombre of a.trasladaA) {
    const id = cfg.products.find((p) => p.nombre === nombre).id;
    assert.ok(!antes.has(id), `${nombre} no tenía faltante antes`);
  }
});
