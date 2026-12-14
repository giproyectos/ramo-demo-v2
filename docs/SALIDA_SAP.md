# Salida a SAP por archivos (RF-13)

Estado: **preparada con un formato provisional.** No hay conexión a SAP. Ramo debe definir el formato real; cuando lo haga, solo cambia `src/sap.js` (columnas, separador, códigos y numeración de órdenes).

## Qué hace

Desde **Versiones oficiales → Salida a SAP** se generan, para una versión oficial:

- **Un CSV por planta** (`SAP_<planta>_<semana>-v<n>.csv`) con una fila por orden:
  - `CREAR`: la orden provisional de la versión nueva (producto, fecha, cantidad del *plan final*, unidad).
  - `BORRAR`: la orden de la versión anterior que cambió o desapareció, con su número de orden anterior.
  - Lo que no cambió entre versiones no se toca: SAP ya tiene esa orden.
  - Solo se comparan las fechas que están en las dos versiones; lo que queda fuera del horizonte común ni se borra ni se crea.
- **Un manifiesto** (`SAP_manifiesto_<id>.json`) con filas, crear, borrar y **huella SHA-256** de cada archivo.
- **Auditoría:** cada generación queda en el historial con la versión, el conteo y el comienzo de cada huella (y en modo servidor, con el nombre real del usuario).

Los archivos son **deterministas**: la misma versión oficial produce siempre los mismos bytes y la misma huella. Por eso solo se generan desde versiones oficiales (inmutables).

## Formato provisional

Separador `;`, fin de línea CRLF, UTF-8 sin BOM. Columnas:

`accion;planta;linea;codigo_producto;producto;fecha;cantidad;unidad;orden_provisional;version;reemplaza_version`

- `orden_provisional`: `P-<id versión>-<producto>-<aaaammdd>`, por ejemplo `P-2026-12-07-v1-bloque-20261207`.
- `codigo_producto`: código interno de la demo (o `codigoSap` del producto si existiera).
- Las celdas que empiezan por `=`, `+`, `-` (no numérico) o `@` se neutralizan para evitar la inyección de fórmulas al abrir en Excel.

## Qué tiene que decir Ramo (preguntas abiertas)

1. ¿Qué formato recibe SAP o la persona que carga las órdenes: CSV, IDoc, BAPI, plantilla de carga? ¿Con qué columnas, separador y codificación?
2. ¿Códigos de producto y de planta/centro en SAP? (equivalencias con los de la app, ver RF-02)
3. ¿Cómo se numeran las órdenes provisionales y cómo se identifican para borrarlas?
4. ¿La cantidad es el plan final (lo que cabe) o lo planeado? Hoy se envía el plan final.
5. ¿Las unidades de medida de SAP coinciden con las comerciales (unidades, paquetes, kg)?
6. ¿Quién genera y quién carga? ¿Hace falta aprobación antes de la salida?

## Limitaciones

- No se conecta a SAP; los archivos se descargan y se cargan a mano o con el proceso que Ramo defina.
- «Descargar todos» dispara varias descargas; el navegador puede pedir permiso.
- Se asume que la versión anterior en la lista de oficiales es la que SAP tiene cargada. Si se saltó una versión sin enviarla, habría que comparar contra la última enviada realmente (hoy no se lleva registro de qué se envió).
