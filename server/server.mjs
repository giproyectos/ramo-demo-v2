// Servidor del demo: sirve la app y guarda el plan compartido, con usuarios y roles. Solo módulos de Node.
// Uso:  RAMO_ADMIN_CLAVE=... node server/server.mjs      (HOST, PORT y RAMO_DATA son opcionales)
// Detrás de HTTPS (proxy inverso) para uso real: las contraseñas y los tokens viajan en cada petición.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validarCambio, sellar, puede, ROLES, filtrarParaUsuario, mezclarDePlanta } from '../src/permisos.js';
import { validarCfg } from '../src/validacion.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };
const PUBLICO = [/^\/$/, /^\/index\.html$/, /^\/styles\.css$/, /^\/src\/[\w.-]+\.js$/, /^\/vendor\/[\w.-]+\.js$/];

const hashClave = (clave, sal) => crypto.scryptSync(clave, sal, 64).toString('hex');
const nuevoUsuario = ({ usuario, nombre, rol, planta = '', clave }) => {
  const sal = crypto.randomBytes(16).toString('hex');
  return { usuario, nombre, rol, planta, sal, hash: hashClave(clave, sal), activo: true };
};
const publico = (u) => ({ usuario: u.usuario, nombre: u.nombre, rol: u.rol, planta: u.planta, activo: u.activo });

export function crearServidor({ dataDir, raiz = path.join(AQUI, '..'), adminClave, bloqueoMs = 60000, maxFallos = 5, confiarProxy = false, ttlMs = 8 * 3600 * 1000, maxBytes = 30 * 1024 * 1024 } = {}) {
  fs.mkdirSync(dataDir, { recursive: true });
  const fU = path.join(dataDir, 'usuarios.json'), fE = path.join(dataDir, 'estado.json'), fA = path.join(dataDir, 'auditoria.jsonl');
  const leer = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const escribir = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o)); fs.renameSync(f + '.tmp', f); };
  const auditar = (e) => fs.appendFileSync(fA, JSON.stringify({ cuando: new Date().toISOString(), ...e }) + '\n');

  let usuarios = leer(fU) || [];
  let claveInicial = null;
  if (!usuarios.length) {
    claveInicial = adminClave || crypto.randomBytes(9).toString('base64url');
    usuarios = [nuevoUsuario({ usuario: 'admin', nombre: 'Administración', rol: 'admin', clave: claveInicial })];
    escribir(fU, usuarios);
  }
  let est = leer(fE) || { rev: 0, estado: null, por: '', cuando: '' };
  const sesiones = new Map(), fallos = new Map(), fallosUsuario = new Map();
  const vista = (u, e) => (e.estado ? { ...e, estado: filtrarParaUsuario(u, e.estado) } : e);
  const ipDe = (req) => (confiarProxy && req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress);

  const json = (res, code, obj) => { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(b); };
  const cuerpo = (req) => new Promise((ok, mal) => {
    let n = 0; const partes = [];
    req.on('data', (c) => { n += c.length; if (n > maxBytes) { mal(Object.assign(new Error('Cuerpo demasiado grande'), { code: 413 })); req.destroy(); } else partes.push(c); });
    req.on('end', () => { try { ok(partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {}); } catch { mal(Object.assign(new Error('JSON no válido'), { code: 400 })); } });
    req.on('error', mal);
  });
  const quien = (req) => {
    const t = (req.headers.authorization || '').replace(/^Bearer /, '');
    const s = sesiones.get(t);
    if (!s || s.exp < Date.now()) { sesiones.delete(t); return null; }
    const u = usuarios.find((x) => x.usuario === s.usuario && x.activo);
    return u ? { u, token: t } : null;
  };

  async function api(req, res, ruta) {
    const m = req.method;
    if (m === 'GET' && ruta === '/api/salud') return json(res, 200, { servidor: true });
    if (m === 'POST' && ruta === '/api/login') {
      const b = await cuerpo(req), nombre = String(b.usuario || '').trim().toLowerCase(), clave = String(b.clave || '');
      // Dos candados: por usuario y dirección (frena a quien adivina) y por usuario a secas, con un umbral 4 veces mayor
      // (frena un ataque repartido). Así un intruso no deja fuera a la persona de siempre cuando entra desde otra dirección.
      const k = nombre + '|' + ipDe(req), f = fallos.get(k), fu = fallosUsuario.get(nombre);
      if ((f && f.hasta > Date.now()) || (fu && fu.hasta > Date.now())) return json(res, 429, { error: 'Demasiados intentos. Espera un momento e inténtalo de nuevo.' });
      const u = usuarios.find((x) => x.usuario === nombre);
      const bueno = u && u.activo && crypto.timingSafeEqual(Buffer.from(hashClave(clave, u.sal), 'hex'), Buffer.from(u.hash, 'hex'));
      if (!bueno) {
        const n = (f?.n || 0) + 1; fallos.set(k, { n, hasta: n >= maxFallos ? Date.now() + bloqueoMs : 0 });
        const nu = (fu?.n || 0) + 1; fallosUsuario.set(nombre, { n: nu, hasta: nu >= maxFallos * 4 ? Date.now() + bloqueoMs : 0 });
        auditar({ evento: 'login_fallido', usuario: nombre });
        return json(res, 401, { error: 'Usuario o clave incorrectos.' });
      }
      fallos.delete(k); fallosUsuario.delete(nombre);
      const token = crypto.randomBytes(32).toString('hex');
      sesiones.set(token, { usuario: u.usuario, exp: Date.now() + ttlMs });
      auditar({ evento: 'login', usuario: u.usuario });
      return json(res, 200, { token, usuario: publico(u) });
    }
    const ses = quien(req);
    if (!ses) return json(res, 401, { error: 'Inicia sesión.' });
    const { u } = ses;
    if (m === 'POST' && ruta === '/api/logout') { sesiones.delete(ses.token); return json(res, 200, { ok: true }); }
    if (m === 'GET' && ruta === '/api/yo') return json(res, 200, { usuario: publico(u) });
    if (m === 'GET' && ruta === '/api/estado') return json(res, 200, vista(u, est));
    if (m === 'PUT' && ruta === '/api/estado') {
      const b = await cuerpo(req);
      if (b.rev !== est.rev) return json(res, 409, { error: 'Otra persona cambió el plan mientras trabajabas.', ...vista(u, est) });
      const porPlanta = u.rol === 'planta' && est.estado;
      const v = validarCambio(u, porPlanta ? filtrarParaUsuario(u, est.estado) : est.estado, b.estado);
      if (!v.ok) { auditar({ evento: 'cambio_rechazado', usuario: u.usuario, motivo: v.motivo }); return json(res, 403, { error: v.motivo }); }
      const nuevo = porPlanta ? mezclarDePlanta(est.estado, b.estado) : b.estado;
      const malos = validarCfg(nuevo?.cfg);
      if (malos.length) { auditar({ evento: 'cambio_invalido', usuario: u.usuario, motivo: malos[0] }); return json(res, 400, { error: `Valores no válidos: ${malos.slice(0, 5).join(' · ')}` }); }
      const sellado = sellar(u, est.estado, nuevo);
      est = { rev: est.rev + 1, estado: sellado, por: u.nombre, cuando: new Date().toISOString() };
      escribir(fE, est);
      auditar({ evento: 'cambio', usuario: u.usuario, rol: u.rol, rev: est.rev, claves: v.cambios });
      return json(res, 200, vista(u, est));
    }
    if (ruta.startsWith('/api/usuarios')) {
      if (!puede(u.rol, 'usuarios')) return json(res, 403, { error: 'Solo Administración gestiona usuarios.' });
      if (m === 'GET' && ruta === '/api/usuarios') return json(res, 200, { usuarios: usuarios.map(publico) });
      const valida = (b, nuevo) => {
        if (b.rol !== undefined && !ROLES[b.rol]) return 'Rol no válido.';
        if (b.clave !== undefined && String(b.clave).length < 8) return 'La clave debe tener al menos 8 caracteres.';
        if (nuevo && !/^[a-z0-9._-]{3,30}$/.test(b.usuario || '')) return 'El usuario debe tener de 3 a 30 letras minúsculas, números, punto, guion o guion bajo.';
        if (nuevo && !String(b.nombre || '').trim()) return 'Escribe el nombre.';
        if (nuevo && b.rol === 'planta' && !String(b.planta || '').trim()) return 'Un usuario de planta necesita su planta.';
        return null;
      };
      if (m === 'POST' && ruta === '/api/usuarios') {
        const b = await cuerpo(req); b.usuario = String(b.usuario || '').toLowerCase().trim();
        const e = valida(b, true) || (!b.clave ? 'Escribe una clave.' : !b.rol ? 'Elige el rol.' : null);
        if (e) return json(res, 400, { error: e });
        if (usuarios.some((x) => x.usuario === b.usuario)) return json(res, 409, { error: 'Ese usuario ya existe.' });
        usuarios.push(nuevoUsuario(b)); escribir(fU, usuarios); auditar({ evento: 'usuario_creado', por: u.usuario, usuario: b.usuario, rol: b.rol });
        return json(res, 201, { usuario: publico(usuarios.at(-1)) });
      }
      const mm = /^\/api\/usuarios\/([a-z0-9._-]+)$/.exec(ruta);
      if (m === 'PATCH' && mm) {
        const t = usuarios.find((x) => x.usuario === mm[1]); if (!t) return json(res, 404, { error: 'No existe ese usuario.' });
        const b = await cuerpo(req), e = valida(b, false); if (e) return json(res, 400, { error: e });
        if (t.usuario === u.usuario && (b.activo === false || (b.rol && b.rol !== 'admin'))) return json(res, 400, { error: 'No puedes quitarte tu propio acceso de administración.' });
        for (const k of ['nombre', 'rol', 'planta']) if (b[k] !== undefined) t[k] = String(b[k]).trim();
        if (t.rol === 'planta' && !t.planta) return json(res, 400, { error: 'Un usuario de planta necesita su planta.' });
        if (b.activo !== undefined) { t.activo = !!b.activo; if (!t.activo) for (const [k, s] of sesiones) if (s.usuario === t.usuario) sesiones.delete(k); }
        if (b.clave) { t.sal = crypto.randomBytes(16).toString('hex'); t.hash = hashClave(String(b.clave), t.sal); for (const [k, s] of sesiones) if (s.usuario === t.usuario) sesiones.delete(k); }
        escribir(fU, usuarios); auditar({ evento: 'usuario_cambiado', por: u.usuario, usuario: t.usuario, campos: Object.keys(b).filter((k) => k !== 'clave').concat(b.clave ? ['clave'] : []) });
        return json(res, 200, { usuario: publico(t) });
      }
    }
    return json(res, 404, { error: 'No existe.' });
  }

  function estatico(req, res, ruta) {
    let r = ruta === '/' ? '/index.html' : ruta;
    if (!PUBLICO.some((re) => re.test(r))) { res.writeHead(404); return res.end('No existe'); }
    const f = path.join(raiz, r);
    if (!f.startsWith(path.resolve(raiz) + path.sep)) { res.writeHead(404); return res.end('No existe'); }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); return res.end('No existe'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(data);
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (ruta.startsWith('/api/')) return await api(req, res, ruta);
      if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
      return estatico(req, res, ruta);
    } catch (e) {
      if (!res.headersSent) json(res, e.code === 413 || e.code === 400 ? e.code : 500, { error: e.code === 413 || e.code === 400 ? e.message : 'Error del servidor.' });
    }
  });
  return { server, claveInicial, close: () => new Promise((ok) => server.close(ok)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dataDir = process.env.RAMO_DATA || path.join(AQUI, '..', 'data');
  const { server, claveInicial } = crearServidor({ dataDir, adminClave: process.env.RAMO_ADMIN_CLAVE, confiarProxy: process.env.RAMO_PROXY === '1' });
  const port = +(process.env.PORT || 8080), host = process.env.HOST || '127.0.0.1';
  server.listen(port, host, () => {
    console.log(`Ramo demo en http://${host}:${port}  (datos en ${dataDir})`);
    if (claveInicial && !process.env.RAMO_ADMIN_CLAVE) console.log(`Usuario «admin» creado. Clave inicial (se muestra una sola vez): ${claveInicial}`);
  });
}
