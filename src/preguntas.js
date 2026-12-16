// Lo que hay que confirmar con Ramo (D1–D19). Puro: sin acceso al navegador.
export const PREGUNTAS = [
  ['D1', '¿La cobertura se mide con una ventana de días o con el reparto parejo / por cobertura del sistema actual?', 'Las alternativas están construidas sobre la ventana de cobertura. Si Producción prefiere el reparto del sistema actual, hay que rehacerlas.'],
  ['D2', '¿Tienen un archivo real de necesidad, inventario y órdenes de una semana, y el Excel que Miguel envía a Distribución?', 'Define el formato de carga y el de exportación. Hoy ambos son provisionales.'],
  ['D3', '¿Qué significan «Única» y «Compartida»? ¿Una cuadrilla que se turna entre líneas o varios productos en una línea?', 'Afecta las alertas de cuadrilla y las alternativas de mover tiempo.'],
  ['D4', '¿Quién confirma por planta: por producto o por familia? ¿El jefe de planta o Producción en su nombre?', 'Afecta el permiso de confirmar y la pantalla de plantas.'],
  ['D5', '¿Qué estado cuenta como «plan cerrado» para confirmar? Hoy: Ajustado u Oficial.', 'Cambia desde qué estado se abre la confirmación de plantas.'],
  ['D6', '¿Cuáles son los ritmos reales de Bloque, Torta, Ramito y de los maíces por sabor, y los turnos y horas por línea?', 'Hoy son de ejemplo, salvo los de Chocoramo. Cambian todas las horas y los porcentajes.'],
  ['D7', '¿Cuál es el máximo de turnos y de horas extra por línea y día?', 'Hoy: 6 turnos, 24 h por día y 4 h de extensión.'],
  ['D8', '¿Cuáles son los pesos de costo reales (horas extra, sin cubrir, inventario adelantado, cambios de secuencia)?', 'Hoy son 3, 12, 1 y 0,5, declarados como supuestos. Cambian el orden de las alternativas.'],
  ['D9', '¿Cuál es el formato real de la Salida a SAP (columnas, códigos de producto y de planta, numeración de órdenes)?', 'El formato actual es provisional.'],
  ['D10', '¿Cuáles son los tiempos de cambio y de aseo entre productos y sabores?', 'Hoy valen 0; con tiempos reales las horas pedidas suben.'],
  ['D11', '¿La necesidad que envía Distribución ya viene desplazada frente a la venta y ya descuenta las órdenes en curso?', 'Hoy se asume que no en los dos casos.'],
  ['D12', '¿Dónde se aloja el servidor y quién lo administra?', 'Sin servidor, la herramienta es de una sola persona y la versión publicada es privada.'],
  ['D13', '¿Lo que se produce un día cubre la necesidad de ese mismo día?', 'Hoy el cálculo asume que sí: cada producción cubre la necesidad del día en que corre. Si no es así, hay que mover cuándo se cuenta lo producido.'],
  ['D14', 'Para el stock objetivo por cobertura, ¿los días del periodo son hábiles o calendario?', 'Cambia el cálculo de los días de cobertura y el stock objetivo de cada semana.'],
  ['D15', '¿Qué criterio decide qué producto se sacrifica cuando no cabe?', 'Hoy se recorta el de menor prioridad que corre ese día en la línea. Otro criterio cambia la sugerencia de recorte y las alternativas.'],
  ['D16', '¿Cuál es la necesidad típica del lunes de Chocoramo si ese día corre un solo turno?', 'Hoy es el 20 % de un día normal, un supuesto que no viene de Ramo; con otro valor la semana 1 de Chocoramo puede pasar a rojo.'],
  ['D17', '¿Cuál versión aplica para las órdenes en curso: el plan las resta (11 de noviembre) o la necesidad que llega ya las descuenta (13 de noviembre)?', 'Cambia el valor por defecto de la casilla de Configuración. Hoy queda sin marcar: el plan las resta.'],
  ['D18', '¿Se muestran los flujos por canal (CEDI, Hard Discount, Exportación, Innovación) o solo el total de necesidad?', 'Si solo el total, el desglose se oculta en la presentación y los flujos quedan solo en la carga de Excel.'],
  ['D19', '¿El piloto es plan de producción más capacidad con el resultado del DRP como entrada, o incluye también el DRP?', 'Define el alcance: hoy el demo cubre el plan de producción y la capacidad, y recibe la necesidad ya calculada.'],
];
export const CODIGOS = PREGUNTAS.map((p) => p[0]);

// Filas para Excel: pregunta, qué cambia, respuesta y quién respondió.
export function filasPreguntas(resp = {}) {
  return PREGUNTAS.map(([c, q, k]) => ({ Código: c, Pregunta: q, 'Qué cambia según la respuesta': k, Respuesta: resp[c]?.texto || '', 'Quién respondió': resp[c]?.quien || '' }));
}
export function textoPreguntas(resp = {}) {
  return PREGUNTAS.map(([c, q, k]) => `${c} · ${q}\n   Qué cambia: ${k}\n   Respuesta: ${resp[c]?.texto || '(sin responder)'}${resp[c]?.quien ? ` — ${resp[c].quien}` : ''}`).join('\n\n');
}
