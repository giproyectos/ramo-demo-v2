import { compute, applyOps, repeatOps, describeOp, weekSummary, alerts, stockValue, stockResuelto, periodosDeNecesidad, diasTotalesDe, addDays, wd, scheduleSet, rollWeek, reencuadrar, alternativas, familiasConRojo, sinCubrirPorProducto, ALT_TIPOS, DIAS, DIAS_LARGO, FLUJO_NOMBRE, fmt, costosDe, COSTOS } from './engine.js';
import { buildExample, weekPattern } from './data.js';
import { parseUpload, parseDate } from './upload.js';
import { datosReunion, htmlReunion } from './reporte.js';
import { generarSalida } from './sap.js';
import { agruparAlertas, rangoDias } from './alertas.js';
import { puede, ROLES, COMPARTIDO, OPS_DATOS } from './permisos.js';
import { leerNumero, validarValor, validarOp, plausibilidad } from './validacion.js';
import { hayServidor, llamar, guardarToken, hayToken } from './servidor.js';
import { hojasPlan } from './exportar.js';
import { historiaEjemplo } from './historia.js';
import { sugerirCobertura, factoresEsperados, conCapacidadEsperada, avisosAjuste, aprenderPesos, costoConPesos, desviacionContraHistoria } from './modelos.js';
import { PREGUNTAS, filasPreguntas, textoPreguntas } from './preguntas.js';
import { crearOficial, siguienteNumero, compararVersiones, etiqueta, planMatriz, semanasRojas } from './versiones.js';
import { planCerrado, listaPlantas, confirmar, alertasConfirmacion, filasPorPlanta, plantaDe, planeadoSemana } from './confirmacion.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const N = fmt.n, H1 = fmt.h;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dshort = (d) => `${+d.slice(8)} ${MESES[+d.slice(5, 7) - 1]}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const ESTADOS = ['Inicial', 'Enviado a Distribución', 'Ajustado', 'Oficial'];
const EFECTO_ESTADO = ['plan en preparación; se puede editar.', 'compartido para revisión; se puede seguir editando.', 'plan cerrado: abre la confirmación de las plantas.', 'guarda una versión numerada y bloquea los cambios.'];
const CAUSAS = ['Empaque', 'Falta de material de empaque', 'Personal', 'Poca gente disponible', 'Equipo', 'Avería de máquina', 'Calidad', 'Limpieza', 'Foco de planta', 'Otra'];

const base0 = buildExample();
const KEY = 'ramo-demo-v2';
const clone = (o) => JSON.parse(JSON.stringify(o));
const SAVED = ['oficiales', 'confirmaciones', 'confirmante', 'flujo', 'cfg', 'ops', 'redo', 'week', 'tab', 'familia', 'estado', 'enviado', 'sequences', 'seqName', 'scenarios', 'history', 'versions', 'source'];
function loadSaved() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    return d && d.v === 1 && d.cfg?.products && d.cfg?.lines ? d : null;
  } catch { return null; }
}
// ?demo=guion parte siempre del estado del paso 1 del guion (datos de ejemplo, sin trabajo guardado) y quita el parámetro para que recargar conserve el trabajo.
try {
  const q = new URLSearchParams(location.search);
  if (q.get('demo') === 'guion') { localStorage.removeItem(KEY); q.delete('demo'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); }
} catch {}
const S = {
  cfg: base0, ops: [], redo: [], week: 0, tab: 'plan', sel: null, selPlan: null, expanded: new Set(),
  familia: '', flujo: 'cedi', estado: 0, enviado: null, oficiales: [], confirmaciones: {}, confirmante: '', sequences: { 'Base (Ramo)': weekPattern(base0) }, seqName: 'Base (Ramo)',
  scenarios: [], history: [], versions: [], source: 'Datos de ejemplo',
  ...(loadSaved() || {}),
};
// Respuestas de Ramo (D1–D16): se guardan aparte del plan, en este navegador, y sobreviven a «Reiniciar demo».
const PREG_KEY = 'ramo-preguntas';
const PREG = (() => { try { return JSON.parse(localStorage.getItem(PREG_KEY) || '{}') || {}; } catch { return {}; } })();
const guardarPreg = () => { try { localStorage.setItem(PREG_KEY, JSON.stringify(PREG)); } catch {} };
// Modo presentación: por defecto, la demo oculta lo interno (preguntas para Ramo, Salida a SAP, servidor y usuarios, confirmación de plantas).
// Con «?interno=1» en la dirección todo vuelve; el código sigue intacto.
const MODO_PRESENTACION = !new URLSearchParams(location.search).has('interno');
const TABS_INTERNAS = ['plantas', 'preg'];
if (MODO_PRESENTACION) S.tab = 'cap'; // la presentación abre en Capacidad y programación (ronda 4, 1.5)
// Unidad en que se muestran las cifras de Plan y Capacidad. Solo cambia lo que se ve: el cálculo siempre es en unidades comerciales.
const UNIDAD = { prod: false };
const uf = (p) => (UNIDAD.prod ? p.factor : 1);
const abbr = (sigla, texto) => `<abbr title="${texto}" tabindex="0">${sigla}</abbr>`;
const lineaProceso = () => `<p class="proceso"><b>Decide cuánto producir y comprueba que quepa en las líneas.</b> Entra: necesidad que resulta del ${abbr('DRP', 'Planeación de la distribución: calcula cuánto debe llegar a cada centro de distribución')} · Sale: ${abbr('MPS', 'Plan maestro de producción: cuánto producir de cada producto y cuándo')} ajustado, hacia el ${abbr('MRP', 'Planeación de materiales: de ese plan sale lo que hay que comprar y programar')}.</p>`;
const notaUnidad = () => `<p class="unidad-nota small muted">${UNIDAD.prod ? 'Cifras en unidades de producción (tajadas): Chocoramo x5 se muestra ×5.' : 'Cifras en unidades comerciales: Chocoramo x5 son paquetes de 5 tajadas; las demás, unidades o kg.'}</p>`;
const selUnidad = () => `<label class="sel-unidad">Ver en <select data-unidad><option value="com" ${UNIDAD.prod ? '' : 'selected'}>unidades comerciales</option><option value="prod" ${UNIDAD.prod ? 'selected' : ''}>unidades de producción (tajadas)</option></select></label>`;
const supuesto = (cod, tipo = 'Supuesto') => MODO_PRESENTACION ? `<span class="supuesto">${tipo}</span>` : `<span class="supuesto" title="Pregunta ${cod} en «Por confirmar con Ramo»">${tipo} · ${cod}</span>`;
// Guarda en este navegador para que recargar la página no pierda el trabajo. Lo que no cabe o no se puede guardar solo avisa.
function save() {
  if (USO.modo === 'servidor') return programarPush();
  try {
    const d = { v: 1 };
    for (const k of SAVED) d[k] = S[k];
    d.versions = S.versions.slice(-8);
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    if (!save.warned) { save.warned = true; toast('No se pudo guardar en este navegador: al recargar se perderán los cambios.'); }
  }
}
// Modo local: un solo usuario con todos los permisos, guardado en este navegador.
// Modo servidor: usuarios con rol, plan compartido y cambios firmados por el servidor.
const USO = { modo: 'local', usuario: null, rev: 0, ultimo: '', lista: null };
// Quién hace el cambio. Con servidor, el servidor lo firma con el nombre real. Sin servidor, cada persona escribe su nombre al entrar (una vez por sesión).
const AUTOR_KEY = 'ramo.autor';
const autor = () => { if (USO.modo === 'servidor' && USO.usuario) return USO.usuario.nombre; try { return sessionStorage.getItem(AUTOR_KEY) || 'Sin nombre'; } catch { return 'Sin nombre'; } };
const puedeCap = (cap) => (USO.modo === 'local' ? cap !== 'usuarios' : !!USO.usuario && puede(USO.usuario.rol, cap));
const compartido = () => Object.fromEntries(COMPARTIDO.map((k) => [k, S[k]]));
function sinPermiso(cap) {
  if (puedeCap(cap)) return false;
  toast(`Tu rol (${ROLES[USO.usuario.rol]}) no permite esta acción.`);
  return true;
}
const stockActual = (sp) => (cfg.stock?.[sp.prod]?.weeks?.[wStart(sp.week)]) || cfg.stock?.[sp.prod]?.default || { metodo: 'fijo', cantidad: 0 };
const descr = (o) => describeOp(o, cfg) + (o.nota ? ` · ${o.nota}` : '');
const draftCfg = () => applyOps(S.cfg, S.prev ? [...S.ops, ...S.prev.ops] : S.ops);
// Fase 2 (capa opcional, apagada por defecto): su estado vive solo en memoria; no entra en los datos del plan, el historial ni las versiones.
const F2 = { on: false, capacidad: 'nominal', servicio: 90 };
let _hist = null;
const HIST = () => (_hist ||= historiaEjemplo());
const factoresF2 = () => factoresEsperados(HIST().lineas);
const IA_ICONO = '<svg class="ia-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>';
const ETIQUETA_F2 = `<span class="etiqueta-f2">${IA_ICONO}Calculado con el historial de ejemplo de las últimas semanas</span>`;
const SIDE = { on: false, tab: null };
const CAJON = { on: false, q: 0, linea: 'bloques' };
let _apr = null;
const APR = () => (_apr ||= aprenderPesos(HIST().decisiones));
const PESOS_NOMBRE = [['extra', 'Hora extra'], ['sinCubrir', 'Hora sobre la capacidad'], ['adelantado', 'Día de inventario adelantado'], ['secuencia', 'Cambio de secuencia']];
const descAlt = (a) => `${fnum(a.extra)} h extra · ${fnum(a.sinCubrir)} h sobre la capacidad · ${fnum(a.adelantado)} días adelantados · ${fnum(a.secuencia)} cambio${a.secuencia === 1 ? '' : 's'} de secuencia`;
const ETIQUETA_DEC = `<span class="etiqueta-f2">${IA_ICONO}Calculado con decisiones de ejemplo</span>`;
const ETIQUETA_PLANTILLA = '<p class="small muted">Respuesta armada con plantillas; las cifras salen del motor.</p>';
let res, resNom, cfg;
function recalc() {
  cfg = draftCfg(); resNom = compute(cfg);
  res = F2.on && F2.capacidad === 'esperada' ? compute(conCapacidadEsperada(cfg, factoresF2())) : resNom;
}
// Una semana que cabe con la capacidad nominal pero no con la esperada: «Cabe, sin margen». Se decide aquí, comparando dos corridas.
function resumenSem(w) {
  const x = weekSummary(res, w);
  if (res !== resNom && x.red && !weekSummary(resNom, w).red) return { ...x, estado: 'sinmargen', red: false };
  return x;
}
const wStart = (w = S.week) => addDays(cfg.startDate, w * 7);
const prod = (id) => cfg.products.find((p) => p.id === id);
const families = () => [...new Set(cfg.products.map((p) => p.familia))];
const locked = () => S.estado === 3;
// Números grandes abreviados (3,2 M, 281 mil) con el exacto al pasar el cursor.
const abr = (n) => { const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' M' : a > 99999 ? Math.round(n / 1000).toLocaleString('es-CO') + ' mil' : N(n); };
const NA = (n) => `<span title="${N(n)}">${abr(n)}</span>`;
// Gravedad del exceso: 1 hasta 10 %, 2 de 10 a 50 %, 3 más de 50 %.
const fnum = (n) => Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 });
const sev = (exceso) => (exceso <= 1e-9 ? 0 : exceso <= 0.1 ? 1 : exceso <= 0.5 ? 2 : 3);
const ed = (k) => (cfg.editados?.[k] ? ` class="editado" title="Editado a mano; se avisa si una carga lo va a pisar${cfg.motivos?.[k] ? ' · Motivo: ' + esc(cfg.motivos[k]) : ''}"` : '');

function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 2600); }
const LOCK_MSG = 'Semana oficial: solo lectura. Crea una nueva versión para cambiarla.';
// Con la semana oficial nada se escribe: los campos se deshabilitan y un texto fijo explica por qué.
const SIEMPRE_ACTIVOS = '[data-f2-serv],[data-f2-cap],[data-fam],[data-unidad],[data-flujo],[data-seq],[data-confirmante],[data-tab]';
function bloquearCampos() {
  document.querySelectorAll('#app .layout input,#app .layout select,#app .layout textarea,#app .plan input,#app .plan select,#app table input,#app table select,#app .side input,#app .side select,#app .side textarea,#app [data-cfg],#app [data-netted]').forEach((el) => {
    if (el.matches(SIEMPRE_ACTIVOS)) return;
    el.disabled = true; el.classList.add('bloqueado');
  });
  document.querySelectorAll(`#app ${BOTONES_QUE_CAMBIAN.split(',').join(',#app ')}`).forEach((b) => { b.disabled = true; b.classList.add('bloqueado'); });
}
const BOTONES_QUE_CAMBIAN = '[data-turn],[data-orddel],[data-restore],[data-alt-view],[data-alt-try],[data-alt-ir],' + ['load', 'redo', 'undo', 'so-apply', 'seq-save', 'seq-change', 'scen-save', 'rule-mismo', 'rule-dia', 'prev-load', 'parada', 'ord-add', 'mv', 'qty', 'discard', 'apply', 'alt-find', 'adj-plan', 'costos-reset', 'f2-usar', 'pesos-ia', 'cajon-borrador'].map((a) => `[data-act="${a}"]`).join(',');
function avisoOficial() {
  const n = verActual();
  return `<div class="oficial-aviso" role="status"><b>Semana oficial v${n} — solo lectura.</b> Crea una nueva versión para cambiarla. ${puedeCap('plan') ? '<button data-act="nueva-version">Crear nueva versión</button>' : ''}</div>`;
}
function blocked(cap = 'plan') { if (sinPermiso(cap)) return true; if (!locked()) return false; toast(LOCK_MSG); return true; }
function pushOp(op) {
  S.prev = null;
  if (blocked(OPS_DATOS.includes(op.t) ? 'datos' : 'plan')) return;
  const v = validarOp(op, cfg); if (!v.ok) { toast(v.motivo); return render(); }
  S.ops.push(op); S.redo = []; render();
}

// ---------------- Vista general ----------------
let animarEntrada = null, animarFin = 0;
function render() {
  if (MODO_PRESENTACION && TABS_INTERNAS.includes(S.tab)) S.tab = 'cap';
  recalc();
  const guardado = [...document.querySelectorAll('#app .scroll')].map((e) => [e.scrollLeft, e.scrollTop]), ventana = [window.scrollX, window.scrollY];
  const sm = weekSummary(res, S.week);
  const app = $('#app'), animar = animarEntrada === null; animarEntrada = S.tab; // la entrada animada solo ocurre al abrir la app, no al cambiar de pestaña
  app.classList.toggle('entrando', animar);
  if (animar) { clearTimeout(animarFin); animarFin = setTimeout(() => app.classList.remove('entrando'), 2600); }
  app.innerHTML = `
  <div class="banner">${S.source === 'Datos de ejemplo' ? 'DATOS DE EJEMPLO' : 'DATOS DE EJEMPLO · ' + esc(S.source.replace(/^Archivo /, 'archivo '))}</div>
  <div class="aviso-movil">Esta es una herramienta de escritorio: en pantallas pequeñas solo se ve bien el titular y las alertas. Úsala en un computador.</div>
  <div class="top">
    <div class="lockup">
      <h1><span class="marca">Ramo</span><span>Capacidad y programación</span></h1>
    </div>
    <button data-act="roll" title="Cierra la semana 1 y abre una nueva al final del horizonte">Abrir semana siguiente ›</button>
    <div class="ia-rail${F2.on ? ' on' : ''}"><span class="ia-marca">${IA_ICONO}IA</span>
    <button class="f2-switch" role="switch" aria-checked="${F2.on}" data-act="f2" title="Cobertura sugerida, capacidad esperada y aviso de ajustes. Se calculan aquí con un historial de ejemplo de las últimas semanas; nada cambia el plan sin pasar antes por el borrador."><span class="f2-knob"></span>Propuestas de la IA · con historial de ejemplo</button>
    ${F2.on ? `<button class="f2-preg" data-act="cajon">${IA_ICONO}Pregúntale al plan</button>` : '<p class="ia-hint">Enciéndela para ver cobertura sugerida, capacidad esperada y pesos aprendidos.</p>'}</div>
    ${USO.modo === 'local' ? '<button class="reiniciar" data-act="reset" title="Borra el trabajo guardado en este navegador y vuelve a los datos de ejemplo">Reiniciar demo</button>' : ''}
    ${USO.modo === 'servidor' ? `<span class="meta">${esc(USO.usuario.nombre)} · ${ROLES[USO.usuario.rol]}${USO.usuario.planta ? ' · ' + esc(USO.usuario.planta) : ''}${puedeCap('plan') ? '' : puedeCap('datos') ? ' · solo datos de entrada' : puedeCap('confirmar') ? ' · confirma su planta' : ' · solo lectura'} <button data-act="salir">Salir</button></span>` : ''}
    <div class="tabs">
      ${[['plan', 'Plan de producción'], ['cap', 'Capacidad y programación'], ['datos', 'Datos de entrada'], ['plantas', 'Confirmación de plantas'], ['conf', 'Configuración'], ['preg', 'Por confirmar con Ramo']].filter(([k]) => !(MODO_PRESENTACION && TABS_INTERNAS.includes(k))).map(([k, l]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${l}</button>`).join('')}

    </div>
  </div>
  ${locked() && S.tab !== 'plantas' && S.tab !== 'preg' ? avisoOficial() : ''}
  ${S.tab === 'plan' || S.tab === 'cap' ? lineaProceso() + titular() : ''}
  ${S.tab === 'plan' ? planView() : S.tab === 'cap' ? capView(sm) : S.tab === 'datos' ? datosView() : S.tab === 'plantas' ? plantasView() : S.tab === 'preg' ? pregView() : confView()}
  ${S.tab !== 'conf' && S.tab !== 'plantas' && S.tab !== 'preg' && (puedeCap('plan') || puedeCap('datos')) ? draftBar() : ''}
  ${F2.on && CAJON.on ? cajonHtml() : ''}`;
  if (locked() && S.tab !== 'plantas' && S.tab !== 'preg') bloquearCampos();
  document.querySelectorAll('#app .scroll').forEach((e, i) => { if (guardado[i]) { e.scrollLeft = guardado[i][0]; e.scrollTop = guardado[i][1]; } });
  window.scrollTo(ventana[0], ventana[1]);
  bind();
  save();
}

// Titular de la semana: responde de un vistazo «¿cabe?», «¿cuál es la próxima que no cabe?» y «¿qué hay sin aplicar?».
function titular() {
  const w = S.week, sm = resumenSem(w), ws = wStart(w), we = addDays(ws, 6);
  let prox = -1; for (let i = w + 1; i < cfg.nWeeks; i++) if (resumenSem(i).red) { prox = i; break; }
  const fams = familiasConRojo(res, w), avisoRitmo = sm.sinRitmo.length ? ` <span class="chip sinritmo">? Falta el ritmo de ${esc(sm.sinRitmo.join(', '))}</span>` : '';
  const cuerpo = sm.estado === 'nocabe'
    ? `<span class="chip rojo">✗ No cabe</span> <b>${H1(sm.over)} h sobre la capacidad</b> · ${N(sm.unmet)} sin cubrir${fams.length ? ' · ' + esc(fams.join(', ')) : ''}${avisoRitmo}`
    : sm.estado === 'sinmargen'
      ? `<span class="chip margen">~ Cabe, sin margen</span> <b>${H1(sm.over)} h sobre la capacidad esperada</b> · cabe con la capacidad nominal, no con la esperada`
    : sm.estado === 'sincalcular'
      ? `<span class="chip sinritmo">? No se puede calcular</span> <b>Falta el ritmo de ${esc(sm.sinRitmo.join(', ') || 'un producto')}</b> · su carga no cuenta, así que no se puede afirmar que cabe`
      : '<span class="chip verde">✓ Cabe</span> <b>0 h sobre la capacidad</b> · 0 sin cubrir';
  let l2;
  if (prox >= 0) { const f = familiasConRojo(res, prox); l2 = `▲ Próxima semana que no cabe: <b>S${prox + 1}</b> (${dshort(wStart(prox))})${f.length ? ' · ' + esc(f.join(', ')) : ''} · ${N(weekSummary(res, prox).unmet)} sin cubrir <button data-week="${prox}">Ver S${prox + 1}</button>`; }
  else l2 = sm.estado !== 'cabe' ? 'Ninguna otra semana del horizonte tiene problema.' : `✓ Ninguna semana del horizonte (${cfg.nWeeks}) tiene problema.`;
  const ultima = w === cfg.nWeeks - 1 ? '<div class="small muted">Esta es la última semana del horizonte: depende de datos que todavía no están cargados (necesidad, órdenes y cobertura más allá del borde), así que es la menos confiable.</div>' : '';
  const n = S.ops.length, l3 = `${supuesto('D1')} · Corte ${dshort(cfg.corte)} · ${S.source === 'Datos de ejemplo' ? 'Datos de ejemplo' : esc(S.source)}${S.history[0] ? ' · última acción: ' + esc(S.history[0].when) : ''}${n ? ` · <b>${n} cambio${n > 1 ? 's' : ''} sin aplicar</b> <button data-tab="cap">Revisar</button>` : ''}`;
  return `<div class="titular ${sm.estado === 'nocabe' ? 'mal' : sm.estado === 'sincalcular' ? 'sin' : sm.estado === 'sinmargen' ? 'margen' : 'bien'}" role="status" aria-live="polite"><div class="num" aria-hidden="true"><small>Semana</small>S${w + 1}</div><div><b>Semana ${w + 1} · ${dshort(ws)} al ${dshort(we)}</b> ${cuerpo}</div><div class="small">${l2}</div><div class="small muted">${l3}</div>${ultima}</div>`;
}

function previewBar() {
  return S.prev ? `<div class="draft" style="background:#fff7e0;border-color:#e0b000"><b>Vista previa (no aplicada): ${esc(S.prev.titulo)}</b><span style="flex:1"></span>
    <button data-act="prev-load">Cargar como borrador</button><button data-act="prev-off">Salir de la vista previa</button></div>` : '';
}
function draftBar() {
  const n = S.ops.length;
  if (S.prev) return previewBar();
  if (!n) return `<div class="draft empty">Sin cambios en borrador. Todo lo que muevas queda aquí hasta que lo apliques.
    <span style="flex:1"></span><button data-act="redo" ${S.redo.length ? '' : 'disabled'}>Rehacer</button>
    <button data-act="scen-open" ${S.scenarios.length ? '' : 'disabled'}>Comparar escenarios (${S.scenarios.length})</button></div>`;
  return `<div class="draft"><b>Borrador: ${n} cambio${n > 1 ? 's' : ''}</b><span style="flex:1"></span>
    <button data-act="undo">Deshacer</button><button data-act="redo" ${S.redo.length ? '' : 'disabled'}>Rehacer</button>
    <button data-act="scen-save">Guardar escenario</button>
    <button data-act="scen-open" ${S.scenarios.length ? '' : 'disabled'}>Comparar (${S.scenarios.length})</button>
    <button data-act="discard">Descartar</button><button class="primary" data-act="apply">Aplicar</button></div>`;
}

const TXT_CARGA = (x) => `Horas pedidas ÷ horas disponibles de la línea ese día (${H1(x.req)} h de ${H1(x.avail)} h)`;
const TXT_SALDO = 'Lo que queda en inventario al final del día; rojo si es negativo (no cabe todo), ámbar si queda por debajo del stock objetivo';
const loadChip = (x) => {
  if (!x.hasRuns) return '<span class="muted">—</span>';
  if (x.noRate && x.req === 0) return '<span class="chip sinritmo">sin ritmo</span>';
  if (x.avail === 0) return '<span class="chip rojo">cerrado</span>';
  const pct = Math.round(x.load * 100);
  return `<span class="chip ${x.load > 1 + 1e-9 ? 'rojo' : 'verde'}" title="${TXT_CARGA(x)}" tabindex="0">${pct} %</span>`;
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
    const ag = W.map((w) => weekAgg(p.id, w)), fx = uf(p);
    rows += `<tr><td><button class="link" data-exp="${p.id}">${open ? '▾' : '▸'}</button> <b>${esc(p.nombre)}</b> <span class="muted small">A producir</span></td>` +
      ag.map((a, w) => {
        const sel = S.selPlan && S.selPlan.prod === p.id && S.selPlan.week === w;
        const st = a.noRate ? 'sinritmo' : a.unmet > 0 ? 'rojo' : 'verde';
        return `<td class="pc ${w === 0 ? 'cur' : ''} ${sel ? 'sel' : ''}" data-pc="${p.id}|${w}" tabindex="0" role="gridcell" aria-label="${esc(p.nombre)}, semana ${w + 1}: ${N(a.planned * fx)} a producir${a.unmet ? ', ' + N(a.unmet * fx) + ' sin cubrir' : ', cabe'}"><b title="${N(a.planned * fx)}">${abr(a.planned * fx)}</b>${a.adj ? '<span class="dot" title="Con ajustes"></span>' : ''}<br><span class="chip ${st}${st === 'rojo' ? ' sev' + Math.max(1, sev(a.planned ? a.unmet / a.planned : 1)) : ''}" title="${N(a.unmet * fx)} sin cubrir">${a.noRate ? 'sin ritmo' : a.unmet > 0 ? '✗ ' + abr(a.unmet * fx) + ' sin cubrir' : '✓ cabe'}</span></td>`;
      }).join('') + '</tr>';
    if (open) {
      const line = (lab, f, sign = '') => `<tr class="sub"><td>&nbsp;&nbsp;&nbsp;${lab}</td>${ag.map((a, w) => `<td class="${w === 0 ? 'cur' : ''}">${sign}${N(f(a) * fx)}</td>`).join('')}</tr>`;
      rows += line('Necesidad', (a) => a.need) + line('− Inventario al inicio', (a) => a.inv) + line('− Órdenes en curso', (a) => a.orders) +
        line('+ Stock objetivo', (a) => a.so) + line('± Ajustes', (a) => a.adj) + line('Producción final (lo que cabe)', (a) => a.eff);
    }
  }
  const sel = S.selPlan && planDetail(S.selPlan);
  return `<div class="bar">
      <label>Familia <select data-fam><option value="">todas</option>${families().map((f) => `<option ${S.familia === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
      <b title="Número de la versión del plan de la semana del ${dshort(cfg.startDate)}">Plan v${verActual()}</b>
      <div class="estado"><span class="on" tabindex="0" title="${esc(ESTADOS.map((e, i) => `${i === S.estado ? '▶ ' : ''}${e}: ${EFECTO_ESTADO[i]}`).join('\n'))}">Estado: ${ESTADOS[S.estado]} ⓘ</span>
        <button data-act="estado" ${S.estado >= 3 ? 'disabled' : ''}>${S.estado >= 3 ? 'Oficial' : S.estado === 1 ? 'Revisar ajustes de Distribución' : 'Pasar a «' + ESTADOS[S.estado + 1] + '»'}</button>
        ${S.estado === 1 || S.estado === 2 ? '<button data-act="estado-atras" title="Devolver el plan al estado anterior, dejando la causa en el historial">‹ Devolver</button>' : ''}</div>
      ${selUnidad()}<span class="sp"></span>
      <button data-act="versiones">Versiones oficiales (${S.oficiales.length})</button><button data-act="load">Cargar archivo</button><button data-act="export-plan">Exportar plan</button></div>
    <div class="layout"><div class="card scroll plan"><table><thead><tr><th>Producto · cantidad a producir</th>${W.map((w) => {
      const s = resumenSem(w);
      return `<th class="${w === 0 ? 'cur' : ''}" style="text-align:center">S${w + 1}<br><small class="muted">${dshort(addDays(cfg.startDate, w * 7))}${w === 0 ? ' · actual' : ''}</small><br><button class="link small" data-gocap="${w}">${s.estado === 'nocabe' ? '<span class="chip rojo">✗ no cabe</span>' : s.estado === 'sinmargen' ? '<span class="chip margen">~ sin margen</span>' : s.estado === 'sincalcular' ? '<span class="chip sinritmo">? sin calcular</span>' : '<span class="chip verde">✓ cabe</span>'}</button></th>`;
    }).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="side">${sel || `<div class="card"><h3>Detalle</h3><p class="muted">Haz clic en una cantidad para ver de dónde sale, ajustarla o cambiar el stock objetivo.</p></div>`}
    ${changesCard()}</div></div>${notaUnidad()}`;
}
function planDetail({ prod: pid, week: w }) {
  const p = prod(pid), a = weekAgg(pid, w);
  const sv = (cfg.stock?.[pid]?.weeks?.[wStart(w)]) || cfg.stock?.[pid]?.default || { metodo: 'fijo', cantidad: 0 };
  const svr = stockResuelto(cfg, pid, wStart(w)), deNecesidad = sv.metodo === 'cobertura' && sv.origen === 'necesidad';
  const horasPed = a.runs.reduce((x, r) => x + (r.horas || 0), 0);
  const resumen = `<div class="kv" style="margin-bottom:8px"><span class="k">A producir</span><b>${N(a.planned)}</b><span class="k">Cabe</span><b>${N(a.eff)}</b>
    <span class="k tot">Sin cubrir</span><b class="tot">${a.unmet ? `<span class="chip rojo">✗ ${N(a.unmet)}</span>` : '<span class="chip verde">✓ 0</span>'}</b>
    ${a.noRate ? '' : `<span class="k">Horas pedidas</span><b>${H1(horasPed)} h</b>`}</div>`;
  const runsHtml = a.runs.length ? a.runs.map((r) => `
    <details class="corrida" ${S.selPlan?.dia === r.date || (a.runs.length === 1) ? 'open' : ''}><summary><b>${cap(DIAS_LARGO[wd(r.date)])} ${dshort(r.date)}</b> · a producir ${N(r.planned)}${r.sinCubrir ? ` · <span class="chip rojo">✗ ${N(r.sinCubrir)} sin cubrir</span>` : ''}</summary><span class="muted small">cubre ${dshort(r.ventana.desde)} → ${dshort(r.ventana.hasta)} (${r.ventana.dias} d)</span>
    <div class="kv"><span class="k">Necesidad de la ventana</span><b>${N(r.needSum)}</b>
      <span class="k">+ Stock objetivo</span><b>${N(r.so)}</b>
      <span class="k">− Saldo antes de la corrida</span><b>${N(r.saldoAntes)}</b>
      <span class="k">− Órdenes en curso que entran</span><b>${N(r.ordersSum)}</b>
      <span class="k">± Ajuste${r.motivo ? ' (' + esc(r.motivo) + ')' : ''}</span><b>${N(r.adjust)}</b>
      <span class="k tot">A producir</span><b class="tot">${N(r.planned)}</b>
      ${r.sinRitmo ? '<span class="k">Capacidad</span><b>sin ritmo</b>' : `<span class="k">Horas pedidas</span><b>${H1(r.horas)} h</b><span class="k">Cabe</span><b>${N(r.effective)}</b>`}
      <span class="k tot">Cabe</span><b class="tot">${N(r.effective)}${r.sinCubrir ? ` <span class="chip rojo">${N(r.sinCubrir)} sin cubrir</span>` : ''}</b></div>
    <div class="small muted">Necesidad por flujo (día de corrida): CEDI ${N(r.flows.cedi)} · Hard Discount ${N(r.flows.hd)} · Exportación ${N(r.flows.export)} · Innovación ${N(r.flows.innov)}. Origen: ${esc(S.source)}, corte ${dshort(cfg.corte)}.</div></details>`).join('') : '<p class="muted">Esta semana no hay corrida de este producto.</p>';
  const prio = a.unmet > 0 ? sugerirRecorte(p, a) : '';
  return `<div class="card"><h3>${esc(p.nombre)} · S${w + 1}</h3>${resumen}${a.runs.length > 1 ? '<div class="small muted" style="margin-bottom:4px">Desglose por corrida (abre un día para ver la cuenta):</div>' : ''}${runsHtml}${prio}
    <h3 style="margin-top:10px">Ajustar cantidad</h3>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px"><select data-adj-date>${a.runs.map((r) => `<option value="${r.date}">${DIAS_LARGO[wd(r.date)]}</option>`).join('')}</select>
    <input type="number" data-adj-delta placeholder="± cantidad"></div>
    <input data-adj-motivo placeholder="Motivo (obligatorio)" style="width:100%;margin-top:6px"><button data-act="adj-plan" style="margin-top:6px" ${a.runs.length ? '' : 'disabled'}>Registrar ajuste</button>
    <h3 style="margin-top:10px">Stock objetivo (esta semana)</h3>
    <div class="small muted">Objetivo fijo: <b>${N(stockValue({ ...sv, metodo: 'fijo' }))}</b> · Objetivo por cobertura: <b>${N(stockValue({ ...svr, metodo: 'cobertura' }))}</b></div>
    ${F2.on ? tarjetaCobertura(p, sv, w) : ''}
    <select data-so-metodo><option value="fijo" ${sv.metodo === 'fijo' ? 'selected' : ''}>Cantidad fija</option><option value="cobertura" ${sv.metodo === 'cobertura' ? 'selected' : ''}>Días de cobertura</option></select>
    ${sv.metodo === 'fijo' ? `<input type="number" data-so-cant value="${sv.cantidad || 0}" style="width:100%;margin-top:4px">` :
      `<label class="small" style="display:block;margin-top:4px">Periodos <select data-so-origen><option value="manual" ${deNecesidad ? '' : 'selected'}>Manual</option><option value="necesidad" ${deNecesidad ? 'selected' : ''}>Tomar de la necesidad</option></select></label>
      <div class="small muted" style="margin-top:4px">Consumo diario = suma de los periodos ÷ días totales</div>
      ${deNecesidad ? `<label class="small">N.º de periodos <input type="number" min="1" max="13" step="1" data-so-n value="${Math.round(sv.nPeriodos) || 3}" style="width:60px"></label>
      <div class="small" data-so-usados>Periodos usados: ${svr.periodos.length ? svr.periodos.map((x) => N(x)).join(', ') : 'ninguno (no queda necesidad en el horizonte)'}</div>`
      : `<input data-so-per value="${(sv.periodos || []).join(', ')}" placeholder="Periodos (ej. 63000, 63000)" style="width:100%;margin-top:4px">`}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px"><input type="number" data-so-dp value="${deNecesidad ? svr.diasTotales : diasTotalesDe(sv)}" title="Días totales de los periodos (21 o 15 según Ramo)" aria-label="Días totales de los periodos"><input type="number" data-so-dc value="${sv.diasCobertura || 0}" title="Días de cobertura"></div>
      <div class="small muted">Días totales de los periodos (21 o 15 según Ramo) · días de cobertura${deNecesidad && svr.periodos.length < (Math.round(sv.nPeriodos) || 3) ? ' · al final del horizonte quedan menos periodos: se usan las semanas que hay × 7 días' : ''}</div>`}
    <button data-act="so-apply" style="margin-top:6px">Aplicar stock objetivo</button></div>`;
}
// Pieza A (Fase 2): cobertura de stock sugerida a partir de la historia de ejemplo.
function graficoHistoria(serie, banda) {
  const W = 280, H = 70, vals = serie.flatMap((x) => [x.real, x.pronostico - banda, x.pronostico + banda]);
  const lo = Math.min(...vals), hi = Math.max(...vals), X = (i) => 4 + (i * (W - 8)) / (serie.length - 1), Y = (v) => H - 4 - ((v - lo) / (hi - lo || 1)) * (H - 8);
  const linea = (f) => serie.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(f(x)).toFixed(1)}`).join('');
  const area = serie.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(x.pronostico + banda).toFixed(1)}`).join('') + serie.slice().reverse().map((x, i) => `L${X(serie.length - 1 - i).toFixed(1)},${Y(x.pronostico - banda).toFixed(1)}`).join('') + 'Z';
  return `<svg class="f2-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pronóstico, real y banda del error de las ${serie.length} semanas anteriores"><path d="${area}" class="banda"/><path d="${linea((x) => x.pronostico)}" class="pron"/><path d="${linea((x) => x.real)}" class="real"/></svg>`;
}
function tarjetaCobertura(p, sv, w) {
  const serie = HIST().demanda[p.id], serv = Math.min(99.9, Math.max(50, +F2.servicio || 90));
  if (!serie) return `<div class="f2-card"><b>Cobertura sugerida</b> ${ETIQUETA_F2}<div class="small muted">Sin historia para este producto</div></div>`;
  const m = sugerirCobertura(serie, { servicio: serv / 100 });
  if (!m) return `<div class="f2-card"><b>Cobertura sugerida</b> ${ETIQUETA_F2}<div class="small muted">Sin historia para este producto</div></div>`;
  const hoy = sv.metodo === 'cobertura' ? `${fnum(sv.diasCobertura || 0)} días` : 'cantidad fija';
  return `<div class="f2-card"><b>Sugerido por el modelo: ${fnum(m.dias)} días de cobertura (hoy: ${hoy})</b> ${ETIQUETA_F2}
    ${graficoHistoria(serie, m.z * m.sigma)}
    <div class="small">Cubre el ${fnum(Math.round(m.cubre * 100))} % de las semanas según la historia de ejemplo (${m.semanas} semanas). Stock de seguridad: ${N(Math.round(m.stockSeguridad))}.</div>
    <label class="small">Nivel de servicio (%) <input type="number" min="50" max="99.9" step="any" data-f2-serv value="${serv}" style="width:70px"></label>
    <button data-act="f2-usar" ${m.dias > 0 ? '' : 'disabled'}>Usar sugerencia</button></div>`;
}
// Sugerencia de recorte: solo productos que corren el mismo día y en la misma línea que el faltante (RF-08).
function sugerirRecorte(p, a) {
  const linea = cfg.lines[p.linea], falta = a.rs.filter((r) => r.run && r.sinCubrir > 0), partes = [];
  for (const r of falta) {
    const dia = `${DIAS_LARGO[wd(r.date)]} ${dshort(r.date)}`;
    const horasFalta = linea.ritmo ? (r.sinCubrir * p.factor) / linea.ritmo : 0;
    const cand = cfg.products.filter((x) => x.id !== p.id && x.linea === p.linea && x.prioridad > p.prioridad)
      .map((x) => ({ x, r: res.rows[x.id].find((q) => q.date === r.date) }))
      .filter((c) => c.r && c.r.run && c.r.effective > 0).sort((u, v) => v.x.prioridad - u.x.prioridad);
    if (!cand.length) { partes.push(`${dia}: no hay a quién recortar ese día (ningún producto de menor prioridad corre en la línea). Prueba las alternativas de abajo.`); continue; }
    const c = cand[0], uds = Math.min(c.r.effective, Math.ceil((horasFalta * linea.ritmo) / c.x.factor)), libera = linea.ritmo ? (uds * c.x.factor) / linea.ritmo : 0;
    partes.push(`${dia}: recortar «${esc(c.x.nombre)}» (menor prioridad que corre ese día); libera ${H1(libera)} h y deja de producir ${N(uds)} ${esc(c.x.unidadCom || 'unidades')}.`);
  }
  return `<div class="alert warn" style="cursor:default">No cabe: ${N(a.unmet)} ${esc(p.unidadCom || 'unidades')} sin cubrir.<br>${partes.join('<br>')}<br><span class="small">Lo que cabe ya está en el plan y el resto queda sin cubrir; si prefieres sacrificar otro producto, ajústalo con motivo.</span></div>`;
}

// ---------------- Capacidad y programación ----------------
function bandaCapacidad() {
  const b = (k, t) => `<button data-f2-cap="${k}" aria-pressed="${F2.capacidad === k}" class="${F2.capacidad === k ? 'on' : ''}">${t}</button>`;
  const f = factoresF2();
  const txt = F2.capacidad === 'esperada'
    ? `<span class="chip margen">~ Cabe, sin margen</span> Esperada = lo que se cumplió en 8 de cada 10 semanas de la historia de ejemplo (${Object.entries(f).map(([l, v]) => `${esc(cfg.lines[l]?.nombre || l)} ${fnum(Math.round(v * 1000) / 10)} %`).join(' · ')}). Las celdas muestran el efecto de esa capacidad.`
    : 'Nominal = lo que dicen los turnos. Pasa a «Esperada» para ver si cada semana cabe con lo que se cumple de verdad en la historia de ejemplo.';
  return `<div class="ia-banda"><span class="ia-marca">${IA_ICONO}IA</span><b>Capacidad:</b> <span class="f2-cap" role="group" aria-label="Capacidad">${b('nominal', 'Nominal')}${b('esperada', 'Esperada')}</span><span class="small ia-txt">${txt} ${ETIQUETA_F2}</span></div>`;
}
function capView(sm) {
  const w = S.week, a = w * 7, days = Array.from({ length: 7 }, (_, i) => addDays(wStart(), i));
  const strip = Array.from({ length: cfg.nWeeks }, (_, i) => { const x = resumenSem(i), g = x.red ? Math.max(1, sev(x.av ? x.over / x.av : 1)) : 0; const nom = x.estado === 'nocabe' ? 'No cabe' : x.estado === 'sinmargen' ? 'Cabe, sin margen' : x.estado === 'sincalcular' ? 'No se puede calcular' : 'Cabe', sim = x.estado === 'nocabe' ? '✗' : x.estado === 'sinmargen' ? '~' : x.estado === 'sincalcular' ? '?' : '✓'; return `<button data-week="${i}" class="${x.red ? 'rojo sev' + g : x.estado === 'sincalcular' ? 'sinritmo' : x.estado === 'sinmargen' ? 'margen' : 'verde'} ${i === w ? 'cur' : ''}" title="S${i + 1} · ${dshort(addDays(cfg.startDate, i * 7))} · ${nom}" aria-label="Semana ${i + 1}: ${nom.toLowerCase()}">${sim} ${i + 1}</button>`; }).join('');
  let body = '';
  for (const fam of families().filter((f) => !S.familia || f === S.familia)) {
    const ps = cfg.products.filter((p) => p.familia === fam), lid = ps[0].linea, line = cfg.lines[lid];
    body += `<tr class="fam"><td>${esc(fam.toUpperCase())}</td>${days.map((d, i) => {
      const t = a + i, n = cfg.turnosByDate?.[lid]?.[d] ?? line.turnos[i];
      return `<td><span class="turn">turnos <button data-turn="${lid}|${d}|-1" aria-label="Quitar un turno el ${DIAS_LARGO[wd(d)]} a ${esc(line.nombre)}">−</button><b>${n}</b><button data-turn="${lid}|${d}|1" aria-label="Agregar un turno el ${DIAS_LARGO[wd(d)]} a ${esc(line.nombre)}">+</button></span></td>`;
    }).join('')}<td>Semana</td></tr>`;
    for (const p of ps) {
      let tot = 0, endSaldo = 0, unmet = 0;
      const f = uf(p);
      const tds = days.map((d, i) => {
        const r = res.rows[p.id][a + i]; tot += r.effective; endSaldo = r.saldo; unmet += r.sinCubrir;
        const sel = S.sel && S.sel.prod === p.id && S.sel.date === d;
        const ld = res.lineDay[lid][a + i];
        const salChip = r.status === 'verde' ? '' : `<div class="saldo ${r.status}" title="${TXT_SALDO}">saldo ${NA(r.saldo * f)}</div>`;
        let inner;
        if (r.run) {
          inner = `<div class="cell run ${r.sinRitmo ? 'sinritmo' : ld.req > ld.avail + 1e-9 ? 'over sev' + sev(ld.avail ? ld.req / ld.avail - 1 : 1) : ''}" draggable="true" data-drag="${p.id}|${d}" role="button" tabindex="0" aria-label="${esc(p.nombre)}, ${DIAS_LARGO[wd(d)]} ${dshort(d)}: ${N(r.planned * f)} a producir${r.sinCubrir ? ', ' + N(r.sinCubrir * f) + ' sin cubrir' : ''}">
            <b title="${N(r.planned * f)}">${abr(r.planned * f)}</b><small>${r.sinRitmo ? 'sin ritmo' : H1(r.horas) + ' h'}</small>${r.sinCubrir ? `<div class="small" style="color:var(--bad)">cabe ${NA(r.effective * f)}</div>` : ''}${salChip}</div>`;
        } else if (ld.avail === 0) inner = `<div class="cell closed">cerrado${salChip}</div>`;
        else inner = `<div class="cell off">${salChip}</div>`;
        return `<td class="${sel ? 'sel' : ''}" data-cell="${p.id}|${d}">${inner}</td>`;
      }).join('');
      body += `<tr><td>&nbsp;&nbsp;${esc(p.formato)}${p.dias.length ? '' : ''}</td>${tds}<td><b title="${N(tot * f)}">${abr(tot * f)}</b><br><small class="muted" title="${TXT_SALDO}">saldo ${NA(endSaldo * f)}</small>${unmet ? `<br><span class="chip rojo" title="${N(unmet * f)}">✗ ${abr(unmet * f)} sin cubrir</span>` : ''}</td></tr>`;
    }
    body += `<tr><td class="muted" title="${TXT_CARGA({ req: 5.3, avail: 6.4 }).replace(/\(.*\)/, '(por ejemplo, 5,3 h de 6,4 h)')}">&nbsp;&nbsp;Carga del día ⓘ</td>${days.map((d, i) => `<td>${loadChip(res.lineDay[lid][a + i])}</td>`).join('')}<td></td></tr>`;
  }
  const al = alertasSemana(), gr = agruparAlertas(res, S.week, al);
  { const firma = S.week + ':' + gr.map((g) => g.indice).join(','); if (!gr.length) SIDE.firma = null; else if (SIDE.firma !== firma) { SIDE.firma = firma; SIDE.on = true; SIDE.tab = SIDE.tab || 'alertas'; } }
  const detail = S.sel ? cellDetail(S.sel) : '<p class="muted">Haz clic en una celda para ver cómo se calculó.</p>';
  const stripHtml = `<div class="strip">${cfg.nWeeks} semanas: ${strip} <span style="margin-left:8px"><span class="chip verde">✓ Cabe</span> <span class="chip rojo">✗ No cabe</span> <span class="chip sinritmo">? Sin calcular</span> <span class="muted">(más oscuro = más grave)</span></span></div>`;
  const semana = `<button data-week="${Math.max(0, w - 1)}">‹</button><b>Semana ${w + 1} · del ${dshort(wStart())}</b><button data-week="${Math.min(cfg.nWeeks - 1, w + 1)}">›</button>`;
  const seqSel = `<label>Secuencia <select data-seq>${Object.keys(S.sequences).map((k) => `<option ${k === S.seqName ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label>`;
  // En la presentación solo quedan a la vista el titular, la tabla y la barra de borrador; lo demás va bajo «Más ▾».
  const barra = MODO_PRESENTACION
    ? `<div class="bar bar-simple">${semana}<button class="primary" data-act="parada">Parada o festivo</button><span class="sp"></span>
      <details class="mas"><summary>Más ▾</summary><div class="mas-ancho"><button data-act="resumen">Resumen para la reunión</button>${seqSel}${selUnidad()}<button data-act="seq-change">Cambiar secuencia</button><button data-act="seq-save">Guardar como secuencia</button><button data-act="export-plan">Exportar</button><button data-act="load">Cargar archivo</button><span class="muted small">Corte: ${dshort(cfg.corte)}</span>${stripHtml}</div></details></div>`
    : `<div class="bar">
      ${semana}
      <span class="muted small">Corte: ${dshort(cfg.corte)}</span>
      ${seqSel}${selUnidad()}
      <button class="primary" data-act="parada">Parada o festivo</button>
      <span class="sp"></span><button class="primary" data-act="resumen">Resumen para la reunión</button>
      <details class="mas"><summary>Más ▾</summary><div><button data-act="seq-change">Cambiar secuencia</button><button data-act="seq-save">Guardar como secuencia</button><button data-act="export-plan">Exportar</button><button data-act="load">Cargar archivo</button></div></details></div>
    ${stripHtml}`;
  return `${barra}
    ${F2.on ? bandaCapacidad() : ''}
    <div class="layout layout-cap"><div class="card scroll"><table class="grid"><thead><tr><th>Familia / producto</th>${days.map((d, i) => `<th class="dh" draggable="true" data-dh="${d}">${DIAS[i]}<small>${dshort(d)}</small></th>`).join('')}<th>Semana</th></tr></thead><tbody>${body}</tbody></table>${notaUnidad()}</div>
    <button class="side-asa${gr.length ? ' con-alertas' : ''}" data-act="side" aria-expanded="${SIDE.on}">${SIDE.on ? 'Cerrar panel ›' : `‹ ${gr.length ? `Alertas (${gr.length}) · ` : ''}Detalle y alternativas`}</button>
    <div class="side${SIDE.on ? ' abierto' : ''}"><div class="side-top"><b>Panel de la semana</b><button data-act="side" aria-label="Cerrar">×</button></div>
      ${(() => { const tab = SIDE.tab || (gr.length ? 'alertas' : 'detalle'); const T = [['alertas', `Alertas${gr.length ? ' (' + gr.length + ')' : ''}`], ['detalle', 'Detalle'], ['alt', 'Alternativas'], ['borrador', `Borrador${S.ops.length ? ' (' + S.ops.length + ')' : ''}`]];
        const alertasHtml = `<div class="card"><h3>Alertas (${gr.length} ${gr.length === 1 ? 'causa' : 'causas'})</h3>${gr.length ? gr.map((g) => `<div class="alert ${g.tipo === 'sinritmo' ? 'warn' : ''}" data-alert="${g.indice}" tabindex="0"><b>▲ ${esc(g.titulo)}</b>${g.tipo === 'carga' ? `<br>${g.productos.length ? esc(g.productos.join(', ')) + ' · ' : ''}${N(g.unidades)} sin cubrir · ${H1(g.horas)} h sobre la capacidad<br><span class="small muted">${esc(rangoDias(g))}</span> <button data-alt-ir="${esc(g.familia)}">Ver alternativas</button>` : ''}</div>`).join('') : '<span class="ok">✓ Todo cabe esta semana.</span>'}</div>`;
        const cuerpo = tab === 'alertas' ? alertasHtml : tab === 'detalle' ? `<div class="card" id="detalle-celda"><h3>Detalle de la celda</h3>${detail}</div>` : tab === 'alt' ? altCard() : changesCard();
        return `<div class="side-tabs" role="tablist">${T.map(([k, n]) => `<button role="tab" aria-selected="${tab === k}" data-side-tab="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>${cuerpo}`; })()}
    </div></div></div>`;
}
const alertasSemana = () => alerts(res, S.week).concat(alertasConfirmacion(cfg, res, S.week, S.confirmaciones)).sort((x, y) => x.date.localeCompare(y.date));
const verActual = () => (S.estado === 3 ? S.oficiales.filter((o) => o.weekStart === cfg.startDate).slice(-1)[0]?.n : null) ?? siguienteNumero(S.oficiales, cfg.startDate);

// ---------------- Confirmación de plantas ----------------
const ESTADO_CONF = { pendiente: ['sinritmo', 'Pendiente'], confirmada: ['verde', 'Confirmada'], parcial: ['amarillo', 'Parcial'], 'por reconfirmar': ['rojo', 'Por reconfirmar'] };
function plantasView() {
  const w = S.week, ws = addDays(S.cfg.startDate, w * 7), cerrado = planCerrado(S.estado);
  const head = `<div class="bar"><button data-week="${Math.max(0, w - 1)}">‹</button><b>Semana ${w + 1} · del ${dshort(ws)}</b><button data-week="${Math.min(S.cfg.nWeeks - 1, w + 1)}">›</button>
    <span class="muted small">Plan v${verActual()} · ${ESTADOS[S.estado]}</span><span class="sp"></span>
    <label>Confirma <input data-confirmante value="${esc(S.confirmante)}" placeholder="Nombre o cargo" style="width:190px" ${USO.usuario?.rol === 'planta' ? 'disabled' : ''}></label>
    <button data-act="export-plantas" ${cerrado ? '' : 'disabled title="El plan debe estar Ajustado u Oficial"'}>Exportar por planta</button></div>`;
  if (!cerrado) return head + `<div class="empty-state"><b>La confirmación se abre cuando el plan esté cerrado.</b><br>Hoy está en «${ESTADOS[S.estado]}». Pasa el plan a «Ajustado» u «Oficial» en Plan de producción. Tampoco se puede exportar por planta antes de eso.</div>`;
  const resC = compute(S.cfg), plantas = listaPlantas(S.cfg, resC, w, S.confirmaciones).filter((x) => USO.usuario?.rol !== 'planta' || x.planta === USO.usuario.planta);
  const n = (x) => N(x);
  return head + `<div class="sec"><p class="muted small">Lo planeado es lo que cabe de la semana. Cada confirmación guarda quién, cuándo y por qué. Una confirmación menor aparece como alerta en Capacidad y programación para una segunda ronda; si el plan cambia después, queda «por reconfirmar».</p>
    ${plantas.map(({ planta, items }) => `<h2>${esc(planta)} <button data-confplanta="${esc(planta)}" class="small">Confirmar todo al 100 %</button></h2>
      <div class="card scroll"><table><thead><tr><th>Producto</th><th>Planeado</th><th>Confirmado</th><th>Diferencia</th><th>Estado</th><th>Confirmó</th><th></th></tr></thead><tbody>
      ${items.map((it) => { const [cls, lab] = ESTADO_CONF[it.estado]; return `<tr><td>${esc(it.nombre)} <span class="muted small">${esc(it.unidad)}</span></td><td>${n(it.planeado)}</td><td>${it.confirmado == null ? '—' : n(it.confirmado)}</td>
        <td>${it.diff == null ? '—' : (it.diff > 0 ? '+' : '') + n(it.diff)}</td><td><span class="chip ${cls}">${lab}</span>${it.estado === 'por reconfirmar' ? `<div class="small muted">Se confirmó sobre ${n(it.planConfirmado)}</div>` : ''}</td>
        <td style="white-space:normal;text-align:left" class="small">${it.por ? esc(it.por) + '<br><span class="muted">' + esc(it.cuando) + '</span>' : ''}${it.motivo ? '<br>«' + esc(it.motivo) + '»' : ''}</td>
        <td><button data-conf100="${it.prod}">Confirmar 100 %</button> <button data-confotra="${it.prod}">Otra cantidad</button></td></tr>`; }).join('')}</tbody></table></div>`).join('') || '<p class="muted">Esta semana no hay producción planeada.</p>'}</div>`;
}
function registrarConf(prod, cant, motivo) {
  const resC = compute(S.cfg), w = S.week, ws = addDays(S.cfg.startDate, w * 7);
  const plan = planeadoSemana(resC, w, prod);
  { const pl = plantaDe(S.cfg.lines[S.cfg.products.find((x) => x.id === prod).linea]); if (USO.usuario?.rol === 'planta' && pl !== USO.usuario.planta) throw new Error(`Solo puedes confirmar los productos de ${USO.usuario.planta}.`); }
  S.confirmaciones = confirmar(S.confirmaciones, { weekStart: ws, prod, plan, cant: cant ?? plan, motivo, por: S.confirmante, cuando: now() });
  const p = S.cfg.products.find((x) => x.id === prod);
  S.history.unshift({ when: now(), who: S.confirmante, what: `${plantaDe(S.cfg.lines[p.linea])} confirmó ${N(cant ?? plan)} de ${N(plan)} de ${p.nombre} (semana del ${dshort(ws)}); confirma: ${S.confirmante}`, causa: motivo || 'Confirmación de planta' });
}
function exportPlantas() {
  if (!planCerrado(S.estado)) return toast('El plan debe estar Ajustado u Oficial para exportar por planta.');
  const wb = XLSX.utils.book_new();
  for (const { planta, filas } of filasPorPlanta(S.cfg, compute(S.cfg), S.week, S.confirmaciones)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), planta.slice(0, 31));
  XLSX.writeFile(wb, 'programacion_por_planta.xlsx');
}

// ---------------- Versiones oficiales ----------------

// ---- Estados del plan amarrados a una acción (A2) ----
// Enviar: guarda una copia del plan que sale, con fecha y autor, y ofrece el archivo para Distribución.
function copiaEnviada(nota) {
  const c = clone(S.cfg);
  return { when: now(), autor: autor(), nota, cfg: c, plan: planMatriz(c), rojas: semanasRojas(compute(c)), fuente: S.source };
}
// Aviso (no bloquea) de las semanas en rojo y las unidades que no caben; lo usan el envío a Distribución y el paso a Oficial.
function avisoRojas(verbo) {
  const rojas = semanasRojas(resNom); if (!rojas.length) return '';
  const det = rojas.map((w) => {
    const q = sinCubrirPorProducto(resNom, w);
    return `S${w + 1}${q.length ? ` (sin cubrir: ${q.map((x) => `${esc(x.nombre)} ${N(x.qty)} ${esc(x.unidad)}`).join(', ')})` : ''}`;
  });
  return `<p class="small"><b>Ojo:</b> el plan que ${verbo} tiene semanas en rojo: ${det.join('; ')}.</p>`;
}
// Pieza D (Fase 2): pista de la historia de ejemplo sobre lo que Distribución suele ajustar. No bloquea el envío.
function avisoAjustesDistribucion() {
  const casos = avisosAjuste(HIST().ajustes, (pid, dia) => !!resNom.rows[pid]?.[dia]?.run);
  if (!casos.length) return '';
  return `<div class="f2-card"><b>Lo que suele ajustar Distribución</b> ${ETIQUETA_F2}<ul>${casos.map((c) => `<li>${esc(prod(c.prod)?.nombre || c.prod)}, ${DIAS_LARGO[c.dia].toLowerCase()}: Distribución lo ${c.sentido === 'baja' ? 'bajó' : 'subió'} en ${c.veces} de las últimas ${c.de} semanas</li>`).join('')}</ul><div class="small muted">Es una pista de la historia de ejemplo; no bloquea el envío.</div></div>`;
}
function modalEnviar() {
  modalForm('Enviar el plan a Distribución', `<p class="small">Se guarda una copia de lo que sale hoy (${dshort(S.cfg.startDate)}, ${cfg.nWeeks} semanas). Cuando Distribución lo devuelva, la app te muestra qué cambió frente a esta copia.</p>
    ${avisoRojas('envías')}
    ${F2.on ? avisoAjustesDistribucion() : ''}
    <label>Nota para Distribución (opcional)</label><input id="f-nota" placeholder="Ej. La semana 7 no cabe; propongo extender horas">
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="f-exp" checked style="width:auto"> Descargar el archivo para Distribución ahora</label>`, () => {
    const nota = $('#f-nota').value.trim(), exportar = $('#f-exp').checked;
    S.enviado = copiaEnviada(nota); S.estado = 1;
    S.history.unshift({ when: now(), who: autor(), what: `Plan enviado a Distribución${nota ? ': ' + nota : ''}`, causa: 'Estado del plan' });
    if (exportar) exportPlan();
    toast('Plan enviado a Distribución. Quedó una copia para comparar.');
  }, 'Marcar como enviado');
}
// Lista de cambios del plan (por producto y día) entre lo enviado y lo que hay ahora.
function cambiosFrenteAEnviado(cfgNueva) {
  const e = S.enviado; if (!e) return null;
  return compararVersiones({ cfg: e.cfg, plan: e.plan, rojas: e.rojas }, { cfg: cfgNueva });
}
function htmlCambiosPlan(cmp) {
  if (!cmp) return '<p class="muted small">No hay una copia de lo que enviaste (el plan se marcó como enviado antes de que la app la guardara).</p>';
  const fila = (x) => `<li>${esc(x.nombre)}, ${esc(x.dia)} ${dshort(x.date)}: ${N(x.a)} → <b>${N(x.b)}</b> (${x.diff > 0 ? '+' : ''}${N(x.diff)})</li>`;
  return `<h3>Cambios frente a lo que enviaste · plan (${cmp.plan.length})</h3><ul>${cmp.plan.slice(0, 30).map(fila).join('') || '<li class="muted">El plan no cambió.</li>'}</ul>${cmp.plan.length > 30 ? `<div class="muted small">… y ${cmp.plan.length - 30} más</div>` : ''}
    <h3>Necesidad que cambió (${cmp.need.length})</h3><ul>${cmp.need.slice(0, 30).map(fila).join('') || '<li class="muted">La necesidad no cambió.</li>'}</ul>${cmp.need.length > 30 ? `<div class="muted small">… y ${cmp.need.length - 30} más</div>` : ''}
    <p class="small">Semanas en rojo: antes <b>${cmp.rojasA.map((w) => 'S' + (w + 1)).join(', ') || 'ninguna'}</b> · ahora <b>${cmp.rojasB.map((w) => 'S' + (w + 1)).join(', ') || 'ninguna'}</b>.</p>`;
}
function modalAjustes() {
  const cmp = cambiosFrenteAEnviado(S.cfg), hay = cmp && (cmp.plan.length || cmp.need.length);
  modalForm('Ajustes de Distribución', `<p class="small">Enviado por ${esc(S.enviado?.autor || '—')} · ${esc(S.enviado?.when || '')}. Para pasar a «Ajustado» hay que haber cargado lo que devolvió Distribución, o declarar que no cambió nada.</p>
    ${htmlCambiosPlan(cmp)}
    <label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="f-ok" style="width:auto;margin-top:3px"> ${hay ? 'Revisé estos cambios: así quedó el plan ajustado' : 'Distribución no cambió nada'}</label>
    ${hay ? '' : '<p class="small muted">Si Distribución sí cambió algo, cierra esto y usa «Cargar archivo».</p>'}`, () => {
    if (!$('#f-ok').checked) return 'Marca la casilla para confirmar.';
    S.estado = 2;
    S.history.unshift({ when: now(), who: autor(), what: hay ? `Plan ajustado con lo de Distribución: ${cmp.plan.length} cambios en el plan, ${cmp.need.length} en la necesidad` : 'Plan ajustado: Distribución no cambió nada', causa: 'Estado del plan' });
  }, 'Pasar a «Ajustado»');
}
function modalAtras() {
  const dest = S.estado - 1;
  modalForm(`Devolver a «${ESTADOS[dest]}»`, `<p class="small">Hoy está en «${ESTADOS[S.estado]}». ${S.estado === 2 ? 'Úsalo si Distribución corrigió otra vez: vuelve a «Enviado» y se conserva la copia de lo enviado.' : 'Úsalo si el envío fue un error o hay que rehacer el plan.'} La causa queda en el historial.</p>
    <label>Causa (obligatoria)</label><input id="f-causa" placeholder="Ej. Distribución corrigió la semana 7">`, () => {
    const causa = $('#f-causa').value.trim(); if (!causa) return 'Escribe la causa.';
    S.estado = dest;
    S.history.unshift({ when: now(), who: autor(), what: `Plan devuelto a «${ESTADOS[dest]}»: ${causa}`, causa: 'Estado del plan' });
    toast(`El plan volvió a «${ESTADOS[dest]}».`);
  }, 'Devolver');
}
function modalOficial() {
  const n = siguienteNumero(S.oficiales, S.cfg.startDate);
  modalForm(`Pasar el plan a Oficial (v${n})`, `<p class="small">Se guarda una copia numerada e inmutable del plan de la semana del <b>${dshort(S.cfg.startDate)}</b>. Después solo se puede leer: para cambiarlo se crea una nueva versión (v${n + 1}) y la oficial queda para comparar.</p>
    ${avisoRojas('vas a dejar como oficial')}
    <label>Nota (opcional)</label><input id="f-nota" placeholder="Ej. Acordado en la reunión del jueves">`, () => {
    const o = crearOficial({ cfg: S.cfg, oficiales: S.oficiales, nota: $('#f-nota').value.trim(), cuando: now(), fuente: S.source });
    S.oficiales.push(o); S.estado = 3;
    S.history.unshift({ when: now(), who: autor(), what: `Plan oficial v${o.n} de la semana del ${dshort(o.weekStart)}${o.nota ? ': ' + o.nota : ''}`, causa: 'Versión oficial' });
    toast(`Plan oficial v${o.n} guardado`);
  }, 'Marcar como oficial');
}
function modalVersiones() {
  const lista = [...S.oficiales].reverse();
  const opts = (sel) => [...lista.map((o) => `<option value="${o.id}">${etiqueta(o)} · ${esc(o.when)}</option>`), '<option value="trabajo">Plan en trabajo (vigente)</option>'].map((x, i, a) => (i === sel ? x.replace('<option', '<option selected') : x)).join('');
  openModal(`<h2>Versiones oficiales</h2>${lista.length ? `<table><thead><tr><th>Versión</th><th>Cuándo</th><th>Nota</th><th>Semanas en rojo</th><th>${MODO_PRESENTACION ? '' : 'SAP'}</th></tr></thead><tbody>${lista.map((o) => `<tr><td><b>${etiqueta(o)}</b></td><td>${esc(o.when)}</td><td style="white-space:normal;text-align:left">${esc(o.nota)}</td><td>${o.rojas.length ? o.rojas.map((w) => 'S' + (w + 1)).join(', ') : 'ninguna'}</td><td>${MODO_PRESENTACION ? '' : `<button data-sap="${o.id}">Salida a SAP</button> `}<button data-exp-of="${o.id}">Descargar plan</button></td></tr>`).join('')}</tbody></table>
    <h3 style="margin-top:14px">Comparar</h3><div style="display:flex;gap:8px;align-items:center"><select id="v-a">${opts(1)}</select><span>contra</span><select id="v-b">${opts(lista.length)}</select><button id="v-go">Comparar</button></div><div id="v-out"></div>` : '<p class="muted">Todavía no hay versiones oficiales. Se crea una al pasar el plan a «Oficial».</p>'}`, null, undefined, true);
  document.querySelectorAll('[data-sap]').forEach((b) => (b.onclick = () => modalSap(b.dataset.sap)));
  document.querySelectorAll('[data-exp-of]').forEach((b) => (b.onclick = () => {
    const i = S.oficiales.findIndex((o) => o.id === b.dataset.expOf), o = S.oficiales[i], ant = S.oficiales.slice(0, i).filter((x) => x.weekStart === o.weekStart).pop();
    descargarHojas(hojasPlan(o.cfg, compute(o.cfg), ant ? { cfg: ant.cfg, plan: ant.plan, rojas: ant.rojas } : null), `plan_oficial_v${o.n}.xlsx`);
  }));
  const go = $('#v-go'); if (!go) return;
  const pick = (id) => (id === 'trabajo' ? { cfg: S.cfg } : S.oficiales.find((o) => o.id === id));
  go.onclick = () => {
    const A = pick($('#v-a').value), B = pick($('#v-b').value), c = compararVersiones(A, B), fila = (x) => `<tr><td>${esc(x.nombre)}</td><td style="text-align:left">${x.dia} ${dshort(x.date)}</td><td>${N(x.a)}</td><td>${N(x.b)}</td><td>${x.diff > 0 ? '+' : ''}${N(x.diff)}</td></tr>`;
    const tabla = (t, rows) => rows.length ? `<h3>${t} (${rows.length})</h3><div class="scroll" style="max-height:220px"><table><thead><tr><th>Producto</th><th>Día</th><th>Antes</th><th>Después</th><th>Diferencia</th></tr></thead><tbody>${rows.slice(0, 80).map(fila).join('')}</tbody></table></div>${rows.length > 80 ? `<div class="muted small">…y ${rows.length - 80} más</div>` : ''}` : `<h3>${t}</h3><p class="muted small">Sin diferencias.</p>`;
    const sem = (r) => (r.length ? r.map((w) => 'S' + (w + 1)).join(', ') : 'ninguna');
    $('#v-out').innerHTML = `<p class="small" style="margin-top:10px">Semanas en rojo: antes <b>${sem(c.rojasA)}</b> · después <b>${sem(c.rojasB)}</b>.${c.mismoHorizonte ? '' : ` Los horizontes no coinciden: solo se comparan las fechas del ${dshort(c.desde)} al ${dshort(c.hasta)}.`}</p>${tabla('Lo que cabe y cambió', c.plan)}${tabla('Necesidad que cambió', c.need)}`;
  };
}

// Salida a SAP (RF-13): archivos por planta de una versión oficial. Formato provisional, hasta que Ramo defina el suyo.
async function modalSap(id) {
  if (sinPermiso('plan')) return;
  const i = S.oficiales.findIndex((o) => o.id === id), o = S.oficiales[i], previa = i > 0 ? S.oficiales[i - 1] : null;
  if (!o) return;
  const sal = await generarSalida(o, previa, addDays), todos = [...sal.archivos, sal.manifiesto];
  const huellas = sal.archivos.map((a) => `${a.planta}=${a.sha256.slice(0, 12)}`).join(', ');
  const que = `Salida a SAP de ${etiqueta(o)}${previa ? ` frente a v${previa.n}` : ''}: ${sal.resumen.crear} por crear, ${sal.resumen.borrar} por borrar. Huellas: ${huellas}`;
  if (S.history[0]?.what !== que) { S.history.unshift({ when: now(), who: autor(), what: que, causa: 'Salida a SAP' }); save(); }
  openModal(`<h2>Salida a SAP · ${etiqueta(o)}</h2>
    <p class="small">${supuesto('D9', 'Provisional')} <b>Formato provisional.</b> Lo definió esta demo mientras Ramo no entregue el suyo; los códigos son internos. ${previa ? `Incluye el borrado de las órdenes de la v${previa.n} que cambian.` : 'Es la primera versión: solo hay órdenes por crear.'}</p>
    <table><thead><tr><th>Archivo</th><th>Por crear</th><th>Por borrar</th><th>Huella SHA-256</th><th></th></tr></thead><tbody>${todos.map((a, k) => `<tr><td style="text-align:left">${esc(a.nombre)}</td><td>${a.crear ?? '—'}</td><td>${a.borrar ?? '—'}</td><td class="small" title="${a.sha256}">${a.sha256.slice(0, 16)}…</td><td><button data-sapf="${k}">Descargar</button></td></tr>`).join('')}</tbody></table>
    <p class="small muted">Queda registrado en el historial con las huellas. Para comprobar un archivo: su SHA-256 debe coincidir con el del manifiesto.</p>
    <button id="sap-todos">Descargar todos</button>`, null);
  const bajar = (a) => { const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([a.contenido], { type: a.nombre.endsWith('.json') ? 'application/json' : 'text/csv;charset=utf-8' })); l.download = a.nombre; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 5000); };
  document.querySelectorAll('[data-sapf]').forEach((b) => (b.onclick = () => bajar(todos[+b.dataset.sapf])));
  $('#sap-todos').onclick = () => todos.forEach((a, k) => setTimeout(() => bajar(a), k * 250));
}

// ---------------- Alternativas ----------------
const altKey = (fam) => [S.week, fam, JSON.stringify(S.ops), S.history.length, cfg.startDate].join('|');
function altCard() {
  const fams = familiasConRojo(res, S.week);
  if (!fams.length) return '<div class="card"><h3>Alternativas del motor</h3><span class="ok">No hay rojos esta semana: no hace falta buscar alternativas.</span></div>';
  const fam = fams.includes(S.altFam) ? S.altFam : fams[0];
  const hit = S.alt && S.alt.key === altKey(fam) ? S.alt.data : null;
  const ef = (x) => `${x.redDays} día${x.redDays === 1 ? '' : 's'} en rojo, ${H1(x.over)} h sobre la capacidad${x.unmet ? `, ${N(x.unmet)} sin cubrir` : ''}`;
  let body;
  if (!hit) body = '<p class="muted small">Calcula cambios que mejoren esta semana, con su efecto medido antes de que decidas.</p>';
  else if (!hit.lista.length) body = `<p class="small">No encontré un cambio simple que mejore ${esc(fam)} sin empeorar otras semanas (se probaron ${hit.evaluadas}). Puedes combinar dos cambios, por ejemplo turno y horas extra, o revisar la secuencia a mano.</p>`;
  else body = `<p class="small muted alt-antes">Ordenadas por costo, de menor a mayor. Hoy: ${ef(hit.base.w)}.</p>` + [...hit.lista.keys()].sort((x, y) => hit.lista[x].costo.total - hit.lista[y].costo.total || x - y).map((i, pos) => {
    const a = hit.lista[i];
    const sinC = a.quedan?.length ? `<span class="alt-mal">Queda sin cubrir: ${a.quedan.map((x) => `${esc(x.nombre)} ${N(x.qty)} ${esc(x.unidad)}`).join(', ')}${a.trasladaA?.length ? ` · traslada el faltante a ${a.trasladaA.map(esc).join(', ')}` : ''}</span>` : '<span class="alt-bien">✓ No queda nada sin cubrir</span>';
    return `<div class="alt2 ${a.resuelve ? 'ok' : 'parcial'}">
      <div class="alt2-top"><span class="alt2-letra">${'ABCDEFGH'[pos] || pos + 1}</span><div class="alt2-tit"><b>${esc(a.titulo)}</b><span class="small muted">${esc(a.detalle)}</span></div><span class="chip ${a.resuelve ? 'verde' : 'amarillo'}">${a.resuelve ? 'Lo resuelve' : 'Mejora'}</span></div>
      <div class="alt2-res small">Después: ${ef(a.despues)}<br>${sinC}</div>
      <div class="alt2-meta small"><span class="chip sinritmo">${ALT_TIPOS[a.tipo]}</span>${a.requiereAprobacion ? '<span class="chip rojo">requiere aprobación</span>' : ''}<span class="muted" title="${N(a.costo.total)} puntos de costo, no pesos: sirven para comparar alternativas entre sí" tabindex="0">Costo ${N(a.costo.total)} puntos (peso ${pesosAprendidosEnUso() ? 'aprendido' : 'supuesto'})</span></div>
      ${(a.criterios || []).length ? `<div class="alt2-crit small muted">${a.criterios.map((c) => esc(c.nombre)).join(' · ')}</div>` : ''}
      ${rangoHabitual(hit.lista, i)}
      <details class="small"><summary>Cómo se calculó el costo</summary>Son puntos de costo, no pesos: sirven para comparar las alternativas entre sí. ${H1(a.costo.extra)} h extra, ${H1(a.costo.sinCubrir)} h sobre la capacidad, ${a.costo.adelantado} días de inventario adelantado (producir antes de que haga falta), ${a.costo.secuencia} cambio${a.costo.secuencia === 1 ? '' : 's'} de secuencia · ${a.ops.length} cambio${a.ops.length === 1 ? '' : 's'}. ${pesosAprendidosEnUso() ? 'Son los pesos aprendidos de las decisiones de ejemplo; se cambian en Configuración.' : 'Los pesos son supuestos y se editan en Configuración.'}</details>
      <div class="alt2-acts"><button data-alt-view="${i}">Ver efecto</button><button class="primary" data-alt-try="${i}">Cargar como borrador</button></div></div>`; }).join('');
  return `<div class="card"><h3>Alternativas del motor</h3><p class="small muted">Cálculo exacto del motor, no una predicción. El costo está en puntos, no en pesos.</p>
    <div style="display:flex;gap:6px;margin-bottom:6px"><select data-alt-fam style="flex:1">${fams.map((f) => `<option ${f === fam ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select><button data-act="alt-find">${hit ? 'Recalcular' : 'Buscar alternativas'}</button></div>${body}</div>`;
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
      <span class="k">Horas pedidas</span><b>${r.sinRitmo ? 'sin ritmo' : H1(r.horas) + ' h'}</b><span class="k">Horas de la línea ese día</span><b>${H1(ld.req)} / ${H1(ld.avail)} h</b><span class="k" title="${TXT_CARGA(ld)}">Carga del día ⓘ</span><b title="${TXT_CARGA(ld)}">${ld.avail ? Math.round(ld.load * 100) + ' %' : 'cerrado'}</b>
      <span class="k tot">Cabe</span><b class="tot">${N(r.effective)}</b></div>
    <div style="margin-top:8px"><div class="small muted">Mover a otro día</div><div style="display:flex;gap:6px"><select data-mv-to>${dayOpts}</select><button data-act="mv">Mover</button></div>
    <div class="small muted" style="margin-top:6px">Cambiar la cantidad del día</div><div style="display:flex;gap:6px"><input type="number" data-qty value="${r.planned}" style="width:100px"><input data-qty-motivo placeholder="Motivo" style="flex:1"><button data-act="qty">Cambiar</button></div></div>`;
}
function changesCard() {
  return `<div class="card"><h3>Cambios en borrador</h3>${S.ops.length ? '<ol style="margin:0;padding-left:18px">' + S.ops.map((o) => `<li>${esc(descr(o))}</li>`).join('') + '</ol>' : '<span class="muted small">Ninguno.</span>'}</div>`;
}

// ---------------- Datos de entrada ----------------
function datosView() {
  const w = S.week, a = w * 7, days = Array.from({ length: 7 }, (_, i) => addDays(wStart(), i));
  const fl = S.flujo;
  let rows = '', last = '';
  for (const p of cfg.products) {
    if (p.familia !== last) { last = p.familia; rows += `<tr class="fam"><td colspan="9">${esc(p.familia)}</td></tr>`; }
    const tot = days.reduce((s, _, i) => s + res.rows[p.id][a + i].need, 0);
    rows += `<tr><td>${esc(p.nombre)} <span class="muted small">${esc(p.unidadCom || '')}</span></td>${days.map((d, i) => `<td><input type="text" inputmode="decimal" data-need="${p.id}|${d}"${ed(`need|${p.id}|${d}|${fl}`)} value="${fnum(res.rows[p.id][a + i].flows[fl])}">${cfg.motivos?.[`need|${p.id}|${d}|${fl}`] ? `<div class="muted small mot-dato">Motivo: ${esc(cfg.motivos[`need|${p.id}|${d}|${fl}`])}</div>` : ''}${p.linea === 'choco' && i === 0 && !cfg.editados?.[`need|${p.id}|${d}|${fl}`] ? `<div class="mot-dato">${supuesto('D16')}</div>` : ''}</td>`).join('')}<td><b>${N(tot)}</b></td></tr>`;
  }
  const ords = cfg.products.flatMap((p) => (cfg.orders[p.id] || []).map((o) => ({ p, o }))).sort((x, y) => x.o.date.localeCompare(y.o.date));
  const last0 = addDays(cfg.startDate, cfg.nWeeks * 7 - 1);
  return `<div class="bar"><button data-week="${Math.max(0, w - 1)}">‹</button><b>Semana ${w + 1} · del ${dshort(wStart())}</b><button data-week="${Math.min(cfg.nWeeks - 1, w + 1)}">›</button>
      <span class="muted small">Los cambios quedan en el borrador y se aplican con causa, como cualquier otro.</span><span class="sp"></span>
      <label>Fecha de corte <input type="date" data-corte${ed('corte')} value="${cfg.corte}"></label><button data-act="load">Cargar archivo</button></div>
    <p class="aviso-ejemplo small"><b>Datos de ejemplo.</b> Productos, cantidades, ritmos y turnos son de ejemplo, no datos de Ramo.</p>
    <div class="sec"><h2 style="margin-top:4px">Necesidad por día</h2>
    <div class="bar" style="padding:0 0 6px"><label>Flujo <select data-flujo>${Object.entries(FLUJO_NOMBRE).map(([k, n]) => `<option value="${k}" ${k === fl ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <span class="muted small">La necesidad llega por flujo; el plan trabaja con el total. Se edita un flujo a la vez; el total semanal suma los cuatro. Hard Discount y exportación son bajo pedido.</span></div>
    <div class="card scroll"><table><thead><tr><th>Producto</th>${days.map((d, i) => `<th style="text-align:center">${DIAS[i]}<br><small class="muted">${dshort(d)}</small></th>`).join('')}<th>Total semana</th></tr></thead><tbody>${rows}</tbody></table></div>
    <h2>Inventario disponible en planta</h2>
    <p class="muted small">Producto terminado en planta al corte del ${dshort(cfg.corte)}. No incluye el inventario del CEDI. Un valor negativo es lo que quedó sin cubrir y viene de la semana anterior.</p>
    <div class="card scroll"><table><thead><tr><th>Producto</th><th>Inventario</th></tr></thead><tbody>${cfg.products.map((p) => `<tr><td>${esc(p.nombre)}</td><td><input type="text" inputmode="decimal" data-inv="${p.id}"${ed(`inv|${p.id}`)} value="${fnum(cfg.inventory[p.id] || 0)}"></td></tr>`).join('')}</tbody></table></div>
    <h2>Órdenes en curso</h2>
    <p class="muted small">Producción lanzada que todavía no entra (lo que quedó sin cubrir al corte va aquí, una sola vez). Solo se aceptan fechas del ${dshort(cfg.startDate)} al ${dshort(last0)}.</p>
    <div class="card scroll"><table><thead><tr><th>Producto</th><th>Fecha</th><th>Cantidad</th><th></th></tr></thead><tbody>
    ${ords.map(({ p, o }) => `<tr><td>${esc(p.nombre)}</td><td style="text-align:left">${cap(DIAS_LARGO[wd(o.date)])} ${dshort(o.date)}</td><td><input type="text" inputmode="decimal" data-ord="${p.id}|${o.date}|${o.qty}"${ed(`ord|${p.id}`)} value="${fnum(o.qty)}"></td><td><button data-orddel="${p.id}|${o.date}|${o.qty}">Quitar</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No hay órdenes en curso.</td></tr>'}
    <tr><td><select id="o-prod">${cfg.products.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select></td><td><input type="date" id="o-date" min="${cfg.startDate}" max="${last0}" value="${wStart()}"></td><td><input type="number" min="0" step="any" id="o-qty" placeholder="cantidad"></td><td><button data-act="ord-add">Agregar</button></td></tr></tbody></table></div></div>
    <div class="layout" style="grid-template-columns:1fr;padding-top:0"><div class="side">${changesCard()}</div></div>`;
}

// ---------------- Configuración ----------------
function pregView() {
  const resp = PREGUNTAS.filter(([c]) => PREG[c]?.texto).length;
  return `<div class="sec pagina-preg"><h2>Lo que necesitamos confirmar con Ramo</h2>
  <p class="muted small">Anota aquí cada respuesta durante la reunión, con el nombre de quien la dio. Se guarda en este navegador y no se borra al reiniciar la demo. Respondidas: <b>${resp} de ${PREGUNTAS.length}</b>.</p>
  <div class="bar" style="padding:0 0 8px"><button class="primary" data-act="preg-xlsx">Exportar a Excel</button><button data-act="preg-copiar">Copiar como texto</button></div>
  <div class="scroll"><table class="preg"><thead><tr><th>Pregunta</th><th>Qué cambia según la respuesta</th><th>Respuesta y quién respondió</th></tr></thead><tbody>${PREGUNTAS.map(([c, q, k]) => `<tr><td style="white-space:normal;text-align:left"><b>${c}</b> · ${esc(q)}</td><td style="white-space:normal;text-align:left">${esc(k)}</td><td style="white-space:normal;text-align:left"><textarea data-preg="${c}|texto" rows="2" aria-label="Respuesta a ${c}" placeholder="Respuesta">${esc(PREG[c]?.texto || '')}</textarea><input data-preg="${c}|quien" aria-label="Quién respondió ${c}" placeholder="Quién respondió" value="${esc(PREG[c]?.quien || '')}"></td></tr>`).join('')}</tbody></table></div></div>`;
}
function confView() {
  const c = S.cfg;
  return `<div class="sec">
  <h2>Productos y líneas</h2>
  <table><thead><tr><th>Producto</th><th>Familia</th><th>Plantilla (secuencia)</th><th>Línea</th><th title="Factor a unidad productiva">Factor</th><th>Prioridad</th></tr></thead><tbody>
  ${c.products.map((p) => `<tr><td>${esc(p.nombre)}</td><td>${esc(p.familia)}</td><td>${p.plantilla}${MODO_PRESENTACION ? '' : ' <span class="muted small">(por confirmar)</span>'}</td><td>${esc(c.lines[p.linea].nombre)}</td>
    <td><input type="number" step="any" value="${p.factor}" data-cfg="factor|${p.id}"></td><td><input type="number" value="${p.prioridad}" data-cfg="prioridad|${p.id}"></td></tr>`).join('')}</tbody></table>
  <table style="margin-top:10px"><thead><tr><th>Línea</th><th>Ritmo (por hora)</th><th>Unidad</th><th>Horas por turno</th><th>Cuadrilla</th><th>Planta</th><th>Turnos L M X J V S D</th></tr></thead><tbody>
  ${Object.entries(c.lines).map(([id, l]) => `<tr><td>${esc(l.nombre)}</td><td><input type="number" step="any" value="${l.ritmo ?? ''}" placeholder="sin ritmo" data-cfg="ritmo|${id}"></td><td>${l.unidad}</td><td>${l.horasTurno}</td><td><input value="${esc(l.cuadrilla)}" data-cfg="cuadrilla|${id}" style="width:150px" title="Si dos líneas llevan el mismo nombre, comparten cuadrilla: la app avisa cuando las dos trabajan a la vez"></td><td><input value="${esc(l.planta || l.nombre)}" data-cfg="planta|${id}" style="width:150px"></td><td>${l.turnos.join(' · ')}</td></tr>`).join('')}</tbody></table>
  <p class="muted small">Cifras de ejemplo salvo lo que Ramo mencionó (29.000 u/h en Chocoramo; el lunes trabaja un solo turno, de 6:00 a 14:00). Borrar un ritmo deja la carga en «sin ritmo».</p>
  <h2>Secuencias</h2>
  <table><thead><tr><th>Nombre</th>${DIAS.map((d) => `<th>${d}</th>`).join('')}</tr></thead><tbody>
  ${Object.entries(S.sequences).map(([n, pat]) => c.products.map((p, i) => `<tr><td>${i ? '' : '<b>' + esc(n) + '</b> · '}${esc(p.nombre)}</td>${DIAS.map((_, d) => `<td>${(pat[p.id] || []).includes(d) ? '●' : ''}</td>`).join('')}</tr>`).join('')).join('')}</tbody></table>
  <h2>Turnos y calendario</h2>
  <table><thead><tr><th>Fecha</th><th>Línea</th><th>Tipo</th><th>Horas</th><th>Nota</th></tr></thead><tbody>
  ${c.calendar.length ? c.calendar.map((e) => `<tr><td>${e.date}</td><td>${e.line === '*' ? 'todas' : esc(c.lines[e.line].nombre)}</td><td>${e.tipo}</td><td>${e.horas ?? 'día completo'}</td><td>${esc(e.nota || '')}</td></tr>`).join('') : '<tr><td colspan="5" class="muted">Sin festivos ni paradas registrados.</td></tr>'}</tbody></table>
  <h2>Reglas</h2>
  <p><label><input type="checkbox" data-netted ${c.ordersNetted ? 'checked' : ''}> La necesidad que llega ya descuenta inventario y órdenes en curso</label></p>
  <div class="ord-opc small"><div class="${c.ordersNetted ? '' : 'on'}"><b>Sin marcar</b> (opción actual): la necesidad que llega no descuenta las órdenes en curso. El plan las resta.</div>
    <div class="${c.ordersNetted ? 'on' : ''}"><b>Marcada</b>: la necesidad que llega ya descuenta inventario y órdenes en curso (resultado del ${abbr('DRP', 'Planeación de la distribución')}). El plan no las resta otra vez.</div>
    <div class="muted">Ejemplo: con necesidad 1.000, inventario 100 y órdenes 200, sin marcar se produce según 1.000 − 100 − 200; marcada, el 700 ya viene calculado. ${supuesto('D17')}</div></div>
  <table><thead><tr><th>Regla</th><th>Detalle</th></tr></thead><tbody>${(c.rules || []).map((r) => `<tr><td>${r.tipo === 'dia_no_permitido' ? 'Día no permitido' : 'No el mismo día'}</td><td>${r.tipo === 'dia_no_permitido' ? esc(c.products.find((p) => p.id === r.prod).nombre) + ' · ' + DIAS_LARGO[r.dia] : r.prods.map((id) => esc(c.products.find((p) => p.id === id).nombre)).join(' y ')}</td></tr>`).join('') || '<tr><td colspan="2" class="muted">Sin reglas.</td></tr>'}</tbody></table>
  <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><select data-rule-prod>${c.products.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select>
    <select data-rule-dia>${DIAS_LARGO.map((d, i) => `<option value="${i}">${d}</option>`).join('')}</select><button data-act="rule-dia">Prohibir ese día</button>
    <select data-rule-p2>${c.products.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}</select><button data-act="rule-mismo">No correr el mismo día que el de la izquierda</button></div>
  <h2>Costo de las alternativas ${supuesto('D8')}</h2>
  <p class="muted small">Pesos con los que se compara cada alternativa. Son supuestos para discutir con Producción, no costos reales de Ramo.</p>
  <div style="display:flex;gap:10px;flex-wrap:wrap">${[['extra', 'Hora extra'], ['sinCubrir', 'Hora sobre la capacidad'], ['adelantado', 'Día de inventario adelantado'], ['secuencia', 'Cambio de secuencia']].map(([k, n]) => `<label class="small">${n}<br><input type="number" step="any" min="0" data-costo="${k}" value="${costosDe(c)[k]}" style="width:110px"></label>`).join('')}
  <button data-act="costos-reset" style="align-self:flex-end">Valores por defecto</button></div>
  ${F2.on ? pesosAprendidosHtml() : ''}
  ${F2.on ? `<h2>Umbral para pedir motivo ${supuesto('D8')}</h2><p class="muted small">Con las propuestas de la IA encendidas, un cambio de necesidad que se aleje más de este porcentaje del promedio de las últimas 8 semanas pide un motivo.</p>
  <label class="small">Umbral (%) <input type="number" min="1" max="500" step="1" data-umbral value="${umbralMotivo()}" style="width:80px"></label>` : ''}
  <h2>Versiones anteriores</h2>
  <p class="muted small">Cada carga de archivo y cada «Crear nueva versión» guardan lo que había antes. Restaurar deja la versión actual guardada en esta lista.</p>
  <table><thead><tr><th>Cuándo</th><th>Origen</th><th></th></tr></thead><tbody>${S.versions.map((v, i) => `<tr><td>${esc(v.when)}</td><td style="white-space:normal;text-align:left">${esc(v.source)}</td><td><button data-restore="${i}">Restaurar</button></td></tr>`).reverse().join('') || '<tr><td colspan="3" class="muted">Todavía no hay versiones guardadas.</td></tr>'}</tbody></table>
  <h2>Historial</h2>
  <table><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>Causa</th></tr></thead><tbody>${S.history.map((h) => `<tr><td>${h.when}</td><td>${h.who}</td><td style="white-space:normal;text-align:left">${esc(h.what)}</td><td>${esc(h.causa)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Todavía no hay cambios aplicados.</td></tr>'}</tbody></table>
  ${USO.modo === 'servidor' ? usuariosCard() : `<h2>Reiniciar demo</h2>
  <p class="muted small">Todo se guarda en este navegador. Reiniciar borra el trabajo guardado y vuelve a los datos de ejemplo.</p>
  <button data-act="reset">Reiniciar demo</button>`}</div>`;
}

// ---------------- Eventos ----------------
const doble = { k: '', t: 0 };
function bind() {
  const root = $('#app');
  root.onkeydown = (e) => {
    const c = e.target.closest?.('.cell[tabindex], td.pc[tabindex]');
    if (!c) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return c.click(); }
    const mov = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
    if (!mov) return;
    e.preventDefault();
    const td = c.closest('td'), tr = td.parentElement, col = [...tr.children].indexOf(td);
    let fila = tr, dest = null;
    for (let k = 0; k < 30 && !dest; k++) {
      if (mov[0]) { fila = mov[0] > 0 ? fila.nextElementSibling : fila.previousElementSibling; if (!fila) break; dest = fila.children[col]?.querySelector('.cell[tabindex], td.pc[tabindex]') || (fila.children[col]?.matches('td.pc[tabindex]') ? fila.children[col] : null); }
      else { const t = tr.children[col + mov[1] * (k + 1)]; if (!t) break; dest = t.querySelector('.cell[tabindex]') || (t.matches('td.pc[tabindex]') ? t : null); }
    }
    dest?.focus();
  };
  root.onclick = (e) => {
    if (!e.target.closest('details.mas')) document.querySelectorAll('details.mas[open]').forEach((d) => (d.open = false));
    else if (e.target.closest('details.mas button')) document.querySelectorAll('details.mas[open]').forEach((d) => (d.open = false));
    const g = (sel) => e.target.closest(sel);
    let el;
    if ((el = g('[data-f2-cap]'))) { F2.capacidad = el.dataset.f2Cap; return render(); }
    if ((el = g('[data-tab]'))) { S.tab = el.dataset.tab; if (S.tab === 'conf' && puedeCap('usuarios')) cargarUsuarios().then(render); return render(); }
    if ((el = g('[data-week]'))) { S.week = +el.dataset.week; S.sel = null; SIDE.tab = null; return render(); }
    if ((el = g('[data-side-tab]'))) { SIDE.tab = el.dataset.sideTab; return render(); }
    if ((el = g('[data-cajon-q]'))) { CAJON.q = +el.dataset.cajonQ; return render(); }
    if ((el = g('[data-cajon-ir]'))) { S.week = +el.dataset.cajonIr; S.tab = 'cap'; CAJON.on = false; return render(); }
    if ((el = g('[data-gocap]'))) { S.week = +el.dataset.gocap; S.tab = 'cap'; return render(); }
    if ((el = g('[data-exp]'))) { const id = el.dataset.exp; S.expanded.has(id) ? S.expanded.delete(id) : S.expanded.add(id); return render(); }
    if ((el = g('[data-pc]'))) {
      const [p, w] = el.dataset.pc.split('|'), ahora = Date.now();
      // Doble clic (se detecta aquí porque el primer clic redibuja la grilla): abre la semana en Capacidad con el producto seleccionado.
      if (doble.k === el.dataset.pc && ahora - doble.t < 450) { const r = res.rows[p].slice(+w * 7, +w * 7 + 7).find((x) => x.run); doble.k = ''; S.week = +w; S.tab = 'cap'; S.sel = r ? { prod: p, date: r.date } : null; return render(); }
      doble.k = el.dataset.pc; doble.t = ahora;
      S.selPlan = { prod: p, week: +w }; return render();
    }
    if ((el = g('[data-turn]'))) {
      const [lid, d, dl] = el.dataset.turn.split('|');
      const cur = cfg.turnosByDate?.[lid]?.[d] ?? cfg.lines[lid].turnos[wd(d)];
      if (cur + +dl < 0) return;
      return pushOp({ t: 'turnos', line: lid, date: d, turnos: cur + +dl });
    }
    if ((el = g('[data-alt-ir]'))) {
      const familia = el.dataset.altIr; SIDE.tab = 'alt'; SIDE.on = true; S.altFam = familia; S.alt = { key: altKey(familia), data: alternativas(cfg, S.week, { familia }) }; return render();
    }
    if ((el = g('[data-alert]'))) {
      SIDE.on = true; SIDE.tab = 'detalle';
      const a = alertasSemana()[+el.dataset.alert];
      if (a) { const pid = a.prod || cfg.products.find((p) => p.linea === a.line)?.id || cfg.products[0].id; S.sel = { prod: pid, date: a.date }; }
      return render();
    }
    if ((el = g('[data-cell]')) && !g('button,select,input')) { const [p, d] = el.dataset.cell.split('|'); S.sel = { prod: p, date: d }; if (S.tab === 'cap') { SIDE.on = true; SIDE.tab = 'detalle'; CAJON.on = false; } return render(); }
    if ((el = g('[data-restore]'))) return restoreVersion(+el.dataset.restore);
    if ((el = g('[data-conf100]'))) { if (sinPermiso('confirmar')) return; try { registrarConf(el.dataset.conf100); } catch (err) { return toast(err.message); } return render(); }
    if ((el = g('[data-confotra]'))) return sinPermiso('confirmar') ? undefined : modalConfOtra(el.dataset.confotra);
    if ((el = g('[data-confplanta]'))) {
      if (sinPermiso('confirmar')) return;
      const resC = compute(S.cfg), l = listaPlantas(S.cfg, resC, S.week, S.confirmaciones).find((x) => x.planta === el.dataset.confplanta);
      try { for (const it of l.items.filter((i) => i.estado !== 'confirmada')) registrarConf(it.prod); } catch (err) { return toast(err.message); }
      return render();
    }
    if ((el = g('[data-usr-toggle]'))) { const [u, a] = el.dataset.usrToggle.split('|'); return patchUsuario(u, { activo: a === '1' }); }
    if ((el = g('[data-usr-clave]'))) return modalClaveUsuario(el.dataset.usrClave);
    if ((el = g('[data-alt-view]'))) {
      const a = S.alt?.data?.lista?.[+el.dataset.altView]; if (!a) return;
      S.prev = { titulo: a.titulo, ops: JSON.parse(JSON.stringify(a.ops)) }; return render();
    }
    if ((el = g('[data-alt-try]'))) {
      if (blocked()) return;
      const a = S.alt?.data?.lista?.[+el.dataset.altTry]; if (!a) return;
      S.ops.push(...JSON.parse(JSON.stringify(a.ops))); S.redo = [];
      toast('Alternativa en el borrador. Revisa el efecto y aplica con causa.'); return render();
    }
    if ((el = g('[data-orddel]'))) { const [p, d, q] = el.dataset.orddel.split('|'); return pushOp({ t: 'orderDel', prod: p, date: d, qty: +q }); }
    if ((el = g('[data-act]'))) return act(el.dataset.act);
  };
  root.oninput = (e) => { const t = e.target; if (!t.matches?.('[data-preg]')) return; const [c, k] = t.dataset.preg.split('|'); (PREG[c] ||= {})[k] = t.value; guardarPreg(); };
  root.onchange = (e) => {
    if (e.target.matches?.('[data-f2-serv]')) { F2.servicio = +e.target.value || 90; return render(); }
    const t = e.target;
    if (t.matches('[data-fam]')) { S.familia = t.value; return render(); }
    if (t.matches('[data-unidad]')) { UNIDAD.prod = t.value === 'prod'; return render(); }
    if (t.matches('[data-seq]')) {
      const name = t.value; S.seqName = name;
      return pushOp({ t: 'sequence', name, pattern: S.sequences[name], week: wStart() });
    }
    if (t.matches('[data-confirmante]')) { S.confirmante = t.value.trim(); return save(); }
    if (t.matches('[data-alt-fam]')) { S.altFam = t.value; return render(); }
    if (t.matches('[data-flujo]')) { S.flujo = t.value; return render(); }
    if (t.matches('[data-need],[data-inv],[data-ord],[data-corte]')) return editarDato(t);
    if (t.matches('[data-so-origen]')) {
      const sp = S.selPlan, sv = stockActual(sp), n = Math.round(sv.nPeriodos) || 3;
      const val = t.value === 'necesidad'
        ? { ...sv, metodo: 'cobertura', origen: 'necesidad', nPeriodos: n, diasManual: diasTotalesDe(sv), diasTotales: n * 7 }
        : { ...sv, metodo: 'cobertura', origen: 'manual', diasTotales: sv.diasManual ?? diasTotalesDe({ ...sv, diasTotales: 0 }) };
      return pushOp({ t: 'stock', prod: sp.prod, week: wStart(sp.week), val });
    }
    if (t.matches('[data-so-n]')) { const dp = $('[data-so-dp]'); if (dp) dp.value = (Math.round(+t.value) || 3) * 7; return; }
    if (t.matches('[data-so-metodo]')) { const sp = S.selPlan; const cur = { metodo: t.value, cantidad: 0, periodos: [], diasTotales: 21, diasCobertura: 0 }; return pushOp({ t: 'stock', prod: sp.prod, week: wStart(sp.week), val: cur }); }
    if (t.matches('[data-cfg]') || t.matches('[data-netted]')) { if (blocked()) return render(); }
    if (t.matches('[data-cfg]')) {
      const [what, id] = t.dataset.cfg.split('|');
      if (what === 'cuadrilla') {
        const nom = t.value.trim(); if (!nom) { toast('La cuadrilla necesita un nombre.'); return render(); }
        S.cfg.lines[id].cuadrilla = nom; S.alt = null;
        S.history.unshift({ when: now(), who: autor(), what: `Cuadrilla de ${S.cfg.lines[id].nombre}: ${nom}`, causa: 'Configuración' }); return render();
      }
      if (what === 'planta') { S.cfg.lines[id].planta = t.value.trim() || S.cfg.lines[id].nombre; S.history.unshift({ when: now(), who: autor(), what: `Planta de ${id}: ${S.cfg.lines[id].planta}`, causa: 'Configuración' }); return render(); }
      const crudo = t.value.trim(), val = crudo === '' ? null : leerNumero(crudo);
      if (crudo !== '' && val == null) { toast('Escribe un número.'); return render(); }
      const chk = validarValor(what, val);
      if ((val == null && what !== 'ritmo') || !chk.ok) { toast(chk.ok ? 'Escribe un número.' : chk.motivo); return render(); }
      if (what === 'ritmo') S.cfg.lines[id].ritmo = val;
      else if (what === 'factor') S.cfg.products.find((p) => p.id === id).factor = val || 1;
      else S.cfg.products.find((p) => p.id === id).prioridad = val || 1;
      S.history.unshift({ when: now(), who: autor(), what: `Configuración: ${what} de ${id} = ${val ?? 'sin ritmo'}`, causa: 'Configuración' });
      return render();
    }
    if (t.matches('[data-umbral]')) {
      if (blocked()) return render();
      const val = leerNumero(t.value);
      if (!(val >= 1 && val <= 500)) { toast('Escribe un porcentaje entre 1 y 500.'); return render(); }
      S.cfg.umbralMotivo = val; S.history.unshift({ when: now(), who: autor(), what: `Umbral para pedir motivo = ${val} %`, causa: 'Configuración' }); return render();
    }
    if (t.matches('[data-cajon-linea]')) { CAJON.linea = t.value; return render(); }
    if (t.matches('[data-costo]')) {
      if (blocked()) return render();
      const k = t.dataset.costo, val = leerNumero(t.value), chk = validarValor('costo', val);
      if (!chk.ok) { toast(chk.motivo); return render(); }
      (S.cfg.costos ||= {})[k] = val; S.alt = null;
      S.history.unshift({ when: now(), who: autor(), what: `Peso de costo «${k}» = ${val}`, causa: 'Configuración' }); return render();
    }
    if (t.matches('[data-netted]')) { S.cfg.ordersNetted = t.checked; S.history.unshift({ when: now(), who: autor(), what: `Órdenes ya descontadas en la necesidad: ${t.checked ? 'sí' : 'no'}`, causa: 'Configuración' }); return render(); }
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
const umbralMotivo = () => (Number.isFinite(+cfg.umbralMotivo) && +cfg.umbralMotivo > 0 ? +cfg.umbralMotivo : 25);
const now = () => new Date().toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' });

// Edición de datos de entrada: cada cambio entra al borrador con el valor anterior para poder explicarlo y deshacerlo.
// Pide confirmación cuando un valor es muy distinto de lo habitual (aviso, no bloqueo). Cancelar devuelve la celda a su valor.
function confirmarRaro(titulo, detalle, op, hist) {
  const motivos = ['Promoción', 'Pedido especial', 'Corrección de datos', 'Otro'];
  const ctx = hist ? `<p class="f2-card">Este valor es <b>${N(Math.round(Math.abs(hist.pct) * 100))} % ${hist.pct > 0 ? 'mayor' : 'menor'}</b> que el promedio de las últimas 8 semanas para este producto y día (${N(Math.round(hist.promedio))}; historia de ejemplo). ${ETIQUETA_F2}</p>` : '';
  const pide = hist?.exigir ? `<label>Motivo</label><select id="f-motivo"><option value="">Elige…</option>${motivos.map((m) => `<option>${m}</option>`).join('')}</select>
    <label>Detalle (opcional; obligatorio si eliges «Otro»)</label><input id="f-motivo-txt" placeholder="Ej. pedido de una cadena">` : '';
  openModal(`<h2>¿Seguro?</h2><p>${detalle}</p><p class="small muted">${titulo}</p>${ctx}${pide}`, () => {
    if (hist?.exigir) {
      const m = $('#f-motivo').value, t = $('#f-motivo-txt').value.trim();
      if (!m) return 'Elige un motivo.';
      if (m === 'Otro' && !t) return 'Escribe el detalle del motivo.';
      op = { ...op, motivo: t ? `${m}: ${t}` : m }; op.nota = `Motivo: ${op.motivo}`;
    }
    S.prev = null; if (blocked('datos')) return; S.ops.push(op); S.redo = [];
  }, 'Sí, es correcto');
  if (hist?.exigir) {
    const ok = $('#m-ok'), sel = $('#f-motivo'); ok.disabled = true;
    sel.addEventListener('change', () => { ok.disabled = !sel.value; });
  }
  $('#m-cancel').onclick = () => { closeModal(); render(); };
}
function editarDato(t) {
  if (blocked('datos')) return render();
  if (t.matches('[data-corte]')) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.value)) { toast('Elige una fecha válida.'); return render(); }
    if (t.value === cfg.corte) return;
    return pushOp({ t: 'corte', val: t.value, antes: cfg.corte });
  }
  const esInv = t.matches('[data-inv]'), v = leerNumero(t.value, { negativo: esInv });
  if (v == null) { toast('Escribe un número (por ejemplo 12.500 o 1,5).'); return render(); }
  if (t.matches('[data-need]')) {
    const [prod, date] = t.dataset.need.split('|');
    const ok = validarValor('necesidad', v); if (!ok.ok) { toast(ok.motivo); return render(); }
    const antes = res.rows[prod][res.idx[date]].flows[S.flujo];
    if (v === antes) return;
    const op = { t: 'need', prod, date, flujo: S.flujo, val: v, antes };
    const i = res.idx[date], pl = plausibilidad(res.rows[prod].map((r) => r.flows[S.flujo]), i, v);
    const dh = F2.on ? desviacionContraHistoria(HIST().diario, prod, wd(date), v) : null;
    const grande = !!dh && Math.abs(dh.pct) > umbralMotivo() / 100;
    const nom = `${esc(cfg.products.find((p) => p.id === prod).nombre)} · ${dshort(date)}`;
    if (pl.raro) return confirmarRaro(nom, `<b>${N(v)}</b> es unas <b>${N(pl.veces)} veces</b> lo habitual (el día más alto de los vecinos es ${N(pl.max)}).`, op, dh && { ...dh, exigir: grande });
    if (grande) return confirmarRaro(nom, `Vas a cambiar la necesidad de <b>${N(antes)}</b> a <b>${N(v)}</b>.`, op, { ...dh, exigir: true });
    return pushOp(op);
  }
  if (esInv) {
    const prod = t.dataset.inv, antes = cfg.inventory[prod] || 0;
    const ok = validarValor('inventario', v); if (!ok.ok) { toast(ok.motivo); return render(); }
    if (v === antes) return;
    return pushOp({ t: 'inventory', prod, val: v, antes });
  }
  const [prod, date, q] = t.dataset.ord.split('|');
  const ok = validarValor('orden', v); if (!ok.ok) { toast(ok.motivo); return render(); }
  if (v === +q) return;
  return pushOp(v === 0 ? { t: 'orderDel', prod, date, qty: +q } : { t: 'orderSet', prod, date, antes: +q, qty: v });
}

function modalConfOtra(prod) {
  const resC = compute(S.cfg), plan = planeadoSemana(resC, S.week, prod), p = S.cfg.products.find((x) => x.id === prod);
  modalForm(`Confirmar ${esc(p.nombre)}`, `<p class="small">Planeado: <b>${N(plan)}</b> ${esc(p.unidadCom || '')}</p><label>Cantidad que puede fabricar la planta</label><input type="number" min="0" step="any" id="f-cant" value="${plan}">
    <label>Motivo (obligatorio si es distinta de lo planeado)</label><input id="f-motivo" placeholder="Ej. falta empaque">`, () => {
    try { registrarConf(prod, Number($('#f-cant').value), $('#f-motivo').value); } catch (err) { return err.message; }
  }, 'Confirmar');
}

function modalRoll() {
  if (S.ops.length) return toast('Aplica o descarta los cambios en borrador antes de abrir la semana siguiente.');
  const nuevo = addDays(cfg.startDate, 7), ult = addDays(cfg.startDate, cfg.nWeeks * 7 + 6);
  const proy = cfg.products.map((p) => [p, Math.round(res.rows[p.id][6].saldo)]);
  openModal(`<h2>Abrir la semana siguiente</h2>
    <p>La semana 1 se cierra y el horizonte pasa a empezar el <b>${dshort(nuevo)}</b> (llega hasta el ${dshort(ult)}).</p>
    <ul class="small">
      <li>El inventario de arranque será el <b>saldo proyectado</b> al cierre de esta semana: ${proy.map(([p, n]) => `${esc(p.nombre)} ${N(n)}`).join(' · ')}. Corrígelo en «Datos de entrada» con el inventario real.</li>
      <li>Se descartan las órdenes en curso, los festivos, los cambios de secuencia, los turnos y los ajustes de fechas que ya pasaron.</li>
      <li>La versión actual queda guardada en «Versiones anteriores» y se puede restaurar.</li>
      <li>El plan de la semana nueva arranca en «Inicial».</li></ul>
    <label>Necesidad de la nueva última semana (${dshort(addDays(ult, -6))} al ${dshort(ult)})</label>
    <select id="f-copia"><option value="1">Copiar la de la semana anterior (cámbiala o cárgala después)</option><option value="0">Dejarla vacía (la cargo por archivo o en pantalla)</option></select>`, () => {
    S.versions.push({ when: now(), cfg: clone(S.cfg), source: `Antes de abrir la semana del ${dshort(nuevo)} (${S.source})` });
    S.cfg = rollWeek(S.cfg, { copiarUltima: $('#f-copia').value === '1' });
    S.history.unshift({ when: now(), who: autor(), what: `Se abrió la semana del ${dshort(nuevo)}; inventario de arranque = saldo proyectado`, causa: 'Horizonte' });
    S.week = 0; S.sel = null; S.selPlan = null; S.estado = 0; S.enviado = null; S.redo = [];
    toast('Semana abierta. Revisa el inventario en «Datos de entrada».');
  }, 'Abrir semana');
}

// ---------------- Pieza C: pesos aprendidos de decisiones de ejemplo ----------------
function pesosAprendidosHtml() {
  const ap = APR(); if (!ap) return '';
  const c = costosDe(cfg), D = HIST().decisiones;
  const celdas = (w) => PESOS_NOMBRE.map(([k, n]) => `<label class="small">${n}<br><b>${fnum(w[k])}</b></label>`).join('');
  return `<div class="f2-card"><b>Pesos aprendidos de ${D.length} decisiones de ejemplo</b> ${ETIQUETA_DEC} ${supuesto('D8')}
    <div style="display:flex;gap:18px;flex-wrap:wrap;margin:6px 0">${celdas(ap.pesos)}</div>
    <p class="small muted">Se ajustan en el navegador con una regresión logística sobre las diferencias entre la alternativa elegida y las descartadas (${ap.ejemplos} comparaciones); la hora extra se fija en 3. Pesos supuestos de hoy: ${PESOS_NOMBRE.map(([k]) => fnum(c[k])).join(' · ')}.</p>
    <button data-act="pesos-ia">Usar pesos aprendidos</button> <button data-act="costos-reset">Volver a los supuestos</button>
    <details><summary class="small">Ver las ${D.length} decisiones</summary>
    <table class="small"><thead><tr><th>Situación</th><th>Se eligió</th><th>Se descartaron</th></tr></thead><tbody>${D.map((d) => `<tr><td style="white-space:normal;text-align:left">${esc(d.situacion)}</td><td style="white-space:normal;text-align:left"><b>${d.alternativas[d.elegida].nombre}</b> · ${descAlt(d.alternativas[d.elegida])}</td><td style="white-space:normal;text-align:left">${d.alternativas.filter((_, i) => i !== d.elegida).map((a) => `<b>${a.nombre}</b> · ${descAlt(a)}`).join('<br>')}</td></tr>`).join('')}</tbody></table></details></div>`;
}
function modalPesosAprendidos() {
  const ap = APR(); if (!ap) return;
  const c = costosDe(cfg);
  modalForm('Usar pesos aprendidos', `<p class="small">Cambia los pesos con los que se ordenan las alternativas. No toca el plan: solo el orden y el costo que se muestra.</p>
    <table class="small"><thead><tr><th></th><th>Hoy</th><th>Aprendidos</th></tr></thead><tbody>${PESOS_NOMBRE.map(([k, n]) => `<tr><td>${n}</td><td>${fnum(c[k])}</td><td><b>${fnum(ap.pesos[k])}</b></td></tr>`).join('')}</tbody></table>
    <label>Causa (obligatoria)</label><select id="f-causa"><option value="">Elige…</option><option>Criterio de planeación</option><option>Decisión de Producción</option><option>Prueba en la reunión</option></select>
    <label>Vigencia</label><select id="f-vig"><option>Hasta que se cambien de nuevo</option></select>`, () => {
    const causa = $('#f-causa').value; if (!causa) return 'Elige la causa: ningún cambio se aplica sin causa.';
    if (blocked()) return;
    S.cfg.costos = { ...ap.pesos }; S.alt = null;
    S.history.unshift({ when: now(), who: autor(), what: `Pesos de costo aprendidos de ${HIST().decisiones.length} decisiones de ejemplo: ${PESOS_NOMBRE.map(([k, n]) => `${n.toLowerCase()} ${fnum(ap.pesos[k])}`).join(', ')}`, causa });
    toast('Pesos aprendidos en uso. Busca alternativas de nuevo para ver el orden.');
  }, 'Usar pesos');
}
// Línea «con tus pesos habituales esta alternativa pasa del puesto X al Y», comparando pesos supuestos y aprendidos.
function pesosAprendidosEnUso() {
  const ap = F2.on ? APR() : null; if (!ap) return false;
  const c = costosDe(cfg);
  return PESOS_NOMBRE.every(([k]) => Math.abs((c[k] ?? NaN) - ap.pesos[k]) < 1e-9);
}
function rangoHabitual(lista, i) {
  const ap = F2.on ? APR() : null; if (!ap) return '';
  const rank = (w) => { const o = lista.map((a, j) => [costoConPesos(a.costo, w), j]).sort((x, y) => x[0] - y[0] || x[1] - y[1]); return o.findIndex((x) => x[1] === i) + 1; };
  const ahora = rank(ap.pesos);
  if (pesosAprendidosEnUso()) return `<div class="small f2-card">Con tus pesos habituales sigue en el puesto ${ahora}. ${ETIQUETA_DEC}</div>`;
  const antes = rank(costosDe(cfg));
  return antes === ahora ? '' : `<div class="small f2-card">Con los pesos aprendidos pasaría del puesto ${antes} al ${ahora}. ${ETIQUETA_DEC}</div>`;
}

// ---------------- Pieza F: «Pregúntale al plan» ----------------
const PREGUNTAS_PLAN = ['¿Por qué no cabe la semana que está en rojo?', '¿Qué pasa si el martes es festivo?', '¿Qué producto se sacrifica primero cuando no cabe?', '¿Qué cambió frente a lo que envié a Distribución?'];
const semanaRoja = () => { const rojas = Array.from({ length: cfg.nWeeks }, (_, w) => w).filter((w) => weekSummary(resNom, w).estado === 'nocabe'); return { rojas, w: rojas.includes(S.week) ? S.week : rojas[0] }; };
const verEnTabla = (w) => `<p><button data-cajon-ir="${w}">Ver en la tabla</button></p>`;
function causaDia(lid, d) {
  const e = (cfg.calendar || []).find((x) => x.date === d && (x.line === '*' || x.line === lid));
  if (e) return `${e.tipo}${e.nota ? ' (' + esc(e.nota) + ')' : ''}`;
  const ld = resNom.lineDay[lid][resNom.idx[d]];
  return ld.avail === 0 ? 'día cerrado' : 'la necesidad es mayor que lo que cabe en los turnos de ese día';
}
function cajonOps() {
  return [{ t: 'cal', entry: { date: addDays(wStart(), 1), line: CAJON.linea, tipo: 'festivo' } }];
}
function respuestaPlan(q) {
  if (q === 0 || q === 2) {
    const { rojas, w } = semanaRoja();
    if (!rojas.length) return '<p><b>Ninguna semana está en rojo</b> con la capacidad nominal: todo cabe en las ' + cfg.nWeeks + ' semanas.</p>';
    const a = w * 7, sc = sinCubrirPorProducto(resNom, w);
    if (q === 0) {
      const dias = [];
      for (const [lid, l] of Object.entries(cfg.lines)) resNom.lineDay[lid].slice(a, a + 7).forEach((x) => { if (x.req > x.avail + 1e-9) dias.push(`<li><b>${esc(l.nombre)}, ${DIAS_LARGO[wd(x.date)].toLowerCase()} ${dshort(x.date)}:</b> pide ${H1(x.req)} h y hay ${H1(x.avail)} h. Causa: ${causaDia(lid, x.date)}.</li>`); });
      return `<p>La <b>semana ${w + 1}</b> está en rojo${rojas.length > 1 ? ` (también ${rojas.filter((x) => x !== w).map((x) => 'S' + (x + 1)).join(', ')})` : ''}.</p><ul>${dias.join('') || '<li>Ningún día pasa la capacidad; el faltante viene de arrastre de días anteriores.</li>'}</ul>
        <p>Queda sin cubrir: ${sc.map((x) => `<b>${esc(x.nombre)}</b> ${N(x.qty)} ${esc(x.unidad)}`).join(', ') || 'nada'}.</p>${verEnTabla(w)}`;
    }
    const filas = cfg.products.map((p) => ({ p, rs: resNom.rows[p.id].slice(a, a + 7) })).filter((x) => x.rs.some((r) => r.run));
    const lineas = [...new Set(sc.map((x) => cfg.products.find((p) => p.id === x.id)?.linea))].filter(Boolean);
    return `<p>Cuando no cabe todo en una línea, el plan produce primero el producto de <b>número de prioridad menor</b> y lo que sobra de horas pasa al siguiente. Se sacrifica antes el de número mayor entre los que corren ese día. Las prioridades se cambian en Configuración.</p>
      <p>En la <b>semana ${w + 1}</b> queda sin cubrir:</p><ul>${sc.map((x) => { const p = cfg.products.find((q) => q.id === x.id); return `<li><b>${esc(x.nombre)}</b> (prioridad ${p.prioridad}): ${N(x.qty)} ${esc(x.unidad)}</li>`; }).join('')}</ul>
      <p class="small">Orden de prioridad en ${lineas.map((l) => esc(cfg.lines[l].nombre)).join(', ')}: ${cfg.products.filter((p) => lineas.includes(p.linea)).sort((m, n) => m.prioridad - n.prioridad).map((p) => `${esc(p.nombre)} (${p.prioridad})`).join(' → ')}.</p>${verEnTabla(w)}`;
  }
  if (q === 1) {
    const dia = addDays(wStart(), 1), ya = (cfg.calendar || []).some((e) => e.date === dia && e.tipo === 'festivo' && (e.line === CAJON.linea || e.line === '*' || CAJON.linea === '*'));
    const selLinea = (lineasOpc) => `<select data-cajon-linea>${lineasOpc.map(([k, n]) => `<option value="${k}" ${k === CAJON.linea ? 'selected' : ''}>${esc(cfg.lines[k]?.nombre || n)}</option>`).join('')}</select>`;
    if (ya) {
      const sa = weekSummary(resNom, S.week), sc0 = sinCubrirPorProducto(resNom, S.week);
      const lineas0 = [['bloques', 'Bloques y tortas'], ...Object.entries(cfg.lines).filter(([k]) => k !== 'bloques').map(([k, l]) => [k, l.nombre]), ['*', 'Todas las líneas']];
      return `<p>El <b>martes ${dshort(dia)}</b> en ${selLinea(lineas0)}: <b>ese festivo ya está aplicado</b>.</p>
        <ul><li>Sin cubrir: <b>${N(Math.round(sa.unmet))}</b></li><li>Horas sobre la capacidad: <b>${H1(sa.over)}</b></li>${sc0.length ? `<li>Queda sin cubrir: ${sc0.map((x) => `${esc(x.nombre)} ${N(x.qty)} ${esc(x.unidad)}`).join(', ')}</li>` : ''}</ul>${verEnTabla(S.week)}`;
    }
    const ops = cajonOps(), antes = weekSummary(resNom, S.week), despues = weekSummary(compute(applyOps(cfg, ops)), S.week), rd = compute(applyOps(cfg, ops));
    const sc = sinCubrirPorProducto(rd, S.week);
    const lineas = [['bloques', 'Bloques y tortas'], ...Object.entries(cfg.lines).filter(([k]) => k !== 'bloques').map(([k, l]) => [k, l.nombre]), ['*', 'Todas las líneas']];
    return `<p>Si el <b>martes ${dshort(addDays(wStart(), 1))}</b> es festivo en <select data-cajon-linea>${lineas.map(([k, n]) => `<option value="${k}" ${k === CAJON.linea ? 'selected' : ''}>${esc(cfg.lines[k]?.nombre || n)}</option>`).join('')}</select>:</p>
      <ul><li>Sin cubrir: <b>${N(Math.round(antes.unmet))}</b> → <b>${N(Math.round(despues.unmet))}</b></li><li>Horas sobre la capacidad: <b>${H1(antes.over)}</b> → <b>${H1(despues.over)}</b></li>${sc.length ? `<li>Queda sin cubrir: ${sc.map((x) => `${esc(x.nombre)} ${N(x.qty)} ${esc(x.unidad)}`).join(', ')}</li>` : ''}</ul>
      <p class="small muted">Es una simulación: el plan no cambió.</p><p><button data-act="cajon-borrador">Cargar como borrador</button></p>${verEnTabla(S.week)}`;
  }
  const cmp = cambiosFrenteAEnviado(cfg);
  if (!S.enviado) return '<p>Todavía no has enviado el plan a Distribución, así que no hay con qué comparar.</p>';
  return htmlCambiosPlan(cmp);
}
function cajonHtml() {
  return `<aside class="cajon" role="dialog" aria-label="Pregúntale al plan"><div class="cajon-top"><h2><span class="ia-marca">${IA_ICONO}IA</span> Pregúntale al plan</h2><button data-act="cajon-cerrar" aria-label="Cerrar">×</button></div>
    <p class="small muted">Cuatro preguntas guiadas. Ninguna cambia el plan.</p>
    <div class="cajon-qs">${PREGUNTAS_PLAN.map((t, i) => `<button data-cajon-q="${i}" class="${CAJON.q === i ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div class="cajon-resp" data-cajon-resp>${respuestaPlan(CAJON.q)}${ETIQUETA_PLANTILLA}</div></aside>`;
}

// Qué permiso exige cada acción. Aplicar y deshacer piden solo «datos» si el borrador son solo datos de entrada.
function capDe(a) {
  if (a === 'load' || a === 'ord-add') return 'datos';
  if (['apply', 'undo', 'redo', 'discard'].includes(a)) return S.ops.every((o) => OPS_DATOS.includes(o.t)) ? 'datos' : 'plan';
  return 'plan';
}
function act(a) {
  if (S.prev && !a.startsWith('prev-')) S.prev = null;
  const v = (s) => $(s)?.value;
  if (['seq-change', 'parada', 'apply', 'load', 'ord-add', 'rule-dia', 'rule-mismo', 'mv', 'qty', 'adj-plan', 'so-apply', 'undo', 'redo', 'discard'].includes(a) && blocked(capDe(a))) return;
  if (['estado', 'estado-atras', 'nueva-version', 'roll', 'seq-save', 'scen-save'].includes(a) && sinPermiso('plan')) return;
  switch (a) {
    case 'undo': S.redo.push(S.ops.pop()); return render();
    case 'redo': if (S.redo.length) S.ops.push(S.redo.pop()); return render();
    case 'discard': S.ops = []; S.redo = []; return render();
    case 'estado':
      if (S.estado === 3) return;
      if (S.ops.length) return toast(`Aplica o descarta los cambios en borrador antes de pasar a «${ESTADOS[S.estado + 1]}».`);
      if (S.estado === 0) return modalEnviar();
      if (S.estado === 1) return modalAjustes();
      return modalOficial();
    case 'estado-atras': return S.estado === 1 || S.estado === 2 ? modalAtras() : undefined;
    case 'nueva-version':
      S.versions.push({ when: now(), cfg: clone(S.cfg), source: `Versión oficial (${S.source})` });
      S.history.unshift({ when: now(), who: autor(), what: 'Nueva versión a partir de la oficial; la oficial quedó guardada en Versiones anteriores', causa: 'Versión' });
      S.estado = 0; S.enviado = null; toast('Nueva versión creada. La oficial quedó guardada.'); return render();
    case 'reset': return openModal('<h2>Reiniciar demo</h2><p>Se borran el borrador, el historial, los escenarios, las versiones y los archivos cargados, y se vuelve a los datos de ejemplo.</p>', () => { try { localStorage.removeItem(KEY); } catch {} location.reload(); return 'Reiniciando…'; }, 'Reiniciar');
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
        : $('[data-so-origen]')?.value === 'necesidad'
          ? { ...(stockActual(sp)), metodo: 'cobertura', origen: 'necesidad', nPeriodos: Math.round(+v('[data-so-n]')) || 3, diasTotales: +v('[data-so-dp]') || 0, diasCobertura: +v('[data-so-dc]') || 0 }
          : { ...(stockActual(sp)), metodo: 'cobertura', origen: 'manual', periodos: v('[data-so-per]') != null ? v('[data-so-per]').split(/[,;\s]+/).filter(Boolean).map(Number).filter((x) => !isNaN(x)) : (stockActual(sp).periodos || []), diasTotales: +v('[data-so-dp]') || 0, diasCobertura: +v('[data-so-dc]') || 0 };
      return pushOp({ t: 'stock', prod: sp.prod, week: wStart(sp.week), val });
    }
    case 'costos-reset': { if (blocked()) return; S.cfg.costos = { ...COSTOS }; S.alt = null; S.history.unshift({ when: now(), who: autor(), what: 'Pesos de costo restablecidos a los valores por defecto', causa: 'Configuración' }); return render(); }
    case 'prev-off': S.prev = null; return render();
    case 'prev-load': { if (blocked()) return; S.ops.push(...S.prev.ops); S.redo = []; S.prev = null; toast('Alternativa en el borrador. Revisa el efecto y aplica con causa.'); return render(); }
    case 'alt-find': {
      SIDE.on = true; SIDE.tab = 'alt';
      const fam = $('[data-alt-fam]')?.value;
      const data = alternativas(cfg, S.week, { familia: fam });
      S.altFam = data.familia; S.alt = { key: altKey(data.familia), data }; return render();
    }
    case 'salir': return llamar('POST', 'api/logout').then(() => { guardarToken(null); location.reload(); });
    case 'usr-crear': return crearUsuario();
    case 'versiones': return modalVersiones();
    case 'export-plantas': return exportPlantas();
    case 'roll': return modalRoll();
    case 'ord-add': {
      const prod = v('#o-prod'), date = v('#o-date'), qty = Number(v('#o-qty'));
      const last0 = addDays(cfg.startDate, cfg.nWeeks * 7 - 1);
      if (!date || date < cfg.startDate || date > last0) return toast(`La fecha debe estar entre ${dshort(cfg.startDate)} y ${dshort(last0)}.`);
      if (!(qty > 0)) return toast('Escribe una cantidad mayor que cero.');
      return pushOp({ t: 'orderAdd', prod, date, qty });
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
    case 'f2': F2.on = !F2.on; if (!F2.on) { F2.capacidad = 'nominal'; CAJON.on = false; } return render();
    case 'cajon': CAJON.on = !CAJON.on; if (CAJON.on) SIDE.on = false; return render();
    case 'side': SIDE.on = !SIDE.on; if (SIDE.on) CAJON.on = false; return render();
    case 'cajon-cerrar': CAJON.on = false; return render();
    case 'cajon-borrador': { if (blocked()) return; const o = cajonOps(); if (!o) return; S.ops.push(...JSON.parse(JSON.stringify(o))); S.redo = []; CAJON.on = false; toast('Festivo cargado en el borrador. Revisa el efecto y aplica con causa.'); return render(); }
    case 'pesos-ia': return modalPesosAprendidos();
    case 'f2-usar': {
      const sp = S.selPlan; if (!sp) return;
      const p = prod(sp.prod), serie = HIST().demanda[p.id], m = serie && sugerirCobertura(serie, { servicio: Math.min(99.9, Math.max(50, +F2.servicio || 90)) / 100 });
      if (!m || !(m.dias > 0)) return toast('Sin historia para este producto.');
      const sv = (cfg.stock?.[p.id]?.weeks?.[wStart(sp.week)]) || cfg.stock?.[p.id]?.default || { metodo: 'fijo', cantidad: 0 };
      if (sv.metodo === 'cobertura' && sv.origen === 'necesidad') return pushOp({ t: 'stock', prod: p.id, week: wStart(sp.week), val: { ...sv, diasCobertura: m.dias }, nota: 'Sugerido por el modelo (historia de ejemplo)' });
      const conPeriodos = sv.metodo === 'cobertura' && (sv.periodos || []).length;
      const periodos = conPeriodos ? [...sv.periodos] : [0, 1, 2].map((k) => res.rows[p.id].slice((sp.week + k) * 7, (sp.week + k) * 7 + 7).reduce((t, r) => t + (r?.need || 0), 0));
      return pushOp({ t: 'stock', prod: p.id, week: wStart(sp.week), val: { metodo: 'cobertura', periodos, diasTotales: conPeriodos ? diasTotalesDe(sv) : 21, diasCobertura: m.dias }, nota: 'Sugerido por el modelo (historia de ejemplo)' });
    }
    case 'resumen': return modalResumen();
    case 'preg-xlsx': { const f = filasPreguntas(PREG); return descargarHojas([{ nombre: 'Por confirmar', aoa: [Object.keys(f[0]), ...f.map((r) => Object.values(r))] }], 'por_confirmar_con_ramo.xlsx'); }
    case 'preg-copiar': { const t = textoPreguntas(PREG); return (navigator.clipboard?.writeText(t) ?? Promise.reject()).then(() => toast('Lista copiada como texto'), () => openModal(`<h2>Copiar como texto</h2><textarea readonly rows="12" style="width:100%">${esc(t)}</textarea>`)); }
    case 'load': return modalCarga();
    case 'export-plan': return exportPlan();
    case 'rule-dia': S.cfg.rules.push({ tipo: 'dia_no_permitido', prod: v('[data-rule-prod]'), dia: +v('[data-rule-dia]') }); return render();
    case 'rule-mismo': { const a = v('[data-rule-prod]'), b = v('[data-rule-p2]'); if (a === b) return toast('Elige dos productos distintos.'); S.cfg.rules.push({ tipo: 'no_mismo_dia', prods: [a, b] }); return render(); }
  }
}

// ---------------- Ventanas ----------------
function openModal(html, onOk, okLabel = 'Aceptar', wide) {
  const m = $('#modal'); m.hidden = false;
  const previo = document.activeElement; m._volverA = previo && previo !== document.body ? previo : null;
  m.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-titulo" ${wide ? 'style="min-width:640px"' : ''}>${html}<div class="err" id="m-err"></div><div class="acts"><button id="m-cancel">${onOk ? 'Cancelar' : 'Cerrar'}</button>${onOk ? `<button class="primary" id="m-ok">${okLabel}</button>` : ''}</div></div>`;
  m.querySelector('h2')?.setAttribute('id', 'm-titulo'); $('#m-err').setAttribute('role', 'alert');
  $('#m-cancel').onclick = closeModal;
  // El mensaje de error se borra en cuanto la persona corrige el campo (elige causa, vigencia, escribe…).
  const limpiarErr = () => { const e = $('#m-err'); if (e) e.textContent = ''; };
  m.onchange = limpiarErr; m.oninput = limpiarErr;
  // Teclado: el foco entra al primer campo, Tab no sale de la ventana y Escape la cierra (como Cancelar).
  m.onkeydown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); $('#m-cancel').click(); return; }
    if (e.key !== 'Tab') return;
    const f = [...m.querySelectorAll('input:not([disabled]),select,textarea,button:not([disabled]),summary,[tabindex="0"]')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  };
  queueMicrotask(() => (m.querySelector('input:not([type=file]),select') || $('#m-ok') || $('#m-cancel'))?.focus());
  if (onOk) $('#m-ok').onclick = () => { const err = onOk(); if (err) $('#m-err').textContent = err; else { closeModal(); render(); } };
}
const closeModal = () => { const m = $('#modal'), v = m._volverA; m.hidden = true; m.innerHTML = ''; m.onkeydown = null; m.onchange = null; m.oninput = null; m._volverA = null; if (v && v.isConnected) v.focus(); };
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
  modalForm(`Aplicar ${S.ops.length} cambio${S.ops.length > 1 ? 's' : ''}`, `<ol style="margin:0 0 8px;padding-left:18px">${S.ops.map((o) => `<li>${esc(descr(o))}</li>`).join('')}</ol>
    <label>Causa (obligatoria)</label><select id="f-causa"><option value="">Elige…</option>${CAUSAS.map((c) => `<option>${c}</option>`).join('')}</select>
    <label>Vigencia</label><select id="f-vig"><option value="1">Solo esta semana</option><option value="4">Desde esta semana por 1 mes</option><option value="13">Desde esta semana por 3 meses</option><option value="26">Desde esta semana por 6 meses</option></select>
    ${S.ops.some((o) => o.t === 'cal' && o.entry.tipo === 'extension') ? '<label>Horas extra aprobadas por (obligatorio)</label><input id="f-aprob" placeholder="Nombre de quien aprueba">' : ''}
    <p class="small muted">La vigencia repite movimientos de secuencia y turnos. No repite festivos ni paradas (son de una fecha) ni ajustes de cantidad ni stock objetivo (valen solo para esa semana).</p>`, () => {
    let causa = $('#f-causa').value; if (!causa) return 'Elige la causa: ningún cambio se aplica sin causa.';
    if ($('#f-aprob')) { const q = $('#f-aprob').value.trim(); if (!q) return 'Las horas extra requieren aprobación: escribe quién las aprueba.'; causa += ` · horas extra aprobadas por ${q}`; }
    const weeks = +$('#f-vig').value, ops = repeatOps(S.ops, weeks);
    S.cfg = applyOps(S.cfg, ops);
    for (const o of S.ops) if (o.t === 'need' && o.motivo) (S.cfg.motivos ||= {})[`need|${o.prod}|${o.date}|${o.flujo}`] = o.motivo;
    for (const o of S.ops) S.history.unshift({ when: now(), who: autor(), what: descr(o) + (weeks > 1 ? ` (vigencia ${weeks} semanas)` : ''), causa: o.motivo ? `${causa} · Motivo: ${o.motivo}` : causa });
    S.ops = []; S.redo = [];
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
    <tr><td>Horas sobre la capacidad</td>${cols.map((c) => `<td>${H1(c.m.horas)} h</td>`).join('')}</tr>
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
  openModal(`<h2>Resumen para la reunión · semana ${w + 1} (${dshort(wStart())})</h2><table><thead><tr><th>Familia</th><th>% de capacidad usada</th><th>Sin cubrir</th><th>Espacio libre</th><th>Horas sobre la capacidad</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="small muted">Documento listo para proyectar: incluye familias, lo que queda sin cubrir y las últimas decisiones.</p>
    <button id="rz-print">Imprimir o guardar como PDF</button> <button id="rz-dl">Descargar documento</button>`, null);
  const html = () => htmlReunion(datosReunion({ cfg, res: resNom, week: w, estado: ESTADOS[S.estado], oficiales: S.oficiales, history: S.history, source: S.source, ops: S.ops.length }));
  $('#rz-print').onclick = () => {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; document.body.appendChild(f);
    f.srcdoc = html(); f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { toast('El navegador no permitió imprimir. Usa «Descargar documento».'); } setTimeout(() => f.remove(), 60000); };
  };
  $('#rz-dl').onclick = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html()], { type: 'text/html' })); a.download = `resumen_semana_${w + 1}.html`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
}

function restoreVersion(i) {
  if (blocked()) return;
  const v = S.versions[i]; if (!v) return;
  if (S.ops.length) return toast('Aplica o descarta los cambios en borrador antes de restaurar una versión.');
  S.versions.push({ when: now(), cfg: clone(S.cfg), source: S.source });
  S.cfg = clone(v.cfg); S.source = v.source;
  S.history.unshift({ when: now(), who: autor(), what: `Se restauró la versión «${v.source}» (${v.when})`, causa: 'Versión' });
  toast('Versión restaurada'); render();
}

// ---------------- Carga y exportación ----------------
// Versión contra la que se compara lo que se exporta: lo enviado a Distribución (si ya volvió) o la última versión oficial de esta semana.
function previaParaExportar() {
  if (S.estado >= 2 && S.enviado) return { cfg: S.enviado.cfg, plan: S.enviado.plan, rojas: S.enviado.rojas };
  const ant = S.oficiales.filter((o) => o.weekStart === cfg.startDate);
  const o = S.estado === 3 ? ant[ant.length - 2] : ant[ant.length - 1];
  return o ? { cfg: o.cfg, plan: o.plan, rojas: o.rojas } : null;
}
function descargarHojas(hojas, archivo) {
  const wb = XLSX.utils.book_new();
  for (const h of hojas) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(h.aoa), h.nombre);
  XLSX.writeFile(wb, archivo);
}
function exportPlan() { descargarHojas(hojasPlan(cfg, resNom, previaParaExportar()), 'plan_de_produccion.xlsx'); }
function templateWB() {
  const wb = XLSX.utils.book_new(), c = S.cfg, rows = [['producto', 'fecha', 'cantidad', 'flujo']];
  for (const p of c.products) for (const [d, f] of Object.entries(c.need[p.id] || {})) for (const k of ['cedi', 'hd', 'export', 'innov']) if (f[k]) rows.push([p.id, d, f[k], k]);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'necesidad');
  const inv = [['producto', 'tipo', 'fecha', 'cantidad', '', 'Nota: un inventario negativo es lo que quedó sin cubrir la semana anterior. Necesidad y órdenes no pueden ser negativas.']];
  for (const p of c.products) { if (c.inventory[p.id]) inv.push([p.id, 'inventario', c.corte, c.inventory[p.id]]); for (const o of c.orders[p.id] || []) inv.push([p.id, 'orden', o.date, o.qty]); }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(inv), 'inventario_y_ordenes');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['linea', 'ritmo', ...DIAS], ...Object.entries(c.lines).map(([k, l]) => [k, l.ritmo, ...l.turnos])]), 'ritmos_y_turnos');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['fecha', 'linea', 'tipo', 'horas', 'nota']]), 'calendario');
  return wb;
}
function modalCarga() {
  const c0 = S.cfg;
  openModal(`<h2>Cargar archivo</h2><p class="small muted">Excel con cuatro hojas: <code>necesidad</code>, <code>inventario_y_ordenes</code>, <code>ritmos_y_turnos</code>, <code>calendario</code>. Mientras llega el formato real de Ramo puedes partir de la plantilla.</p>
    <button id="tpl">Descargar plantilla</button> <input type="file" id="f-file" accept=".xlsx,.xls,.csv" style="margin-left:8px;width:auto">
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin:10px 0" class="small">
      <label>Semana de inicio (lunes)<br><input type="date" id="f-ini" value="${c0.startDate}"></label>
      <label>Fecha de corte<br><input type="date" id="f-cor" value="${c0.corte}"></label>
      <label>Semanas (4 a 26)<br><input type="number" id="f-nsem" min="4" max="26" value="${c0.nWeeks}" style="width:90px"></label></div>
    <div id="up-out"></div>`, null);
  $('#tpl').onclick = () => XLSX.writeFile(templateWB(), 'plantilla_ramo.xlsx');
  let hojas = null, nombre = '';
  const mondayOf = (d) => addDays(d, -wd(d));
  const recalcular = () => {
    const out = $('#up-out'); if (!hojas) return;
    const ini = $('#f-ini').value, cor = $('#f-cor').value || ini, n = +$('#f-nsem').value;
    let base = S.cfg, desc = null;
    const cambia = ini !== c0.startDate || n !== c0.nWeeks || cor !== c0.corte;
    try { if (cambia) { const r = reencuadrar(S.cfg, ini, { nWeeks: n, corte: cor }); base = r.c; desc = r; } }
    catch (e) { out.innerHTML = `<ul class="err"><li>${esc(e.message)}</li></ul>`; return; }
    const { c, errors, avisos, diff, pisadas } = parseUpload(hojas, base);
    const dn = desc?.descartados, bloquea = errors.some((e) => /^(Hoja .*fila \d+|Configuración resultante)/.test(e));
    out.innerHTML = `${cambia ? `<h3>Nuevo horizonte</h3><p class="small">Semana 1 = ${dshort(ini)}, corte ${dshort(cor)}, ${n} semanas. Lo anterior queda en «Versiones anteriores».${desc.total ? `<br><b>Se descartan ${desc.total} cambios con fecha fuera del nuevo horizonte</b> (necesidad ${dn.necesidad}, órdenes ${dn.ordenes}, calendario ${dn.calendario}, secuencias ${dn.secuencias}, turnos ${dn.turnos}, ajustes ${dn.ajustes}, stock objetivo ${dn.stock}).` : ''}</p>` : ''}
      ${avisos.length ? `<h3>Avisos (${avisos.length}) · no impiden aplicar</h3><ul class="aviso-carga">${avisos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${errors.length ? `<h3>Errores (${errors.length})</h3><ul class="err">${errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${pisadas.length ? `<h3>Va a pisar ediciones manuales (${pisadas.length})</h3><ul class="err">${pisadas.slice(0, 20).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${S.estado === 1 && S.enviado ? htmlCambiosPlan(cambiosFrenteAEnviado(c)) : ''}
      <h3>Qué cambia frente a la versión anterior (${diff.length})</h3><ul>${diff.slice(0, 40).map((x) => `<li>${esc(x)}</li>`).join('') || '<li class="muted">Sin diferencias.</li>'}</ul>${diff.length > 40 ? `<div class="muted small">… y ${diff.length - 40} más.</div>` : ''}
      ${bloquea ? '<p class="err"><b>No se puede aplicar mientras haya errores en las filas.</b> Corrige el archivo y vuelve a cargarlo.</p>' : ''}
      <button class="primary" id="up-apply" ${(diff.length || cambia) && !bloquea ? '' : 'disabled'}>Aplicar (se conserva la versión anterior)</button>`;
    const ap = $('#up-apply');
    if (ap) ap.onclick = () => {
      if (blocked()) return;
      if (cambia && S.ops.length) return toast('Aplica o descarta los cambios del borrador antes de cambiar el horizonte.');
      S.versions.push({ when: now(), cfg: clone(S.cfg), source: S.source }); S.cfg = c; S.source = 'Archivo ' + nombre;
      if (cambia) { S.week = 0; S.alt = null; }
      S.history.unshift({ when: now(), who: autor(), what: `Carga de ${nombre} (${diff.length} diferencias${cambia ? `; horizonte desde ${dshort(ini)}, ${n} semanas` : ''})`, causa: 'Carga' });
      closeModal(); render(); toast('Archivo cargado');
    };
  };
  ['#f-ini', '#f-cor', '#f-nsem'].forEach((q) => ($(q).onchange = recalcular));
  $('#f-file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
    const rowsOf = (n) => (wb.Sheets[n] ? XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: null, raw: true }) : null);
    hojas = { necesidad: rowsOf('necesidad'), inventario_y_ordenes: rowsOf('inventario_y_ordenes'), ritmos_y_turnos: rowsOf('ritmos_y_turnos'), calendario: rowsOf('calendario') };
    nombre = f.name;
    // Por defecto: el lunes de la semana de la fecha más antigua del archivo (necesidad; si no hay, cualquier otra hoja con fechas).
    const fechas = (hs) => hs.flatMap((h) => (hojas[h] || []).map((r) => parseDate(r.fecha)).filter(Boolean));
    const todas = fechas(['necesidad']).length ? fechas(['necesidad']) : fechas(['inventario_y_ordenes', 'calendario']);
    if (todas.length) {
      const ini = mondayOf(todas.sort()[0]);
      $('#f-ini').value = ini;
      $('#f-cor').value = ini === c0.startDate ? c0.corte : ini;
    }
    recalcular();
  };
}

// ---------------- Servidor: usuarios, plan compartido y sincronización ----------------
function adoptar(est) {
  for (const k of COMPARTIDO) if (est[k] !== undefined) S[k] = est[k];
  USO.ultimo = JSON.stringify(compartido());
}
let pushT = null;
function programarPush() {
  if (!USO.usuario || JSON.stringify(compartido()) === USO.ultimo) return;
  clearTimeout(pushT); pushT = setTimeout(empujar, 300);
}
async function empujar() {
  const estado = compartido(), antes = JSON.stringify(estado);
  if (antes === USO.ultimo) return;
  const r = await llamar('PUT', 'api/estado', { rev: USO.rev, estado });
  if (r.status === 200) { USO.rev = r.json.rev; adoptar(r.json.estado); if (JSON.stringify(compartido()) !== antes) render(); }
  else if (r.status === 409) {
    // Antes de recargar la versión de la otra persona, lo tuyo se guarda: el plan que tenías como versión anterior y el borrador como escenario.
    const mio = clone(S.cfg), opsMios = clone(S.ops), semana = S.week, hora = now();
    USO.rev = r.json.rev; adoptar(r.json.estado);
    const guardado = [];
    if (JSON.stringify(mio) !== JSON.stringify(S.cfg)) { S.versions.push({ when: hora, cfg: mio, source: `Tus cambios antes del conflicto con ${r.json.por}` }); guardado.push('tu plan quedó en «Versiones anteriores»'); }
    if (opsMios.length) { S.scenarios.push({ name: `Borrador antes del conflicto (${hora})`, ops: opsMios, week: semana }); S.ops = []; S.redo = []; guardado.push('tu borrador quedó como escenario'); }
    toast(`${r.json.por} cambió el plan mientras trabajabas. Se cargó su versión${guardado.length ? '; ' + guardado.join(' y ') : ''}.`); render();
  }
  else if (r.status === 401) pantallaLogin('Tu sesión venció. Entra de nuevo.');
  else if (r.status === 403 || r.status === 400) {
    // Rechazo del servidor: se vuelve al plan vigente del servidor, el borrador (S.ops) no se toca, y el motivo se muestra en una ventana.
    const g = await llamar('GET', 'api/estado'); if (g.status === 200 && g.json.estado) { USO.rev = g.json.rev; adoptar(g.json.estado); }
    render();
    if (r.status === 400) openModal(`<h2>El servidor no aceptó el cambio</h2><p class="small">${esc(r.json?.error || 'Valores no válidos.')}</p><p class="small muted">Se volvió al plan vigente del servidor. Tu borrador de cambios sigue donde estaba${S.ops.length ? ` (${S.ops.length} sin aplicar)` : ''}.</p>`, null);
    else toast(r.json.error);
  }
  else toast(r.json?.error || 'No se pudo guardar en el servidor.');
}
async function sondear() {
  if (!USO.usuario || document.hidden || !$('#modal').hidden) return;
  const a = document.activeElement; if (a && a.closest?.('#app') && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
  const r = await llamar('GET', 'api/estado');
  if (r.status === 401) return pantallaLogin('Tu sesión venció. Entra de nuevo.');
  if (r.status !== 200 || !r.json.estado || r.json.rev <= USO.rev) return;
  if (JSON.stringify(compartido()) !== USO.ultimo) return; // hay cambios propios sin enviar: el envío resolverá el conflicto
  USO.rev = r.json.rev; adoptar(r.json.estado); toast(`Plan actualizado por ${r.json.por}`); render();
}
async function cargarEstado() {
  const g = await llamar('GET', 'api/estado');
  if (g.status !== 200) throw new Error(g.json?.error || 'No se pudo leer el plan.');
  USO.rev = g.json.rev;
  if (g.json.estado) adoptar(g.json.estado);
  else if (puedeCap('plan')) { // primera vez: Producción publica el plan inicial
    const base = buildExample();
    adoptar({ cfg: base, estado: 0, sequences: { 'Base (Ramo)': weekPattern(base) }, seqName: 'Base (Ramo)', scenarios: [], history: [], versions: [], source: 'Datos de ejemplo', oficiales: [], confirmaciones: {} });
    USO.ultimo = ''; await empujar();
  } else USO.sinPlan = true;
  if (USO.usuario.rol === 'planta' || !S.confirmante) S.confirmante = USO.usuario.nombre;
}
function pantallaLogin(msg = '') {
  USO.usuario = null; guardarToken(null);
  $('#app').innerHTML = `<div class="banner">DATOS DE EJEMPLO</div><div class="login"><h1>Ramo · Capacidad y programación</h1>
    <form id="lg"><label>Usuario</label><input id="lg-u" autocomplete="username" autofocus required><label>Clave</label><input id="lg-c" type="password" autocomplete="current-password" required>
    <button class="primary" style="margin-top:12px">Entrar</button><div class="err" id="lg-e">${esc(msg)}</div></form></div>`;
  $('#lg').onsubmit = async (e) => {
    e.preventDefault();
    const r = await llamar('POST', 'api/login', { usuario: $('#lg-u').value, clave: $('#lg-c').value });
    if (r.status !== 200) { $('#lg-e').textContent = r.json?.error || 'No se pudo entrar.'; return; }
    guardarToken(r.json.token); USO.usuario = r.json.usuario;
    try { await cargarEstado(); } catch (err) { return pantallaLogin(err.message); }
    arrancar();
  };
}
async function cargarUsuarios() { const r = await llamar('GET', 'api/usuarios'); if (r.status === 200) USO.lista = r.json.usuarios; }
function usuariosCard() {
  if (!puedeCap('usuarios')) return '';
  const l = USO.lista || [];
  return `<h2>Usuarios</h2><p class="muted small">Cada persona entra con su usuario y clave. El rol define qué puede cambiar; el servidor lo hace cumplir y firma cada cambio con el nombre real. Todo queda en el registro de auditoría del servidor.</p>
    <table><thead><tr><th>Usuario</th><th>Nombre</th><th>Rol</th><th>Planta</th><th>Estado</th><th></th></tr></thead><tbody>${l.map((u) => `<tr><td>${esc(u.usuario)}</td><td>${esc(u.nombre)}</td><td>${ROLES[u.rol]}</td><td>${esc(u.planta || '')}</td><td>${u.activo ? 'Activo' : 'Desactivado'}</td>
      <td><button data-usr-toggle="${u.usuario}|${u.activo ? 0 : 1}">${u.activo ? 'Desactivar' : 'Activar'}</button> <button data-usr-clave="${u.usuario}">Cambiar clave</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Cargando…</td></tr>'}</tbody></table>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"><input id="u-usuario" placeholder="usuario" style="width:120px"><input id="u-nombre" placeholder="Nombre" style="width:150px">
      <select id="u-rol">${Object.entries(ROLES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><input id="u-planta" placeholder="Planta (si es de planta)" style="width:170px"><input id="u-clave" type="password" placeholder="Clave (mín. 8)" style="width:140px" autocomplete="new-password"><button data-act="usr-crear">Crear usuario</button></div>
    <p class="muted small">Plantas disponibles: ${[...new Set(Object.values(S.cfg.lines).map((l) => l.planta || l.nombre))].map(esc).join(', ')}. Debe escribirse igual.</p>`;
}
async function crearUsuario() {
  const v = (i) => $(i).value.trim();
  const r = await llamar('POST', 'api/usuarios', { usuario: v('#u-usuario'), nombre: v('#u-nombre'), rol: v('#u-rol'), planta: v('#u-planta'), clave: $('#u-clave').value });
  if (r.status !== 201) return toast(r.json?.error || 'No se pudo crear.');
  toast('Usuario creado'); await cargarUsuarios(); render();
}
async function patchUsuario(u, cambios) {
  const r = await llamar('PATCH', 'api/usuarios/' + encodeURIComponent(u), cambios);
  if (r.status !== 200) return toast(r.json?.error || 'No se pudo cambiar.');
  await cargarUsuarios(); render();
}
function modalClaveUsuario(u) {
  modalForm(`Cambiar la clave de ${esc(u)}`, `<label>Clave nueva (mín. 8 caracteres)</label><input id="f-clave" type="password" autocomplete="new-password"><p class="small muted">Se cierran las sesiones abiertas de esa persona.</p>`, () => {
    const c = $('#f-clave').value; if (c.length < 8) return 'La clave debe tener al menos 8 caracteres.';
    patchUsuario(u, { clave: c });
  }, 'Cambiar');
}

function pedirAutor() {
  let guardado = null; try { guardado = sessionStorage.getItem(AUTOR_KEY); } catch {}
  if (guardado) return;
  if (MODO_PRESENTACION) { try { sessionStorage.setItem(AUTOR_KEY, new URLSearchParams(location.search).get('autor') || 'Valentina'); } catch {} return; }
  openModal(`<h2>¿Quién trabaja hoy?</h2><p class="small">Esta copia no tiene inicio de sesión: <b>cada persona escribe su nombre</b> y queda en el historial de cada cambio. Con el servidor, el nombre sale de la cuenta.</p>
    <label>Tu nombre</label><input id="f-autor" autocomplete="name" placeholder="Nombre y apellido">`, () => {
    const n = $('#f-autor').value.trim(); if (n.length < 2) return 'Escribe tu nombre.';
    try { sessionStorage.setItem(AUTOR_KEY, n); } catch {}
  }, 'Entrar');
  $('#f-autor').focus();
}
function arrancar() {
  if (USO.sinPlan) { $('#app').innerHTML = '<div class="banner">DATOS DE EJEMPLO</div><div class="empty-state"><b>El plan todavía no se ha publicado.</b><br>Producción debe entrar primero para publicarlo. <button data-act="salir">Salir</button></div>'; $('#app').onclick = (e) => e.target.closest('[data-act="salir"]') && act('salir'); return; }
  render();
  if (USO.modo === 'local') pedirAutor();
  window.__S = S; // útil para depurar
  if (USO.modo === 'servidor') setInterval(sondear, 8000);
}
(async function iniciar() {
  if (!MODO_PRESENTACION && await hayServidor()) {
    USO.modo = 'servidor';
    if (hayToken()) {
      const yo = await llamar('GET', 'api/yo');
      if (yo.status === 200) { USO.usuario = yo.json.usuario; try { await cargarEstado(); } catch { return pantallaLogin('No se pudo leer el plan.'); } return arrancar(); }
    }
    return pantallaLogin();
  }
  arrancar();
})();
