// Motor de cálculo del demo «Capacidad y programación». Sin dependencias ni DOM.
export const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const DIAS_LARGO = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MS = 86400000;
const toDate = (s) => new Date(s + 'T00:00:00Z');
const toISO = (d) => d.toISOString().slice(0, 10);
export const addDays = (s, n) => toISO(new Date(toDate(s).getTime() + n * MS));
export const wd = (s) => (toDate(s).getUTCDay() + 6) % 7; // 0 = lunes
export const diffDays = (a, b) => Math.round((toDate(b) - toDate(a)) / MS);
export const mondayOf = (s) => addDays(s, -wd(s));
const sumObj = (o) => Object.values(o).reduce((a, b) => a + (Number(b) || 0), 0);
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------- Secuencia (días en que se produce cada producto) ----------
export function scheduleSet(cfg, pid) {
  const p = cfg.products.find((x) => x.id === pid);
  const H = cfg.nWeeks * 7;
  const set = new Set();
  for (let t = 0; t < H; t++) {
    const d = addDays(cfg.startDate, t);
    if (p.dias.includes(wd(d))) set.add(d);
  }
  for (const e of cfg.scheduleEdits || []) {
    if (e.prod !== pid) continue;
    (e.remove || []).forEach((d) => set.delete(d));
    (e.add || []).forEach((d) => set.add(d));
  }
  return set;
}

// Necesidad total (suma de los cuatro flujos) de las `n` semanas que empiezan en `mondayISO`; solo las que caen dentro del horizonte.
export function periodosDeNecesidad(cfg, pid, mondayISO, n) {
  const out = [], fin = addDays(cfg.startDate, cfg.nWeeks * 7);
  for (let k = 0; k < n; k++) {
    const ini = addDays(mondayISO, k * 7);
    if (ini < cfg.startDate || ini >= fin) continue;
    let t = 0;
    for (let i = 0; i < 7; i++) { const f = cfg.need?.[pid]?.[addDays(ini, i)]; if (f) t += sumObj(f); }
    out.push(t);
  }
  return out;
}
// El valor de stock de esa semana, con los periodos ya resueltos: los escritos a mano (origen «manual», lo de siempre)
// o los tomados de la necesidad (origen «necesidad»): la semana del cálculo y las N − 1 siguientes, cada semana con su propia ventana.
export function stockResuelto(cfg, pid, mondayISO) {
  const s = cfg.stock?.[pid];
  const v = s?.weeks?.[mondayISO] || s?.default || { metodo: 'fijo', cantidad: 0 };
  if (v.metodo !== 'cobertura' || v.origen !== 'necesidad') return v;
  const n = Math.max(1, Math.round(v.nPeriodos) || 3), periodos = periodosDeNecesidad(cfg, pid, mondayISO, n);
  return { ...v, periodos, diasTotales: periodos.length < n ? periodos.length * 7 : (v.diasTotales > 0 ? v.diasTotales : n * 7) };
}
export function stockObjetivo(cfg, pid, mondayISO) {
  return stockValue(stockResuelto(cfg, pid, mondayISO));
}
// Stock objetivo por cobertura (Fabio): consumo diario = suma de los N periodos ÷ días totales de esos periodos; objetivo = consumo diario × días de cobertura.
// Compatibilidad: los datos guardados con `diasPeriodo` (días de un periodo) equivalen a diasPeriodo × cantidad de periodos.
export const diasTotalesDe = (v) => {
  const n = (v.periodos || []).length;
  return v.diasTotales > 0 ? v.diasTotales : v.diasPeriodo > 0 ? v.diasPeriodo * n : 7 * n;
};
export function stockValue(v) {
  if (v.metodo === 'cobertura') {
    const per = v.periodos || [];
    const dias = diasTotalesDe(v);
    if (!per.length || !(dias > 0)) return 0;
    const consumo = per.reduce((a, b) => a + b, 0) / dias;
    return Math.round(consumo * (v.diasCobertura || 0));
  }
  return Math.round(v.cantidad || 0);
}

// ---------- Horas disponibles por línea y día ----------
export function availability(cfg, lid, d) {
  const l = cfg.lines[lid];
  const turnos = cfg.turnosByDate?.[lid]?.[d] ?? l.turnos[wd(d)];
  let h = turnos * l.horasTurno;
  let closed = false;
  for (const e of cfg.calendar || []) {
    if (e.date !== d) continue;
    if (e.line !== '*' && e.line !== lid) continue;
    if (e.tipo === 'extension') h += e.horas || 0;
    else if (e.tipo === 'festivo' || e.horas == null) closed = true;
    else h -= e.horas;
  }
  // `cumplimiento` (opcional, por defecto 1): fracción de las horas que de verdad se logran. Con 1 el resultado es idéntico al nominal.
  return closed ? 0 : Math.max(0, h) * (l.cumplimiento ?? 1);
}

// ---------- Cálculo principal ----------
export function compute(cfg) {
  const H = cfg.nWeeks * 7;
  const dates = Array.from({ length: H }, (_, t) => addDays(cfg.startDate, t));
  const idx = Object.fromEntries(dates.map((d, t) => [d, t]));
  const lineIds = Object.keys(cfg.lines);
  const avail = {};
  for (const lid of lineIds) avail[lid] = dates.map((d) => availability(cfg, lid, d));
  const P = cfg.products;
  const need = {}, flows = {}, ord = {}, runs = {}, pn = {}, po = {}, sched = {};
  for (const p of P) {
    need[p.id] = new Array(H).fill(0);
    flows[p.id] = Array.from({ length: H }, () => ({ cedi: 0, hd: 0, export: 0, innov: 0 }));
    for (const [d, f] of Object.entries(cfg.need[p.id] || {})) {
      const t = idx[d];
      if (t == null) continue;
      flows[p.id][t] = { ...flows[p.id][t], ...f };
      need[p.id][t] = sumObj(f);
    }
    ord[p.id] = new Array(H).fill(0);
    if (!cfg.ordersNetted)
      for (const o of cfg.orders[p.id] || []) {
        const t = idx[o.date];
        if (t != null) ord[p.id][t] += o.qty;
      }
    pn[p.id] = [0]; po[p.id] = [0];
    for (let t = 0; t < H; t++) { pn[p.id].push(pn[p.id][t] + need[p.id][t]); po[p.id].push(po[p.id][t] + ord[p.id][t]); }
    sched[p.id] = scheduleSet(cfg, p.id);
    runs[p.id] = [];
    for (let t = 0; t < H; t++) if (sched[p.id].has(dates[t]) && avail[p.linea][t] > 0) runs[p.id].push(t);
  }
  const nextRun = {}; // pid -> t -> próxima corrida
  for (const p of P) {
    nextRun[p.id] = {};
    runs[p.id].forEach((t, i) => (nextRun[p.id][t] = runs[p.id][i + 1] ?? H));
  }
  const saldo = Object.fromEntries(P.map((p) => [p.id, cfg.inventory[p.id] || 0]));
  const rows = Object.fromEntries(P.map((p) => [p.id, []]));
  const lineDay = Object.fromEntries(lineIds.map((l) => [l, []]));
  for (let t = 0; t < H; t++) {
    const d = dates[t];
    const monday = addDays(d, -wd(d));
    const here = {};
    for (const p of P) {
      const isRun = nextRun[p.id][t] != null;
      const r = {
        t, date: d, need: need[p.id][t], flows: flows[p.id][t], ordersIn: ord[p.id][t],
        saldoAntes: saldo[p.id], run: isRun, planned: 0, effective: 0, adjust: 0, horas: null,
        sinRitmo: false, so: stockObjetivo(cfg, p.id, monday),
      };
      if (isRun) {
        const n = nextRun[p.id][t];
        r.ventana = { desde: d, hasta: addDays(d, n - t - 1), dias: n - t };
        r.needSum = pn[p.id][n] - pn[p.id][t];
        r.ordersSum = po[p.id][n] - po[p.id][t];
        r.adjust = cfg.adjustments?.[p.id + '|' + d]?.delta || 0;
        r.motivo = cfg.adjustments?.[p.id + '|' + d]?.motivo || '';
        r.base = Math.round(r.needSum + r.so - r.saldoAntes - r.ordersSum);
        r.planned = Math.max(0, r.base + r.adjust);
        const ritmo = cfg.lines[p.linea].ritmo;
        if (ritmo) r.horas = (r.planned * p.factor) / ritmo; else r.sinRitmo = true;
        (here[p.linea] ||= []).push({ p, r });
      }
      r.pid = p.id;
      rows[p.id].push(r);
    }
    for (const lid of lineIds) {
      const A = avail[lid][t];
      const list = (here[lid] || []).sort((a, b) => a.p.prioridad - b.p.prioridad);
      let remaining = A, req = 0, noRate = false;
      for (const { p, r } of list) {
        if (r.sinRitmo) { r.effective = r.planned; noRate = true; continue; }
        req += r.horas;
        if (r.horas <= remaining + 1e-9) { remaining -= r.horas; r.effective = r.planned; }
        else {
          r.effective = Math.max(0, Math.floor((remaining * cfg.lines[lid].ritmo) / p.factor + 1e-9));
          remaining = 0;
        }
      }
      lineDay[lid].push({ t, date: d, avail: A, req, noRate, hasRuns: list.length > 0,
        load: A > 0 ? req / A : req > 0 ? Infinity : null });
    }
    for (const p of P) {
      const r = rows[p.id][t];
      r.sinCubrir = r.planned - r.effective;
      r.saldo = saldo[p.id] + r.ordersIn + r.effective - r.need;
      saldo[p.id] = r.saldo;
      r.status = r.run && r.sinRitmo ? 'sinritmo' : r.saldo < 0 ? 'rojo' : r.saldo < r.so ? 'amarillo' : 'verde';
    }
  }
  return { cfg, dates, idx, rows, lineDay, avail, H };
}

// ---------- Resumen y alertas ----------
export function weekSummary(res, w) {
  const a = w * 7, b = a + 7;
  let over = 0, redDays = 0, unmet = 0, overDays = 0, req = 0, av = 0, noRate = false;
  const byProd = {}, sinRitmo = [];
  for (const lid of Object.keys(res.lineDay))
    for (const x of res.lineDay[lid].slice(a, b)) {
      req += x.req; av += x.avail;
      if (x.req > x.avail + 1e-9) { over += x.req - x.avail; overDays++; }
      if (x.noRate) noRate = true;
    }
  for (const p of res.cfg.products)
    for (const r of res.rows[p.id].slice(a, b)) {
      if (r.saldo < 0) { redDays++; byProd[p.id] = (byProd[p.id] || 0) + 1; }
      if (r.run && r.sinRitmo && !sinRitmo.includes(p.nombre)) sinRitmo.push(p.nombre);
      unmet += r.sinCubrir;
    }
  const red = over > 1e-9 || redDays > 0;
  // Tres veredictos: «nocabe» (hay rojo; si además faltan ritmos se avisa aparte), «sincalcular» (falta ritmo y no hay rojo visible: no se puede afirmar que cabe) y «cabe».
  const estado = red ? 'nocabe' : (noRate || sinRitmo.length) ? 'sincalcular' : 'cabe';
  return { red, estado, over, overDays, redDays, unmet, req, av, noRate: noRate || sinRitmo.length > 0, sinRitmo, byProd };
}

const f1 = (n) => (Math.round(n * 10) / 10).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
const f0 = (n) => Math.round(n).toLocaleString('es-CO');
export const fmt = { h: f1, n: f0 };

export function alerts(res, w) {
  const cfg = res.cfg, a = w * 7, out = [];
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  for (const [lid, l] of Object.entries(cfg.lines))
    res.lineDay[lid].slice(a, a + 7).forEach((x) => {
      if (x.req > x.avail + 1e-9)
        out.push({ date: x.date, tipo: 'capacidad', line: lid,
          text: `${cap(DIAS_LARGO[wd(x.date)])}: ${l.nombre} pasa la capacidad en ${f1(x.req - x.avail)} h.` });
    });
  for (const p of cfg.products) {
    const rs = res.rows[p.id].slice(a, a + 7);
    const first = rs.find((r) => r.saldo < 0);
    if (first)
      out.push({ date: first.date, tipo: 'saldo', prod: p.id,
        text: `${cap(DIAS_LARGO[wd(first.date)])}: ${p.nombre} no cabe: ${f0(-first.saldo)} ${p.unidadCom || 'unidades'} sin cubrir.` });
    if (rs.some((r) => r.run && r.sinRitmo))
      out.push({ date: rs.find((r) => r.run && r.sinRitmo).date, tipo: 'sinritmo', prod: p.id,
        text: `${p.nombre} no tiene ritmo: no se puede calcular su carga.` });
  }
  // cuadrilla en dos líneas el mismo día
  const byCuad = {};
  for (const [lid, l] of Object.entries(cfg.lines)) (byCuad[l.cuadrilla] ||= []).push(lid);
  for (const [c, lids] of Object.entries(byCuad)) {
    if (lids.length < 2) continue;
    for (let t = a; t < a + 7; t++) {
      const act = lids.filter((l) => res.lineDay[l][t].req > 0);
      if (act.length < 2) continue;
      const total = act.reduce((s, l) => s + res.lineDay[l][t].req, 0);
      const maxAv = Math.max(...act.map((l) => res.lineDay[l][t].avail));
      if (total > maxAv + 1e-9)
        out.push({ date: res.dates[t], tipo: 'cuadrilla',
          text: `${cap(DIAS_LARGO[wd(res.dates[t])])}: ${c} está en ${act.length} líneas a la vez.` });
    }
  }
  for (const r of cfg.rules || []) {
    for (let t = a; t < a + 7; t++) {
      const d = res.dates[t];
      if (r.tipo === 'dia_no_permitido') {
        const p = cfg.products.find((x) => x.id === r.prod);
        if (wd(d) === r.dia && res.rows[r.prod][t].run)
          out.push({ date: d, tipo: 'regla', prod: r.prod, text: `${p.nombre} está programado un día no permitido (${DIAS_LARGO[r.dia]}).` });
      } else if (r.tipo === 'no_mismo_dia') {
        if (r.prods.every((id) => res.rows[id][t].run)) {
          const names = r.prods.map((id) => cfg.products.find((x) => x.id === id).nombre).join(' y ');
          out.push({ date: d, tipo: 'regla', text: `${cap(DIAS_LARGO[wd(d)])}: ${names} no pueden correr el mismo día.` });
        }
      }
    }
  }
  return out.sort((x, y) => x.date.localeCompare(y.date));
}

// ---------- Cambios (borrador) ----------
function weekDates(monday) { return Array.from({ length: 7 }, (_, i) => addDays(monday, i)); }
function edit(c, prod, remove, add) { (c.scheduleEdits ||= []).push({ prod, remove, add }); }

export function applyOp(cfg, op) {
  const c = cfg;
  switch (op.t) {
    case 'move': edit(c, op.prod, [op.from], [op.to]); break;
    case 'addRun': edit(c, op.prod, [], [op.date]); break;
    case 'swapDays':
      for (const p of c.products) {
        const s = scheduleSet(c, p.id), A = s.has(op.a), B = s.has(op.b);
        if (A && !B) edit(c, p.id, [op.a], [op.b]);
        else if (!A && B) edit(c, p.id, [op.b], [op.a]);
      }
      break;
    case 'swapProds': {
      const wk = weekDates(op.week);
      const sa = scheduleSet(c, op.a), sb = scheduleSet(c, op.b);
      const da = wk.filter((d) => sa.has(d)), db = wk.filter((d) => sb.has(d));
      edit(c, op.a, da, db); edit(c, op.b, db, da);
      break;
    }
    case 'invert': {
      const wk = weekDates(op.week);
      const prods = c.products.filter((p) => p.familia === op.familia);
      const all = prods.flatMap((p) => { const s = scheduleSet(c, p.id); return wk.filter((d) => s.has(d)).map(wd); });
      if (!all.length) break;
      const lo = Math.min(...all), hi = Math.max(...all);
      for (const p of prods) {
        const s = scheduleSet(c, p.id);
        const cur = wk.filter((d) => s.has(d));
        edit(c, p.id, cur, cur.map((d) => wk[lo + hi - wd(d)]));
      }
      break;
    }
    case 'sequence': {
      const wk = weekDates(op.week);
      for (const p of c.products) {
        const pat = op.pattern[p.id];
        if (!pat) continue;
        const s = scheduleSet(c, p.id);
        edit(c, p.id, wk.filter((d) => s.has(d)), pat.map((i) => wk[i]));
      }
      break;
    }
    case 'turnos': ((c.turnosByDate ||= {})[op.line] ||= {})[op.date] = Math.max(0, op.turnos); break;
    case 'cal': (c.calendar ||= []).push(op.entry); break;
    case 'adjust': (c.adjustments ||= {})[op.prod + '|' + op.date] = { delta: op.delta, motivo: op.motivo }; break;
    case 'stock': { const s = ((c.stock ||= {})[op.prod] ||= {}); (s.weeks ||= {})[op.week] = op.val; break; }
    case 'need': {
      (c.editados ||= {})[`need|${op.prod}|${op.date}|${op.flujo}`] = 1;
      const byDate = ((c.need ||= {})[op.prod] ||= {});
      const f = { cedi: 0, hd: 0, export: 0, innov: 0, ...(byDate[op.date] || {}) };
      f[op.flujo] = Math.max(0, op.val);
      if (Object.values(f).every((v) => !v)) delete byDate[op.date]; else byDate[op.date] = f;
      break;
    }
    case 'inventory': (c.inventory ||= {})[op.prod] = op.val; (c.editados ||= {})[`inv|${op.prod}`] = 1; break;
    case 'orderAdd': (c.editados ||= {})[`ord|${op.prod}`] = 1; ((c.orders ||= {})[op.prod] ||= []).push({ date: op.date, qty: op.qty }); break;
    case 'orderDel': { (c.editados ||= {})[`ord|${op.prod}`] = 1; const l = (c.orders ||= {})[op.prod] || []; const i = l.findIndex((o) => o.date === op.date && o.qty === op.qty); if (i >= 0) l.splice(i, 1); break; }
    case 'orderSet': { (c.editados ||= {})[`ord|${op.prod}`] = 1; const l = (c.orders ||= {})[op.prod] || []; const o = l.find((x) => x.date === op.date && x.qty === op.antes); if (o) o.qty = op.qty; break; }
    case 'corte': c.corte = op.val; (c.editados ||= {}).corte = 1; break;
    case 'param': // cambio de configuración (ritmo, factor, prioridad)
      if (op.what === 'ritmo') c.lines[op.id].ritmo = op.val;
      else if (op.what === 'factor') c.products.find((p) => p.id === op.id).factor = op.val;
      else if (op.what === 'prioridad') c.products.find((p) => p.id === op.id).prioridad = op.val;
      break;
    default: throw new Error('operación desconocida ' + op.t);
  }
}
export function applyOps(cfg, ops) {
  const c = clone(cfg);
  for (const op of ops) applyOp(c, op);
  return c;
}
// Repite las operaciones de una semana en las k semanas siguientes (vigencia).
export function repeatOps(ops, weeks) {
  const out = [];
  const shift = (v, n) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? addDays(v, n) : v);
  for (const op of ops) {
    out.push(op);
    // Cantidades, stock y parámetros valen para lo que se eligió; un festivo o una parada es de una fecha concreta: no se repite.
    if (['adjust', 'stock', 'param', 'cal', 'need', 'inventory', 'orderAdd', 'orderDel', 'orderSet', 'corte'].includes(op.t)) continue;
    for (let k = 1; k < weeks; k++) {
      const o = clone(op), n = 7 * k;
      for (const key of ['from', 'to', 'a', 'b', 'date', 'week']) if (o[key]) o[key] = shift(o[key], n);
      if (o.entry) o.entry.date = shift(o.entry.date, n);
      out.push(o);
    }
  }
  return out;
}
export const FLUJO_NOMBRE = { cedi: 'CEDI', hd: 'Hard Discount', export: 'Exportación', innov: 'Innovación' };
export function describeOp(op, cfg) {
  const pn = (id) => cfg.products.find((p) => p.id === id)?.nombre || id;
  const dn = (d) => `${DIAS_LARGO[wd(d)]} ${d.slice(8)}/${d.slice(5, 7)}`;
  switch (op.t) {
    case 'move': return `${pn(op.prod)}: de ${dn(op.from)} a ${dn(op.to)}`;
    case 'addRun': return `${pn(op.prod)}: corrida adicional el ${dn(op.date)}`;
    case 'swapDays': return `Intercambiar ${dn(op.a)} y ${dn(op.b)}`;
    case 'swapProds': return `Intercambiar ${pn(op.a)} y ${pn(op.b)}`;
    case 'invert': return `Invertir el orden de ${op.familia}`;
    case 'sequence': return `Usar secuencia «${op.name}»`;
    case 'turnos': return `${cfg.lines[op.line].nombre}: ${op.turnos} turno(s) el ${dn(op.date)}`;
    case 'cal': return `${op.entry.tipo[0].toUpperCase() + op.entry.tipo.slice(1)} el ${dn(op.entry.date)}${op.entry.horas ? ` (${op.entry.horas} h)` : ''}`;
    case 'adjust': return `Ajuste ${op.delta > 0 ? '+' : ''}${op.delta} a ${pn(op.prod)} (${dn(op.date)})`;
    case 'stock': return `Stock objetivo de ${pn(op.prod)}, semana del ${dn(op.week)}${op.val.metodo === 'fijo' ? ': ' + f0(op.val.cantidad) : ' (días de cobertura)' + (op.val.origen === 'necesidad' ? ' (periodos de la necesidad)' : '')}`;
    case 'need': return `Necesidad de ${pn(op.prod)} (${FLUJO_NOMBRE[op.flujo]}) ${dn(op.date)}: de ${f0(op.antes)} a ${f0(op.val)}`;
    case 'inventory': return `Inventario de ${pn(op.prod)}: de ${f0(op.antes)} a ${f0(op.val)}`;
    case 'orderAdd': return `Orden en curso de ${pn(op.prod)}: +${f0(op.qty)} el ${dn(op.date)}`;
    case 'orderDel': return `Orden en curso de ${pn(op.prod)}: se quita ${f0(op.qty)} del ${dn(op.date)}`;
    case 'orderSet': return `Orden en curso de ${pn(op.prod)} (${dn(op.date)}): de ${f0(op.antes)} a ${f0(op.qty)}`;
    case 'corte': return `Fecha de corte: de ${op.antes} a ${op.val}`;
    case 'param': return `Parámetro ${op.what} de ${op.id}`;
  }
  return op.t;
}

// ---------- Horizonte móvil ----------
// Abre la semana siguiente: la semana 1 pasa a ser la 2. El inventario de arranque es el saldo proyectado
// al cierre de la semana que se cierra (puede ser negativo: pendiente por cubrir). Se descartan las órdenes,
// los festivos, los cambios de secuencia, los turnos y los ajustes de fechas que ya pasaron.
// copiarUltima: la nueva última semana arranca con la necesidad de la anterior (si no hay datos en esas fechas).
export function rollWeek(cfg, { copiarUltima = true } = {}) {
  const res = compute(cfg);
  const c = clone(cfg);
  const H = cfg.nWeeks * 7, nuevo = addDays(cfg.startDate, 7);
  const futuro = (d) => d >= nuevo;
  for (const p of cfg.products) c.inventory[p.id] = Math.round(res.rows[p.id][6].saldo);
  c.startDate = nuevo;
  c.corte = nuevo;
  for (const p of cfg.products) {
    const old = c.need[p.id] || {}, next = {};
    for (const [d, f] of Object.entries(old)) if (futuro(d)) next[d] = f;
    if (copiarUltima)
      for (let k = H - 7; k < H; k++) {
        const from = addDays(cfg.startDate, k), to = addDays(from, 7);
        if (old[from] && !next[to]) next[to] = { ...old[from] };
      }
    c.need[p.id] = next;
    c.orders[p.id] = (c.orders[p.id] || []).filter((o) => futuro(o.date));
  }
  c.calendar = (c.calendar || []).filter((e) => futuro(e.date));
  c.scheduleEdits = (c.scheduleEdits || [])
    .map((e) => ({ ...e, remove: (e.remove || []).filter(futuro), add: (e.add || []).filter(futuro) }))
    .filter((e) => e.remove.length || e.add.length);
  for (const l of Object.keys(c.turnosByDate || {})) for (const d of Object.keys(c.turnosByDate[l])) if (!futuro(d)) delete c.turnosByDate[l][d];
  for (const k of Object.keys(c.adjustments || {})) if (!futuro(k.split('|')[1])) delete c.adjustments[k];
  for (const pid of Object.keys(c.stock || {})) for (const w of Object.keys(c.stock[pid].weeks || {})) if (!futuro(w)) delete c.stock[pid].weeks[w];
  return c;
}

// Mueve el horizonte a otra semana de inicio (siempre lunes), con otro número de semanas (4 a 26) y otra fecha de corte.
// Lo que tiene fecha y cae fuera del nuevo horizonte se descarta y se cuenta; lo que cae dentro se conserva.
// No toca el inventario: la carga que sigue trae el inventario de la nueva fecha de corte.
export function reencuadrar(cfg, inicio, { nWeeks = cfg.nWeeks, corte = inicio } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || wd(inicio) !== 0) throw new Error('La semana de inicio debe ser un lunes.');
  if (!Number.isInteger(nWeeks) || nWeeks < 4 || nWeeks > 26) throw new Error('El horizonte va de 4 a 26 semanas.');
  const c = clone(cfg), fin = addDays(inicio, nWeeks * 7 - 1), dentro = (d) => d >= inicio && d <= fin;
  const desc = { necesidad: 0, ordenes: 0, calendario: 0, secuencias: 0, turnos: 0, ajustes: 0, stock: 0 };
  c.startDate = inicio; c.nWeeks = nWeeks; c.corte = corte;
  for (const p of c.products) {
    const next = {};
    for (const [d, f] of Object.entries(c.need[p.id] || {})) if (dentro(d)) next[d] = f; else desc.necesidad++;
    c.need[p.id] = next;
    const ord = c.orders[p.id] || [];
    c.orders[p.id] = ord.filter((o) => dentro(o.date)); desc.ordenes += ord.length - c.orders[p.id].length;
  }
  const cal = c.calendar || []; c.calendar = cal.filter((e) => dentro(e.date)); desc.calendario = cal.length - c.calendar.length;
  c.scheduleEdits = (c.scheduleEdits || []).map((e) => {
    const r = (e.remove || []).filter(dentro), a = (e.add || []).filter(dentro);
    desc.secuencias += (e.remove || []).length - r.length + (e.add || []).length - a.length;
    return { ...e, remove: r, add: a };
  }).filter((e) => e.remove.length || e.add.length);
  for (const l of Object.keys(c.turnosByDate || {})) for (const d of Object.keys(c.turnosByDate[l])) if (!dentro(d)) { delete c.turnosByDate[l][d]; desc.turnos++; }
  for (const k of Object.keys(c.adjustments || {})) if (!dentro(k.split('|')[1])) { delete c.adjustments[k]; desc.ajustes++; }
  for (const pid of Object.keys(c.stock || {})) for (const w of Object.keys(c.stock[pid].weeks || {})) if (!dentro(w)) { delete c.stock[pid].weeks[w]; desc.stock++; }
  for (const k of Object.keys(c.editados || {})) { const f = k.split('|')[2]; if (f && /^\d{4}-/.test(f) && !dentro(f)) delete c.editados[k]; }
  return { c, descartados: desc, total: Object.values(desc).reduce((x, y) => x + y, 0) };
}

// ---------- Alternativas calculadas ----------
// Cuando una semana tiene rojo, propone hasta tres cambios, con su efecto medido, antes de aplicarlos.
// Se trabaja de a una familia (cada una tiene su propia línea). Tipos, los que dijo usar Producción:
// turno, horas, secuencia, corrida, cuadrilla, adelantar. Una alternativa solo se ofrece si mejora esa
// familia en esa semana y no empeora el resto del horizonte. Límites físicos: 24 h por línea y día y
// 4 h de extensión por día (ajustables en LIMITES).
export const LIMITES = { horasDia: 24, extensionDia: 4 };
export const ALT_TIPOS = {
  turno: 'Agregar turno', horas: 'Extender horas', secuencia: 'Cambiar la secuencia',
  corrida: 'Agregar una corrida', cuadrilla: 'Mover tiempo de la cuadrilla', adelantar: 'Repartir la recuperación',
};
const r2 = (x) => Math.round(x * 100) / 100;
const turnosDe = (cfg, lid, d) => cfg.turnosByDate?.[lid]?.[d] ?? cfg.lines[lid].turnos[wd(d)];
const cap1 = (s) => s[0].toUpperCase() + s.slice(1);
function cerradoPorCalendario(cfg, lid, d) {
  return (cfg.calendar || []).some((e) => e.date === d && (e.line === '*' || e.line === lid) && (e.tipo === 'festivo' || (e.tipo !== 'extension' && e.horas == null)));
}
// Semana de una familia (o de todo): días en rojo, horas por encima, unidades sin cubrir.
function resumenFam(res, week, familia) {
  const cfg = res.cfg, a = week * 7;
  const prods = cfg.products.filter((p) => !familia || p.familia === familia);
  const lines = [...new Set(prods.map((p) => p.linea))];
  let redDays = 0, over = 0, unmet = 0;
  for (const p of prods) for (const r of res.rows[p.id].slice(a, a + 7)) { if (r.saldo < 0) redDays++; unmet += r.sinCubrir; }
  for (const l of lines) for (const x of res.lineDay[l].slice(a, a + 7)) if (x.req > x.avail + 1e-9) over += x.req - x.avail;
  return { redDays, over, unmet, red: redDays > 0 || over > 1e-9 };
}
// Cuántas veces el horizonte entero incumple una regla de planta (día no permitido, no el mismo día).
function violacionesRegla(res) {
  let n = 0;
  for (const r of res.cfg.rules || []) for (let t = 0; t < res.dates.length; t++) {
    if (r.tipo === 'dia_no_permitido') { if (wd(res.dates[t]) === r.dia && res.rows[r.prod]?.[t].run) n++; }
    else if (r.tipo === 'no_mismo_dia') { if (r.prods.every((id) => res.rows[id]?.[t].run)) n++; }
  }
  return n;
}
function medir(res, week, familia) {
  let hRed = 0, hOver = 0;
  for (let i = 0; i < res.cfg.nWeeks; i++) { const x = weekSummary(res, i); hRed += x.redDays; hOver += x.over; }
  return { w: resumenFam(res, week, familia), hRed, hOver };
}
export function familiasConRojo(res, week) {
  return [...new Set(res.cfg.products.map((p) => p.familia))].filter((f) => resumenFam(res, week, f).red);
}

function generar(cfg, res, week, familia) {
  const a = week * 7, wk = Array.from({ length: 7 }, (_, i) => addDays(cfg.startDate, a + i)), monday = wk[0];
  const out = [], dia = (d) => DIAS_LARGO[wd(d)];
  const prodsFam = cfg.products.filter((p) => !familia || p.familia === familia);
  const lineasFam = new Set(prodsFam.map((p) => p.linea));
  const sobre = {};
  for (const lid of lineasFam) for (const x of res.lineDay[lid].slice(a, a + 7)) if (x.req > x.avail + 1e-9) (sobre[lid] ||= []).push(x);
  const rojos = prodsFam.filter((p) => res.rows[p.id].slice(a, a + 7).some((r) => r.saldo < 0));
  const enSobre = prodsFam.filter((p) => (sobre[p.linea] || []).some((x) => res.rows[p.id][x.t].run));
  const problema = [...new Set([...rojos, ...enSobre])];
  const add = (tipo, titulo, detalle, ops, extra = {}) => out.push({ tipo, titulo, detalle, ops, ...extra });

  // 1) agregar turno donde falta tiempo (sin pasar de 24 h por día)
  for (const [lid, xs] of Object.entries(sobre)) {
    const l = cfg.lines[lid], ops = [], det = []; let horas = 0;
    for (const x of xs) {
      const need = Math.max(1, Math.ceil((x.req - x.avail) / l.horasTurno - 1e-9)), cur = turnosDe(cfg, lid, x.date);
      const k = Math.min(need, Math.floor((LIMITES.horasDia - x.avail) / l.horasTurno + 1e-9));
      if (k < 1) continue;
      ops.push({ t: 'turnos', line: lid, date: x.date, turnos: cur + k }); horas += k * l.horasTurno;
      det.push(`${cap1(dia(x.date))}: +${k} turno${k > 1 ? 's' : ''} (queda en ${cur + k})${k < need ? ', no cubre todo' : ''}`);
    }
    if (ops.length) add('turno', `Agregar turno en ${l.nombre}`, det.join(' · '), ops, { personalHoras: horas });
  }
  // 2) extender horas (requiere aprobación; hasta 4 h por día)
  for (const [lid, xs] of Object.entries(sobre)) {
    const ops = [], det = []; let total = 0;
    for (const x of xs) {
      const h = Math.min(Math.max(0.5, Math.ceil((x.req - x.avail) * 2 - 1e-9) / 2), LIMITES.extensionDia, LIMITES.horasDia - x.avail);
      if (h <= 0) continue;
      total += h;
      ops.push({ t: 'cal', entry: { date: x.date, line: lid, tipo: 'extension', horas: h, nota: 'Alternativa: horas extra' } });
      det.push(`${cap1(dia(x.date))}: +${h} h${h < x.req - x.avail - 1e-9 ? ', no cubre todo' : ''}`);
    }
    if (ops.length) add('horas', `Extender horas en ${cfg.lines[lid].nombre}`, det.join(' · '), ops, { requiereAprobacion: true, personalHoras: total });
  }
  // 3) cambiar la secuencia
  for (const p of problema) {
    for (const r of res.rows[p.id].slice(a, a + 7).filter((x) => x.run))
      for (const d of wk) {
        const t = res.idx[d];
        if (d === r.date || res.avail[p.linea][t] <= 0 || res.rows[p.id][t].run) continue;
        add('secuencia', `Mover ${p.nombre} del ${dia(r.date)} al ${dia(d)}`, 'Cambia el orden de la semana; no agrega horas.', [{ t: 'move', prod: p.id, from: r.date, to: d }]);
      }
    for (const q of prodsFam.filter((q) => q.familia === p.familia && q.id > p.id))
      add('secuencia', `Intercambiar ${p.nombre} y ${q.nombre}`, 'Cada uno toma los días del otro.', [{ t: 'swapProds', a: p.id, b: q.id, week: monday }]);
  }
  for (const f of new Set(problema.map((p) => p.familia))) add('secuencia', `Invertir el orden de ${f}`, 'Los productos corren en el orden contrario; los turnos no cambian.', [{ t: 'invert', familia: f, week: monday }]);

  // 4) agregar una corrida (a veces abriendo un día sin producción)
  for (const p of problema) {
    const l = cfg.lines[p.linea];
    for (const d of wk) {
      const t = res.idx[d];
      if (res.rows[p.id][t].run) continue;
      if (res.avail[p.linea][t] > 0) add('corrida', `Correr ${p.nombre} también el ${dia(d)}`, 'Parte la cobertura en dos corridas y baja la carga de cada una.', [{ t: 'addRun', prod: p.id, date: d }]);
      else if (turnosDe(cfg, p.linea, d) === 0 && !cerradoPorCalendario(cfg, p.linea, d))
        add('corrida', `Abrir el ${dia(d)} con un turno y correr ${p.nombre}`, `${l.nombre}: +1 turno el ${dia(d)}.`, [{ t: 'turnos', line: p.linea, date: d, turnos: 1 }, { t: 'addRun', prod: p.id, date: d }], { personalHoras: l.horasTurno });
    }
  }
  // 5) mover tiempo entre líneas de la misma cuadrilla
  for (const [lid, xs] of Object.entries(sobre))
    for (const [lid2, l2] of Object.entries(cfg.lines)) {
      if (lid2 === lid || l2.cuadrilla !== cfg.lines[lid].cuadrilla) continue;
      for (const x of xs) {
        const y = res.lineDay[lid2][x.t], cur2 = turnosDe(cfg, lid2, x.date);
        if (cur2 < 1 || y.avail - y.req < l2.horasTurno - 1e-9 || x.avail + cfg.lines[lid].horasTurno > LIMITES.horasDia) continue;
        add('cuadrilla', `Pasar un turno de ${l2.nombre} a ${cfg.lines[lid].nombre} el ${dia(x.date)}`, `Misma cuadrilla (${l2.cuadrilla}); ${l2.nombre} tiene holgura ese día.`,
          [{ t: 'turnos', line: lid2, date: x.date, turnos: cur2 - 1 }, { t: 'turnos', line: lid, date: x.date, turnos: turnosDe(cfg, lid, x.date) + 1 }]);
      }
    }
  // 6) repartir la recuperación: subir el stock objetivo de forma escalonada en las semanas anteriores,
  //    sin pasar de lo que cada semana puede producir de más en su primera corrida.
  if (week > 0)
    for (const p of problema) {
      const ritmo = cfg.lines[p.linea].ritmo;
      if (!ritmo) continue;
      const rs = res.rows[p.id].slice(a, a + 7);
      const porSaldo = -Math.min(0, ...rs.map((r) => r.saldo));
      const porHoras = rs.filter((r) => r.run).reduce((m, r) => Math.max(m, Math.max(0, res.lineDay[p.linea][r.t].req - res.lineDay[p.linea][r.t].avail) * ritmo / p.factor), 0);
      const falta = Math.max(porSaldo, porHoras);
      if (falta <= 0) continue;
      const n = Math.min(week, 6), ops = [], det = [];
      let cum = 0;
      for (let j = 0; j < n && cum < falta; j++) {
        const wi = week - n + j, mon = addDays(cfg.startDate, wi * 7);
        const first = res.rows[p.id].slice(wi * 7, wi * 7 + 7).find((r) => r.run);
        if (!first) continue;
        const ld = res.lineDay[p.linea][first.t];
        const slack = Math.floor(((ld.avail - ld.req) * ritmo) / p.factor + 1e-9);
        const step = Math.min(Math.ceil((falta - cum) / (n - j)), slack);
        if (step <= 0) continue;
        cum += step;
        const so0 = stockObjetivo(cfg, p.id, mon);
        ops.push({ t: 'stock', prod: p.id, week: mon, val: { metodo: 'fijo', cantidad: so0 + cum } });
        det.push(`S${wi + 1}: stock objetivo +${Math.round(cum).toLocaleString('es-CO')}`);
      }
      if (ops.length) add('adelantar', `Repartir la recuperación de ${p.nombre} en ${ops.length} semana${ops.length > 1 ? 's' : ''}`, det.join(' · ') + '. Se construye inventario antes con horas libres.', ops);
    }
  return out;
}

// Costo comparable de una alternativa (RF-07). Los pesos son supuestos editables en Configuración, no verdades.
export const COSTOS = { extra: 3, sinCubrir: 12, adelantado: 1, secuencia: 0.5 };
const OPS_SECUENCIA = ['move', 'swapDays', 'swapProds', 'invert', 'sequence', 'addRun'];
export function costosDe(cfg) { return { ...COSTOS, ...(cfg.costos || {}) }; }
// horas extra, horas sin cubrir (horas de línea por encima de la capacidad que quedan), días adelantados y cambios de secuencia.
export function costoAlternativa(cfg, alt, horasSinCubrir) {
  const w = costosDe(cfg);
  const comp = { extra: alt.personalHoras || 0, sinCubrir: horasSinCubrir, adelantado: alt.ops.filter((o) => o.t === 'stock').length * 7, secuencia: alt.ops.filter((o) => OPS_SECUENCIA.includes(o.t)).length };
  const total = comp.extra * w.extra + comp.sinCubrir * w.sinCubrir + comp.adelantado * w.adelantado + comp.secuencia * w.secuencia;
  return { ...comp, total: Math.round(total * 100) / 100 };
}

// Lo que queda sin cubrir en la semana, por producto: [{ id, nombre, unidad, qty }].
export function sinCubrirPorProducto(res, week, familia) {
  const a = week * 7, out = [];
  for (const p of res.cfg.products) {
    if (familia && p.familia !== familia) continue;
    const qty = res.rows[p.id].slice(a, a + 7).reduce((s, r) => s + r.sinCubrir, 0);
    if (qty > 1e-9) out.push({ id: p.id, nombre: p.nombre, unidad: p.unidadCom || 'unidades', qty });
  }
  return out;
}

// familia: nombre de la familia a resolver (por defecto, la primera con rojo)
export function alternativas(cfg, week, { familia, max = 3 } = {}) {
  const base = compute(cfg);
  const familias = familiasConRojo(base, week);
  if (!familias.length) return { familia: null, familias, base: null, lista: [], evaluadas: 0 };
  const fam = familia && familias.includes(familia) ? familia : familias[0];
  const reglas0 = violacionesRegla(base);
  const sinAntes = new Set(sinCubrirPorProducto(base, week, fam).map((x) => x.id));
  const mb = medir(base, week, fam), cands = generar(cfg, base, week, fam), buenas = [];
  for (const c of cands) {
    const rc = compute(applyOps(cfg, c.ops));
    if (violacionesRegla(rc) > reglas0) continue; // nunca propone algo que rompa una regla de planta vigente
    const m = medir(rc, week, fam);
    const mejora = m.w.redDays < mb.w.redDays || m.w.over < mb.w.over - Math.max(0.25, 0.05 * mb.w.over);
    const noEmpeora = m.hRed <= mb.hRed && m.hOver <= mb.hOver + 1e-6;
    if (!mejora || !noEmpeora) continue;
    buenas.push({ ...c, antes: { redDays: mb.w.redDays, over: r2(mb.w.over), unmet: mb.w.unmet }, despues: { redDays: m.w.redDays, over: r2(m.w.over), unmet: m.w.unmet },
      costo: costoAlternativa(cfg, c, r2(m.w.over)),
      quedan: sinCubrirPorProducto(rc, week, fam), trasladaA: sinCubrirPorProducto(rc, week, fam).filter((x) => !sinAntes.has(x.id)).map((x) => x.nombre),
      resuelve: !m.w.red, score: [m.w.redDays, r2(m.w.over), m.hRed, r2(m.hOver), c.personalHoras || 0, c.ops.length] });
  }
  const cmp = (x, y) => { for (let i = 0; i < x.score.length; i++) if (x.score[i] !== y.score[i]) return x.score[i] - y.score[i]; return 0; };
  buenas.sort(cmp);
  // Una por tipo (la mejor de cada tipo). Con más tipos que lugares se eligen tres criterios distintos (RF-07):
  // A menos cambios, B menos horas extra, C menos inventario adelantado; se completa con el menor costo.
  const porTipo = [], tipos = new Set();
  for (const b of buenas) { if (tipos.has(b.tipo)) continue; tipos.add(b.tipo); porTipo.push(b); }
  const peso = (x) => x.costo.total, orden = (f) => (x, y) => f(x) - f(y) || peso(x) - peso(y);
  const criterios = [['A', 'Menos cambios', orden((x) => x.ops.length)], ['B', 'Menos horas extra', orden((x) => x.costo.extra)], ['C', 'Menos inventario adelantado', orden((x) => x.costo.adelantado)]];
  const lista = porTipo.length <= max ? [...porTipo] : [];
  if (!lista.length) {
    const pool = porTipo.some((x) => x.resuelve) ? porTipo.filter((x) => x.resuelve) : porTipo;
    for (const [, , f] of criterios) { const c = [...pool].sort(f).find((x) => !lista.includes(x)); if (c) lista.push(c); }
    for (const c of [...porTipo].sort((x, y) => peso(x) - peso(y))) { if (lista.length >= max) break; if (!lista.includes(c)) lista.push(c); }
  }
  // Etiquetas: qué criterio gana cada alternativa dentro de la lista mostrada.
  for (const [letra, nombre, f] of criterios) { const g = [...lista].sort(f)[0]; if (g) (g.criterios ||= []).push({ letra, nombre }); }
  const minCosto = Math.min(...lista.map(peso)); lista.forEach((x) => { if (peso(x) === minCosto) (x.criterios ||= []).push({ letra: '$', nombre: 'Menor costo' }); });
  return { familia: fam, familias, base: mb, lista, evaluadas: cands.length };
}
