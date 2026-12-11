// Cliente del servidor del demo. Si no hay servidor (por ejemplo, la app publicada como página estática), la app trabaja en local.
let token = null;
try { token = sessionStorage.getItem('ramo-token'); } catch {}
export const hayToken = () => !!token;
export function guardarToken(t) {
  token = t;
  try { t ? sessionStorage.setItem('ramo-token', t) : sessionStorage.removeItem('ramo-token'); } catch {}
}
export async function hayServidor() {
  try {
    const r = await fetch('api/salud', { cache: 'no-store' });
    return r.ok && (await r.json())?.servidor === true;
  } catch { return false; }
}
export async function llamar(metodo, ruta, cuerpo) {
  try {
    const r = await fetch(ruta, { method: metodo, cache: 'no-store', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    let json = null; try { json = await r.json(); } catch {}
    return { status: r.status, json };
  } catch { return { status: 0, json: { error: 'Sin conexión con el servidor.' } }; }
}
