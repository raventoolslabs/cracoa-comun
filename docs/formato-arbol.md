# Formato del árbol de datos (v1)

El árbol de Merkle que resume los datos de un documento. Lo implementan igual `stark/` (fase 0, Rust) y
`@comun/core/disclosure` (fase 3, TypeScript): si cambia uno, cambian los dos y sube la versión.

## Hash

SHA-256 en todo: lo acelera RISC Zero, lo trae WebCrypto y lo tiene Solidity. `‖` es concatenar bytes.

| Pieza | Valor |
|---|---|
| Hoja | `SHA-256(0x00 ‖ sal ‖ clave ‖ 0x1F ‖ valor)` |
| Nodo | `SHA-256(0x01 ‖ izquierda ‖ derecha)` |
| Relleno | `SHA-256(0x02)` |

- **Sal**: 16 bytes aleatorios del CSPRNG, uno por dato. Sin ella, un dato oculto con pocos valores posibles (un
  municipio, una fecha) se adivina probando hashes.
- **Clave y valor**: UTF-8. La clave no puede contener `0x1F`; los prefijos `0x00`, `0x01` y `0x02` separan hojas,
  nodos y relleno, para que un nodo no pase por una hoja.
- **Fechas**: `YYYYMMDD`, ocho dígitos ASCII (`20210315`). Así se comparan como enteros dentro de la prueba.

## Árbol

1. Las hojas van en el orden fijo de las claves del tipo de documento (abajo).
2. Se rellena con hojas de relleno hasta la siguiente potencia de dos.
3. Cada nivel se forma por parejas, de izquierda a derecha, hasta la raíz.

Un **camino** es la lista de hermanos desde la hoja hasta la raíz. El índice de la hoja dice el lado: si su bit `i`
es 0, en el nivel `i` la hoja va a la izquierda.

## Firma de la raíz

El organismo firma la raíz (32 bytes) con ML-DSA-65 (FIPS 204, variante pura) y el contexto
`cracoa-comun:root:v1`. La raíz es lo único del árbol que va en la cadena, en el NFT del documento.

## Certificado de empadronamiento

| Índice | Clave | Ejemplo |
|---|---|---|
| 0 | `name` | `Ana García López` |
| 1 | `dni_code` | código del DNI o NIE con el CSV (Argon2id, fase 3) |
| 2 | `municipality` | `Madrid` |
| 3 | `address` | `Calle Mayor 1, 3.º B` |
| 4 | `registered_since` | `20210315` |
| 5 | `household` | `2` |
| 6–7 | relleno | |

## Divulgación

Para mostrar un dato se entregan su clave, su valor, su sal, su índice y su camino; quien verifica recalcula la raíz y
comprueba la firma. Para una condición sobre un dato (fase 0), la prueba STARK recibe todo eso como entrada privada y
solo publica la raíz y el límite.
