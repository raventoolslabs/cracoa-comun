# Fase 0: experimento STARK ligero

**Decisión: las condiciones con STARK entran en la fase 4.** Demostrar «empadronada desde antes de esta fecha» sin
enseñar la fecha tarda 7,2 s en CPU, por debajo del límite de 10 s, tras una ronda de optimización. El objetivo de 5 s
no se alcanza en esta máquina.

| Límite del plan | Medido | |
|---|---|---|
| Generar la prueba: hasta 10 s (objetivo, 5 s) | 7,2 s | Cumple el límite, no el objetivo |
| Tamaño: hasta 1 MB | 205 KB | Cumple |
| Verificar en el navegador: menos de 2 s | 28 ms | Cumple |

Medido el 25 de diciembre de 2026 en un Intel i7-8809G (8 hilos, 15 GB, sin GPU), con RISC Zero 3.2 y pruebas STARK
nativas, sin Groth16. No ha hecho falta comparar con una GPU: el plan solo la pide si la CPU no cumple.

## Qué se demuestra

La prueba recibe en privado la fecha, su sal y su camino en el árbol ([formato](formato-arbol.md)). Publica solo la
raíz y la fecha límite. Quien verifica hace tres comprobaciones:

1. La prueba es válida y es de este programa.
2. La raíz y la fecha límite son las que espera.
3. La firma ML-DSA-65 de la raíz es del organismo. Se comprueba fuera de la prueba, porque el organismo es público.

Los tests generan pruebas reales y comprueban que se rechazan una fecha alterada, otra raíz, otro límite, una condición
falsa y una firma de otro organismo. En el navegador se rechaza también una prueba con un bit cambiado.

## Medidas

| Prueba | Ciclos del programa | Ciclos totales | Generar, media de 3 (s) | Memoria pico (MB) | Tamaño (KB) | Verificar en servidor (ms) | Verificar en Chromium (ms) |
|---|---|---|---|---|---|---|---|
| Directa, antes de optimizar | 27.909 | 65.536 | 15,3 | 608 | 216 | 16,5 | |
| **Directa, optimizada** | **6.043** | **32.768** | **7,2** | **309** | **205** | **15,2** | **28** |
| Comprimida (`succinct`), optimizada | 6.043 | 32.768 | 29,3 | 1.417 | 218 | 16,5 | 28 |
| Referencia: con la firma ML-DSA dentro | 6.392.742 | 7.340.032 | 1.857,5 (una ronda) | 9.392 | 1.924 | 142,4 | |

- **La optimización** cambia la entrada y la salida del programa de serde a bytes fijos y quita `std`. El coste va por
  potencias de dos, así que bajar de 65.536 a 32.768 ciclos totales reduce el tiempo a la mitad.
- **La prueba comprimida no compensa**: con un solo segmento ocupa lo mismo y tarda cuatro veces más.
- **La firma, fuera**: verificar ML-DSA-65 dentro multiplica por mil los ciclos del programa. La prueba tarda 31 minutos,
  necesita 9,4 GB y pasa del límite de 1 MB.
- El verificador para el navegador ocupa 1,5 MB sin comprimir.

## Qué tener en cuenta en la fase 4

- **La prueba la genera un servidor.** Solo se ha medido el prover nativo; en la extensión habría que investigarlo
  aparte. Quien la genera ve la fecha, así que lo natural es que sea el organismo emisor, que ya la conoce.
- **El límite de 10 s depende de la máquina** y de que las pruebas no compitan: cada una usa todos los núcleos. Con
  varias a la vez hace falta una cola, y el resultado «En preparación» del verificador.
- **La raíz identifica el documento**: dos pruebas del mismo certificado se pueden relacionar entre sí.
- Siguen en pie los avisos del plan: unos 96 bits de seguridad y advertencias de privacidad en RISC Zero. Vale para el
  laboratorio, no para producción.

Para repetir las medidas, ver «Fase 0» en el [README](../README.md).
