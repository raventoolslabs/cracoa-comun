# Cracoa Común: plan del piloto

25 dic 2026 · @Alejandro

## Visión

Cracoa Común es una infraestructura de confianza para lo público, hoy y en la era cuántica. Administraciones, empresas y ciudadanía comparten un mismo registro de organismos y claves, y sobre él se construyen los servicios.

| Módulo | Función | En este plan |
| --- | --- | --- |
| Registro | Entidades certificadoras, organismos y claves públicas | Fase 2 |
| Boletín | Anuncios oficiales simulados | Fase 2 |
| Verifica | Comprobación con CSV | Fases 2 y 4 |
| Cartera | La wallet de la ciudadanía | Fase 3 |
| Firma | Firma de documentos | Fase 6 |

El boletín y el empadronamiento son los dos primeros casos, elegidos para demostrar que la base funciona. Licencias, subvenciones, contratación y trazabilidad del gasto son posibles casos futuros y quedan fuera de este piloto.

## Resumen

El piloto demostrará que un organismo puede emitir un certificado firmado con ML-DSA-65 y que cualquiera puede comprobar un dato suyo con el CSV (Código Seguro de Verificación) y el DNI o NIE, sin ver el documento. El primer caso es «empadronada en Madrid». Es un proyecto experimental para la administración pública, con colaboración privada.

- **La wallet confirma la petición y no guarda el certificado.** Solo tiene identidades, cada una con su firma y cifrada con su contraseña; el PDF se descarga. Lo firma el organismo, nunca la persona titular.
- **El CSV confirma un dato sin enseñar el documento.** La divulgación selectiva muestra solo el dato pedido. Para condiciones, como «más de 3 años empadronada», se explora una prueba STARK ligera.
- **La blockchain deja constancia.** Cada documento tiene un NFT institucional, no transferible, con metadatos del ENI y sin datos personales.
- **La autoridad emisora es simulada.** Actuamos como si fuéramos un organismo y un prestador certificado, dentro de un laboratorio y sin validez legal.

Fuera de alcance: ciudadanos reales, firma cualificada, trámites con efectos jurídicos y producción.

## Arquitectura

Una sola red propia, basada en Besu, con lectura pública y escritura autorizada. Evoluciona en dos etapas para poder comparar resultados.

**Diagrama: los datos personales se quedan fuera de la blockchain** (arquitectura del piloto · red propia)

+ Login falso · Cl@ve de pruebas, después
+ Conector · Valida la identidad recibida
+ Wallet (highlighted) · Guarda la identidad · Confirma la petición
+ Servicios del piloto (highlighted) · Organismo emisor simulado · Firma ML-DSA-65
+ Verificador web · CSV y DNI o NIE · Muestra solo el dato pedido
+ Red propia sobre Besu, de lectura pública · Emisores de confianza · NFT institucional por documento, con metadatos ENI
+ Login falso → Conector
+ Conector ↔ Servicios del piloto
+ Servicios del piloto ↔ Wallet
+ Servicios del piloto → Verificador web
+ Servicios del piloto → Red propia sobre Besu, de lectura pública
+ Verificador web → Red propia sobre Besu, de lectura pública

- **Etapa 1, Besu oficial.** Cuatro validadores QBFT y gas a cero. ML-DSA se usa en certificados y acceso; las transacciones y el consenso siguen con ECDSA.
- **Etapa 2, Besu modificado.** ML-DSA pasa también a las transacciones y, después, al consenso. Se conservan los contratos y la wallet.

Las firmas ML-DSA, los datos divulgados y las pruebas STARK se verifican fuera de la cadena, en el navegador o en el servidor de quien comprueba.

### Verificación con CSV

1. Ana se identifica en la wallet y pide el certificado de empadronamiento.
2. El organismo protege cada dato por separado con un hash y un valor secreto propio, y los resume en la raíz de un árbol de Merkle. Uno de los datos es un código calculado con el DNI o NIE y el CSV mediante Argon2.
3. El organismo firma la raíz con ML-DSA-65, registra el NFT en Besu y entrega el PDF con CSV y QR.
4. Ana comparte el CSV o enseña el QR. El QR contiene el CSV, nunca el DNI.
5. Quien verifica introduce el DNI o NIE. Su navegador demuestra al organismo que conoce los dos, sin enviarlos, y recibe solo el municipio, el código del DNI y sus caminos en el árbol; comprueba la raíz, la firma del organismo y el estado en Besu.

El verificador muestra uno de cinco resultados:

| Resultado | Qué significa |
| --- | --- |
| Empadronada en Madrid | Todo coincide y el certificado está vigente |
| No coincide | El DNI o NIE no corresponde a ese CSV; no se muestra nada más |
| Revocado o caducado | Ya no es válido; no se explica el motivo |
| En preparación | El registro en la red, o la prueba de una condición, todavía no está listo |
| No se puede comprobar ahora | La red o el servicio no responden; no equivale a «no válido» |

#### Mostrar un dato: divulgación selectiva

Basta para «empadronada en Madrid». Se apoya en hashes y en una firma ML-DSA-65, así que es poscuántica, se genera al momento y no necesita GPU. Los datos no divulgados quedan ocultos.

#### Demostrar una condición: STARK ligero

Sirve para condiciones que no revelan el dato, como «empadronada desde antes de esta fecha». La prueba demuestra que la fecha está en el árbol y cumple la condición, sin mostrarla. La firma ML-DSA se verifica fuera, de forma normal, porque el organismo ya es público.

En ambos casos, la revocación y la caducidad se consultan en el NFT, para que el estado sea siempre el actual.

| Modo | Qué demuestra | Uso |
| --- | --- | --- |
| CSV + DNI, principal | La persona con ese DNI está empadronada | Ayudas, matrículas y expedientes, también en papel |
| CSV + wallet, opcional | Quien lo presenta es la titular, sin decir su DNI | Descuentos y acceso anónimo |
| CSV con firma normal, con permiso | El documento completo es auténtico | Quien necesita leer el PDF |

En el modo principal, quien verifica comprueba aparte que la persona que tiene delante es la de ese DNI.

| Público | Oculto |
| --- | --- |
| Municipio: Madrid | Nombre, dirección y convivientes; el DNI, para quien no lo conoce |
| Raíz del árbol, registrada en el NFT, y firma del organismo | PDF, datos no divulgados y sus valores secretos; el código del DNI, salvo para quien tiene el CSV y el DNI |
| Emisor, estado y fecha | Valor del CSV, salvo para quien lo recibe |

### NFT institucional con metadatos ENI

Cada documento tiene un NFT cuyo dueño es el organismo, nunca la persona. Es un ERC-721 bloqueado con ERC-5192. Revocar cambia su estado, no lo borra. Los metadatos siguen la [Norma Técnica de Interoperabilidad de Documento Electrónico](https://www.boe.es/buscar/act.php?id=BOE-A-2011-13169).

| Metadato | Valor en el piloto | En la cadena |
| --- | --- | --- |
| Versión NTI | URI oficial de la norma | Sí |
| Identificador | `ES_<órgano>_<año>_<30 caracteres>` | Sí |
| Órgano | Código ficticio con formato DIR3 | Sí |
| Fecha de captura | Fecha y hora en el documento | Solo el día |
| Origen | 1, Administración | Sí |
| Estado de elaboración | Original | Sí |
| Nombre de formato | PDF | Sí |
| Tipo documental | Certificado | Sí |
| Tipo de firma | CSV | Sí |
| Valor CSV | Valor completo en el documento | No |
| Definición generación CSV | Referencia ficticia a la norma que lo regula | Sí |
| Complementarios del piloto | Estado, caducidad, algoritmo ML-DSA-65 y raíz del árbol de datos | Sí |

Los 30 caracteres del identificador salen de un hash del CSV: con el CSV se llega al NFT, pero no al revés. Que el certificado sea de empadronamiento lo dicen los datos divulgados, no el NFT. Los registros se envían por lotes para que la hora no señale a nadie.

### Registro público de organismos

`TrustRegistry` publica quién puede emitir y con qué claves. Cualquiera puede consultarlo sin permiso.

| Dato público | Contenido |
| --- | --- |
| Organismo | Código con formato DIR3, nombre y estado |
| Clave pública ML-DSA-65 | Clave completa, de 1.952 bytes, y su huella |
| Vigencia de cada clave | Desde, hasta y motivo de baja |
| Tipos documentales | Los que ese organismo puede emitir |
| Cuenta en Besu | La única que puede crear y revocar sus NFT |

- **Entidad certificadora:** comprueba quién es el organismo y que controla su clave, y le emite un certificado de sello X.509 firmado con ML-DSA. En el piloto la simulamos nosotros.
- **Papel del registro:** publica las entidades certificadoras aceptadas, los certificados de los organismos y su estado. No sustituye a la entidad certificadora.
- **Cambio de clave:** se certifica una nueva y se cierra la anterior. Ninguna se borra, porque hace falta para comprobar documentos antiguos.
- **Clave robada:** la entidad certificadora la revoca con fecha. Los documentos registrados antes siguen siendo válidos; los posteriores se rechazan.

El verificador comprueba la cadena completa: entidad certificadora, organismo y documento. Son firmas ML-DSA normales, sin STARK.

#### Quién lleva el registro y cómo arranca

Un organismo público registrador, simulado en el piloto, mantiene la lista de entidades certificadoras aceptadas y sus claves públicas.

1. La primera entidad certificadora emite el certificado del organismo registrador.
2. El organismo registrador inscribe a esa entidad como la primera aceptada y firma la inscripción con ML-DSA.
3. Ambas claves y las dos firmas quedan en el bloque génesis de Besu.
4. Sus huellas se publican fuera de la red. En el piloto, en un boletín oficial simulado con web propia; en un sistema real, en un boletín oficial.

El reconocimiento mutuo une las dos claves, pero no demuestra por sí solo que sean legítimas: dos entidades falsas podrían hacer lo mismo. La publicación externa es la que da el punto de partida.

- **El registrador** acepta o retira entidades certificadoras. No certifica organismos.
- **Las entidades certificadoras** certifican organismos. No pueden cambiar la lista.
- **Cada cambio en la lista** exige dos firmas de personas distintas y queda visible en la red.

#### Boletín oficial simulado

Cada alta, baja o cambio de clave de una entidad certificadora se publica como anuncio en un boletín simulado. El anuncio es un PDF con CSV, firmado con ML-DSA-65 por el boletín, e incluye las huellas de las claves.

Su NFT es público por completo, porque el documento no contiene datos personales:

|  | Documento de una persona | Anuncio del boletín |
| --- | --- | --- |
| Valor del CSV en la cadena | No | Sí |
| Hash del PDF | No, solo la raíz del árbol | Sí |
| Enlace al documento | No | Sí |
| Tipo documental ENI | Certificado | Publicación |
| Cómo se comprueba | CSV, DNI o NIE y solo el dato pedido | CSV y firma normal |

El anuncio se publica también en una web independiente de la red. Si solo estuviera en la cadena, la red se avalaría a sí misma.

La huella de cada clave se publica también en la web del organismo, para poder contrastarla fuera de la red.

## Fases

La primera entrega, fases 0 a 4, enseña lo novedoso sin depender de Cl@ve. La fase 0 es un experimento en paralelo y no bloquea a las demás. La segunda, fases 5 a 7, añade identidad real de pruebas, firma de documentos y ML-DSA dentro de la red.

### Primera entrega: del certificado al CSV verificable

| Fase | Entregable | Se da por terminada cuando |
| --- | --- | --- |
| 0. Experimento STARK ligero | Programa mínimo en RISC Zero que demuestra «empadronada desde antes de esta fecha» sin mostrar la fecha | La prueba se verifica, una fecha o una raíz alteradas se rechazan y hay medidas para decidir |
| 1. Base y núcleo ML-DSA | Red Besu de 4 nodos en Docker y librería TypeScript de claves, firma y verificación | La red produce bloques y la librería supera los vectores de prueba del NIST |
| 2. Registro y boletín | Contratos, registrador, primera entidad certificadora y boletín simulado, con un verificador básico por CSV | Con el CSV de un anuncio se ve el documento y se comprueba toda la cadena de confianza; tests en verde de permisos, revocación e intentos de transferencia |
| 3. Wallet y emisión | Wallet con login falso, padrón ficticio y emisión de PDF con CSV y QR | Ana pide, recibe y comparte su certificado |
| 4. Verificador | El verificador de la fase 2 ampliado con DNI o NIE y divulgación selectiva; si la fase 0 sale bien, también condiciones con STARK | Se muestran bien los cinco resultados, sin enviar el documento a quien verifica |

### Segunda entrega: identidad, firma y red

| Fase | Entregable | Se da por terminada cuando |
| --- | --- | --- |
| 5. Cl@ve de pruebas | Conector que sustituye al login falso | Un usuario de prueba completa el alta con Cl@ve |
| 6. Firma y modo anónimo | Clave de firma en la wallet, firma de PDF y CSV + wallet | Ana firma un PDF y demuestra ser titular sin dar su DNI |
| 7. Red ML-DSA | Besu modificado: transacciones y, después, consenso | Hay medidas comparables de rendimiento y tamaño frente a la etapa 1 |

### Fase 0: qué se mide y qué se decide

Se usa un certificado ficticio de empadronamiento, sin Cl@ve, red ni wallet. Se publican la raíz del árbol y la fecha límite; la fecha real y los demás datos quedan ocultos. La firma ML-DSA-65 de la raíz se comprueba aparte.

- **Se mide:** ciclos del programa, tiempo de generación, memoria, tamaño de la prueba y tiempo de verificación en servidor y navegador.
- **Se compara:** CPU frente a GPU, y con la firma ML-DSA dentro de la prueba, solo como referencia de lo que se ahorra al dejarla fuera.

| Tiempo por prueba | Decisión |
| --- | --- |
| Hasta 10 segundos, con objetivo de 5 | Las condiciones con STARK entran en la fase 4 |
| De 10 a 30 segundos | Una ronda de optimización y nueva medida; si no baja de 10, no se acepta |
| Más de 30 segundos | STARK queda en investigación; la divulgación selectiva sigue igual |

Otros límites: prueba de hasta 1 MB y verificación en el navegador en menos de 2 segundos. Se mide primero en CPU; solo se recurre a una GPU si no se cumple el límite.

Si no se puede demostrar una condición con STARK, el organismo puede firmar de antemano las más habituales, como «mayor de 18 años», y divulgarlas como un dato más.

La duración está por estimar: depende de cuántas personas se dediquen y del plazo de respuesta de Cl@ve.

## Qué se desarrolla

Todo va en TypeScript salvo tres piezas: los contratos, en Solidity; el programa que se demuestra con STARK, en Rust; y la red ML-DSA, en Java.

| Pieza | Función | Punto de partida |
| --- | --- | --- |
| `TrustRegistry` | Emisores autorizados y sus claves públicas | Nuevo, con OpenZeppelin y Foundry |
| `DocumentRegistry` | NFT institucional: metadatos ENI, estado, caducidad y compromiso | ERC-721 y ERC-5192, con OpenZeppelin y Foundry |
| `pqc` | Claves, firma y verificación ML-DSA-65 | `node:crypto` y `@noble/post-quantum` |
| `csv` | Códigos aleatorios de un mínimo de 128 bits, QR e identificador ENI | Nuevo |
| `disclosure` | Árbol de Merkle de los datos y divulgación selectiva | Nuevo, con SD-JWT como referencia |
| `stark-proof` | Demostración de condiciones, si la fase 0 sale bien | RISC Zero, con prueba STARK nativa |
| `credentials` | Emisión del certificado a la wallet | OpenID4VCI |
| `clave-connector` | Login falso y, en la fase 5, Cl@ve de pruebas | `node-saml` y el kit de Cl@ve como referencia |
| `wallet`, `issuer`, `verifier` | Aplicaciones de la demostración | Extensión de navegador, Next y Node.js |

Cada dato lleva su propio valor secreto aleatorio de al menos 128 bits, para que nadie pueda adivinar los datos ocultos a partir de su hash. El hash del PDF nunca se publica en los documentos de personas.

La wallet usa una sola clave, la de acceso, en la primera entrega. En la fase 6, cada certificado tiene la suya, y la de firma va aparte.

La verificación de firmas XML de Cl@ve se deja en una librería mantenida; no se traduce a mano.

## Criterios de aceptación

La demostración se aprueba si se cumplen todos con usuarios ficticios:

Primera entrega:

- [x] Ana pide el certificado en la wallet y lo recibe con su CSV y su QR
- [x] Ana completa el proceso sin ver ninguna referencia a claves, firmas o blockchain
- [x] Con el CSV y el DNI, un tercero comprueba «empadronada en Madrid» en su navegador sin recibir el PDF, el nombre ni la dirección
- [x] Funciona igual con un NIE
- [x] El CSV de Ana con otro DNI devuelve «no coincide»
- [x] Un certificado revocado o caducado se muestra como tal
- [x] Con la red apagada, el resultado es «no se puede comprobar ahora», nunca «no válido»
- [x] Un dato alterado, como otro municipio, o asociado a otro documento se rechaza
- [x] El NFT no se puede transferir y solo su emisor puede revocarlo
- [x] En la cadena no aparecen nombres, DNI, NIE, el valor del CSV ni hashes individuales de datos personales; solo la raíz del árbol
- [x] Cualquiera consulta los organismos y sus claves públicas sin registrarse
- [x] Se rechaza un documento de un organismo sin certificado de una entidad aceptada, o firmado con una clave dada de baja antes de emitirlo
- [x] Tras cambiar la clave de un organismo, sus documentos anteriores se siguen verificando
- [x] Las huellas del registrador y de la primera entidad certificadora coinciden con las publicadas fuera de la red
- [x] Con el CSV de un anuncio del boletín, cualquiera ve el documento completo y comprueba su firma sin DNI
- [x] Solo la cuenta del boletín puede crear NFT públicos; los demás organismos no pueden publicar el valor del CSV ni el hash del PDF
- [x] Una entidad certificadora no puede añadirse ni añadir a otra a la lista

Segunda entrega:

- [x] Una respuesta de Cl@ve alterada o sin firma se rechaza
- [x] Un reto repetido, caducado o dirigido a otro servicio se rechaza
- [x] Ana firma un PDF y se rechaza si cambia un solo byte
- [x] La firma anterior a una revocación sigue siendo válida
- [x] Ana demuestra ser la titular desde la wallet, sin dar su DNI

Se medirán también el tiempo de firma y verificación, el tiempo y la memoria para generar cada prueba STARK, su tamaño y el crecimiento de la cadena.

## Riesgos y límites

El mayor riesgo es legal: la [Ley 39/2015](https://www.boe.es/buscar/act.php?id=BOE-A-2015-10565) no admite sistemas de identificación basados en registro distribuido ante la Administración mientras no haya regulación estatal específica.

| Riesgo | Respuesta |
| --- | --- |
| La blockchain se interpreta como sistema de identificación | Cl@ve identifica y la cadena solo guarda estados; informe jurídico antes de usar personas reales |
| Desde el 27 de diciembre de 2026 entra cualquiera con su certificado, sin ese informe | Decisión para el laboratorio: se avisa antes de entrar, no se guarda el nombre y el DNI solo mientras hay una firma activa. El informe sigue pendiente |
| Datos personales en un registro que no se borra | Identificadores aleatorios, datos fuera de la cadena y evaluación de impacto |
| Alguien confunde la demostración con un certificado real | Marca «PRUEBA, SIN VALIDEZ LEGAL», nombre y diseño propios |
| Las claves en JavaScript están menos protegidas que en el hardware del móvil | Aceptado en el laboratorio; módulo nativo antes de cualquier piloto real |
| El proveedor de demostración de Cl@ve es compartido: pueden cambiarlo o cerrarlo sin avisar | Aceptado en el laboratorio; para algo más, el alta de un organismo, y solo cambia la configuración |
| La prueba STARK no cumple los límites | La demostración no depende de ella; las condiciones habituales se firman de antemano |
| Otra persona copia el CSV y lo presenta como suyo | El DNI debe coincidir y quien verifica comprueba la identidad; en el modo anónimo, la wallet firma un reto |
| Quien tiene el CSV prueba todos los DNI hasta acertar | El servidor solo da el código del DNI a quien ya acierta, y corta a quien falla muchas veces; Argon2 encarece cada intento |
| Los metadatos públicos señalan a alguien en un municipio pequeño | Tipo documental genérico, solo el día y registro por lotes |
| Quien consigue el archivo `.ide` de una cartera prueba contraseñas sin límite | Cada intento es lento (Argon2id) y la cartera lo avisa al exportar; se corta anulando la firma con Cl@ve |
| Un QR falso lleva a una web que siempre dice «válido» | Dirección escrita en el PDF; quien verifica a menudo entra por su cuenta |
| La etapa 1 sigue usando ECDSA internamente | Aceptado en el laboratorio; la fase 7 lo sustituye por ML-DSA |
| Quien opera la red puede rehacerla y cambiar las fechas de registro | Aceptado en el laboratorio, donde los cuatro validadores son nuestros; en un sistema real, validadores de varias administraciones o un sello de tiempo cualificado |

No se usarán las pruebas Groth16 de RISC Zero, porque dependen de curva elíptica y no son poscuánticas. Las STARK nativas tienen una seguridad objetivo de unos 96 bits y advertencias de privacidad: valen para investigar, no para producción.

## Equipo y decisiones pendientes

El equipo ya cubre Solidity. Hacen falta además TypeScript para servicios y wallet, operación de nodos, Rust para las fases 0 y 4, Java para la fase 7 y apoyo jurídico antes de usar personas reales.

- [ ] ¿Qué organismo actúa como titular y solicita el alta en Cl@ve? El laboratorio no lo necesita; un piloto real, sí
- [x] ¿Funciona el kit de Cl@ve contra Servicios Estables sin alta previa? Sí: su proveedor de demostración acepta nuestra dirección (26 de diciembre de 2026). No se ha preguntado a soporte si admite este uso
- [ ] ¿Qué condición se demuestra primero con STARK? Propuesta: «más de 3 años empadronada»
- [ ] Si la red no responde, ¿se acepta para el acceso un estado firmado de pocos minutos? Propuesta: sí para acceder, no para firmar
- [ ] ¿Qué organismo haría de registrador en un sistema real, y con qué competencia legal? En el piloto se simula

## Primeros pasos

1. Arrancar la red Besu de 4 nodos y crear la librería ML-DSA-65.
2. Programar la divulgación selectiva y probarla con un certificado ficticio.
3. En paralelo, hacer el experimento de la fase 0 y medirlo.
4. Programar `TrustRegistry` y `DocumentRegistry` con sus tests.
5. Publicar el primer anuncio del boletín simulado y comprobarlo con su CSV.
6. Solicitar el alta en Cl@ve, para que esté lista en la segunda entrega.

## Fuentes

- [Descargas de Cl@ve](https://administracionelectronica.gob.es/ctt/clave/descargas)
- [Ley 39/2015, BOE](https://www.boe.es/buscar/act.php?id=BOE-A-2015-10565)
- [RISC Zero, tipos de prueba](https://dev.risczero.com/api/3.0/recursion)
- [Medición pública de ML-DSA-44 en RISC Zero](https://github.com/KaspaKii/kaspa-pq-zk-bench)
- [Norma Técnica de Interoperabilidad de Documento Electrónico, BOE](https://www.boe.es/buscar/act.php?id=BOE-A-2011-13169)
