# Formato de las firmas (v1)

Lo implementa `@comun/core`: `cms`, `timestamp`, `signing`, `pdf-signature` y, para decidir si son de fiar, `trust`. Todo es estándar, y OpenSSL 3.5 lo valida
sin nuestro código. Es un laboratorio: **no son firmas ni sellos cualificados**.

## CMS

Una firma es un `SignedData` (RFC 5652) con ML-DSA-65 sin contexto (RFC 9882) y un solo firmante:

| Parte | Contenido |
|---|---|
| Resumen | SHA-512 |
| Atributos firmados | `contentType`, `messageDigest` y `signingCertificateV2` con el SHA-256 del certificado |
| Certificado | El de quien firma, dentro. El de la entidad que lo certifica sale del registro |

Al leerla se vuelve a construir con sus datos y tiene que dar los mismos bytes: otra codificación de lo mismo se rechaza.

Lo firmado va dentro, o aparte si es un documento. El sello de tiempo, si lo lleva, es un atributo sin firmar
(`signatureTimeStampToken`), porque se pone después.

## Certificado de una persona

La firma de una persona es una clave ML-DSA-65 que crea su cartera, con un X.509 de un año. Lo emite la entidad que certifica al
organismo de `COMUN_ISSUER`:

| Parte | Contenido |
|---|---|
| Titular | `serialNumber` con `IDCES-` y el DNI o NIE, `commonName` con el nombre y la unidad «PRUEBA, SIN VALIDEZ LEGAL» |
| Usos | `digitalSignature` y `nonRepudiation`; no puede certificar a nadie ni sellar fechas |
| Vigencia | Hasta que acaba el mismo día del año siguiente, en España |

Un organismo se reconoce por `organizationIdentifier`, que aquí no puede estar: ninguno pasa por el otro (`readCertificate` y
`readPersonCertificate`).

**Pedirlo**: con OpenID4VCI, como los demás certificados, con la configuración `firma` y el formato propio `comun-x509`: el DER en
base64. Cada persona tiene uno, y al crear otro se anula el anterior.

**En la red** solo queda una entrada como la de cualquier certificado, en el mismo lote (`signingEntry`):

- **Identificador**: 30 caracteres del SHA-256 de `cracoa-comun:signing-id:v1:` y el número de serie, que son 16 bytes aleatorios.
- **Raíz**: la de un [árbol](formato-arbol.md) con un solo dato, `signing_certificate`, el SHA-256 del X.509. Su sal son los 16 primeros
  bytes del SHA-256 de `cracoa-comun:signing-salt:v1:` y el número de serie.

Quien tiene el X.509, que va dentro de cada documento firmado, llega a la entrada y a su estado. Quien solo ve la red no sabe de quién es.

**Anularlo**: con Cl@ve, sin la cartera ni la contraseña. La fecha queda en la red. Si aún no se había registrado, no llega a estarlo.

## Identidad en la cartera

Una identidad es el certificado de la firma, su clave y la semilla de la que salen las claves de los certificados de empadronamiento
([titular](formato-arbol.md#titular)). Puede haber varias en el mismo ordenador, cada una con su contraseña.

**Cifrada** (`@comun/core/identity`): AES-256-GCM, con una clave que sale de la contraseña, de 10 caracteres o más, con Argon2id (3 pasadas,
64 MiB) y 16 bytes de sal. Dentro van seguidos la semilla de la firma (32 bytes), la de los certificados (32) y el X.509 en DER. Al
abrirla se comprueba que la clave es la del certificado.

**En el ordenador** (`chrome.storage.local`) se guarda cifrada, con un código para encontrarla: Argon2id del DNI o NIE con una sal de ese
ordenador. Ni el DNI ni el nombre quedan escritos.

**Abierta**, y hasta 15 minutos después de usarla, en la memoria de Chrome están el certificado y la semilla de los certificados. La clave de
la firma no: para firmar, exportar o cambiar la contraseña se escribe la contraseña.

**Exportada**, es un archivo `.ide`: la misma identidad cifrada, con la contraseña que tenía entonces. Es JSON, con los bytes como listas de
números:

```json
{ "format": "cracoa-comun-ide", "version": 1, "salt": […], "iv": […], "box": […] }
```

Para importarlo hacen falta el DNI o NIE y esa contraseña, y que la firma siga activa en la red. No se emite ni se anula nada.

**Límites:**

- **Quien tenga el archivo, o el perfil de Chrome, puede probar contraseñas sin límite.** Cada intento es lento, pero una fácil acaba cayendo.
  Se corta anulando la firma con Cl@ve; para los certificados de empadronamiento, la administración los revoca o se espera a que caduquen.
- **Cambiar la contraseña no cambia los archivos ya exportados**: se abren con la anterior.
- Con el perfil de Chrome se puede probar si está un DNI concreto. Es lento, no imposible.
- No protege un ordenador infectado mientras la cartera está abierta.

## PDF firmado

Una firma PAdES con sello de tiempo: el CMS va dentro del PDF, con `SubFilter` `ETSI.CAdES.detached`. Lo prepara la cartera
(`extension/src/pdf.ts`, con `pdf-lib`), que añade antes la hoja de firma. La fecha de esa hoja es la del ordenador; la que cuenta es la
del sello.

- **Lo firmado**: el fichero entero menos el hueco de la firma. `ByteRange` empieza en 0, acaba en el último byte y solo hay uno.
- **El hueco**: 24 000 bytes en hexadecimal. Lleva el CMS en minúsculas y ceros hasta el final.
- **La marca**: `/ComunSignature 1` en el diccionario de la firma. Distingue una firma de aquí estropeada de la de otro programa.

**Comprobarlo** (`readPdfSignature` y `checkSignature`), en el navegador y sin enviar el fichero:

1. El resumen es el del fichero, y el hueco es exactamente como se escribiría aquí. Cambiar, añadir o quitar un byte se nota.
2. El sello es de esa firma y lo puso un organismo del registro con una clave en vigor.
3. El certificado lo emitió una entidad aceptada, y su raíz es la que está en la red.
4. La hora del sello es anterior a la anulación y está dentro del año del certificado. Lo que se firmó antes de anularla sigue valiendo.

**Límites:**

- **Los lectores de PDF** aún no conocen ML-DSA: enseñan que hay una firma, pero no la validan. OpenSSL 3.5 sí.
- **El sello se puede cambiar por otro posterior** de la misma firma: no está firmado por la persona. No sirve para adelantar la fecha.
- **La anulación lleva la hora de la red y el sello, la del servidor.** Si no coinciden, lo firmado en esos segundos puede quedar al otro
  lado.
- **Una firma por documento.** No se firman PDF con contraseña, ya firmados ni de más de 20 MB.

## Sello de tiempo

Dice a qué hora existía una firma. Es un token de la RFC 3161 dentro de un CMS como el de arriba:

- **Qué se sella**: el SHA-512 de la firma. Quien pone la hora no ve la firma, el documento ni quién firma.
- **Hora**: la del servidor, en segundos.
- **Política**: `2.999.1`, de la rama de los ejemplos. No sigue ninguna de verdad.

Lo pone el organismo de `COMUN_TSA`, dado de alta en el registro como los demás. Su certificado lleva un solo uso ampliado, crítico:
`timeStamping`. En la red su máscara de documentos es 0, así que no puede registrar ninguno.

**Pedirlo**: `POST /comun/api/public/timestamp` con `{"imprint": "<SHA-512 en hexadecimal>"}`. Devuelve el token en DER. Admite 60
peticiones por hora y dirección IP. Si el organismo no tiene una clave en vigor, responde 503 y no sella.

**Comprobarlo** (`trustedTime`): el sello es de esa firma; su certificado es el inscrito en el registro a esa hora y sirve para sellar; lo
certificó una entidad aceptada por el registrador.

**De quién hay que fiarse**: de ese organismo. Quien robe su clave puede poner la hora que quiera, también una pasada. Revocarla con
fecha invalida los sellos posteriores a ella, no los que alguien haya antedatado.

Para comprobar uno con OpenSSL (`openssl ts -verify` aún no admite ML-DSA):

```bash
openssl cms -verify -inform DER -in token.der -CAfile entidad.pem -purpose timestampsign -cades -out info.der
```
