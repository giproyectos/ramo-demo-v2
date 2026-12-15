import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearServidor } from '../server/server.mjs';
import { buildExample } from '../src/data.js';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let srv, base, dir;
const tokens = {};
const llamar = async (metodo, ruta, cuerpo, token) => {
  const r = await fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, json: j };
};
const clone = (o) => JSON.parse(JSON.stringify(o));
const estadoBase = () => ({ cfg: buildExample(), estado: 0, sequences: {}, seqName: 'x', scenarios: [], history: [], versions: [], source: 'Datos de ejemplo', oficiales: [], confirmaciones: {} });

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ramo-'));
  srv = crearServidor({ dataDir: dir, raiz: RAIZ, adminClave: 'clave-admin-123', bloqueoMs: 400, maxFallos: 3 });
  await new Promise((ok) => srv.server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${srv.server.address().port}`;
  const a = await llamar('POST', '/api/login', { usuario: 'admin', clave: 'clave-admin-123' });
  tokens.admin = a.json.token;
  for (const [usuario, rol, planta] of [['miguel', 'produccion', ''], ['daniel', 'distribucion', ''], ['jefe.bloques', 'planta', 'Planta Ponqués'], ['jefe.maiz', 'planta', 'Planta Pasabocas'], ['alejandro', 'direccion', '']]) {
    const c = await llamar('POST', '/api/usuarios', { usuario, nombre: usuario.toUpperCase(), rol, planta, clave: 'clave-' + usuario + '-1' }, tokens.admin);
    assert.equal(c.status, 201, usuario);
    tokens[usuario] = (await llamar('POST', '/api/login', { usuario, clave: 'clave-' + usuario + '-1' })).json.token;
  }
});
after(async () => { await srv.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('Salud y autenticación', async () => {
  assert.deepEqual((await llamar('GET', '/api/salud')).json, { servidor: true });
  assert.equal((await llamar('GET', '/api/estado')).status, 401);
  assert.equal((await llamar('GET', '/api/estado', null, 'inventado')).status, 401);
  assert.equal((await llamar('POST', '/api/login', { usuario: 'miguel', clave: 'mala' })).status, 401);
  const yo = await llamar('GET', '/api/yo', null, tokens.miguel);
  assert.equal(yo.json.usuario.rol, 'produccion');
  assert.equal(yo.json.usuario.hash, undefined); // nunca se expone el hash
});

test('Las claves no se guardan en claro', () => {
  const txt = fs.readFileSync(path.join(dir, 'usuarios.json'), 'utf8');
  assert.ok(!txt.includes('clave-admin-123') && !txt.includes('clave-miguel-1'));
  assert.ok(txt.includes('"hash"') && txt.includes('"sal"'));
});

test('Antes de publicar no hay plan; solo Producción publica la primera vez', async () => {
  assert.equal((await llamar('GET', '/api/estado', null, tokens.alejandro)).json.estado, null);
  const e = estadoBase();
  assert.equal((await llamar('PUT', '/api/estado', { rev: 0, estado: e }, tokens.alejandro)).status, 403);
  assert.equal((await llamar('PUT', '/api/estado', { rev: 0, estado: e }, tokens.daniel)).status, 403);
  const r = await llamar('PUT', '/api/estado', { rev: 0, estado: e }, tokens.miguel);
  assert.equal(r.status, 200); assert.equal(r.json.rev, 1);
});

test('Todos leen el plan publicado', async () => {
  for (const t of ['alejandro', 'daniel', 'jefe.bloques']) assert.equal((await llamar('GET', '/api/estado', null, tokens[t])).json.rev, 1);
});

test('A3: el servidor rechaza con 400 valores imposibles (negativos, texto, enormes, turnos raros)', async () => {
  const cur = (await llamar('GET', '/api/estado', null, tokens.miguel)).json;
  const casos = [
    ['necesidad negativa', (e) => { e.cfg.need.bloque['2026-12-14'].cedi = -5; }],
    ['necesidad de un billón', (e) => { e.cfg.need.bloque['2026-12-14'].cedi = 1e12; }],
    ['necesidad en texto', (e) => { e.cfg.need.bloque['2026-12-14'].cedi = 'abc'; }],
    ['ritmo «abc»', (e) => { e.cfg.lines.bloques.ritmo = 'abc'; }],
    ['ritmo cero', (e) => { e.cfg.lines.bloques.ritmo = 0; }],
    ['turnos fraccionarios', (e) => { e.cfg.lines.bloques.turnos[0] = 1.5; }],
    ['inventario de 1e12', (e) => { e.cfg.inventory.bloque = 1e12; }],
    ['9 turnos', (e) => { e.cfg.lines.bloques.turnos[0] = 9; }],
    ['horas de parada −3', (e) => { e.cfg.calendar.push({ date: '2026-12-15', line: 'bloques', tipo: 'parada', horas: -3 }); }],
    ['extensión de 30 horas', (e) => { e.cfg.calendar.push({ date: '2026-12-15', line: 'bloques', tipo: 'extension', horas: 30 }); }],
    ['cobertura de 400 días', (e) => { e.cfg.stock.bloque = { default: { metodo: 'cobertura', diasCobertura: 400 } }; }],
  ];
  for (const [nombre, f] of casos) {
    const e = clone(cur.estado); f(e);
    const r = await llamar('PUT', '/api/estado', { rev: cur.rev, estado: e }, tokens.miguel);
    assert.equal(r.status, 400, nombre);
    assert.match(r.json.error, /no válidos/i, nombre);
  }
  assert.equal((await llamar('GET', '/api/estado', null, tokens.miguel)).json.rev, cur.rev, 'nada se guardó');
});

test('B3: una planta solo recibe la necesidad, inventario y órdenes de sus productos (no de otras plantas)', async () => {
  const comp = (await llamar('GET', '/api/estado', null, tokens.miguel)).json.estado, mia = (await llamar('GET', '/api/estado', null, tokens['jefe.bloques'])).json.estado;
  assert.ok(Object.keys(comp.cfg.need).length > 3);
  assert.deepEqual(Object.keys(mia.cfg.need).sort(), ['bloque', 'ramito', 'torta']);
  assert.ok(Object.keys(mia.cfg.inventory).every((k) => ['bloque', 'ramito', 'torta'].includes(k)) && Object.keys(mia.cfg.inventory).length > 0);
  assert.equal(mia.cfg.need['choco-u'], undefined);
  assert.deepEqual(mia.versions, []); assert.deepEqual(mia.scenarios, []);
  assert.equal(JSON.stringify(mia).includes('Tostacos Picante 200 g') && JSON.stringify(mia.cfg.need).includes('picante'), false);
});

test('B3: lo que una planta guarda no borra del servidor la necesidad de las demás', async () => {
  const cur = (await llamar('GET', '/api/estado', null, tokens['jefe.bloques'])).json;
  const e = clone(cur.estado); e.history.unshift({ when: 'hoy', who: 'x', what: 'nota de planta', causa: 'Prueba' });
  const r = await llamar('PUT', '/api/estado', { rev: cur.rev, estado: e }, tokens['jefe.bloques']);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const completo = (await llamar('GET', '/api/estado', null, tokens.miguel)).json.estado;
  assert.ok(completo.cfg.need['choco-u'] && Object.keys(completo.cfg.need).length > 3, 'la necesidad de otras plantas sigue en el servidor');
  assert.equal(completo.history[0].what, 'nota de planta');
  assert.equal(completo.history[0].who, 'JEFE.BLOQUES');
  // y no puede colar un cambio de necesidad ajena
  const e2 = clone(r.json.estado); e2.cfg.need.bloque['2026-12-14'] = { cedi: 5 };
  assert.equal((await llamar('PUT', '/api/estado', { rev: r.json.rev, estado: e2 }, tokens['jefe.bloques'])).status, 403);
});

test('Distribución cambia la necesidad, pero no el plan; Dirección no cambia nada', async () => {
  const cur = (await llamar('GET', '/api/estado', null, tokens.daniel)).json;
  const ok = clone(cur.estado); ok.cfg.need.bloque['2026-12-14'].cedi = 1500;
  const r = await llamar('PUT', '/api/estado', { rev: cur.rev, estado: ok }, tokens.daniel);
  assert.equal(r.status, 200);
  const mal = clone(r.json.estado); mal.estado = 3;
  const r2 = await llamar('PUT', '/api/estado', { rev: r.json.rev, estado: mal }, tokens.daniel);
  assert.equal(r2.status, 403); assert.match(r2.json.error, /Distribución/);
  const r3 = await llamar('PUT', '/api/estado', { rev: r.json.rev, estado: ok }, tokens.alejandro);
  assert.equal(r3.status, 200); // sin diferencias: no cambia nada, el lector puede "guardar" lo mismo
  const mal4 = clone(r.json.estado); mal4.cfg.inventory.torta = 1;
  assert.equal((await llamar('PUT', '/api/estado', { rev: (await llamar('GET', '/api/estado', null, tokens.alejandro)).json.rev, estado: mal4 }, tokens.alejandro)).status, 403);
});

test('Conflicto: si otra persona cambió antes, devuelve 409 con el plan actual', async () => {
  const cur = (await llamar('GET', '/api/estado', null, tokens.miguel)).json;
  const a = clone(cur.estado); a.source = 'A';
  assert.equal((await llamar('PUT', '/api/estado', { rev: cur.rev, estado: a }, tokens.miguel)).status, 200);
  const b = clone(cur.estado); b.source = 'B';
  const r = await llamar('PUT', '/api/estado', { rev: cur.rev, estado: b }, tokens.miguel);
  assert.equal(r.status, 409);
  assert.equal(r.json.estado.source, 'A');
  assert.equal(r.json.rev, cur.rev + 1);
});

test('El servidor firma el historial con el nombre real, aunque el navegador mienta', async () => {
  const cur = (await llamar('GET', '/api/estado', null, tokens.miguel)).json;
  const e = clone(cur.estado); e.history.unshift({ when: 'x', who: 'Alejandro', what: 'Cambio', causa: 'Otra' });
  const r = await llamar('PUT', '/api/estado', { rev: cur.rev, estado: e }, tokens.miguel);
  assert.equal(r.json.estado.history[0].who, 'MIGUEL');
});

test('Planta confirma lo suyo (con su nombre) y no lo de otra planta', async () => {
  const cur = (await llamar('GET', '/api/estado', null, tokens['jefe.bloques'])).json;
  const e = clone(cur.estado); e.confirmaciones['2026-12-14|bloque'] = { plan: 6000, cant: 6000, motivo: '', por: 'Otro', when: 't' };
  const r = await llamar('PUT', '/api/estado', { rev: cur.rev, estado: e }, tokens['jefe.bloques']);
  assert.equal(r.status, 200); assert.equal(r.json.estado.confirmaciones['2026-12-14|bloque'].por, 'JEFE.BLOQUES');
  const e2 = clone(r.json.estado); e2.confirmaciones['2026-12-14|picante'] = { plan: 1, cant: 1, motivo: '', por: 'x', when: 't' };
  const r2 = await llamar('PUT', '/api/estado', { rev: r.json.rev, estado: e2 }, tokens['jefe.bloques']);
  assert.equal(r2.status, 403); assert.match(r2.json.error, /Planta Ponqués/);
});

test('Una versión oficial no se puede modificar ni borrar, ni siquiera siendo Administración', async () => {
  let cur = (await llamar('GET', '/api/estado', null, tokens.miguel)).json;
  const e = clone(cur.estado); e.oficiales.push({ id: '2026-12-14-v1', n: 1, nota: 'ok', autor: 'x' });
  const r = await llamar('PUT', '/api/estado', { rev: cur.rev, estado: e }, tokens.miguel);
  assert.equal(r.status, 200); assert.equal(r.json.estado.oficiales[0].autor, 'MIGUEL');
  const mod = clone(r.json.estado); mod.oficiales[0].nota = 'cambiada';
  assert.equal((await llamar('PUT', '/api/estado', { rev: r.json.rev, estado: mod }, tokens.admin)).status, 403);
  const del = clone(r.json.estado); del.oficiales = [];
  assert.equal((await llamar('PUT', '/api/estado', { rev: r.json.rev, estado: del }, tokens.admin)).status, 403);
});

test('Gestión de usuarios: solo Administración; valida y no permite duplicados', async () => {
  assert.equal((await llamar('GET', '/api/usuarios', null, tokens.miguel)).status, 403);
  assert.equal((await llamar('POST', '/api/usuarios', { usuario: 'x1', nombre: 'X', rol: 'direccion', clave: 'clave-larga-1' }, tokens.miguel)).status, 403);
  assert.equal((await llamar('POST', '/api/usuarios', { usuario: 'ana', nombre: 'Ana', rol: 'direccion', clave: 'corta' }, tokens.admin)).status, 400);
  assert.equal((await llamar('POST', '/api/usuarios', { usuario: 'ana', nombre: 'Ana', rol: 'jefe', clave: 'clave-larga-1' }, tokens.admin)).status, 400);
  assert.equal((await llamar('POST', '/api/usuarios', { usuario: 'ana', nombre: 'Ana', rol: 'planta', clave: 'clave-larga-1' }, tokens.admin)).status, 400); // falta la planta
  assert.equal((await llamar('POST', '/api/usuarios', { usuario: 'miguel', nombre: 'M', rol: 'direccion', clave: 'clave-larga-1' }, tokens.admin)).status, 409);
  const l = await llamar('GET', '/api/usuarios', null, tokens.admin);
  assert.ok(l.json.usuarios.length >= 6 && l.json.usuarios.every((u) => !u.hash && !u.sal));
});

test('Desactivar o cambiar la clave cierra las sesiones de esa persona', async () => {
  await llamar('POST', '/api/usuarios', { usuario: 'temporal', nombre: 'Temporal', rol: 'direccion', clave: 'clave-temporal-1' }, tokens.admin);
  const t = (await llamar('POST', '/api/login', { usuario: 'temporal', clave: 'clave-temporal-1' })).json.token;
  assert.equal((await llamar('GET', '/api/yo', null, t)).status, 200);
  await llamar('PATCH', '/api/usuarios/temporal', { clave: 'otra-clave-nueva-1' }, tokens.admin);
  assert.equal((await llamar('GET', '/api/yo', null, t)).status, 401);
  const t2 = (await llamar('POST', '/api/login', { usuario: 'temporal', clave: 'otra-clave-nueva-1' })).json.token;
  await llamar('PATCH', '/api/usuarios/temporal', { activo: false }, tokens.admin);
  assert.equal((await llamar('GET', '/api/yo', null, t2)).status, 401);
  assert.equal((await llamar('POST', '/api/login', { usuario: 'temporal', clave: 'otra-clave-nueva-1' })).status, 401);
});

test('El administrador no puede quitarse su propio acceso', async () => {
  assert.equal((await llamar('PATCH', '/api/usuarios/admin', { activo: false }, tokens.admin)).status, 400);
  assert.equal((await llamar('PATCH', '/api/usuarios/admin', { rol: 'direccion' }, tokens.admin)).status, 400);
});

test('Tras varios intentos fallidos se bloquea el acceso un rato', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await llamar('POST', '/api/login', { usuario: 'alejandro', clave: 'x' + i })).status, 401);
  assert.equal((await llamar('POST', '/api/login', { usuario: 'alejandro', clave: 'clave-alejandro-1' })).status, 429);
  await new Promise((ok) => setTimeout(ok, 500));
  assert.equal((await llamar('POST', '/api/login', { usuario: 'alejandro', clave: 'clave-alejandro-1' })).status, 200);
});

test('Solo se sirven los archivos de la app', async () => {
  const get = (r) => fetch(base + r).then((x) => x.status);
  assert.equal(await get('/'), 200);
  assert.equal(await get('/src/engine.js'), 200);
  assert.equal(await get('/styles.css'), 200);
  assert.equal((await fetch(base + '/src/engine.js')).headers.get('content-type'), 'text/javascript; charset=utf-8');
  for (const r of ['/server/server.mjs', '/data/usuarios.json', '/package.json', '/.git/config', '/DECISIONES.md', '/test/engine.test.js', '/src/../package.json', '/%2e%2e/package.json']) assert.equal(await get(r), 404, r);
});

test('Todo queda en la auditoría', () => {
  const l = fs.readFileSync(path.join(dir, 'auditoria.jsonl'), 'utf8').trim().split('\n').map((x) => JSON.parse(x));
  const ev = new Set(l.map((x) => x.evento));
  for (const e of ['login', 'login_fallido', 'cambio', 'cambio_rechazado', 'usuario_creado', 'usuario_cambiado']) assert.ok(ev.has(e), e);
  assert.ok(l.every((x) => x.cuando));
  assert.ok(!JSON.stringify(l).includes('clave-'));
});

test('El estado sobrevive a reiniciar el servidor', async () => {
  const antes = (await llamar('GET', '/api/estado', null, tokens.miguel)).json.rev;
  const s2 = crearServidor({ dataDir: dir, raiz: RAIZ, adminClave: 'otra-que-no-cuenta' });
  await new Promise((ok) => s2.server.listen(0, '127.0.0.1', ok));
  const b2 = `http://127.0.0.1:${s2.server.address().port}`;
  const lg = await (await fetch(b2 + '/api/login', { method: 'POST', body: JSON.stringify({ usuario: 'miguel', clave: 'clave-miguel-1' }) })).json();
  const e = await (await fetch(b2 + '/api/estado', { headers: { Authorization: 'Bearer ' + lg.token } })).json();
  assert.equal(e.rev, antes);
  assert.equal(s2.claveInicial, null); // no recrea al administrador
  await s2.close();
});

test('B3: un ataque repartido bloquea al usuario, pero uno desde otra dirección no deja fuera a la persona de siempre', async () => {
  const srv2 = crearServidor({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'ramo2-')), raiz: RAIZ, adminClave: 'clave-admin-123', bloqueoMs: 400, maxFallos: 2, confiarProxy: true });
  await new Promise((ok) => srv2.server.listen(0, '127.0.0.1', ok));
  const b2 = `http://127.0.0.1:${srv2.server.address().port}`;
  const login = (ip, clave) => fetch(b2 + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ usuario: 'admin', clave }) }).then((r) => r.status);
  try {
    for (let i = 0; i < 2; i++) assert.equal(await login('10.0.0.9', 'mala' + i), 401);
    assert.equal(await login('10.0.0.9', 'clave-admin-123'), 429, 'el atacante queda bloqueado en su dirección');
    assert.equal(await login('10.0.0.5', 'clave-admin-123'), 200, 'el dueño entra desde otra dirección');
    for (let i = 0; i < 8; i++) await login('10.0.1.' + i, 'mala' + i);
    assert.equal(await login('10.0.0.5', 'clave-admin-123'), 429, 'si el ataque se reparte entre direcciones, se bloquea al usuario');
  } finally { await srv2.close(); }
});
