# Formato de las firmas (v1)

Lo implementa `@comun/core`: `cms`, `timestamp` y, para decidir si son de fiar, `trust`. Todo es estándar, y OpenSSL 3.5 lo valida
sin nuestro código. Es un laboratorio: **no son firmas ni sellos cualificados**.

## CMS

Una firma es un `SignedData` (RFC 5652) con ML-DSA-65 sin contexto (RFC 9882) y un solo firmante:

| Parte | Contenido |
|---|---|
| Resumen | SHA-512 |
| Atributos firmados | `contentType`, `messageDigest` y `signingCertificateV2` con el SHA-256 del certificado |
| Certificado | El de quien firma, dentro. El de la entidad que lo certifica sale del registro |

Al leerla se vuelve a construir con sus datos y tiene que dar los mismos bytes: otra codificación de lo mismo se rechaza.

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
