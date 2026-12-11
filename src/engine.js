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

export function stockObjetivo(cfg, pid, mondayISO) {
  const s = cfg.stock?.[pid];
  const v = s?.weeks?.[mondayISO] || s?.default || { metodo: 'fijo', cantidad: 0 };
  return stockValue(v);
}
export function stockValue(v) {
  if (v.metodo === 'cobertura') {
    const per = v.periodos || [];
    if (!per.length || !v.diasPeriodo) return 0;
    const consumo = per.reduce((a, b) => a + b, 0) / per.length / v.diasPeriodo;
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
  return closed ? 0 : Math.max(0, h);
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
  const byProd = {};
  for (const lid of Object.keys(res.lineDay))
    for (const x of res.lineDay[lid].slice(a, b)) {
      req += x.req; av += x.avail;
      if (x.req > x.avail + 1e-9) { over += x.req - x.avail; overDays++; }
      if (x.noRate) noRate = true;
    }
  for (const p of res.cfg.products)
    for (const r of res.rows[p.id].slice(a, b)) {
      if (r.saldo < 0) { redDays++; byProd[p.id] = (byProd[p.id] || 0) + 1; }
      unmet += r.sinCubrir;
    }
  return { red: over > 1e-9 || redDays > 0, over, overDays, redDays, unmet, req, av, noRate, byProd };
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
        text: `${cap(DIAS_LARGO[wd(first.date)])}: ${p.nombre} no alcanza. Faltan ${f0(-first.saldo)} ${p.unidadCom || 'unidades'}.` });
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
      const byDate = ((c.need ||= {})[op.prod] ||= {});
      const f = { cedi: 0, hd: 0, export: 0, innov: 0, ...(byDate[op.date] || {}) };
      f[op.flujo] = Math.max(0, op.val);
      if (Object.values(f).every((v) => !v)) delete byDate[op.date]; else byDate[op.date] = f;
      break;
    }
    case 'inventory': (c.inventory ||= {})[op.prod] = op.val; break;
    case 'orderAdd': ((c.orders ||= {})[op.prod] ||= []).push({ date: op.date, qty: op.qty }); break;
    case 'orderDel': { const l = (c.orders ||= {})[op.prod] || []; const i = l.findIndex((o) => o.date === op.date && o.qty === op.qty); if (i >= 0) l.splice(i, 1); break; }
    case 'orderSet': { const l = (c.orders ||= {})[op.prod] || []; const o = l.find((x) => x.date === op.date && x.qty === op.antes); if (o) o.qty = op.qty; break; }
    case 'corte': c.corte = op.val; break;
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
    case 'swapDays': return `Intercambiar ${dn(op.a)} y ${dn(op.b)}`;
    case 'swapProds': return `Intercambiar ${pn(op.a)} y ${pn(op.b)}`;
    case 'invert': return `Invertir el orden de ${op.familia}`;
    case 'sequence': return `Usar secuencia «${op.name}»`;
    case 'turnos': return `${cfg.lines[op.line].nombre}: ${op.turnos} turno(s) el ${dn(op.date)}`;
    case 'cal': return `${op.entry.tipo[0].toUpperCase() + op.entry.tipo.slice(1)} el ${dn(op.entry.date)}${op.entry.horas ? ` (${op.entry.horas} h)` : ''}`;
    case 'adjust': return `Ajuste ${op.delta > 0 ? '+' : ''}${op.delta} a ${pn(op.prod)} (${dn(op.date)})`;
    case 'stock': return `Stock objetivo de ${pn(op.prod)}`;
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
