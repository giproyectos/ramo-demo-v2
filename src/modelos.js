// Cálculos de la capa opcional «Fase 2». Son cálculos reales (estadística simple), no un modelo de lenguaje ni un servicio externo.
// Se alimentan con la historia de ejemplo (src/historia.js); no son datos de Ramo.

export const mediana = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// Percentil con interpolación lineal (como numpy): p entre 0 y 1.
export function percentil(a, p) {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y), pos = (s.length - 1) * p, i = Math.floor(pos), f = pos - i;
  return i + 1 < s.length ? s[i] + f * (s[i + 1] - s[i]) : s[i];
}
// Inversa de la normal estándar (Acklam). z(0,90) = 1,2816.
export function zDeServicio(p) {
  if (!(p > 0 && p < 1)) return NaN;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  let q, r;
  if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  q = p - 0.5; r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
// Desviación robusta: σ = 1,4826 × mediana(|e − mediana(e)|).
export function sigmaRobusta(errores) { const m = mediana(errores); return 1.4826 * mediana(errores.map((e) => Math.abs(e - m))); }

// Pieza A. serie = [{pronostico, real}, …]. servicio entre 0,5 y 0,999; L en semanas.
export function sugerirCobertura(serie, { servicio = 0.9, L = 1 } = {}) {
  if (!serie || serie.length < 8) return null;
  const err = serie.map((x) => x.real - x.pronostico);
  const sigma = sigmaRobusta(err), z = zDeServicio(servicio);
  const stockSeguridad = z * sigma * Math.sqrt(L);
  const consumoDiario = serie.reduce((s, x) => s + x.real, 0) / serie.length / 7;
  if (!(consumoDiario > 0) || !Number.isFinite(stockSeguridad)) return null;
  const dias = Math.round((Math.max(0, stockSeguridad) / consumoDiario) * 10) / 10;
  const cubre = err.filter((e) => e <= stockSeguridad).length / err.length;
  return { sigma, z, stockSeguridad, consumoDiario, dias, cubre, semanas: serie.length };
}

// Pieza B. Percentil 20 del cumplimiento semanal (horas efectivas ÷ nominales): lo que se logra o supera en 8 de cada 10 semanas.
export function factorEsperado(serieLinea) {
  if (!serieLinea || !serieLinea.length) return 1;
  const f = percentil(serieLinea.map((x) => x.efectivas / x.nominal), 0.2);
  return Number.isFinite(f) && f > 0 ? Math.min(1, f) : 1;
}
export const factoresEsperados = (lineas) => Object.fromEntries(Object.entries(lineas).map(([id, s]) => [id, factorEsperado(s)]));
// Copia del plan con la capacidad esperada: solo agrega `cumplimiento` a cada línea (la nominal no se toca).
export function conCapacidadEsperada(cfg, factores) {
  const c = JSON.parse(JSON.stringify(cfg));
  for (const [id, l] of Object.entries(c.lines)) if (factores[id] != null) l.cumplimiento = factores[id];
  return c;
}

// Pieza D. ajustes = [{inicio, cambios:[{prod, dia, sentido}]}], corre(prod, dia) dice si el producto corre ese día en el plan a enviar.
export function avisosAjuste(ajustes, corre, { umbral = 0.6 } = {}) {
  const n = ajustes.length, cuenta = {};
  for (const sem of ajustes) {
    const vistos = new Set();
    for (const c of sem.cambios) { const k = `${c.prod}|${c.dia}|${c.sentido}`; if (vistos.has(k)) continue; vistos.add(k); cuenta[k] = (cuenta[k] || 0) + 1; }
  }
  return Object.entries(cuenta).map(([k, veces]) => { const [prod, dia, sentido] = k.split('|'); return { prod, dia: +dia, sentido, veces, de: n }; })
    .filter((x) => n > 0 && x.veces / n >= umbral && corre(x.prod, x.dia))
    .sort((a, b) => b.veces - a.veces);
}

// Pieza C. Pesos aprendidos de decisiones de ejemplo. Cada decisión: { alternativas: [{ extra, sinCubrir, adelantado, secuencia }], elegida }.
// Regresión logística sobre las diferencias (descartada − elegida), con regularización suave; el peso de la hora extra se fija en 3.
export const CLAVES_PESO = ['extra', 'sinCubrir', 'adelantado', 'secuencia'];
export function aprenderPesos(decisiones, { iteraciones = 4000, paso = 0.05, reg = 0.01 } = {}) {
  const ej = [];
  for (const d of decisiones || []) {
    const e = d.alternativas[d.elegida];
    if (!e) continue;
    d.alternativas.forEach((a, i) => { if (i !== d.elegida) ej.push(CLAVES_PESO.map((k) => (a[k] || 0) - (e[k] || 0))); });
  }
  if (!ej.length) return null;
  let w = CLAVES_PESO.map(() => 1);
  for (let it = 0; it < iteraciones; it++) {
    const g = w.map((x) => 2 * reg * x);
    for (const x of ej) {
      const z = w.reduce((s, wi, i) => s + wi * x[i], 0), p = 1 / (1 + Math.exp(z)); // = 1 − σ(z)
      x.forEach((xi, i) => { g[i] -= (p * xi) / ej.length; });
    }
    w = w.map((wi, i) => Math.max(0.001, wi - paso * 5 * g[i]));
  }
  const k = 3 / w[0];
  const pesos = Object.fromEntries(CLAVES_PESO.map((c, i) => [c, Math.round(w[i] * k * 10) / 10]));
  return { pesos, ejemplos: ej.length };
}
// Costo de una alternativa con unos pesos dados.
export const costoConPesos = (a, w) => CLAVES_PESO.reduce((s, k) => s + (a[k] || 0) * (w[k] || 0), 0);

// Pieza E. Promedio de las últimas n semanas para un producto y un día de la semana (0 = lunes), y cuánto se aleja un valor de él.
export function promedioDia(diario, prod, dia, n = 8) {
  const s = diario?.[prod]; if (!s || s.length < n) return null;
  const v = s.slice(-n).map((x) => x.dias[dia]);
  return v.reduce((a, b) => a + b, 0) / v.length;
}
export function desviacionContraHistoria(diario, prod, dia, valor, n = 8) {
  const m = promedioDia(diario, prod, dia, n);
  if (!(m > 0)) return null;
  return { promedio: m, pct: (valor - m) / m };
}
