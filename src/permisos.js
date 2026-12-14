// Roles y permisos. Módulo puro: lo usa el servidor para hacer cumplir las reglas y la pantalla para avisar.
export const ROLES = { admin: 'Administración', produccion: 'Producción', distribucion: 'Distribución', planta: 'Planta', direccion: 'Dirección' };
// ver · datos (necesidad, inventario, órdenes, corte) · plan (todo lo demás) · confirmar (plantas) · usuarios
const CAPS = {
  admin: ['ver', 'datos', 'plan', 'confirmar', 'usuarios'],
  produccion: ['ver', 'datos', 'plan', 'confirmar'],
  distribucion: ['ver', 'datos'],
  planta: ['ver', 'confirmar'],
  direccion: ['ver'],
};
import { validarCfg } from './validacion.js';
export const puede = (rol, cap) => !!CAPS[rol]?.includes(cap);

// Lo que se comparte entre personas. El borrador, la semana en pantalla, etc. son personales.
export const COMPARTIDO = ['cfg', 'estado', 'sequences', 'seqName', 'scenarios', 'history', 'versions', 'source', 'oficiales', 'confirmaciones', 'enviado'];
export const OPS_DATOS = ['need', 'inventory', 'orderAdd', 'orderDel', 'orderSet', 'corte'];
export const DATOS_CFG = ['need', 'inventory', 'orders', 'corte', 'editados'];

const clone = (o) => JSON.parse(JSON.stringify(o));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const esPrefijo = (corto = [], largo = []) => corto.length <= largo.length && corto.every((x, i) => igual(x, largo[i]));
const esSufijo = (corto = [], largo = []) => corto.length <= largo.length && corto.every((x, i) => igual(x, largo[largo.length - corto.length + i]));
export const plantaDeProducto = (cfg, pid) => { const p = cfg.products?.find((x) => x.id === pid); const l = p && cfg.lines?.[p.linea]; return l ? l.planta || l.nombre : null; };

// ¿Puede esta persona cambiar el estado compartido de `antes` a `despues`?
export function validarCambio(u, antes, despues) {
  const no = (motivo) => ({ ok: false, motivo });
  const rol = u.rol;
  if (!despues || typeof despues !== 'object' || !despues.cfg?.products || !despues.cfg?.lines) return no('El estado enviado no es válido.');
  if (!antes) { const m = validarCfg(despues.cfg); if (m.length) return { ok: false, invalido: true, motivo: `Valores no válidos: ${m.slice(0, 5).join(' · ')}` }; }
  if (!antes) return puede(rol, 'plan') ? { ok: true, cambios: COMPARTIDO.slice() } : no('Solo Producción puede publicar el plan por primera vez.');
  const cambios = COMPARTIDO.filter((k) => !igual(antes[k], despues[k]));
  // Valores imposibles: solo se rechaza lo que este cambio introduce, para no bloquear a nadie por datos viejos.
  if (cambios.includes('cfg')) {
    const viejos = new Set(validarCfg(antes.cfg)), nuevos = validarCfg(despues.cfg).filter((m) => !viejos.has(m));
    if (nuevos.length) return { ok: false, invalido: true, motivo: `Valores no válidos: ${nuevos.slice(0, 5).join(' · ')}` };
  }
  const falla = (k) => no(`Tu rol (${ROLES[rol]}) no puede cambiar «${k}».`);
  const soloDatos = !puede(rol, 'plan');
  for (const k of cambios) {
    if (k === 'cfg') {
      const claves = new Set([...Object.keys(antes.cfg || {}), ...Object.keys(despues.cfg || {})]);
      const tocadas = [...claves].filter((x) => !igual(antes.cfg?.[x], despues.cfg?.[x]));
      const cap = tocadas.every((x) => DATOS_CFG.includes(x)) ? 'datos' : 'plan';
      if (!puede(rol, cap)) return falla(cap === 'datos' ? 'cfg' : `cfg.${tocadas.find((x) => !DATOS_CFG.includes(x))}`);
    } else if (k === 'history') {
      if (!(puede(rol, 'plan') || puede(rol, 'datos') || puede(rol, 'confirmar'))) return falla(k);
      if (!esSufijo(antes.history, despues.history)) return no('El historial solo puede crecer: no se editan ni se borran entradas.');
    } else if (k === 'oficiales') {
      if (!puede(rol, 'plan')) return falla(k);
      if (!esPrefijo(antes.oficiales, despues.oficiales)) return no('Las versiones oficiales son inmutables: solo se pueden agregar nuevas.');
    } else if (k === 'confirmaciones') {
      if (!puede(rol, 'confirmar')) return falla(k);
      for (const c of Object.keys(antes.confirmaciones || {})) if (!(c in (despues.confirmaciones || {}))) return no('Las confirmaciones no se borran: se reconfirman.');
      if (rol === 'planta') {
        for (const c of Object.keys(despues.confirmaciones || {})) {
          if (igual(antes.confirmaciones?.[c], despues.confirmaciones[c])) continue;
          const planta = plantaDeProducto(despues.cfg, c.split('|')[1]);
          if (!planta || planta !== u.planta) return no(`Solo puedes confirmar los productos de ${u.planta || 'tu planta'}.`);
        }
      }
    } else if (k === 'versions' || k === 'source') {
      if (!puede(rol, 'plan')) {
        if (!(soloDatos && puede(rol, 'datos'))) return falla(k);
        if (k === 'versions') { const viejas = (antes.versions || []).map((v) => JSON.stringify(v)); if (!(despues.versions || []).slice(0, -1).every((v) => viejas.includes(JSON.stringify(v)))) return falla(k); }
      }
    } else if (!puede(rol, 'plan')) return falla(k);
  }
  return { ok: true, cambios };
}

// El servidor pone el nombre real de quien hizo cada cambio; lo que escriba el navegador no cuenta.
export function sellar(u, antes, despues) {
  const d = clone(despues), a = antes || {};
  const nuevas = (d.history?.length || 0) - (a.history?.length || 0);
  for (let i = 0; i < nuevas; i++) d.history[i].who = u.nombre;
  for (const k of Object.keys(d.confirmaciones || {})) if (!igual(a.confirmaciones?.[k], d.confirmaciones[k]) && u.rol === 'planta') d.confirmaciones[k].por = u.nombre;
  for (let i = (a.oficiales?.length || 0); i < (d.oficiales?.length || 0); i++) d.oficiales[i].autor = u.nombre;
  return d;
}

// Lo que se le envía a cada persona. Una planta solo recibe la necesidad, el inventario y las órdenes de sus propios productos:
// el resto no viaja por la red aunque la pantalla no lo muestre. Los demás roles reciben el estado completo.
export function filtrarParaUsuario(u, estado) {
  if (!estado || u?.rol !== 'planta') return estado;
  const propios = new Set((estado.cfg?.products || []).filter((p) => plantaDeProducto(estado.cfg, p.id) === u.planta).map((p) => p.id));
  const pick = (o) => (o ? Object.fromEntries(Object.entries(o).filter(([k]) => propios.has(k))) : o);
  const delProducto = (o) => (o ? Object.fromEntries(Object.entries(o).filter(([k]) => propios.has(k.split('|')[0]) || propios.has(k.split('|')[1]))) : o);
  const limpiar = (c) => (c ? { ...c, need: pick(c.need), inventory: pick(c.inventory), orders: pick(c.orders), stock: pick(c.stock), adjustments: delProducto(c.adjustments), editados: undefined } : c);
  return { ...estado, cfg: limpiar(estado.cfg), oficiales: (estado.oficiales || []).map((o) => ({ ...o, cfg: limpiar(o.cfg), plan: pick(o.plan) })), versions: [], scenarios: [], enviado: null };
}
// Lo único que una planta puede devolver: sus confirmaciones y el historial. El resto del estado real se conserva intacto.
export const mezclarDePlanta = (real, enviado) => ({ ...real, confirmaciones: enviado.confirmaciones, history: enviado.history });
