import { compute, applyOps, repeatOps, describeOp, weekSummary, alerts, stockValue, addDays, wd, scheduleSet, DIAS, DIAS_LARGO, fmt } from './engine.js';
import { buildExample, weekPattern } from './data.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const N = fmt.n, H1 = fmt.h;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dshort = (d) => `${+d.slice(8)} ${MESES[+d.slice(5, 7) - 1]}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const ESTADOS = ['Inicial', 'Enviado a Distribución', 'Ajustado', 'Oficial'];
const CAUSAS = ['Empaque', 'Personal', 'Equipo', 'Calidad', 'Limpieza', 'Foco de planta', 'Otra'];

const base0 = buildExample();
const S = {
  cfg: base0, ops: [], redo: [], week: 0, tab: 'plan', sel: null, selPlan: null, expanded: new Set(),
  familia: '', estado: 0, sequences: { 'Base (Ramo)': weekPattern(base0) }, seqName: 'Base (Ramo)',
  scenarios: [], history: [], versions: [], source: 'Datos de ejemplo',
};
const draftCfg = () => applyOps(S.cfg, S.ops);
let res, cfg;
function recalc() { cfg = draftCfg(); res = compute(cfg); }
const wStart = (w = S.week) => addDays(cfg.startDate, w * 7);
const prod = (id) => cfg.products.find((p) => p.id === id);
const families = () => [...new Set(cfg.products.map((p) => p.familia))];
const locked = () => S.estado === 3;

function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2600); }
function pushOp(op) {
  if (locked()) return toast('Semana oficial: solo lectura. Crea una nueva versión para cambiarla.');
  S.ops.push(op); S.redo = []; render();
}

// ---------------- Vista general ----------------
function render() {
  recalc();
  const sm = weekSummary(res, S.week);
  $('#app').innerHTML = `
  <div class="banner">DATOS DE EJEMPLO · ${esc(S.source)}</div>
  <div class="top">
    <h1>Ramo · Capacidad y programación</h1>
    <span class="meta">Fecha de corte: <b>${dshort(cfg.corte)}</b> · Semana actual: <b>S1 · ${dshort(cfg.startDate)}</b></span>
    <div class="tabs">
      ${[['plan', 'Plan de producción'], ['cap', 'Capacidad y programación'], ['conf', 'Configuración']].map(([k, l]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${l}</button>`).join('')}
      <button class="off" disabled title="Fase 2">Confirmación de plantas</button>
    </div>
  </div>
  ${S.tab === 'plan' ? planView() : S.tab === 'cap' ? capView(sm) : confView()}
  ${S.tab !== 'conf' ? draftBar() : ''}`;
  bind();
}

function draftBar() {
  const n = S.ops.length;
  if (!n) return `<div class="draft empty">Sin cambios en borrador. Todo lo que muevas queda aquí hasta que lo apliques.
    <span style="flex:1"></span><button data-act="redo" ${S.redo.length ? '' : 'disabled'}>Rehacer</button>
    <button data-act="scen-open" ${S.scenarios.length ? '' : 'disabled'}>Comparar escenarios (${S.scenarios.length})</button></div>`;
  return `<div class="draft"><b>Borrador: ${n} cambio${n > 1 ? 's' : ''}</b><span style="flex:1"></span>
    <button data-act="undo">Deshacer</button><button data-act="redo" ${S.redo.length ? '' : 'disabled'}>Rehacer</button>
    <button data-act="scen-save">Guardar escenario</button>
    <button data-act="scen-open" ${S.scenarios.length ? '' : 'disabled'}>Comparar (${S.scenarios.length})</button>
    <button data-act="discard">Descartar</button><button class="primary" data-act="apply">Aplicar</button></div>`;
}

const loadChip = (x) => {
  if (!x.hasRuns) return '<span class="muted">—</span>';
  if (x.noRate && x.req === 0) return '<span class="chip sinritmo">sin ritmo</span>';
  if (x.avail === 0) return '<span class="chip rojo">cerrado</span>';
  const pct = Math.round(x.load * 100);
  return `<span class="chip ${x.load > 1 + 1e-9 ? 'rojo' : 'verde'}">${pct} %</span>`;
};

// ---------------- Plan de producción ----------------
function weekAgg(pid, w) {
  const rs = res.rows[pid].slice(w * 7, w * 7 + 7);
  const sum = (f) => rs.reduce((a, r) => a + f(r), 0);
  return { rs, need: sum((r) => r.need), inv: rs[0].saldoAntes, orders: sum((r) => r.ordersIn), so: rs[6].so,
    adj: sum((r) => r.adjust), planned: sum((r) => r.planned), eff: sum((r) => r.effective), unmet: sum((r) => r.sinCubrir),
    runs: rs.filter((r) => r.run), noRate: rs.some((r) => r.run && r.sinRitmo) };
}
function planView() {
  const W = Array.from({ length: cfg.nWeeks }, (_, i) => i);
  const prods = cfg.products.filter((p) => !S.familia || p.familia === S.familia);
  let rows = '', lastFam = '';
  for (const p of prods) {
    if (p.familia !== lastFam) { lastFam = p.familia; rows += `<tr class="fam"><td colspan="${W.length + 1}">${esc(p.familia)}</td></tr>`; }
    const open = S.expanded.has(p.id);
    const ag = W.map((w) => weekAgg(p.id, w));
    rows += `<tr><td><button class="link" data-exp="${p.id}">${open ? '▾' : '▸'}</button> <b>${esc(p.nombre)}</b> <span class="muted small">A producir</span></td>` +
      ag.map((a, w) => {
        const sel = S.selPlan && S.selPlan.prod === p.id && S.selPlan.week === w;
        const st = a.noRate ? 'sinritmo' : a.unmet > 0 ? 'rojo' : 'verde';
        return `<td class="pc ${w === 0 ? 'cur' : ''} ${sel ? 'sel' : ''}" data-pc="${p.id}|${w}"><b>${N(a.planned)}</b>${a.adj ? '<span class="dot" title="Con ajustes"></span>' : ''}<br><span class="chip ${st}">${a.noRate ? 'sin ritmo' : a.unmet > 0 ? '✗ ' + N(a.unmet) + ' fuera' : '✓ cabe'}</span></td>`;
      }).join('') + '</tr>';
    if (open) {
      const line = (lab, f, sign = '') => `<tr class="sub"><td>&nbsp;&nbsp;&nbsp;${lab}</td>${ag.map((a, w) => `<td class="${w === 0 ? 'cur' : ''}">${sign}${N(f(a))}</td>`).join('')}</tr>`;
      rows += line('Necesidad', (a) => a.need) + line('− Inventario al inicio', (a) => a.inv) + line('− Órdenes en curso', (a) => a.orders) +
        line('+ Stock objetivo', (a) => a.so) + line('± Ajustes', (a) => a.adj) + line('Producción final (lo que cabe)', (a) => a.eff);
    }
  }
  const sel = S.selPlan && planDetail(S.selPlan);
  return `<div class="bar">
      <label>Familia <select data-fam><option value="">todas</option>${families().map((f) => `<option ${S.familia === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
      <div class="estado">${ESTADOS.map((e, i) => `<span class="${i === S.estado ? 'on' : ''}">${e}</span>`).join('→')}
        <button data-act="estado" ${S.estado >= 3 ? 'disabled' : ''}>${S.estado >= 3 ? 'Oficial' : 'Pasar a «' + ESTADOS[S.estado + 1] + '»'}</button>
        ${locked() ? '<button data-act="nueva-version">Crear nueva versión</button>' : ''}</div>
      <span class="sp"></span>
      <button data-act="load">Cargar archivo</button><button data-act="export-plan">Exportar plan</button></div>
    <div class="layout"><div class="card scroll plan"><table><thead><tr><th>Producto · cantidad a producir</th>${W.map((w) => {
      const s = weekSummary(res, w);
      return `<th class="${w === 0 ? 'cur' : ''}" style="text-align:center">S${w + 1}<br><small class="muted">${dshort(addDays(cfg.startDate, w * 7))}${w === 0 ? ' · actual' : ''}</small><br><button class="link small" data-gocap="${w}">${s.red ? '<span class="chip rojo">✗ no cabe</span>' : '<span class="chip verde">✓ cabe</span>'}</button></th>`;
    }).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="side">${sel || `<div class="card"><h3>Detalle</h3><p class="muted">Haz clic en una cantidad para ver de dónde sale, ajustarla o cambiar el stock objetivo.</p></div>`}
    ${changesCard()}</div></div>`;
}
function planDetail({ prod: pid, week: w }) {
  const p = prod(pid), a = weekAgg(pid, w);
  const sv = (cfg.stock?.[pid]?.weeks?.[wStart(w)]) || cfg.stock?.[pid]?.default || { metodo: 'fijo', cantidad: 0 };
  const runsHtml = a.runs.length ? a.runs.map((r) => `
    <div style="margin-bottom:10px"><b>${cap(DIAS_LARGO[wd(r.date)])} ${dshort(r.date)}</b> <span class="muted small">cubre ${dshort(r.ventana.desde)} → ${dshort(r.ventana.hasta)} (${r.ventana.dias} d)</span>
    <div class="kv"><span class="k">Necesidad de la ventana</span><b>${N(r.needSum)}</b>
      <span class="k">+ Stock objetivo</span><b>${N(r.so)}</b>
      <span class="k">− Saldo antes de la corrida</span><b>${N(r.saldoAntes)}</b>
      <span class="k">− Órdenes en curso que entran</span><b>${N(r.ordersSum)}</b>
      <span class="k">± Ajuste${r.motivo ? ' (' + esc(r.motivo) + ')' : ''}</span><b>${N(r.adjust)}</b>
      <span class="k tot">A producir</span><b class="tot">${N(r.planned)}</b>
      ${r.sinRitmo ? '<span class="k">Capacidad</span><b>sin ritmo</b>' : `<span class="k">Horas necesarias</span><b>${H1(r.horas)} h</b><span class="k">Capacidad permite</span><b>${N(r.effective)}</b>`}
      <span class="k tot">Plan final</span><b class="tot">${N(r.effective)}${r.sinCubrir ? ` <span class="chip rojo">${N(r.sinCubrir)} pendientes</span>` : ''}</b></div>
    <div class="small muted">Necesidad por flujo (día de corrida): CEDI ${N(r.flows.cedi)} · Hard Discount ${N(r.flows.hd)} · Exportación ${N(r.flows.export)} · Innovación ${N(r.flows.innov)}. Origen: ${esc(S.source)}, corte ${dshort(cfg.corte)}.</div></div>`).join('') : '<p class="muted">Esta semana no hay corrida de este producto.</p>';
  const prio = a.unmet > 0 ? sugerirRecorte(p, a) : '';
  return `<div class="card"><h3>${esc(p.nombre)} · S${w + 1}</h3>${runsHtml}${prio}
    <h3 style="margin-top:10px">Ajustar cantidad</h3>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px"><select data-adj-date>${a.runs.map((r) => `<option value="${r.date}">${DIAS_LARGO[wd(r.date)]}</option>`).join('')}</select>
    <input type="number" data-adj-delta placeholder="± cantidad"></div>
    <input data-adj-motivo placeholder="Motivo (obligatorio)" style="width:100%;margin-top:6px"><button data-act="adj-plan" style="margin-top:6px" ${a.runs.length ? '' : 'disabled'}>Registrar ajuste</button>
    <h3 style="margin-top:10px">Stock objetivo (esta semana)</h3>
    <select data-so-metodo><option value="fijo" ${sv.metodo === 'fijo' ? 'selected' : ''}>Cantidad fija</option><option value="cobertura" ${sv.metodo === 'cobertura' ? 'selected' : ''}>Días de cobertura</option></select>
    ${sv.metodo === 'fijo' ? `<input type="number" data-so-cant value="${sv.cantidad || 0}" style="width:100%;margin-top:4px">` :
      `<div class="small muted" style="margin-top:4px">Consumo diario = promedio de los periodos ÷ días por periodo</div>
      <input data-so-per value="${(sv.periodos || []).join(', ')}" placeholder="Periodos (ej. 63000, 63000)" style="width:100%;margin-top:4px">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px"><input type="number" data-so-dp value="${sv.diasPeriodo || 21}" title="Días por periodo"><input type="number" data-so-dc value="${sv.diasCobertura || 0}" title="Días de cobertura"></div>
      <div class="small muted">Días por periodo · días de cobertura</div>`}
    <button data-act="so-apply" style="margin-top:6px">Aplicar stock objetivo</button></div>`;
}
function sugerirRecorte(p, a) {
  const hermanos = cfg.products.filter((x) => x.linea === p.linea).sort((x, y) => y.prioridad - x.prioridad);
  const low = hermanos[0];
  return `<div class="alert warn" style="cursor:default">No cabe: faltan ${N(a.unmet)} ${esc(p.unidadCom || 'unidades')}. Sugerencia: recortar primero «${esc(low.nombre)}» (menor prioridad de la línea). El plan final ya muestra lo que cabe y deja el resto como pendiente; si prefieres sacrificar otro producto, ajústalo con motivo.</div>`;
}

// ---------------- Capacidad y programación ----------------
function capView(sm) {
  const w = S.week, a = w * 7, days = Array.from({ length: 7 }, (_, i) => addDays(wStart(), i));
  const strip = Array.from({ length: cfg.nWeeks }, (_, i) => `<button data-week="${i}" class="${weekSummary(res, i).red ? 'rojo' : 'verde'} ${i === w ? 'cur' : ''}" title="S${i + 1} · ${dshort(addDays(cfg.startDate, i * 7))}">${i + 1}</button>`).join('');
  let body = '';
  for (const fam of families().filter((f) => !S.familia || f === S.familia)) {
    const ps = cfg.products.filter((p) => p.familia === fam), lid = ps[0].linea, line = cfg.lines[lid];
    body += `<tr class="fam"><td>${esc(fam.toUpperCase())}</td>${days.map((d, i) => {
      const t = a + i, n = cfg.turnosByDate?.[lid]?.[d] ?? line.turnos[i];
      return `<td><span class="turn">turnos <button data-turn="${lid}|${d}|-1">−</button><b>${n}</b><button data-turn="${lid}|${d}|1">+</button></span></td>`;
    }).join('')}<td>Semana</td></tr>`;
    for (const p of ps) {
      let tot = 0, endSaldo = 0, unmet = 0;
      const tds = days.map((d, i) => {
        const r = res.rows[p.id][a + i]; tot += r.effective; endSaldo = r.saldo; unmet += r.sinCubrir;
        const sel = S.sel && S.sel.prod === p.id && S.sel.date === d;
        const ld = res.lineDay[lid][a + i];
        const salChip = `<div class="saldo ${r.status}">saldo ${N(r.saldo)}</div>`;
        let inner;
        if (r.run) {
          inner = `<div class="cell run ${r.sinRitmo ? 'sinritmo' : ld.req > ld.avail + 1e-9 ? 'over' : ''}" draggable="true" data-drag="${p.id}|${d}">
            <b>${N(r.planned)}</b><small>${r.sinRitmo ? 'sin ritmo' : H1(r.horas) + ' h'}</small>${r.sinCubrir ? `<div class="small" style="color:var(--bad)">caben ${N(r.effective)}</div>` : ''}${salChip}</div>`;
        } else if (ld.avail === 0) inner = `<div class="cell closed">cerrado${salChip}</div>`;
        else inner = `<div class="cell off">${salChip}</div>`;
        return `<td class="${sel ? 'sel' : ''}" data-cell="${p.id}|${d}">${inner}</td>`;
      }).join('');
      body += `<tr><td>&nbsp;&nbsp;${esc(p.formato)}${p.dias.length ? '' : ''}</td>${tds}<td><b>${N(tot)}</b><br><small class="muted">saldo ${N(endSaldo)}</small>${unmet ? `<br><span class="chip rojo">${N(unmet)} fuera</span>` : ''}</td></tr>`;
    }
    body += `<tr><td class="muted">&nbsp;&nbsp;Carga del día</td>${days.map((d, i) => `<td>${loadChip(res.lineDay[lid][a + i])}</td>`).join('')}<td></td></tr>`;
  }
  const al = alerts(res, w);
  const detail = S.sel ? cellDetail(S.sel) : '<p class="muted">Haz clic en una celda para ver cómo se calculó.</p>';
  return `<div class="bar">
      <button data-week="${Math.max(0, w - 1)}">‹</button><b>Semana ${w + 1} · del ${dshort(wStart())}</b><button data-week="${Math.min(cfg.nWeeks - 1, w + 1)}">›</button>
      <span class="muted small">Corte: ${dshort(cfg.corte)}</span>
      <label>Secuencia <select data-seq>${Object.keys(S.sequences).map((k) => `<option ${k === S.seqName ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
      <button data-act="seq-save">Guardar como secuencia</button><button data-act="seq-change">Cambiar secuencia</button><button data-act="parada">Parada o festivo</button>
      <span class="sp"></span><button data-act="resumen">Resumen para la reunión</button><button data-act="export-plan">Exportar</button><button data-act="load">Cargar</button></div>
    <div class="strip">13 semanas: ${strip} <span style="margin-left:8px"><span class="chip verde">verde</span> cabe · <span class="chip rojo">rojo</span> falla algo</span></div>
    <div class="layout"><div class="card scroll"><table class="grid"><thead><tr><th>Familia / producto</th>${days.map((d, i) => `<th class="dh" draggable="true" data-dh="${d}">${DIAS[i]}<small>${dshort(d)}</small></th>`).join('')}<th>Semana</th></tr></thead><tbody>${body}</tbody></table></div>
    <div class="side"><div class="card"><h3>Alertas (${al.length})</h3>${al.length ? al.map((x, i) => `<div class="alert ${x.tipo === 'sinritmo' ? 'warn' : ''}" data-alert="${i}">${esc(x.text)}</div>`).join('') : '<span class="ok">Todo cabe esta semana.</span>'}</div>
      <div class="card"><h3>Detalle de la celda</h3>${detail}</div>${changesCard()}
      <div class="card"><h3>Alternativas</h3><p class="muted small">Fase 2: cuando haya rojo, aquí se mostrarán hasta tres opciones con su efecto (mover tiempo entre productos de la cuadrilla, extender horas, agregar turno o sábado, cambiar la secuencia, repartir la recuperación).</p></div></div></div>`;
}
function cellDetail({ prod: pid, date }) {
  const p = prod(pid), t = res.idx[date], r = res.rows[pid][t], ld = res.lineDay[p.linea][t];
  if (!r.run) return `<b>${esc(p.nombre)} · ${cap(DIAS_LARGO[wd(date)])} ${dshort(date)}</b><div class="kv"><span class="k">No se produce este día</span><b></b><span class="k">Necesidad del día</span><b>${N(r.need)}</b><span class="k">Saldo al cierre</span><b>${N(r.saldo)}</b></div>
    <div style="margin-top:6px"><select data-mv-to>${[0,1,2,3,4,5,6].map((i) => `<option value="${addDays(wStart(), i)}">${DIAS_LARGO[i]}</option>`).join('')}</select></div>`;
  const dayOpts = [0, 1, 2, 3, 4, 5, 6].map((i) => `<option value="${addDays(wStart(), i)}" ${addDays(wStart(), i) === date ? 'selected' : ''}>${DIAS_LARGO[i]}</option>`).join('');
  return `<b>${esc(p.nombre)} · ${cap(DIAS_LARGO[wd(date)])} ${dshort(date)}</b>
    <div class="kv" style="margin-top:4px"><span class="k">Cubre</span><b>${dshort(r.ventana.desde)} → ${dshort(r.ventana.hasta)}</b>
      <span class="k">Necesidad de la ventana</span><b>${N(r.needSum)}</b><span class="k">+ Stock objetivo</span><b>${N(r.so)}</b>
      <span class="k">− Saldo antes</span><b>${N(r.saldoAntes)}</b><span class="k">− Órdenes en curso</span><b>${N(r.ordersSum)}</b><span class="k">± Ajuste</span><b>${N(r.adjust)}</b>
      <span class="k tot">A producir</span><b class="tot">${N(r.planned)}</b>
      <span class="k">Conversión</span><b>× ${p.factor} = ${N(r.planned * p.factor)} ${cfg.lines[p.linea].unidad}</b>
      <span class="k">Horas necesarias</span><b>${r.sinRitmo ? 'sin ritmo' : H1(r.horas) + ' h'}</b><span class="k">Horas de la línea ese día</span><b>${H1(ld.req)} / ${H1(ld.avail)} h</b>
      <span class="k tot">Plan final</span><b class="tot">${N(r.effective)}</b></div>
    <div style="margin-top:8px"><div class="small muted">Mover a otro día</div><div style="display:flex;gap:6px"><select data-mv-to>${dayOpts}</select><button data-act="mv">Mover</button></div>
    <div class="small muted" style="margin-top:6px">Cambiar la cantidad del día</div><div style="display:flex;gap:6px"><input type="number" data-qty value="${r.planned}" style="width:100px"><input data-qty-motivo placeholder="Motivo" style="flex:1"><button data-act="qty">Cambiar</button></div></div>`;
}
function changesCard() {
  return `<div class="card"><h3>Cambios en borrador</h3>${S.ops.length ? '<ol style="margin:0;padding-left:18px">' + S.ops.map((o) => `<li>${esc(describeOp(o, cfg))}</li>`).join('') + '</ol>' : '<span class="muted small">Ninguno.</span>'}</div>`;
}

// ---------------- Configuración ----------------
function confView() {
  const c = S.cfg;
  return `<div class="sec">
  <h2>Productos y líneas</h2>
  <table><thead><tr><th>Producto</th><th>Familia</th><th>Plantilla según Ramo</th><th>Línea</th><th>Factor a unidad productiva</th><th>Prioridad</th></tr></thead><tbody>
  ${c.products.map((p) => `<tr><td>${esc(p.nombre)}</td><td>${esc(p.familia)}</td><td>${p.plantilla} <span class="muted small">(por confirmar)</span></td><td>${esc(c.lines[p.linea].nombre)}</td>
    <td><input type="number" step="any" value="${p.factor}" data-cfg="factor|${p.id}"></td><td><input type="number" value="${p.prioridad}" data-cfg="prioridad|${p.id}"></td></tr>`).join('')}</tbody></table>
  <table style="margin-top:10px"><thead><tr><th>Línea</th><th>Ritmo (por hora)</th><th>Unidad</th><th>Horas por turno</th><th>Cuadrilla</th><th>Turnos L M X J V S D</th></tr></thead><tbody>
  ${Object.entries(c.lines).map(([id, l]) => `<tr><td>${esc(l.nombre)}</td><td><input type="number" step="any" value="${l.ritmo ?? ''}" placeholder="sin ritmo" data-cfg="ritmo|${id}"></td><td>${l.unidad}</td><td>${l.horasTurno}</td><td>${esc(l.cuadrilla)}</td><td>${l.turnos.join(' · ')}</td></tr>`).join('')}</tbody></table>
  <p class="muted small">Cifras de ejemplo salvo lo que Ramo mencionó (29.000 u/h en Chocoramo y unas 114 horas efectivas por semana). Borrar un ritmo deja la carga en «sin ritmo».</p>
  <h2>Secuencias</h2>
  <table><thead><tr><th>Nombre</th>${DIAS.map((d) => `<th>${d}</th>`).join('')}</tr></thead><tbody>
  ${Object.entries(S.sequences).map(([n, pat]) => c.products.map((p, i) => `<tr><td>${i ? '' : '<b>' + esc(n) + '</b> · '}${esc(p.nombre)}</td>${DIAS.map((_, d) => `<td>${(pat[p.id] || []).includes(d) ? '●' : ''}</td>`).join('')}</tr>`).join('')).join('')}</tbody></table>
  <h2>Turnos y calendario</h2>
  <table><thead><tr><th>Fecha</th><th>Línea</th><th>Tipo</th><th>Horas</th><th>Nota</th></tr></thead><tbody>
  ${c.calendar.length ? c.calendar.map((e) => `<tr><td>${e.date}</td><td>${e.line === '*' ? 'todas' : esc(c.lines[e.line].nombre)}</td><td>${e.tipo}</td><td>${e.horas ?? 'día completo'}</td><td>${esc(e.nota || '')}</td></tr>`).join('') : '<tr><td colspan="5" class="muted">Sin festivos ni paradas registrados.</td></tr>'}</tbody></table>
  <h2>Reglas</h2>
  <p><label><input type="checkbox" data-netted ${c.ordersNetted ? 'checked' : ''}> La necesidad que llega ya descuenta las órdenes en curso <span class="muted small">(si se marca, el plan no las vuelve a restar)</span></label></p>
  <table><thead><tr><th>Regla</th><th>Detalle</th></tr></thead><tbody>${(c.rules || []).map((r) => `<tr><td>${r.tipo === 'dia_no_permitido' ? 'Día no permitido' : 'No el mismo día'}</td><td>${r.tipo === 'dia_no_permitido' ? esc(c.products.find((p) => p.id === r.prod).nombre) + ' · ' + DIAS_LARGO[r.dia] : r.prods.map((id) => esc(c.products.find((p) => p.id === id).nombre)).join(' y ')}</td></tr>`).join('') || '<tr><td colspan="2" class="muted">Sin reglas.</td></tr>'}</tbody></table>
  <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><select data-rule-prod>${c.products.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select>
    <select data-rule-dia>${DIAS_LARGO.map((d, i) => `<option value="${i}">${d}</option>`).join('')}</select><button data-act="rule-dia">Prohibir ese día</button>
    <select data-rule-p2>${c.products.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select><button data-act="rule-mismo">No correr el mismo día que el de la izquierda</button></div>
  <h2>Historial</h2>
  <table><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Causa</th></tr></thead><tbody>${S.history.map((h) => `<tr><td>${h.when}</td><td>${h.who}</td><td style="white-space:normal;text-align:left">${esc(h.what)}</td><td>${esc(h.causa)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Todavía no hay cambios aplicados.</td></tr>'}</tbody></table></div>`;
}

// ---------------- Eventos ----------------
function bind() {
  const root = $('#app');
  root.onclick = (e) => {
    const g = (sel) => e.target.closest(sel);
    let el;
    if ((el = g('[data-tab]'))) { S.tab = el.dataset.tab; return render(); }
    if ((el = g('[data-week]'))) { S.week = +el.dataset.week; S.sel = null; return render(); }
    if ((el = g('[data-gocap]'))) { S.week = +el.dataset.gocap; S.tab = 'cap'; return render(); }
    if ((el = g('[data-exp]'))) { const id = el.dataset.exp; S.expanded.has(id) ? S.expanded.delete(id) : S.expanded.add(id); return render(); }
    if ((el = g('[data-pc]'))) { const [p, w] = el.dataset.pc.split('|'); S.selPlan = { prod: p, week: +w }; return render(); }
    if ((el = g('[data-turn]'))) {
      const [lid, d, dl] = el.dataset.turn.split('|');
      const cur = cfg.turnosByDate?.[lid]?.[d] ?? cfg.lines[lid].turnos[wd(d)];
      if (cur + +dl < 0) return;
      return pushOp({ t: 'turnos', line: lid, date: d, turnos: cur + +dl });
    }
    if ((el = g('[data-alert]'))) {
      const a = alerts(res, S.week)[+el.dataset.alert];
      if (a) { const pid = a.prod || cfg.products.find((p) => p.linea === a.line)?.id || cfg.products[0].id; S.sel = { prod: pid, date: a.date }; }
      return render();
    }
    if ((el = g('[data-cell]')) && !g('button,select,input')) { const [p, d] = el.dataset.cell.split('|'); S.sel = { prod: p, date: d }; return render(); }
    if ((el = g('[data-act]'))) return act(el.dataset.act);
  };
  root.onchange = (e) => {
    const t = e.target;
    if (t.matches('[data-fam]')) { S.familia = t.value; return render(); }
    if (t.matches('[data-seq]')) {
      const name = t.value; S.seqName = name;
      return pushOp({ t: 'sequence', name, pattern: S.sequences[name], week: wStart() });
    }
    if (t.matches('[data-so-metodo]')) { const sp = S.selPlan; const cur = { metodo: t.value, cantidad: 0, periodos: [], diasPeriodo: 21, diasCobertura: 0 }; return pushOp({ t: 'stock', prod: sp.prod, week: wStart(sp.week), val: cur }); }
    if (t.matches('[data-cfg]')) {
      const [what, id] = t.dataset.cfg.split('|');
      const val = t.value === '' ? null : +t.value;
      if (what === 'ritmo') S.cfg.lines[id].ritmo = val;
      else if (what === 'factor') S.cfg.products.find((p) => p.id === id).factor = val || 1;
      else S.cfg.products.find((p) => p.id === id).prioridad = val || 1;
      S.history.unshift({ when: now(), who: 'Producción', what: `Configuración: ${what} de ${id} = ${val ?? 'sin ritmo'}`, causa: 'Configuración' });
      return render();
    }
    if (t.matches('[data-netted]')) { S.cfg.ordersNetted = t.checked; S.history.unshift({ when: now(), who: 'Producción', what: `Órdenes ya descontadas en la necesidad: ${t.checked ? 'sí' : 'no'}`, causa: 'Configuración' }); return render(); }
  };
  // arrastrar celdas y encabezados
  root.ondragstart = (e) => {
    const c = e.target.closest('[data-drag]'), h = e.target.closest('[data-dh]');
    if (locked()) { e.preventDefault(); return; }
    if (c) { e.dataTransfer.setData('text/plain', 'cell:' + c.dataset.drag); [S.dragProd, S.dragFrom] = c.dataset.drag.split('|'); }
    else if (h) e.dataTransfer.setData('text/plain', 'day:' + h.dataset.dh);
  };
  root.ondragover = (e) => {
    const td = e.target.closest('[data-cell]'), th = e.target.closest('[data-dh]');
    if (!td && !th) return;
    e.preventDefault();
    const tip = $('#tip');
    if (td) {
      const [pid, d] = td.dataset.cell.split('|');
      if (S.dragProd && S.dragProd === pid) {
        const key = S.dragProd + '|' + d;
        if (tip.dataset.k !== key) {
          const p = prod(S.dragProd), trial = compute(applyOps(cfg, [{ t: 'move', prod: S.dragProd, from: S.dragFrom, to: d }]));
          const ld = trial.lineDay[p.linea][trial.idx[d]];
          tip.textContent = ld.avail === 0 ? 'cerrado ese día' : ld.req <= ld.avail + 1e-9 ? 'cabe' : `excede ${H1(ld.req - ld.avail)} h`;
          tip.dataset.k = key;
        }
        tip.style.left = e.clientX + 12 + 'px'; tip.style.top = e.clientY + 12 + 'px'; tip.hidden = false;
      }
    }
  };
  root.ondragend = () => { $('#tip').hidden = true; $('#tip').dataset.k = ''; };
  root.ondrop = (e) => {
    $('#tip').hidden = true; $('#tip').dataset.k = '';
    const data = e.dataTransfer.getData('text/plain');
    const td = e.target.closest('[data-cell]'), th = e.target.closest('[data-dh]');
    if (data.startsWith('cell:') && td) {
      const [pid, from] = data.slice(5).split('|'), [tp, to] = td.dataset.cell.split('|');
      if (tp === pid && to !== from) { e.preventDefault(); pushOp({ t: 'move', prod: pid, from, to }); }
    } else if (data.startsWith('day:') && th && th.dataset.dh !== data.slice(4)) {
      e.preventDefault(); pushOp({ t: 'swapDays', a: data.slice(4), b: th.dataset.dh });
    }
  };
}
const now = () => new Date().toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });

function act(a) {
  const v = (s) => $(s)?.value;
  switch (a) {
    case 'undo': S.redo.push(S.ops.pop()); return render();
    case 'redo': if (S.redo.length) S.ops.push(S.redo.pop()); return render();
    case 'discard': S.ops = []; S.redo = []; return render();
    case 'estado': S.estado++; return render();
    case 'nueva-version': S.estado = 0; return render();
    case 'mv': { const sel = S.sel, to = v('[data-mv-to]'); if (to !== sel.date) { pushOp({ t: 'move', prod: sel.prod, from: sel.date, to }); S.sel = { prod: sel.prod, date: to }; render(); } return; }
    case 'qty': {
      const sel = S.sel, r = res.rows[sel.prod][res.idx[sel.date]], q = +v('[data-qty]'), motivo = v('[data-qty-motivo]').trim();
      if (!motivo) return toast('Escribe el motivo del cambio.');
      return pushOp({ t: 'adjust', prod: sel.prod, date: sel.date, delta: Math.round(q - r.base), motivo });
    }
    case 'adj-plan': {
      const sp = S.selPlan, d = v('[data-adj-date]'), delta = +v('[data-adj-delta]'), motivo = v('[data-adj-motivo]').trim();
      if (!delta) return toast('Escribe la cantidad a sumar o restar.');
      if (!motivo) return toast('Escribe el motivo del ajuste.');
      return pushOp({ t: 'adjust', prod: sp.prod, date: d, delta, motivo });
    }
    case 'so-apply': {
      const sp = S.selPlan, m = v('[data-so-metodo]');
      const val = m === 'fijo' ? { metodo: 'fijo', cantidad: +v('[data-so-cant]') || 0 }
        : { metodo: 'cobertura', periodos: v('[data-so-per]').split(/[,;\s]+/).filter(Boolean).map(Number).filter((x) => !isNaN(x)), diasPeriodo: +v('[data-so-dp]') || 21, diasCobertura: +v('[data-so-dc]') || 0 };
      return pushOp({ t: 'stock', prod: sp.prod, week: wStart(sp.week), val });
    }
    case 'seq-change': return modalSeqChange();
    case 'seq-save': return modalForm('Guardar como secuencia', `<label>Nombre</label><input id="f-name" placeholder="Ej. Maíz invertido">`, () => {
      const name = v('#f-name').trim(); if (!name) return 'Escribe un nombre.';
      const wk = Array.from({ length: 7 }, (_, i) => addDays(wStart(), i)), pat = {};
      for (const p of cfg.products) { const s = scheduleSet(cfg, p.id); pat[p.id] = wk.map((d, i) => (s.has(d) ? i : -1)).filter((i) => i >= 0); }
      S.sequences[name] = pat; S.seqName = name; toast('Secuencia guardada'); });
    case 'parada': return modalParada();
    case 'apply': return modalApply();
    case 'scen-save': return modalForm('Guardar escenario', `<label>Nombre</label><input id="f-name" placeholder="Ej. Sábado extra">`, () => {
      const name = v('#f-name').trim(); if (!name) return 'Escribe un nombre.';
      S.scenarios.push({ name, ops: JSON.parse(JSON.stringify(S.ops)), week: S.week }); toast('Escenario guardado'); });
    case 'scen-open': return modalEscenarios();
    case 'resumen': return modalResumen();
    case 'load': return modalCarga();
    case 'export-plan': return exportPlan();
    case 'rule-dia': S.cfg.rules.push({ tipo: 'dia_no_permitido', prod: v('[data-rule-prod]'), dia: +v('[data-rule-dia]') }); return render();
    case 'rule-mismo': { const a = v('[data-rule-prod]'), b = v('[data-rule-p2]'); if (a === b) return toast('Elige dos productos distintos.'); S.cfg.rules.push({ tipo: 'no_mismo_dia', prods: [a, b] }); return render(); }
  }
}

// ---------------- Ventanas ----------------
function openModal(html, onOk, okLabel = 'Aceptar', wide) {
  const m = $('#modal'); m.hidden = false;
  m.innerHTML = `<div class="modal" ${wide ? 'style="min-width:640px"' : ''}>${html}<div class="err" id="m-err"></div><div class="acts"><button id="m-cancel">${onOk ? 'Cancelar' : 'Cerrar'}</button>${onOk ? `<button class="primary" id="m-ok">${okLabel}</button>` : ''}</div></div>`;
  $('#m-cancel').onclick = closeModal;
  if (onOk) $('#m-ok').onclick = () => { const err = onOk(); if (err) $('#m-err').textContent = err; else { closeModal(); render(); } };
}
const closeModal = () => { $('#modal').hidden = true; $('#modal').innerHTML = ''; };
const modalForm = (title, fields, onOk, okLabel) => openModal(`<h2>${title}</h2>${fields}`, onOk, okLabel);

function modalSeqChange() {
  const fams = families(), wk = wStart();
  modalForm('Cambiar secuencia', `<label>Qué quieres hacer</label><select id="f-kind"><option value="invert">Invertir el orden de la semana (una familia)</option><option value="swapProds">Intercambiar dos productos de una familia</option><option value="swapDays">Intercambiar dos días</option></select>
    <label>Familia</label><select id="f-fam">${fams.map((f) => `<option>${esc(f)}</option>`).join('')}</select>
    <label>Producto A / día A</label><select id="f-a">${cfg.products.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select>
    <label>Producto B / día B</label><select id="f-b">${cfg.products.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select>
    <label>Días (solo para intercambiar días)</label><div style="display:flex;gap:6px"><select id="f-da">${DIAS_LARGO.map((d, i) => `<option value="${addDays(wk, i)}">${d}</option>`).join('')}</select><select id="f-db">${DIAS_LARGO.map((d, i) => `<option value="${addDays(wk, i)}" ${i === 1 ? 'selected' : ''}>${d}</option>`).join('')}</select></div>`, () => {
    const k = $('#f-kind').value;
    if (k === 'invert') pushOp2({ t: 'invert', familia: $('#f-fam').value, week: wk });
    else if (k === 'swapProds') { const a = $('#f-a').value, b = $('#f-b').value; if (a === b) return 'Elige dos productos distintos.'; pushOp2({ t: 'swapProds', a, b, week: wk }); }
    else { const a = $('#f-da').value, b = $('#f-db').value; if (a === b) return 'Elige dos días distintos.'; pushOp2({ t: 'swapDays', a, b }); }
  });
}
function pushOp2(op) { if (locked()) return; S.ops.push(op); S.redo = []; }

function modalParada() {
  modalForm('Registrar parada, festivo o mantenimiento', `
    <label>Tipo</label><select id="f-tipo"><option value="festivo">Festivo (día completo)</option><option value="parada">Parada</option><option value="mantenimiento">Mantenimiento</option><option value="extension">Turno extendido (suma horas)</option></select>
    <label>Fecha</label><input type="date" id="f-date" value="${wStart()}">
    <label>Línea</label><select id="f-line"><option value="*">Todas</option>${Object.entries(cfg.lines).map(([k, l]) => `<option value="${k}">${esc(l.nombre)}</option>`).join('')}</select>
    <label>Horas (vacío = día completo)</label><input type="number" step="any" id="f-h"><label>Nota</label><input id="f-nota">`, () => {
    const date = $('#f-date').value; if (!date) return 'Elige la fecha.';
    const tipo = $('#f-tipo').value, h = $('#f-h').value;
    if (tipo === 'extension' && !h) return 'Indica cuántas horas se extienden.';
    pushOp2({ t: 'cal', entry: { date, line: $('#f-line').value, tipo, horas: h === '' ? null : +h, nota: $('#f-nota').value } });
    const w = Math.floor((new Date(date) - new Date(cfg.startDate)) / 604800000); if (w >= 0 && w < cfg.nWeeks) S.week = w;
  }, 'Registrar en el borrador');
}
function modalApply() {
  if (!S.ops.length) return toast('No hay cambios en el borrador.');
  modalForm(`Aplicar ${S.ops.length} cambio${S.ops.length > 1 ? 's' : ''}`, `<ol style="margin:0 0 8px;padding-left:18px">${S.ops.map((o) => `<li>${esc(describeOp(o, cfg))}</li>`).join('')}</ol>
    <label>Causa (obligatoria)</label><select id="f-causa"><option value="">Elige…</option>${CAUSAS.map((c) => `<option>${c}</option>`).join('')}</select>
    <label>Vigencia</label><select id="f-vig"><option value="1">Solo esta semana</option><option value="4">Desde esta semana por 1 mes</option><option value="13">Desde esta semana por 3 meses</option><option value="26">Desde esta semana por 6 meses</option></select>`, () => {
    const causa = $('#f-causa').value; if (!causa) return 'Elige la causa: ningún cambio se aplica sin causa.';
    const weeks = +$('#f-vig').value, ops = repeatOps(S.ops, weeks);
    S.cfg = applyOps(S.cfg, ops);
    for (const o of S.ops) S.history.unshift({ when: now(), who: 'Producción', what: describeOp(o, cfg) + (weeks > 1 ? ` (vigencia ${weeks} semanas)` : ''), causa });
    S.ops = []; S.redo = []; if (S.estado === 0 || S.estado === 1) S.estado = Math.max(S.estado, 0);
    toast('Cambios aplicados');
  }, 'Aplicar');
}
function metrics(ops, week) {
  const c = applyOps(S.cfg, ops), r = compute(c), s = weekSummary(r, week);
  const sinCubrir = c.products.filter((p) => r.rows[p.id].slice(week * 7, week * 7 + 7).some((x) => x.saldo < 0)).map((p) => p.nombre);
  return { horas: s.over, rojos: s.redDays, sinCubrir, cambios: ops.length };
}
function modalEscenarios() {
  const week = S.week;
  const cols = [{ name: 'Plan vigente', m: metrics([], week) }, ...S.scenarios.slice(0, 3).map((s) => ({ name: s.name, m: metrics(s.ops, week), s }))];
  openModal(`<h2>Escenarios · semana ${week + 1}</h2><table><thead><tr><th></th>${cols.map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>
    <tr><td>Horas que faltan</td>${cols.map((c) => `<td>${H1(c.m.horas)} h</td>`).join('')}</tr>
    <tr><td>Días en rojo (producto-día)</td>${cols.map((c) => `<td>${c.m.rojos}</td>`).join('')}</tr>
    <tr><td>Producto sin cubrir</td>${cols.map((c) => `<td style="white-space:normal">${c.m.sinCubrir.join(', ') || '—'}</td>`).join('')}</tr>
    <tr><td>Cantidad de cambios</td>${cols.map((c) => `<td>${c.m.cambios}</td>`).join('')}</tr>
    <tr><td></td>${cols.map((c) => `<td>${c.s ? `<button data-load-scen="${esc(c.name)}">Cargar como borrador</button>` : ''}</td>`).join('')}</tr></tbody></table>
    <p class="muted small">Se comparan hasta tres escenarios guardados contra el plan vigente (semana seleccionada).</p>`, null);
  $('#modal').onclick = (e) => { const b = e.target.closest('[data-load-scen]'); if (b) { const s = S.scenarios.find((x) => x.name === b.dataset.loadScen); S.ops = JSON.parse(JSON.stringify(s.ops)); S.redo = []; closeModal(); render(); } };
}
function modalResumen() {
  const w = S.week, a = w * 7;
  const rows = families().map((f) => {
    const lid = cfg.products.find((p) => p.familia === f).linea, ld = res.lineDay[lid].slice(a, a + 7);
    const req = ld.reduce((s, x) => s + x.req, 0), av = ld.reduce((s, x) => s + x.avail, 0), over = ld.reduce((s, x) => s + Math.max(0, x.req - x.avail), 0);
    const unmet = cfg.products.filter((p) => p.familia === f).reduce((s, p) => s + res.rows[p.id].slice(a, a + 7).reduce((q, r) => q + r.sinCubrir, 0), 0);
    return `<tr><td>${esc(f)}</td><td>${av ? Math.round((req / av) * 100) : 0} %</td><td>${N(unmet)}</td><td>${H1(Math.max(0, av - req))} h</td><td>${H1(over)} h</td></tr>`;
  }).join('');
  openModal(`<h2>Resumen para la reunión · semana ${w + 1} (${dshort(wStart())})</h2><table><thead><tr><th>Familia</th><th>% de capacidad usada</th><th>Unidades por fuera</th><th>Espacio libre</th><th>Horas extra requeridas</th></tr></thead><tbody>${rows}</tbody></table>`, null);
}

// ---------------- Carga y exportación ----------------
function exportPlan() {
  const wb = XLSX.utils.book_new(), dates = res.dates;
  const aoa = [['Producto', 'Familia', ...dates.map((d) => d)]];
  for (const p of cfg.products) aoa.push([p.nombre, p.familia, ...res.rows[p.id].map((r) => (r.run ? r.effective : 0))]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'plan_semanal');
  const pend = [['Producto', 'Fecha', 'A producir', 'Plan final', 'Sin cubrir']];
  for (const p of cfg.products) for (const r of res.rows[p.id]) if (r.sinCubrir) pend.push([p.nombre, r.date, r.planned, r.effective, r.sinCubrir]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pend), 'pendientes');
  XLSX.writeFile(wb, 'plan_de_produccion.xlsx');
}
function templateWB() {
  const wb = XLSX.utils.book_new(), c = S.cfg, rows = [['producto', 'fecha', 'cantidad', 'flujo']];
  for (const p of c.products) for (const [d, f] of Object.entries(c.need[p.id] || {}).slice(0, 14)) for (const k of ['cedi', 'hd', 'export', 'innov']) if (f[k]) rows.push([p.id, d, f[k], k]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'necesidad');
  const inv = [['producto', 'tipo', 'fecha', 'cantidad']];
  for (const p of c.products) { if (c.inventory[p.id]) inv.push([p.id, 'inventario', c.corte, c.inventory[p.id]]); for (const o of c.orders[p.id] || []) inv.push([p.id, 'orden', o.date, o.qty]); }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(inv), 'inventario_y_ordenes');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['linea', 'ritmo', ...DIAS], ...Object.entries(c.lines).map(([k, l]) => [k, l.ritmo, ...l.turnos])]), 'ritmos_y_turnos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['fecha', 'linea', 'tipo', 'horas', 'nota']]), 'calendario');
  return wb;
}
function parseUpload(wb) {
  const errors = [], c = JSON.parse(JSON.stringify(S.cfg));
  const resolve = (x) => c.products.find((p) => p.id === String(x).trim() || p.nombre.toLowerCase() === String(x).trim().toLowerCase());
  const sheet = (n) => (wb.Sheets[n] ? XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: null, raw: false, dateNF: 'yyyy-mm-dd' }) : null);
  const diff = [], missing = new Set();
  const num = (v, hoja, fila) => { const n = Number(String(v).replace(/\./g, '').replace(',', '.')) ; if (v === null || v === '' || isNaN(n) || n < 0) { errors.push(`Hoja ${hoja}, fila ${fila}: cantidad «${v}» no válida`); return null; } return n; };
  const isoDate = (v, hoja, fila) => { const s = String(v).slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) { errors.push(`Hoja ${hoja}, fila ${fila}: fecha «${v}» no válida`); return null; } return s; };
  const nec = sheet('necesidad');
  if (nec) {
    const touched = new Set(), next = JSON.parse(JSON.stringify(S.cfg.need));
    nec.forEach((r, i) => {
      const p = resolve(r.producto); if (!p) { missing.add(String(r.producto)); return; }
      const q = num(r.cantidad, 'necesidad', i + 2), d = isoDate(r.fecha, 'necesidad', i + 2); if (q == null || d == null) return;
      const fl = ['cedi', 'hd', 'export', 'innov'].includes(String(r.flujo).toLowerCase()) ? String(r.flujo).toLowerCase() : 'cedi';
      const key = p.id + '|' + d;
      if (!touched.has(key)) { touched.add(key); (next[p.id] ||= {})[d] = { cedi: 0, hd: 0, export: 0, innov: 0 }; }
      next[p.id][d][fl] += q;
    });
    const sum = (o) => Object.values(o || {}).reduce((x, y) => x + y, 0);
    for (const key of touched) {
      const [pid, d] = key.split('|'), pn = c.products.find((x) => x.id === pid).nombre;
      const a0 = sum(S.cfg.need[pid]?.[d]), b0 = sum(next[pid][d]);
      if (a0 !== b0) diff.push(`${pn}, ${DIAS_LARGO[wd(d)]} ${dshort(d)}: de ${N(a0)} a ${N(b0)}`);
    }
    c.need = next;
  }
  const inv = sheet('inventario_y_ordenes');
  if (inv) {
    const ni = {}, no = {};
    inv.forEach((r, i) => {
      const p = resolve(r.producto); if (!p) { missing.add(String(r.producto)); return; }
      const q = num(r.cantidad, 'inventario_y_ordenes', i + 2); if (q == null) return;
      if (String(r.tipo).toLowerCase().startsWith('inv')) ni[p.id] = (ni[p.id] || 0) + q;
      else { const d = isoDate(r.fecha, 'inventario_y_ordenes', i + 2); if (d) (no[p.id] ||= []).push({ date: d, qty: q }); }
    });
    for (const p of c.products) {
      if ((S.cfg.inventory[p.id] || 0) !== (ni[p.id] || 0)) diff.push(`${p.nombre}: inventario de ${N(S.cfg.inventory[p.id] || 0)} a ${N(ni[p.id] || 0)}`);
      if (JSON.stringify(S.cfg.orders[p.id] || []) !== JSON.stringify(no[p.id] || [])) diff.push(`${p.nombre}: cambian las órdenes en curso`);
    }
    c.inventory = ni; c.orders = no;
  }
  const rt = sheet('ritmos_y_turnos');
  if (rt) rt.forEach((r, i) => {
    const l = c.lines[r.linea]; if (!l) { errors.push(`Hoja ritmos_y_turnos, fila ${i + 2}: línea «${r.linea}» no existe`); return; }
    const before = JSON.stringify([l.ritmo, l.turnos]);
    l.ritmo = r.ritmo === null || r.ritmo === '' ? null : Number(r.ritmo); DIAS.forEach((d, k) => { if (r[d] !== null && r[d] !== '') l.turnos[k] = Number(r[d]); });
    if (before !== JSON.stringify([l.ritmo, l.turnos])) diff.push(`${l.nombre}: cambian el ritmo o los turnos`);
  });
  const cal = sheet('calendario');
  if (cal && (cal.length || S.cfg.calendar.length)) {
    c.calendar = [];
    cal.forEach((r, i) => { const d = isoDate(r.fecha, 'calendario', i + 2); if (d) c.calendar.push({ date: d, line: r.linea || '*', tipo: r.tipo || 'festivo', horas: r.horas === null || r.horas === '' ? null : Number(r.horas), nota: r.nota || '' }); });
    if (JSON.stringify(c.calendar) !== JSON.stringify(S.cfg.calendar)) diff.push(`Calendario: ${c.calendar.length} eventos (antes ${S.cfg.calendar.length}).`);
  }
  if (missing.size) errors.unshift(`Productos que no existen (se omiten sus filas): ${[...missing].join(', ')}`);
  const noRate = c.products.filter((p) => !c.lines[p.linea].ritmo).map((p) => p.nombre);
  if (noRate.length) diff.push(`Sin ritmo (se cargan, pero su carga quedará «sin ritmo»): ${noRate.join(', ')}`);
  return { c, errors, diff };
}
function modalCarga() {
  openModal(`<h2>Cargar archivo</h2><p class="small muted">Excel con cuatro hojas: <code>necesidad</code>, <code>inventario_y_ordenes</code>, <code>ritmos_y_turnos</code>, <code>calendario</code>. Mientras llega el formato real de Ramo puedes partir de la plantilla.</p>
    <button id="tpl">Descargar plantilla</button> <input type="file" id="f-file" accept=".xlsx,.xls,.csv" style="margin-left:8px;width:auto"><div id="up-out"></div>`, null);
  $('#tpl').onclick = () => XLSX.writeFile(templateWB(), 'plantilla_ramo.xlsx');
  $('#f-file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false });
    const { c, errors, diff } = parseUpload(wb), out = $('#up-out');
    out.innerHTML = `${errors.length ? `<h3>Errores (${errors.length})</h3><ul class="err">${errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <h3>Qué cambia frente a la versión anterior (${diff.length})</h3><ul>${diff.slice(0, 40).map((x) => `<li>${esc(x)}</li>`).join('') || '<li class="muted">Sin diferencias.</li>'}</ul>${diff.length > 40 ? `<div class="muted small">…y ${diff.length - 40} más</div>` : ''}
      <button class="primary" id="up-apply" ${diff.length ? '' : 'disabled'}>Aplicar (se conserva la versión anterior)</button>`;
    const ap = $('#up-apply');
    if (ap) ap.onclick = () => {
      S.versions.push({ when: now(), cfg: S.cfg, source: S.source }); S.cfg = c; S.source = 'Archivo ' + f.name;
      S.history.unshift({ when: now(), who: 'Producción', what: `Carga de ${f.name} (${diff.length} diferencias)`, causa: 'Carga' });
      closeModal(); render(); toast('Archivo cargado');
    };
  };
}

render();
window.__S = S; // útil para depurar
