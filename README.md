# Ramo · Demo «Capacidad y programación»

Demo para Producción: plan de producción (cuánto producir), capacidad (cabe o no) y programación (secuencia, turnos, paradas) con borrador, escenarios y carga de archivo. Todo corre en el navegador, sin servidor ni compilación.

```bash
npm start        # sirve en http://localhost:8080
npm run servidor  # modo multiusuario (ver DECISIONES.md); admin con RAMO_ADMIN_CLAVE
npm run lint      # revisa la sintaxis
npm run test:e2e   # recorre el guion de la demo en un navegador (requiere Playwright)
npm test         # pruebas del motor de cálculo (Node 20+)
```

- `src/engine.js` — cálculo (sin DOM): ventana de cobertura, neteo, capacidad, saldo, alertas, cambios en borrador.
- `src/data.js` — datos de ejemplo.
- `src/app.js` — pantallas y eventos.
- `src/versiones.js`, `src/confirmacion.js` — versiones oficiales y confirmación de plantas.
- `ejemplos/` — archivos Excel con los datos modelados de la demo (`ramo_datos_modelados.xlsx` reproduce la demo sin cambios; `ramo_datos_con_cambios.xlsx` trae una demanda, un inventario, una orden y un calendario distintos para ver el resumen de diferencias). Se regeneran con `node scripts/generar-ejemplos.mjs`.
- `test/sap.test.js` — salida a SAP (formato provisional).
- `test/alertas.test.js`, `test/vocabulario.test.js`, `test/contraste.test.js` — alertas por causa, vocabulario único y contraste.
- `test/horizonte.test.js`, `test/reporte.test.js` — horizonte móvil y resumen para la reunión.
- `test/ejemplos.test.js` — comprueba que esos archivos cargan bien.
- `test/permisos.test.js`, `test/servidor.test.js` — roles y servidor (login, permisos, conflictos, auditoría).
- `test/versiones.test.js` — versiones oficiales, comparación y confirmación.
- `test/alternativas.test.js` — alternativas calculadas.
- `test/datos.test.js` — edición de datos de entrada y horizonte móvil.
- `test/engine.test.js` — los ejemplos de la sección 6.6 de la especificación y varias pruebas de aceptación de la sección 9.
- `DECISIONES.md` — qué se asumió donde la especificación decía «Confirmar».
- `vendor/` — SheetJS (Apache-2.0), para leer y escribir Excel.


## Guion de la demo

`docs/GUION_DEMO.md` — recorrido de 10 minutos. Se arranca con `?demo=guion`.

## Licencia

Pendiente: GI Proyectos debe definir la licencia del repositorio (SheetJS lleva la suya en `vendor/xlsx.LICENSE`).

## Modo presentación

Por defecto la app oculta lo interno: la pestaña «Por confirmar con Ramo», la «Confirmación de plantas», la Salida a SAP y el servidor con sus usuarios. Con `?interno=1` en la dirección vuelve todo (constante `MODO_PRESENTACION` en `src/app.js`). Las pruebas de interfaz usan `?interno=1`; `node test/e2e/presentacion.mjs` revisa el modo presentación.
