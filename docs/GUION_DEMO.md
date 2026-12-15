# Guion de la demo (10 minutos)

Arranque: `npm start` y abrir `http://localhost:8080/?demo=guion`. Esa dirección borra el trabajo guardado en el navegador y parte siempre del paso 1 (el parámetro se quita solo, así que recargar después conserva lo que se vaya haciendo). Para repetir el recorrido, volver a abrir esa dirección.

Esta pantalla lleva la franja «Datos de ejemplo»: los datos son modelados, no son de Ramo, salvo la semana base.

| # | Pestaña | Qué se hace | Qué se dice |
|---|---|---|---|
| 1 | Capacidad y programación | Mirar la semana 1. | «Así se ve una semana sana: todo en verde y el panel de alternativas dice que no hay rojos.» |
| 2 | Capacidad y programación | **Registrar parada, festivo o mantenimiento** → festivo el martes 15 dic, línea «Ponqués». | «Aparece el rojo en Ponqué Ramo Tradicional.» Abrir la alerta y leer la causa en el detalle de la celda. |
| 3 | Capacidad y programación | En Alternativas elegir «Ponqués» → **Buscar alternativas**. Cada una trae su costo y etiquetas (A, B, C). **Ver efecto** en «Agregar turno» muestra la grilla sin aplicar nada; luego **Cargar como borrador**. | «El rojo desaparece y todavía no se aplicó nada: es un borrador. Se puede deshacer.» |
| 4 | Capacidad y programación | **Guardar escenario** («Turno extra el lunes») → **Comparar**. | «Se pueden guardar varias salidas y compararlas con el plan vigente.» |
| 5 | Capacidad y programación | **Aplicar**: sin causa se rechaza; elegir causa y vigencia. | «Queda con causa, autor y fecha en el historial (Configuración).» |
| 6 | Capacidad y programación | Ir a la semana 7 (promoción de Chocoramo). Alternativas de «Chocoramo». | «No cabe con los turnos normales. La opción que lo resuelve son horas extra, y esas piden aprobación de una persona.» |
| 7 | Plan de producción | **Cargar archivo** → `ejemplos/ramo_datos_con_cambios.xlsx`. | «Antes de aplicar muestra qué cambia: la demanda de Chocoramo paquete x 5, el inventario de Ramito, una orden y el calendario.» Cancelar o aplicar. |

Extras si hay tiempo: **Resumen para la reunión** (se imprime o se descarga como documento), los **pesos de costo** en Configuración, cargar un archivo con fechas posteriores (propone un nuevo horizonte y avisa lo que se descarta), **Versiones oficiales** (pasar a Oficial y comparar v1 con v2), **Confirmación de plantas**, **Abrir semana siguiente**, el recorrido de estados (enviar a Distribución → cargar ajustes → ver «Cambios frente a lo que enviaste» → Ajustado → Oficial), y la alerta de cuadrilla compartida (Configuración → ponerle el mismo nombre de cuadrilla a Bloques y a Maíz).

La app pide un nombre al entrar (sin servidor): escribe el de quien presenta; queda en el historial.

## Datos de ejemplo que sostienen el guion

- S1 sin rojos. El festivo del martes en la línea de Ponqués deja 2.800 unidades sin cubrir; un turno extra el lunes lo resuelve.
- S7: promoción de Chocoramo (+18 %). Faltan unas 73.000 unidades con los turnos normales; extender horas lo resuelve (requiere aprobación). S8 queda en verde.

## Prueba automática

`npm run test:e2e` recorre estos pasos en un navegador real y verifica el texto clave de cada uno.

## Fase 2 (opcional): propuesta con IA simulada

Se enciende con el interruptor de la barra lateral y se apaga con «Reiniciar demo». Todo se calcula en el navegador con una **historia de ejemplo** (no son datos de Ramo); cada pieza lo dice con la etiqueta «Cálculo real · historia de ejemplo».

1. **Cobertura sugerida:** en el Plan, clic en una cantidad de Tostacos Picante 200 g; en el panel de la derecha, la tarjeta dice cuántos días de cobertura sugiere el modelo frente a los de hoy. Cambiar el nivel de servicio recalcula; «Usar sugerencia» lo lleva al borrador.
2. **Capacidad esperada:** en Capacidad y programación, «Esperada». Las semanas que caben con la capacidad nominal pero no con la esperada salen en amarillo con «Cabe, sin margen».
3. **Aviso de ajustes:** al pasar a «Enviado a Distribución», el modal avisa de lo que Distribución suele cambiar en la historia de ejemplo. No bloquea el envío.
