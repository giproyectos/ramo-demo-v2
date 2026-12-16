# Versiones publicadas

| Versión | Identificador del artefacto | Commit | Huella de `engine.js` (SHA-256, 12 primeros) | Líneas del motor que cambiaron |
|---|---|---|---|---|
| Anterior (nombres reales de producto) | `1797348779-73d1` | `b10bc03` | `5378a65de490` | — |
| Fase 2 (piezas A, B y D, capa opcional) | `1797351558-bc91` | `bfd139e` | `ca38d6aeacbf` | `availability()`, última línea: `return closed ? 0 : Math.max(0, h) * (l.cumplimiento ?? 1);` (más un comentario). Con `cumplimiento` ausente o 1 el resultado es idéntico. |
| Pieza 0 (periodos del stock desde la necesidad) | `1797352236-f6b0` | `8d66953` | `7e8b7c727a21` | Nuevas `periodosDeNecesidad()` y `stockResuelto()`; `stockObjetivo()` ahora llama a `stockResuelto()`; la línea del stock en las alternativas usa `stockObjetivo()`; `describeOp` agrega «(periodos de la necesidad)» al stock con ese origen. Con origen «manual» (el de siempre) el resultado es idéntico. |
| Ajustes para presentar a Ramo (nombres genéricos, turno del lunes, modo presentación) | `1797434932-7e59` | `e536e49` | `7e8b7c727a21` | Ninguna: `engine.js` no cambió |
| Capa de IA, piezas A a F | `1797438595-1116` | `97a52d7` | `7e8b7c727a21` | Ninguna: `engine.js` no cambió |

Cómo se calcula la huella: `sha256sum src/engine.js | cut -c1-12`.

## Qué comprueba que la Fase 2 apagada no cambia nada

- `test/oro.test.js` fija las cifras del demo (ponqué 1.000 = 2,5 h / 31 % y 5.000 = 12,5 h / 78 %; martes 15 de diciembre festivo: 188 %, caben 3.200, saldos −800 / −1.800 / −2.800; festivo y lunes con 2 turnos: 94 % y todo cubierto; solo la semana 7 no cabe, con 73.223 sin cubrir de Chocoramo fracción x 65 g; stock del picante 2.443 y del queso 300; casos de Fabio con 0, 50 y 200 en curso). Se escribió y pasó antes de tocar nada.
- `test/fase2.test.js` comprueba que `cumplimiento = 1` deja `lineDay` y `rows` idénticos.
- `scripts/humo.mjs` recorre festivo → alternativa con causa → enviar → Ajustado → Oficial → nueva versión con la Fase 2 apagada y encendida, sin errores de consola ni NaN en ninguna pestaña.
