# Vocabulario

Una sola palabra por concepto, en la interfaz, las alertas, los Excel exportados y la documentación. `test/vocabulario.test.js` falla si un texto de usuario vuelve a usar un término retirado.

| Concepto | Palabra | Términos retirados |
|---|---|---|
| Cantidad que pide la necesidad | **A producir** | planificado |
| Cantidad que permite la capacidad | **Cabe** | plan final, caben N, capacidad permite |
| Lo que no se alcanza a producir | **Sin cubrir** | fuera, pendientes, faltan, no alcanza |
| Estado de una semana o día | **Cabe / No cabe** | falla algo |
| Horas que pide la producción | **Horas pedidas** | horas necesarias |
| Horas que exceden la capacidad | **Horas sobre la capacidad** | por encima, horas que faltan, horas extra requeridas |

Excepciones que no son este concepto:
- «Pendiente» como estado de una confirmación de planta (aún no confirmó).
- «Fuera del horizonte» para fechas que no caen en las semanas cargadas.
- Los nombres internos del código (`sinCubrir`, `effective`, etc.) no se muestran.
