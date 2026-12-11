# Ramo · Demo «Capacidad y programación»

Demo para Producción: plan de producción (cuánto producir), capacidad (cabe o no) y programación (secuencia, turnos, paradas) con borrador, escenarios y carga de archivo. Todo corre en el navegador, sin servidor ni compilación.

```bash
npm start        # sirve en http://localhost:8080
npm run servidor  # modo multiusuario (ver DECISIONES.md); admin con RAMO_ADMIN_CLAVE
npm test         # pruebas del motor de cálculo (Node 20+)
```

- `src/engine.js` — cálculo (sin DOM): ventana de cobertura, neteo, capacidad, saldo, alertas, cambios en borrador.
- `src/data.js` — datos de ejemplo.
- `src/app.js` — pantallas y eventos.
- `src/versiones.js`, `src/confirmacion.js` — versiones oficiales y confirmación de plantas.
- `test/permisos.test.js`, `test/servidor.test.js` — roles y servidor (login, permisos, conflictos, auditoría).
- `test/versiones.test.js` — versiones oficiales, comparación y confirmación.
- `test/alternativas.test.js` — alternativas calculadas.
- `test/datos.test.js` — edición de datos de entrada y horizonte móvil.
- `test/engine.test.js` — los ejemplos de la sección 6.6 de la especificación y varias pruebas de aceptación de la sección 9.
- `DECISIONES.md` — qué se asumió donde la especificación decía «Confirmar».
- `vendor/` — SheetJS (Apache-2.0), para leer y escribir Excel.
