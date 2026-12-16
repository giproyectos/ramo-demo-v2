# Guion de la demo

## Orden de la presentación a Ramo (unos 30 minutos)

La demo arranca en **modo presentación**: no muestran la pestaña «Por confirmar con Ramo», la «Confirmación de plantas», la Salida a SAP ni el servidor y los usuarios. Para el trabajo interno se abre con `?interno=1` en la dirección y todo vuelve.

| Bloque | Minutos | Qué se muestra |
|---|---|---|
| 1. La semana base | 8 | Capacidad y programación, semana 1 (pasos 1 y 2 de la tabla de abajo): lo que se produce por día, las horas que pide cada producto y la carga del día. Chocoramo trabaja un solo turno el lunes (6:00 a 14:00, 6,3 h). |
| 2. Cambiar una semana | 7 | El festivo del martes, las alternativas, el borrador y la causa (pasos 2 a 6). Semana 7 con la promoción de Chocoramo. |
| 3. Propuestas de la IA | 8 | Interruptor «Propuestas de la IA · con historial de ejemplo» (arranca apagado). **1)** Cobertura sugerida (2 min): abrir Maíz Picante, ver el chip con el gráfico (3,2 días frente a 3 de hoy), «Usar sugerencia» y ver el borrador. **2)** Capacidad esperada (2 min): pasar de Nominal a Esperada y mostrar «Cabe, sin margen». **3)** Pesos aprendidos (1 min): Configuración, «Usar pesos aprendidos» y ver cómo cambia el orden de las alternativas. **4)** Pregúntale al plan (2 min): preguntas 1 y 3. **5)** Aviso al enviar (1 min): enviar el plan y leer lo que suele ajustar Distribución. Decir con claridad que el historial es de ejemplo y que los pesos de costo son supuestos; nada cambia el plan sin pasar por el borrador y su efecto. |
| 4. Plan y versiones | 4 | Pasar a «Enviado a Distribución», «Ajustado» y «Oficial»; Versiones oficiales y Comparar. |
| 5. Cargar datos propios | 3 | Cargar archivo (paso 7). Con la IA encendida, al editar una necesidad que se aleja más del 25 % del promedio, el «¿Seguro?» pide un motivo (pieza E). Un producto que no exista en el plan se avisa y se omite; el resto se aplica. |

Cierre, para dejar la conversación abierta: **«¿Qué hace tu Excel que esto no hace?»**

## Pasos de la tabla (cifras que sostiene la prueba automática)

Arranque: `npm start` y abrir `http://localhost:8080/?demo=guion`. Esa dirección borra el trabajo guardado en el navegador y parte siempre del paso 1 (el parámetro se quita solo, así que recargar después conserva lo que se vaya haciendo). Para repetir el recorrido, volver a abrir esa dirección.

Esta pantalla lleva la franja «Datos de ejemplo»: los datos son modelados, no son de Ramo, salvo la semana base.

| # | Pestaña | Qué se hace | Qué se dice |
|---|---|---|---|
| 1 | Capacidad y programación | Mirar la semana 1. | «Así se ve una semana sana: todo en verde y el panel de alternativas dice que no hay rojos.» |
| 2 | Capacidad y programación | **Registrar parada, festivo o mantenimiento** → festivo el martes 15 dic, línea «Bloques y tortas». | «Aparece el rojo en Bloque.» Abrir la alerta y leer la causa en el detalle de la celda. |
| 3 | Capacidad y programación | En Alternativas elegir «Bloques y tortas» → **Buscar alternativas**. Cada una trae su costo y etiquetas (A, B, C). **Ver efecto** en «Agregar turno» muestra la grilla sin aplicar nada; luego **Cargar como borrador**. | «El rojo desaparece y todavía no se aplicó nada: es un borrador. Se puede deshacer.» |
| 4 | Capacidad y programación | **Guardar escenario** («Turno extra el lunes») → **Comparar**. | «Se pueden guardar varias salidas y compararlas con el plan vigente.» |
| 5 | Capacidad y programación | **Aplicar**: sin causa se rechaza; elegir causa y vigencia. | «Queda con causa, autor y fecha en el historial (Configuración).» |
| 6 | Capacidad y programación | Ir a la semana 7 (promoción de Chocoramo). Alternativas de «Chocoramo». | «No cabe con los turnos normales. La opción que lo resuelve son horas extra, y esas piden aprobación de una persona.» |
| 7 | Plan de producción | **Cargar archivo** → `ejemplos/ramo_datos_con_cambios.xlsx`. | «Antes de aplicar muestra qué cambia: la demanda de Chocoramo x5, el inventario de Ramito, una orden y el calendario.» Cancelar o aplicar. |

Extras si hay tiempo: **Resumen para la reunión** (se imprime o se descarga como documento), los **pesos de costo** en Configuración, cargar un archivo con fechas posteriores (propone un nuevo horizonte y avisa lo que se descarta), **Versiones oficiales** (pasar a Oficial y comparar v1 con v2), **Confirmación de plantas**, **Abrir semana siguiente**, el recorrido de estados (enviar a Distribución → cargar ajustes → ver «Cambios frente a lo que enviaste» → Ajustado → Oficial), y la alerta de cuadrilla compartida (Configuración → ponerle el mismo nombre de cuadrilla a Bloques y a Maíz).

La app pide un nombre al entrar (sin servidor): escribe el de quien presenta; queda en el historial.

## Datos de ejemplo que sostienen el guion

- S1 sin rojos. El festivo del martes en la línea de Bloques y tortas deja 2.800 unidades sin cubrir; un turno extra el lunes lo resuelve.
- Chocoramo: un turno el lunes (6:00 a 14:00) y tres de martes a sábado; su necesidad del lunes es el 20 % de un día normal, para que la semana 1 siga en verde.
- S7: promoción de Chocoramo (+18 %). Faltan unas 73.000 unidades con los turnos normales; extender horas lo resuelve (requiere aprobación). S8 queda en verde.

## Prueba automática

`npm run test:e2e` recorre estos pasos en un navegador real y verifica el texto clave de cada uno.

## Propuestas de la IA (opcional, apagadas al abrir)

Se enciende con el interruptor de la barra lateral y se apaga con «Reiniciar demo». Todo se calcula en el navegador con un **historial de ejemplo** (no son datos de Ramo); cada pieza lo dice con la etiqueta «Calculado con el historial de ejemplo de las últimas semanas». Los pesos de costo de las alternativas se llaman «pesos supuestos» y se editan en Configuración.

1. **Cobertura sugerida:** en el Plan, clic en una cantidad de Maíz Picante; en el panel de la derecha, la tarjeta dice cuántos días de cobertura sugiere el modelo frente a los de hoy. Cambiar el nivel de servicio recalcula; «Usar sugerencia» lo lleva al borrador.
2. **Capacidad esperada:** en Capacidad y programación, «Esperada». Las semanas que caben con la capacidad nominal pero no con la esperada salen en amarillo con «Cabe, sin margen».
3. **Aviso de ajustes:** al pasar a «Enviado a Distribución», el modal avisa de lo que Distribución suele cambiar en la historia de ejemplo. No bloquea el envío.


## Las seis piezas de la IA

Todas viven detrás del interruptor, salvo las alternativas, que son cálculo exacto del motor y se llaman «Alternativas del motor». A: cobertura sugerida. B: capacidad esperada. C: pesos aprendidos de 12 decisiones de ejemplo. D: aviso al enviar. E: motivo en el «¿Seguro?». F: «Pregúntale al plan», cuatro preguntas guiadas con respuestas de plantilla y cifras del motor.
