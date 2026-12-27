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

El servidor solo guarda la hoja, sin valor ni sal, de `name`, `address` y `household`: así llega a la raíz sin saber quién es.

Un **camino** es la lista de hermanos desde la hoja hasta la raíz. El índice de la hoja dice el lado: si su bit `i`
es 0, en el nivel `i` la hoja va a la izquierda.

## Firma de la raíz

El organismo firma la raíz (32 bytes) con ML-DSA-65 (FIPS 204, variante pura) y el contexto
`cracoa-comun:root:v1`. La raíz es lo único del árbol que va en la cadena, en el NFT del documento.

## Certificado de empadronamiento

| Índice | Clave | Ejemplo |
|---|---|---|
| 0 | `name` | `Ana García López` |
| 1 | `dni_code` | código del DNI o NIE con el CSV (abajo) |
| 2 | `municipality` | `Madrid` |
| 3 | `address` | `Calle Mayor 1, 3.º B` |
| 4 | `registered_since` | `20210315` |
| 5 | `household` | `2` |
| 6 | `holder_key` | huella de la clave de este certificado en la cartera que lo pidió (abajo): SHA-256, en hexadecimal |
| 7 | `issued_on` | `20261226`, el mismo día que `capturedOn` en la red |

Quien verifica comprueba que la clave y el índice de cada dato son los de esta tabla.

**Código del DNI o NIE**: `Argon2id(número, sal)` en hexadecimal, con 32 bytes de salida, 64 MiB, 3 pasadas y 4 carriles
(RFC 9106). El número va en mayúsculas, sin separadores y con sus ceros (`99999999R`, `X0000000T`). La sal son los 16 primeros
bytes de `SHA-256("cracoa-comun:dni-code:v1:" ‖ CSV)`.

**Acceso**: `SHA-256("cracoa-comun:access:v1:" ‖ código)`, en hexadecimal. Es lo que envía quien comprueba para recibir los
datos: demuestra que conoce el DNI o NIE y el CSV sin decirlos. Hace falta porque el identificador del documento es público en
la red. Quien solo tiene el CSV no recibe el código, así que no puede probar números por su cuenta: necesita una petición por
cada uno, y el servidor corta a quien falla muchas veces.

## Titular

**Clave del certificado**: un par ML-DSA-65 que sale de `HKDF-SHA-256(semilla de la identidad, info)`, sin sal y con 32 bytes, donde
`info` es `"cracoa-comun:holder-key:v1:" ‖ c_nonce`, el nonce de OpenID4VCI con el que se pidió. Cada certificado tiene la suya, para
que no se relacionen entre sí, y la cartera no guarda ninguna.

**Acceso de la titular**: `SHA-256("cracoa-comun:holder-access:v1:" ‖ CSV)`, en hexadecimal. Con él, el servidor devuelve el
`c_nonce`. Los certificados anteriores a la versión 3 de la cartera no lo tienen: solo se comprueban con el DNI o NIE.

**Demostración**: quien comprueba crea un reto de 32 bytes, en hexadecimal, y lo envía detrás de `#` en un enlace. La cartera contesta
con un JWT firmado con la clave del certificado:

| Parte | Contenido |
|---|---|
| Cabecera | `typ` = `comun-presentation+jwt`, `alg` = `ML-DSA-65` y la clave pública en `jwk` |
| Cuerpo | `aud` (el identificador del emisor), `iat`, `nonce` (el reto) y `document` (el identificador del certificado) |

La respuesta se deja en `SHA-256("cracoa-comun:link:v1:" ‖ reto)`, con `municipality`, `holder_key` y la firma de la raíz. Quien
comprueba exige su reto, que la huella de la clave sea `holder_key` y lo mismo que con el DNI: la raíz registrada, vigente y firmada por
un organismo de confianza.

## Divulgación

Para mostrar un dato se entregan su clave, su valor, su sal, su índice y su camino; quien verifica recalcula la raíz y
comprueba la firma. Para una condición sobre un dato, la prueba STARK recibe todo eso como entrada privada y solo
publica la raíz y el límite.

**«Más de 3 años en el padrón»**: `registered_since` es anterior al día de hoy en España menos 3 años. La prueba publica 36 bytes:
la raíz y ese límite, `YYYYMMDD` como entero de 32 bits en little-endian. Quien verifica exige el programa conocido, la raíz
registrada y un límite no posterior al suyo: una prueba de hace días sigue valiendo. Que no haya prueba no demuestra nada; lo
dice el servidor.
