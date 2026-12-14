// Resumen para la reunión (RF-14): datos y documento HTML listo para proyectar o guardar como PDF. Sin DOM.
import { weekSummary, addDays, wd, DIAS_LARGO, fmt } from './engine.js';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dshort = (d) => `${+d.slice(8)} ${MESES[+d.slice(5, 7) - 1]}`;
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function datosReunion({ cfg, res, week, estado, oficiales = [], history = [], source = '', ops = 0 }) {
  const a = week * 7, inicio = addDays(cfg.startDate, a);
  const familias = [...new Set(cfg.products.map((p) => p.familia))].map((f) => {
    const prods = cfg.products.filter((p) => p.familia === f), lid = prods[0].linea, ld = res.lineDay[lid].slice(a, a + 7);
    const req = ld.reduce((s, x) => s + x.req, 0), av = ld.reduce((s, x) => s + x.avail, 0), extra = ld.reduce((s, x) => s + Math.max(0, x.req - x.avail), 0);
    const unmet = prods.reduce((s, p) => s + res.rows[p.id].slice(a, a + 7).reduce((q, r) => q + r.sinCubrir, 0), 0);
    return { familia: f, uso: av ? Math.round((req / av) * 100) : 0, libre: Math.max(0, av - req), extra, unmet };
  });
  const sinCubrir = [];
  for (const p of cfg.products) for (const r of res.rows[p.id].slice(a, a + 7)) if (r.sinCubrir > 0) sinCubrir.push({ producto: p.nombre, fecha: r.date, cantidad: r.sinCubrir, unidad: p.unidadCom || 'unidades' });
  return { semana: week + 1, inicio, fin: addDays(inicio, 6), estado, oficial: oficiales.length ? oficiales[oficiales.length - 1].n : null, fuente: source, ejemplo: /ejemplo/i.test(source),
    borrador: ops, resumen: weekSummary(res, week), familias, sinCubrir, decisiones: history.slice(0, 5) };
}

export function htmlReunion(d) {
  const N = fmt.n, H = fmt.h;
  const fam = d.familias.map((f) => `<tr><td>${esc(f.familia)}</td><td class="n">${f.uso} %</td><td class="n">${H(f.libre)} h</td><td class="n ${f.extra > 0 ? 'mal' : ''}">${H(f.extra)} h</td><td class="n ${f.unmet > 0 ? 'mal' : ''}">${N(f.unmet)}</td></tr>`).join('');
  const pend = d.sinCubrir.length ? d.sinCubrir.map((x) => `<li><b>${esc(x.producto)}</b>, ${esc(DIAS_LARGO[wd(x.fecha)])} ${dshort(x.fecha)}: ${N(x.cantidad)} ${esc(x.unidad)}</li>`).join('') : '<li class="ok">Nada sin cubrir.</li>';
  const dec = d.decisiones.length ? d.decisiones.map((h) => `<li>${esc(h.what)}<span class="m"> · ${esc(h.who)}${h.causa ? ' · ' + esc(h.causa) : ''} · ${esc(h.when)}</span></li>`).join('') : '<li class="m">Sin decisiones registradas.</li>';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Resumen · semana ${d.semana}</title><style>
@page{size:A4 landscape;margin:14mm}body{font:16px/1.4 system-ui,sans-serif;color:#1d2433;margin:0;padding:24px}
h1{font-size:26px;margin:0 0 2px}h2{font-size:17px;margin:22px 0 6px;border-bottom:2px solid #d9dde6;padding-bottom:3px}.m{color:#667}.ok{color:#17803d}.mal{color:#b3261e;font-weight:700}
table{border-collapse:collapse;width:100%}th,td{padding:6px 10px;border-bottom:1px solid #e3e6ee;text-align:left}th{font-size:13px;color:#667}.n{text-align:right}
.etq{display:inline-block;background:#eef1f8;border-radius:12px;padding:2px 10px;margin-right:6px;font-size:14px}.aviso{background:#fff3c4;border:1px solid #e0b000;padding:6px 10px;margin:10px 0}
.col{display:grid;grid-template-columns:1fr 1fr;gap:24px}ul{margin:4px 0;padding-left:20px}</style></head><body>
<h1>Capacidad y programación · semana ${d.semana}</h1>
<div class="m">Del ${dshort(d.inicio)} al ${dshort(d.fin)} · <span class="etq">${esc(d.estado)}${d.oficial ? ' · oficial v' + d.oficial : ''}</span>${d.resumen.estado === 'nocabe' ? '<span class="etq mal">Hay rojo</span>' : d.resumen.estado === 'sincalcular' ? '<span class="etq mal">No se puede calcular: falta el ritmo de ' + esc(d.resumen.sinRitmo.join(', ')) + '</span>' : '<span class="etq ok">Todo cabe</span>'}${d.resumen.estado === 'nocabe' && d.resumen.sinRitmo.length ? '<span class="etq mal">Falta el ritmo de ' + esc(d.resumen.sinRitmo.join(', ')) + '</span>' : ''}${d.borrador ? `<span class="etq">${d.borrador} cambio${d.borrador > 1 ? 's' : ''} sin aplicar</span>` : ''}</div>
${d.ejemplo ? '<div class="aviso">DATOS DE EJEMPLO: no son datos de Ramo.</div>' : ''}
<h2>Por familia</h2><table><thead><tr><th>Familia</th><th class="n">Capacidad usada</th><th class="n">Espacio libre</th><th class="n">Horas sobre la capacidad</th><th class="n">Sin cubrir</th></tr></thead><tbody>${fam}</tbody></table>
<div class="col"><div><h2>Sin cubrir</h2><ul>${pend}</ul></div><div><h2>Últimas decisiones</h2><ul>${dec}</ul></div></div>
<p class="m" style="margin-top:22px">Fuente: ${esc(d.fuente)}.</p></body></html>`;
}
