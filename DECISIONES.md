# Decisiones tomadas para construir el demo

Se construyó sobre la especificación «Ramo · Demo Capacidad y programación» (7 dic 2026).
Donde la especificación dejaba un **[Confirmar]**, se tomó el valor estándar de abajo. Todo es configurable o fácil de cambiar en `src/engine.js` y `src/data.js`.

## Decididas por el equipo (11 dic)

| Tema | Decisión |
| --- | --- |
| Dónde se restan las órdenes en curso (6.3) | **Versión del 11 nov**: la necesidad del CEDI ya descontó solo el inventario del CEDI y el plan de producción resta las órdenes en curso, una sola vez. Es lo que usa la fórmula, los ejemplos de 6.6 y las pruebas. Si Ramo trabaja como el 13 nov, se marca «La necesidad ya descuenta las órdenes en curso» en Configuración → Reglas y el plan deja de restarlas (y de sumarlas al saldo). |
| Revisión con Fabio (concepto y secuenciación) | Se omite. La secuencia y el material faltante se resuelven en **Capacidad y programación**, como dice el documento. |
| Quién calcula el plan de producción | **Esta herramienta** (se mantiene el cálculo del plan en el demo). |
| Preguntas a Ramo (sección 11) | Se asume el estándar, ver abajo. |

## Valores estándar asumidos (sección 11)

| # | Pregunta | Se asume |
| --- | --- | --- |
| 5 | ¿La necesidad ya descuenta órdenes en curso? | No (ver arriba). |
| 6 | «Única» / «Compartida» | Única: la familia usa su propia línea y cuadrilla. Compartida: varios productos comparten línea y cuadrilla (Bloque, Torta, Ramito). Solo informativo. |
| 7 | ¿La necesidad ya viene desplazada frente a la venta? | Sí: se usa tal cual llega, sin desplazarla. |
| 8 | ¿Lo producido un día cubre ese mismo día? | Sí (coincide con los ejemplos de 6.6). |
| 9 | Reparto unidad / x5 cuando no cabe | Se corre primero la presentación de mayor prioridad (x5) y se recorta la unidad. Es la prioridad editable de cada producto. Lo recortado queda como pendiente y se recupera en la siguiente corrida. |
| 10 | Tiempos de cambio y aseo | 0 (no se modelan en el demo). |
| 11 | Quién confirma por planta | Fase 2, no implementado. |
| 12 | ¿Pendiente del corte = órdenes en curso? | Sí: se carga como orden en curso y no se cuenta dos veces. |
| 13 | Regla de stock objetivo | Cantidad fija en cero; editable por producto y semana, con la opción de días de cobertura. |
| 14 | Criterio de sacrificio | Prioridad editable por producto; por defecto el orden de la semana base. |
| 1–4 | Datos reales | Datos de ejemplo (franja fija en todas las pantallas). |

## Datos de ejemplo
- Semana base de 5.1 tomada de «Esquemas de Producción».
- Chocoramo: 29.000 u/h y 3 turnos de 6,33 h efectivas (114 h por semana / 18 turnos). Sábado cubre sábado y domingo.
- Ritmos inventados: Ponqués 400 u/h (el del ejemplo de 6.6), Maíz 620 kg/h (rango de Maicitos).
- Necesidades diarias inventadas, con una semana de promoción de Chocoramo (S7) que sale en rojo.
- Turnos de Ponqués: 1 el primer día de cada producto y 2 el segundo, como en el ejemplo de 6.6.

## Alcance construido (fase 1)
Plan de producción, capacidad y programación, configuración, ventana de carga con diferencias, escenarios, resumen para la reunión y exportación a Excel.
**No incluido:** alternativas (fase 2), confirmación de plantas (fase 2), órdenes provisionales y roles (fase 3).

## Edición de datos y horizonte móvil (auditoría funcional, hallazgos F1 y F3)
- **Datos de entrada en pantalla** (pestaña nueva «Datos de entrada»): necesidad por producto, día y flujo; inventario en planta; órdenes en curso (agregar, cambiar, quitar) y fecha de corte. Cada cambio entra al **borrador** con su valor anterior, se puede deshacer y se aplica con causa, igual que el resto. La vigencia no los repite semana a semana.
- **Abrir semana siguiente** (botón en la cabecera): cierra la semana 1 y desplaza el horizonte siete días.
  - El inventario de arranque es el **saldo proyectado** al cierre de la semana que se cierra. Puede ser negativo: es el pendiente por cubrir, y la siguiente corrida lo recupera. Hay que corregirlo con el inventario real.
  - Se descartan órdenes, festivos, cambios de secuencia, turnos y ajustes de fechas pasadas.
  - La necesidad de la nueva última semana se copia de la anterior o se deja vacía, a elección. Lo copiado es un supuesto: se debe reemplazar por la necesidad real.
  - Guarda la versión anterior (restaurable) y deja el plan de la semana nueva en «Inicial». Funciona también desde «Oficial».
  - Pide aplicar o descartar el borrador antes de abrir.

## Alternativas calculadas (auditoría, hallazgo F2)
En «Capacidad y programación», el panel **Alternativas** busca cambios cuando la semana tiene rojo. Se trabaja de a una familia (cada una tiene su línea).
- **Cómo funciona:** genera opciones, aplica cada una sobre una copia, recalcula el plan completo y se queda con las que **mejoran esa familia esa semana** (al menos un día menos en rojo o 5 % menos de horas por encima) **sin empeorar el resto del horizonte**. Muestra hasta tres, de tipos distintos, con el antes y el después. Nada se aplica solo: «Probar en el borrador» las pasa al borrador, donde se aplican con causa como cualquier cambio.
- **Los seis tipos** (los que dijo usar Miguel): agregar turno; extender horas; cambiar la secuencia (mover un producto, intercambiar dos, invertir la familia); agregar una corrida (o abrir un día sin producción con un turno); pasar un turno entre líneas de la misma cuadrilla; y repartir la recuperación en varias semanas.
- **Repartir la recuperación:** sube el stock objetivo de forma escalonada en las semanas anteriores, sin pasar de lo que cada una puede producir de más. Adelantar día a día no sirve: el plan descuenta el inventario en cada corrida, así que solo cuenta la última corrida.
- **Límites que se asumieron [Confirmar con Ramo]:** máximo 24 h por línea y día, y máximo 4 h de extensión por día (`LIMITES` en `src/engine.js`). Las horas extra **requieren aprobación**: al aplicarlas se pide quién las aprueba y queda en el historial.
- **Qué no hace:** no combina cambios (si un solo cambio no alcanza, lo dice y se pueden sumar dos a mano), no conoce costos ni disponibilidad real de personal, y «cuadrilla» solo tiene efecto cuando dos líneas comparten cuadrilla (en los datos de ejemplo no ocurre).


## Plan oficial numerado y confirmación de plantas (auditoría, hallazgos F5 y F7)
**Versiones oficiales** (`src/versiones.js`)
- Al pasar el plan de «Ajustado» a «Oficial» se guarda una **copia numerada e inmutable** (v1, v2… por semana) con la nota que escribas. La etiqueta «Plan vN» se ve siempre en Plan de producción.
- «Crear nueva versión» abre la v siguiente sin tocar la oficial anterior. «Versiones oficiales» lista todas y **compara** dos cualesquiera, o una contra el plan en trabajo: qué cambió en el plan final (por producto y día), qué cambió en la necesidad y qué semanas quedan en rojo antes y después. Si los horizontes difieren (se abrió una semana), solo se comparan las fechas en común.
- La inmutabilidad es por diseño: ninguna pantalla edita ni borra una versión oficial. Vive en el navegador de cada persona, igual que lo demás (ver F4).

**Confirmación de plantas** (`src/confirmacion.js`, pestaña «Confirmación de plantas»)
- **Se abre solo con el plan «Ajustado» u «Oficial»** [Confirmar con Ramo qué estado cuenta como cerrado]. Antes de eso la pestaña está bloqueada y no se puede exportar por planta.
- Por planta y producto: planeado (el plan final de la semana, lo que cabe), confirmado y diferencia. «Confirmar 100 %» o «Otra cantidad» con motivo obligatorio; también «Confirmar todo al 100 %» por planta. Cada confirmación guarda **quién**, cuándo y por qué, y va al historial. «Confirma» es un nombre o cargo escrito a mano [Confirmar con Ramo quién confirma y a qué nivel].
- Una confirmación **menor** genera una alerta en Capacidad y programación («segunda ronda»). Si el plan cambia después, la confirmación queda **«por reconfirmar»** y también alerta.
- «Exportar por planta» genera un Excel con una hoja por planta (plan por día, planeado, confirmado, diferencia, estado, quién y motivo).
- La **planta de cada línea** es un dato inventado (Planta Chocoramo, Planta Ponqués, Planta Pasabocas); se edita en Configuración.
- No incluido: lo entregado contra lo confirmado (seguimiento posterior).

- Siguen sin resolverse: usuarios compartidos (requieren servidor) y el formato real de carga (requiere un archivo real de Ramo).

## Usuarios, roles y servidor (auditoría, hallazgos F11 y F12)

Hay dos modos. **Local** (`npm start`, o el artefacto publicado): un solo usuario, datos en el navegador. **Servidor** (`RAMO_ADMIN_CLAVE=... npm run servidor`): varios usuarios con clave, un único plan compartido.

| Rol | Ver | Datos de entrada | Plan y escenarios | Confirmar plantas | Usuarios |
|---|---|---|---|---|---|
| Administrador | sí | sí | sí | sí | sí |
| Producción | sí | sí | sí | sí | no |
| Distribución | sí | sí | no | no | no |
| Planta | sí (solo su planta) | no | no | solo la suya | no |
| Dirección | sí | no | no | no | no |

- Los permisos se comprueban en el cliente (para no mostrar lo que no se puede hacer) **y en el servidor** (`src/permisos.js`, `validarCambio`), que es el que manda.
- El servidor firma con el nombre real del usuario: historial, confirmaciones y versiones oficiales. El historial y las versiones oficiales solo crecen (no se pueden reescribir).
- Conflictos: control de concurrencia por revisión (`rev`). Si dos personas guardan a la vez, la segunda recibe un aviso, se carga la versión de la primera y debe repetir su cambio. Cada 8 s el cliente consulta si hay cambios de otros.
- El borrador (cambios sin aplicar) es personal; solo el plan aplicado se comparte.
- Claves con scrypt; sesiones de 8 h en memoria; límite de intentos de acceso; registro de auditoría `auditoria.jsonl`. Datos en `RAMO_DATA` (por defecto `data/`): `usuarios.json`, `estado.json`, `auditoria.jsonl`.
- Primera ejecución: crea el usuario `admin` (con `RAMO_ADMIN_CLAVE` o una clave aleatoria que se imprime una sola vez).

**Límites conocidos:** un solo proceso; las sesiones se pierden al reiniciar; el estado se guarda como un documento entero (sin fusión fina); el servidor escucha en HTTP, así que en uso real debe ir detrás de un proxy con HTTPS. Falta decidir dónde se aloja.

## Archivos de ejemplo (mientras no haya formato real de Ramo)

La carga de Excel usa un formato propio (cuatro hojas: necesidad, inventario_y_ordenes, ritmos_y_turnos, calendario). Los archivos de `ejemplos/` se generan desde los datos modelados para mostrar que la carga funciona. Cuando Ramo confirme que la lógica les sirve y entregue datos reales, se adapta el lector a su formato (RF-02).

## Especificación de la fase 2 (11 dic): estado

- **Hecho:** RF-01 (semana de inicio, corte y número de semanas al cargar; lo de fuera de horizonte se descarta con recuento), RF-03 (edición de datos; lo editado se marca «editado» y la carga avisa si lo va a pisar), RF-04, RF-05 (`npm run test:e2e`), RF-07 (alternativas con costo de pesos editables en Configuración, criterios A/B/C, «Ver efecto» sobre la grilla y «Cargar como borrador»), RF-08, RF-09, RF-10, RF-11, RF-12, RF-14 (resumen para la reunión: imprimir/PDF o descargar documento), RF-13 en formato provisional (CSV por planta con crear y borrar, huella SHA-256, manifiesto y registro en el historial).
- **Pendiente de datos o de decisión:** RF-00 (decidir el modelo de reparto con Producción; el material para la reunión está en `docs/RF00_DECISION_MODELO_REPARTO.md`; mientras tanto se mantiene la ventana de cobertura), RF-02 (formato real de Ramo), licencia (la define GI Proyectos) y RF-13 queda **preparado con formato provisional** (ver `docs/SALIDA_SAP.md`); falta el formato real de Ramo.
- **Costo de las alternativas:** `horas extra × 3 + horas por encima de la capacidad × 12 + días adelantados × 1 + cambios de secuencia × 0,5`. Son supuestos, no costos de Ramo. «Días adelantados» cuenta 7 por cada semana de stock objetivo que se sube.
- Las alternativas nunca violan una regla de planta vigente (día no permitido, no el mismo día); hay pruebas que fallan si se quita esa comprobación.
- Las alternativas se escogen así: la mejor de cada tipo; si hay más tipos que lugares, una por criterio (A menos cambios, B menos horas extra, C menos inventario adelantado), completando por menor costo.
- La promoción de S7 se bajó de +35 % a +18 % para que la historia tenga una salida razonable.

## Mejora de interfaz (documento «Boost UX/UI»)

- **Hecho:** A (titular de la semana: veredicto, próxima semana que no cabe, estado de la carga y cambios sin aplicar; se anuncia a lectores de pantalla), B1 (el banner ya no repite «datos de ejemplo»), B3 (la pestaña de plantas ya está activa), B4 (saldo solo cuando no está en verde), B5 (números abreviados con el exacto al pasar el cursor), B6 (escala de rojo en tres intensidades en celdas, chips y franja), B7 (símbolos ✓/✗ en la franja), B8 (se conserva el desplazamiento al redibujar), B9 y D4 (el estado es una pastilla con tooltip de efectos y un botón al siguiente), B10 (dos acciones principales y el resto en «Más»), C (vocabulario único, `docs/VOCABULARIO.md` y una prueba que falla si vuelve un término retirado), D1 (alertas agrupadas por causa y gravedad, con «Ver alternativas»), D2 (detalle con el resumen primero y el desglose por corrida plegado), D3 (doble clic en el Plan abre Capacidad), D5 y D6 (ya hechos con RF-03 y RF-14).
- **Accesibilidad:** celdas alcanzables con Tab, flechas para moverse, Enter para abrir el detalle, foco visible, `aria-label` en las celdas y en los botones de turnos, contraste mínimo 4,5:1 (prueba automática de los colores) y texto mínimo de 12 px. Aviso de «herramienta de escritorio» por debajo de 900 px.
- **No hecho:** la medición con personas (sección 7 del documento) y la vista móvil de solo lectura. El redibujado sigue siendo con `innerHTML`; se conserva el desplazamiento, pero un campo en edición pierde el foco al redibujar.
- Los colores `--mut`, `--ok`, `--warn` y `--gray` se oscurecieron para cumplir el contraste.
- «Última carga» se muestra como fuente + fecha de la última acción del historial; el historial guarda la fecha como texto, no como hora real.

## Revisión del 14 de diciembre («Arreglos»)

- **A1 · «Sin ritmo» ya no se ve como «Cabe».** `weekSummary` devuelve `estado`: `cabe`, `nocabe` o `sincalcular` (gris, símbolo «?»), más la lista `sinRitmo`. Si hay rojo y además falta un ritmo, se muestra el rojo y se avisa aparte el ritmo faltante. El titular, la franja de semanas, el encabezado del plan y el resumen de la reunión usan los tres veredictos.
- **A2 · Los estados del plan están amarrados a una acción.** Enviar a Distribución guarda una copia (`enviado`: fecha, autor, nota, plan por producto y día) y descarga el archivo. «Ajustado» exige revisar los cambios frente a lo enviado (también salen al cargar un archivo) o declarar que Distribución no cambió nada. Se puede devolver un estado con causa obligatoria. Cada paso queda en el historial con el nombre real. Pasar de estado exige no tener cambios en el borrador.
- **A3 · Validación única** (`src/validacion.js`, sin DOM) para pantalla, carga de archivo y servidor: necesidad y órdenes ≥ 0 y ≤ 100 millones, ritmo > 0 o vacío, turnos enteros de 0 a 6, factor > 0, prioridad entera ≥ 1, pesos ≥ 0. El **inventario sí puede ser negativo** (es lo que quedó sin cubrir la semana anterior), con el mismo tope en valor absoluto. Un valor más de 10 veces mayor que el máximo de los 28 días vecinos pide confirmación («¿Seguro?»). El servidor responde 400 con el motivo. Los campos de cantidad usan texto con separador de miles (1.250) y leen la convención de Colombia.
- **B1 · Autor.** Sin servidor, la app pide el nombre una vez por sesión y lo usa en el historial; ninguna entrada dice «Producción» por defecto.
- **B2 · Archivo para Distribución.** Una hoja por semana (producto, familia, unidad, días, total, sin cubrir), la hoja `sin_cubrir` y, si hay versión anterior (lo enviado o la oficial previa), la hoja `diferencias`. También se descarga una versión oficial con la misma estructura. La estructura sigue siendo provisional hasta tener el Excel real (pregunta D2).
- **B3 · Servidor.** Una planta solo recibe necesidad, inventario y órdenes de sus productos; lo que guarda se mezcla con el estado real (solo confirmaciones e historial). El bloqueo de inicio de sesión tiene dos candados: usuario y dirección (5 fallos) y usuario a secas (20 fallos), así un intruso en otra dirección no deja fuera a la persona de siempre. Con `RAMO_PROXY=1` se usa la primera dirección de `X-Forwarded-For`.
- **B4.** La última semana del horizonte lleva una nota: depende de datos que todavía no están cargados.
- **B5.** Cada alternativa dice qué queda sin cubrir (por producto, dentro de su familia) y avisa si traslada el faltante a otro producto.
- **B6.** Ante un conflicto (409), antes de recargar se guarda tu plan como versión anterior y tu borrador como escenario.
- **C.** La cuadrilla de cada línea se edita en Configuración: para ver la alerta de «una cuadrilla en dos líneas a la vez» basta poner el mismo nombre a Bloques y a Maíz (no se dejó así en el ejemplo porque la alerta saldría en todas las semanas y taparía la historia del guion). La promoción de S7 se recalibró de +35 % a +18 % para que la historia tenga salida; es un dato de ejemplo y así se dice en la demo.
- **Pendiente de Ramo** (sección 5 del documento): D1 a D12.

## Segunda revisión del 14 de diciembre

- **P1.** `validarCambio` (permisos) llama a `validarCfg` y rechaza lo que el cambio introduce (se comparan los errores con los del estado anterior, para no culpar por datos viejos). El servidor lo hereda y responde 400. Antes la verificación estaba duplicada en el servidor.
- **P2.** La carga valida cada fila de `ritmos_y_turnos` (turnos 0 a 6, ritmo mayor que cero) con hoja y fila, y corre `validarCfg` sobre el resultado. Con errores de fila no se puede aplicar.
- **P3.** En la hoja de inventario, el inventario puede ser negativo; necesidad y órdenes no. La plantilla lleva una nota que lo explica. Prueba de ida y vuelta tras abrir una semana con rojo.
- **P4.** `validarOp` cubre paradas y extensiones (horas de 0 a 24), ajustes de cantidad y stock objetivo.
- **P5.** Las ventanas son diálogos modales: el foco entra, Tab no sale, Escape cancela y el foco vuelve al botón que las abrió. Cancelar el «¿Seguro?» devuelve la celda a su valor (probado en el recorrido de extremo a extremo).
- **P6.** Pruebas nuevas: tres casos de la sección 6.6 y el festivo del lunes (`test/caso66.test.js`), validación en sus límites, ida y vuelta de la plantilla, estados del plan en el recorrido de extremo a extremo.
- Lo que sigue abierto son las decisiones D1 a D12. La prueba de uso con una persona que no haya construido la herramienta sigue pendiente.

## Comportamientos a tener presentes
- El saldo usa lo que **cabe**, no lo planificado (ejemplo del martes festivo: rojo desde el jueves).
- Dentro de una ventana, las órdenes en curso se restan completas aunque entren más tarde que la necesidad del primer día (fórmula de 6.3); por eso puede verse un saldo negativo el día de la corrida si la orden llega después.
- Los cambios aplicados con vigencia de varios meses repiten movimientos de secuencia, turnos y paradas semana a semana; los ajustes de cantidad solo valen para la semana.

## Pendientes de interfaz y servidor (14 de diciembre, tercera revisión)

- **Error «Elige la causa»:** el mensaje de cualquier ventana se borra en cuanto la persona cambia o escribe un campo.
- **Oficial con semanas en rojo:** el paso a Oficial muestra el mismo aviso que el envío a Distribución (semanas en rojo y unidades sin cubrir por producto). Solo informa, no bloquea.
- **Semana oficial:** campos deshabilitados y atenuados en Plan, Capacidad, Datos y Configuración (la pestaña de confirmación de plantas sigue activa), más un aviso fijo «Semana oficial vN — solo lectura» con el botón «Crear nueva versión». El toast queda solo como respaldo.
- **Rechazo 400 del servidor:** el cliente vuelve a leer el plan vigente, conserva el borrador y muestra el motivo en una ventana (antes solo un toast).
- **Servidor:** pruebas directas al endpoint con inventario de 1e12, 9 turnos, horas de parada −3, extensión de 30 h y cobertura de 400 días; todas dan 400 (se suman a las que ya existían).
- **Pantallas angostas:** una sola columna, la tabla del plan se desplaza hacia el lado y la barra de borrador deja de tapar el contenido (antes una regla posterior anulaba la columna única).
- **Umbral del aviso de valor raro (1.4):** sin respuesta de Ramo, se deja «más de ×10» (un valor exactamente ×10 no avisa).

## Pulido para el demo (15 de diciembre)

- **Reiniciar demo:** además del botón de Configuración, hay uno discreto al pie de la barra lateral (solo sin servidor). Pide confirmación, borra el trabajo guardado y vuelve a datos de ejemplo, estado Inicial y «Versiones oficiales (0)». Conserva el nombre de quien trabaja y las respuestas de la página «Por confirmar con Ramo».
- **Semana oficial:** además de los campos, se deshabilitan los botones que cambian algo (turnos, parada o festivo, alternativas, cargar como borrador, aplicar, deshacer, cargar archivo, etc.). Siguen activos navegar, el resumen, exportar y «Crear nueva versión».
- **Por confirmar con Ramo (06):** lista D1–D12 con pregunta, qué cambia y un campo de respuesta y de quién respondió; se guarda en el navegador (`ramo-preguntas`), se exporta a Excel o se copia como texto. Notas «Supuesto · D1» (titular), «Supuesto · D8» (pesos de costo) y «Provisional · D9» (Salida a SAP).
- **1280×720:** la rejilla de capacidad muestra seis de los siete días sin desplazarse (el domingo queda a un desplazamiento), con la columna lateral más angosta.
- Revisado: sin números inventados con el ritmo vacío, foco visible con Tab en todos los controles, Escape cierra las ventanas, sin textos cortados en alertas.

- **Animación:** la entrada animada ocurre solo al abrir la app; al cambiar de pestaña el contenido aparece de inmediato. La página «Por confirmar con Ramo» usa el mismo título y encabezados alineados a la izquierda que las demás.

## Ajustes tras las llamadas con Fabio (15 de diciembre)

- **Stock por cobertura:** consumo diario = suma de los periodos ÷ días totales de esos periodos; objetivo = consumo diario × días de cobertura. `diasPeriodo` pasa a `diasTotales` (por defecto 7 × periodos; los datos guardados con `diasPeriodo` se convierten a `diasPeriodo × periodos`). Sin periodos da 0. El panel del producto muestra «Objetivo fijo · Objetivo por cobertura».
- **Datos de ejemplo:** stock de seguridad en Tostacos Picante 200 g (cobertura, 3 periodos, 21 días, 3 días) y Tostacos Picante 12 x 25 g (fijo, 300). No se puso en Chocoramo ni en Bloques porque movería las cifras del guion, como preveía el documento.
- **Causas nuevas:** «Falta de material de empaque», «Avería de máquina», «Poca gente disponible».
- **Fecha del demo:** `START` y `corte` pasan al lunes 14 de diciembre de 2026; el festivo del guion es el martes 15. Se regeneraron los archivos de `ejemplos/`.
- **Lenguaje:** «Plantilla según Ramo (secuencia)» en Configuración. «Descargar plantilla» (el archivo de Excel para cargar) se dejó igual: es otro concepto.
- **Flujo:** el selector ya estaba solo en Datos de entrada; se agregó la línea «La necesidad llega por flujo; el plan trabaja con el total».

## Nombres de producto reales de Ramo (15 de diciembre)

Solo cambian textos (nombres, formatos, familias, líneas, plantas y cuadrillas); los ids, ritmos, turnos, necesidades e inventarios no se tocaron. Las familias son ahora Chocoramo, Ponqués y Pasabocas. La carga de archivos acepta el id o el nombre nuevo. Se agregó en Datos de entrada la línea «Los nombres de producto son de Ramo; las cantidades, ritmos y turnos son de ejemplo». No hay materiales ni listas de insumos: el demo no calcula materiales.
- **Archivo de referencia:** `node scripts/generar-referencia.mjs` escribe `ejemplos/ramo_datos_modelados_referencia.xlsx` (productos, líneas, necesidad por semana, inventario, stock objetivo y parámetros) para consulta; el que se carga en la app sigue siendo `ramo_datos_modelados.xlsx`.

## Fase 2: capa opcional con historia de ejemplo (15 de diciembre)

- **Interruptor** «Fase 2: propuesta con IA (simulada)» en la barra lateral, apagado por defecto. Su estado vive solo en memoria: no entra en los datos del plan, el historial ni las versiones oficiales, y «Reiniciar demo» (que recarga la página) lo apaga.
- **Historia de ejemplo** (`src/historia.js`): determinística, 52 semanas antes del corte, inventada, sin cifras de Ramo. Tiene demanda pronosticada y real de Tostacos Picante 200 g y de Ramo Achiras 6 x 17 g, cumplimiento por línea y doce semanas de «enviado vs ajustado».
- **A · cobertura sugerida** (panel del producto): σ robusta del error semanal, z del nivel de servicio (90 % por defecto, editable), plazo de reposición de una semana; días sugeridos = stock de seguridad ÷ consumo diario. «Usar sugerencia» crea la operación de stock en el borrador con la nota «Sugerido por el modelo (historia de ejemplo)»; las unidades salen de la fórmula de siempre. El porcentaje «Cubre el X % de las semanas» es el que realmente se cumple en la historia, no el nivel pedido.
- **B · capacidad esperada** (Capacidad y programación): factor = percentil 20 del cumplimiento por línea; se aplica como `cumplimiento` de la línea sobre una copia del plan. «Cabe, sin margen» se decide en la vista comparando la corrida nominal con la esperada; el motor no tiene estados nuevos. Los exportes, el resumen para la reunión y los avisos de envío siguen usando la capacidad nominal.
- **D · aviso de ajustes de Distribución** (modal «Enviar»): casos con 60 % o más de las últimas 12 semanas que corren ese día en el plan; no bloquea.
- Cada pieza lleva la etiqueta «Cálculo real · historia de ejemplo». No hay métricas de precisión.
- La validación de «días de cobertura» ahora admite una decimal (antes solo enteros) porque la sugerencia se da con una decimal.
- Fuera de esta entrega, como se pidió: pesos de costo aprendidos, anomalías con temporada, asistente de lenguaje, pronóstico de demanda y probabilidades por celda.

## Pieza 0: periodos del stock tomados de la necesidad (15 de diciembre)

- En el panel de stock objetivo, con el método «Días de cobertura», hay un selector «Periodos: Manual | Tomar de la necesidad». Por defecto es «Manual» y el stock de ejemplo sigue manual (picante 2.443, queso fijo 300).
- Con «Tomar de la necesidad»: N.º de periodos (3 por defecto), días totales = N × 7 (editables) y los periodos son la necesidad total (cuatro flujos) de la semana del cálculo y las N − 1 siguientes; cada semana recalcula con su propia ventana. Al final del horizonte se usan las semanas que hay y semanas × 7 días; sin necesidad, el objetivo es 0.
- Modelo de datos: el valor del stock puede llevar `origen` («manual» | «necesidad») y `nPeriodos`; sin esos campos es manual. Los periodos escritos a mano se conservan al cambiar a «necesidad» y volver.
- Con la pieza A de la Fase 2, «Usar sugerencia» respeta el origen: con «necesidad» solo cambia los días de cobertura.

## Ajustes para presentar a Ramo (16 dic 2026)

- **Motor intacto:** `engine.js` no cambió (huella `7e8b7c727a21`); los casos de `test/oro.test.js`, `caso66.test.js` y `engine.test.js` dan lo mismo.
- **Chocoramo, lunes:** turnos `[1,3,3,3,3,3,0]` (6:00 a 14:00, 6,3 h). El motor solo produce el día que se necesita, así que con un turno el lunes la necesidad del lunes de Chocoramo (20 % de un día normal) tuvo que bajar; con 35 % la semana 8 quedaba en rojo por el arrastre de la 7. Con 20 % la semana 7 sigue siendo la única en rojo con 73.223 sin cubrir, como en el guion. La carga del lunes de Chocoramo en S1 es 50 %, no más alta que antes: es un supuesto que Ramo debe confirmar.
- **Nombres genéricos:** Chocoramo Unidad / x5, Bloque, Torta, Ramito, Maíz Picante / Queso / Natural; líneas «Bloques y tortas» y «Maíz». Los identificadores no cambian. La franja «Datos de ejemplo» dice que productos, cantidades, ritmos y turnos son de ejemplo.
- **Modo presentación** por defecto; `?interno=1` lo apaga. Oculta las dos pestañas internas, la Salida a SAP y el servidor. En modo presentación el rótulo «Supuesto · D1» queda solo como «Supuesto».
- **IA:** interruptor «Propuestas de la IA · con historial de ejemplo», apagado al abrir, sin la palabra «Fase 2». Cada tarjeta dice «Calculado con el historial de ejemplo de las últimas semanas»; las alternativas dicen «Costo con pesos supuestos». Toda sugerencia pasa por el borrador con vista del efecto (`pushOp` / «Cargar como borrador»).
- **Carga de Excel:** productos inexistentes se omiten con un aviso («Avisos», no bloquea) y el resto se aplica; los errores de número siguen bloqueando.
- **Pantalla de 1.280 px:** entre 901 y 1.699 px el panel lateral pasa debajo de la tabla; se ven los siete días y «Semana».
- **Preguntas nuevas D13–D15** en la pestaña interna.

## Capa de IA, piezas A a F (16 dic 2026)

- **A:** la historia de ejemplo se recalibró (σ de Maíz Picante 0,35 y de Maíz Natural 0,22): Picante sugiere 3,2 días con servicio de 90 % y Natural 1,9.
- **2.B:** las alternativas quedan siempre visibles como «Alternativas del motor». Con la IA encendida cada una muestra «con tus pesos habituales pasa del puesto X al Y».
- **2.C:** en modo presentación el nombre queda precargado («Valentina», o `?autor=Nombre` en la dirección); no se muestra el cuadro.
- **C:** 12 decisiones de ejemplo en `src/historia.js`; los pesos se aprenden en el navegador (`aprenderPesos`, regresión logística, hora extra fija en 3): hoy 3 · 13,2 · 1,6 · 0,6 frente a los supuestos 3 · 12 · 1 · 0,5. **Desvío:** «Usar pesos aprendidos» no pasa por el borrador del plan, porque los pesos son configuración y no una operación del motor (que no se toca); abre una ventana con el antes y el después, pide causa y queda en el historial.
- **E:** con la IA encendida, un cambio de necesidad a más de 25 % (umbral editable en Configuración, «Supuesto») del promedio de las últimas 8 semanas del mismo producto y día pide motivo; el botón queda desactivado hasta elegirlo. El motivo entra al borrador, al historial (causa) y se ve junto al valor en Datos de entrada. La historia diaria sale de la necesidad base del demo con ruido de 6 %.
- **F:** cajón «Pregúntale al plan» con cuatro preguntas guiadas, sin texto libre. Las cifras salen de `compute`, `weekSummary`, `alerts` y `sinCubrirPorProducto`; la redacción es de plantillas. El festivo del martes en Bloques y tortas da 2.800 sin cubrir y 7 h.
- `engine.js` no cambió.

## Marca visual de la IA y estabilidad de la pantalla (16 dic 2026)

- Todo lo que es IA lleva marco ámbar y la marca «✦ IA»: bloque del interruptor y «Pregúntale al plan» en el riel, franja de capacidad, tarjetas (cobertura, ajustes de Distribución, pesos aprendidos, puestos de alternativas, contexto del «¿Seguro?»), cajón y etiquetas de origen.
- Sin saltos: el interruptor y «Pregúntale al plan» ocupan siempre el mismo sitio en el riel; la franja de capacidad tiene alto fijo y su texto cambia entre Nominal y Esperada, en vez de agregar una fila; la barra de la semana ya no se parte al encender la IA.
- El panel lateral pasa debajo de la tabla solo en Capacidad y programación (no en el Plan); al elegir una celda, el detalle se desplaza a la vista.
- **Panel lateral como cajón (<1.700 px):** en Capacidad y programación la tabla ocupa todo el ancho y alertas, detalle, cambios y alternativas van en un cajón a la derecha que se abre solo al elegir una celda, una alerta o «Buscar alternativas». Una pestaña en el borde (en rojo y con el número de alertas cuando las hay) lo abre y lo cierra. Reemplaza el panel debajo de la tabla, que obligaba a bajar mucho.
- **Panel lateral rediseñado (Capacidad y programación):** en todos los anchos muestra una sola tarjeta a la vez, con pestañas «Alertas (n) · Detalle · Alternativas · Borrador (n)». Se elige sola la pestaña útil: Alertas si la semana está en rojo, Detalle al tocar una celda, Alternativas al pulsar «Ver alternativas» o «Buscar alternativas». Cada alternativa pasó a una tarjeta corta: letra, título, resultado («Después…», con ✓ o aviso de lo que queda sin cubrir), etiquetas, costo con «peso supuesto» y los dos botones; el desglose del costo queda plegado.

## Ronda 3 (16 dic 2026)

- **Pesos aprendidos y orden (1.1):** con los pesos de rango pedido (hora sobre la capacidad entre 12 y 14) B y C no pueden cambiar de puesto en el festivo del martes: B−C = peso(sobre la capacidad) + peso(secuencia) − 12 ≥ 0,5 con la hora extra en 3. Para que el orden cambie hay que bajar la hora sobre la capacidad a ~11. Las 12 decisiones ahora cuentan que quien decide prefiere quedar algo más corto antes que pagar tantas horas extra: aprendidos 3 · 10,9 · 1,8 · 0,6, y «Correr Bloque también el jueves» pasa por delante de «Extender horas» (hay una prueba). La hora sobre la capacidad queda un punto por debajo del rango pedido.
- Los costos dicen «peso aprendido» solo cuando los cuatro pesos en uso son los aprendidos. La frase «sigue en el puesto N» solo aparece entonces; antes, «pasaría del puesto X al Y» solo si el puesto cambia. Las alternativas se listan por costo, con la letra según ese orden.
- **Configuración (1.2):** cada tabla se desplaza sola; la página no tiene desplazamiento horizontal a 1.280 y 1.024 px. «Factor a unidad productiva» pasó a «Factor» (con título completo). **1.3:** «(por confirmar)» solo con `?interno=1`.
- **Pregunta 2 de «Pregúntale al plan»** con el festivo ya aplicado dice «ese festivo ya está aplicado» y muestra el efecto actual sin flecha.
- **Riel:** el cuadro de la IA es del alto de su contenido (apagada muestra una línea de ayuda en vez de espacio vacío) y el interruptor es más grande.
- **Panel lateral:** se abre solo cuando aparece una alerta nueva en la semana; la tabla deja 56 px a la derecha para la pestaña. Relleno inferior de 128 px: la barra de borrador no tapa la última fila a 800 y 900 px de alto.
- **Lunes de Chocoramo:** lleva «Supuesto» en Datos de entrada y la pregunta D16 en la lista interna.

## Ronda 4 (observaciones de Fabio, 11 y 13 de noviembre)

- **Línea «Entra / Sale»** bajo el título de Plan y de Capacidad, con una frase de qué hace la herramienta. Las siglas llevan su explicación al pasar el cursor (`abbr`). Es la única excepción a «sin siglas» y viene pedida en el md de la ronda.
- **Leyendas:** «Carga del día» (horas pedidas ÷ horas disponibles, con las horas de ese día), «saldo» (rojo si es negativo, ámbar si queda bajo el stock objetivo) y «Costo N puntos» (puntos, no pesos). El detalle de la celda trae la carga con su explicación.
- **Casilla de órdenes en curso:** muestra las dos opciones y el ejemplo 1.000 − 100 − 200 = 700. El valor por defecto no cambia (sin marcar). Respuesta de Fabio pendiente: D17.
- **Selector de unidad** (comerciales / producción en tajadas) en Plan y en Capacidad: solo multiplica por el factor de cada producto al mostrar; el cálculo del motor no se toca. Una nota bajo la tabla dice en qué unidad está cada cifra. No cubre los paneles de detalle ni las alertas, que siguen en unidades comerciales.
- **Capacidad simplificada (solo presentación):** abre en Capacidad; a la vista quedan el titular, la tabla con turnos y carga, y la barra de borrador. Semana anterior/siguiente y «Parada o festivo» se quedaron fuera de «Más ▾» porque son lo que se usa en la demo; secuencia, resumen para la reunión, unidad, exportar, cargar y la tira de semanas pasaron a «Más ▾». Con `?interno=1` la pantalla sigue completa.
- **Preguntas nuevas D17–D19** (órdenes en curso, flujos por canal, alcance del piloto). No se construyó nada que dependa de ellas.
- **Pruebas:** `test/fabio.test.js` fija los cinco ejemplos de Fabio; `engine.js` no cambió.
