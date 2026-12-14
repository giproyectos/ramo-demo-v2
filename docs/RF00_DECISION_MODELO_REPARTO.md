# RF-00 · Decisión del modelo de reparto (material para la reunión de 30 minutos)

**Pregunta para Producción:** cuando el plan de una semana tiene que repartirse entre los días, ¿qué modelo reconocen como «así lo haríamos a mano»?

- **Modelo A, ventana de cobertura (el que usa esta demo).** Cada corrida produce `necesidad de la ventana + stock objetivo − saldo − órdenes en curso`. La ventana va desde el día de la corrida hasta la siguiente corrida.
- **Modelo B, EVEN/COVER (`ramo-planning`, ADR 0010).** Reparte un plan semanal entre los días con las reglas `EVEN` (parejo) y `COVER` (según cobertura). Sus reglas no están en este repositorio, así que la columna B de las tablas hay que calcularla con ese código antes o durante la reunión.

Los tres casos son los de la sección 6.6 de la especificación. Los números de la columna A salen del motor de esta demo y están cubiertos por pruebas (`test/engine.test.js`).

## Caso 1 · Plan de producción contra la capacidad

Datos: necesidad 2.000, inventario 400, orden en curso 500, stock objetivo 400, capacidad del día 1.400.

| | A · ventana de cobertura | B · EVEN/COVER | Lo que haría Producción |
|---|---|---|---|
| A producir | 1.500 (2.000 + 400 de stock objetivo − 400 de inventario − 500 de orden) | por calcular | |
| Plan final | 1.400 | por calcular | |
| Pendiente | 100 | por calcular | |

## Caso 2 · Órdenes en curso contra la capacidad

Datos: necesidad 400, capacidad 350.

| Orden en curso | A · a producir | ¿Cabe? | B | Producción |
|---|---|---|---|---|
| 200 | 200 | sí | por calcular | |
| 50 | 350 | sí | por calcular | |
| 0 | 400 | no, faltan 50 | por calcular | |

## Caso 3 · Bloque, martes festivo

Datos: Bloque corre lunes y martes, necesidad de 1.000 por día de lunes a sábado, ritmo 400 por hora, lunes 1 turno de 8 h, martes 2 turnos.

| Situación | A · resultado | B | Producción |
|---|---|---|---|
| Semana base | Lunes 1.000 (31 % de carga), martes 5.000 (78 %). Todo verde. | por calcular | |
| Martes festivo | Todo se concentra el lunes: 6.000 a producir, carga 188 %, plan final 3.200. Saldo −800 el jueves, −1.800 el viernes, −2.800 el sábado (rojo). | por calcular | |
| Martes festivo y lunes con 2 turnos | Lunes 6.000 con carga 94 %. Todo cubierto. | por calcular | |

## Cómo decidir

1. Mostrar a Producción solo el enunciado de cada caso y pedirles que lo resuelvan a mano, sin ver las columnas A ni B.
2. Comparar su respuesta con A y con B. Gana el modelo que más se parezca a lo que ellos harían.
3. Registrar abajo la decisión y mantener este documento junto a `DECISIONES.md`.

## Registro de la decisión

| Fecha | Quién decidió | Modelo elegido | Notas |
|---|---|---|---|
| (pendiente) | | | |

Si gana B, hay que reescribir el motor (`src/engine.js`) con esas reglas **antes** de ampliar las alternativas de RF-07, porque las alternativas se miden con ese motor.
