# Aceptación

## Primera entrega, fases 0 a 4

Cada criterio del [plan](plan-piloto.md#criterios-de-aceptación) y lo que lo comprueba. «Navegador» es
`e2e/acceptance.test.ts` (`pnpm e2e`), con personas ficticias y una red que solo existe mientras dura.

| Criterio | Dónde se comprueba |
|---|---|
| Ana pide el certificado en la wallet y lo recibe con su CSV y su QR | Navegador: «la cartera confirma, la página descarga el PDF…» |
| Ana no ve referencias a claves, firmas o blockchain | Navegador: se buscan esas palabras en la cartera y en cada pantalla de la petición |
| Con el CSV y el DNI, un tercero comprueba «empadronada en Madrid» sin recibir el PDF, el nombre ni la dirección | Navegador: «se confirma escribiendo el código…». `tests/issuer.test.ts`: el servidor solo da el municipio y el código del DNI |
| Funciona igual con un NIE | Navegador: el mismo paso, con Omar |
| El CSV de Ana con otro DNI devuelve «no coincide» | Navegador: «no coincide con el DNI de otra persona…» |
| Un certificado revocado o caducado se muestra como tal | Navegador: «la administración lo revoca…» y «deja de valer cuando caduca» |
| Con la red apagada, «no se puede comprobar ahora» | Navegador: «sin red…» |
| Un dato alterado, o de otro documento, se rechaza | Navegador: otro municipio. `packages/core/tests/trust.test.ts`: datos y documentos ajenos |
| El NFT no se puede transferir y solo su emisor puede revocarlo | `DocumentRegistry.t.sol`: `test_CannotBeTransferred` y `test_OnlyTheIssuerRevokes` |
| En la cadena no hay nada personal, solo la raíz | Navegador: «en la red no hay nada personal» busca nombres, DNI, NIE, CSV, sales y hashes en todas las transacciones |
| Cualquiera consulta los organismos y sus claves sin registrarse | Navegador: «enseña los organismos…» |
| Se rechaza un documento de un organismo sin certificado, o con una clave dada de baja antes | `packages/core/tests/trust.test.ts` y `DocumentRegistry.t.sol`: `test_RevokedKeyStopsNewDocumentsButKeepsOldOnes` |
| Tras cambiar la clave de un organismo, sus documentos anteriores se siguen verificando | Navegador: «tras cambiar la clave…» |
| Las huellas del registrador y de la primera entidad coinciden con las publicadas fuera de la red | Navegador: «enseña los organismos…», contra `published.json`. En la red en marcha, `pnpm network:check` |
| Con el CSV de un anuncio, cualquiera lo ve completo y comprueba su firma sin DNI | Navegador: «un anuncio se ve entero…» |
| Solo el boletín puede crear NFT públicos | `DocumentRegistry.t.sol`: `test_OnlyTheBulletinPublishes` |
| Una entidad no puede añadirse ni añadir a otra | `TrustRegistry.t.sol`: `test_ListChangesOnlyWithTwoSigners`, `test_NobodySkipsTheTwoSigners` y `test_AuthorityOnlyTouchesItsOrganisms` |

Además, en el navegador se comprueba «más de 3 años» con una prueba STARK real y otra alterada, que se rechaza; que ni el DNI ni
el código salen del navegador ni quedan en los registros, y que nada se sale de la pantalla a 360 px.

**A mano, en PRE:** el flujo completo en un móvil para comprobar, y el tiempo que tarda allí la respuesta de «más de 3 años».

## Fase 5: Cl@ve de pruebas

| Criterio | Dónde se comprueba |
|---|---|
| Una persona de prueba completa la petición con Cl@ve | Navegador, con un Cl@ve simulado: «la cartera confirma…». Con el de verdad, a mano en PRE |
| Una respuesta alterada, sin firma o firmada por otro se rechaza | `tests/clave.test.ts`: «rejects a response that is altered, unsigned or from someone else» |
| Un reto repetido, caducado o dirigido a otro servicio se rechaza | `tests/clave.test.ts`: «rejects a response that is repeated, expired, or for another request or service» |
| Quien cancela no pide nada | Navegador: «sin identificarse no se pide nada» |
| El código solo vale una vez y en el navegador que empezó | `tests/issuer.test.ts`: «offers it once to who has identified, in the browser that started» |
| De quien se identifica no queda nada en los registros | Navegador: «ni el DNI ni el código…». `tests/clave.test.ts`: «lets anyone in with their own name, and writes nothing about them» |
| Entra cualquiera con su certificado, y no se guarda su nombre ni su domicilio | Navegador: «entra cualquiera con su certificado…». `tests/issuer.test.ts`: «keeps neither the CSV, the PDF nor who it is» |
| El DNI de una firma se borra al anularla | Navegador: «en la red no hay nada personal» |

**A mano, en PRE:** la petición completa con el certificado de pruebas, y que reenviar la misma respuesta se rechaza.

## Fase 6: firma y modo anónimo

| Criterio | Dónde se comprueba |
|---|---|
| Ana demuestra ser la titular sin dar su DNI | Navegador: «demuestra que está en el padrón sin dar el DNI…» |
| Quien comprueba no recibe el DNI, el nombre ni el código | El mismo paso. `tests/presentation.test.ts`: «gives the municipality to who asked, and nothing that says who it is» |
| Se rechaza un reto repetido, ajeno o caducado, y otra cartera | Navegador: «un enlace usado…». `tests/presentation.test.ts` |
| Dos certificados de la misma cartera llevan claves distintas | `tests/issuer.test.ts`: «uses another key for each certificate, that it can work out again» |
| Una respuesta que el servidor altera se rechaza | Navegador: «un enlace usado, el certificado de otra cartera o una respuesta alterada no valen» |
| Ana firma un PDF y se rechaza si cambia un solo byte | Navegador: «cualquiera comprueba quién firmó un PDF…». `tests/pdf-signature.test.ts`: «a signed PDF that changes»; con `EVERY_BYTE`, todos los bytes |
| Lo firmado antes de anular la firma sigue valiendo, y lo de después no | Navegador: «crear otra anula la anterior…». `tests/pdf-signature.test.ts`: «is still valid if the signature was revoked afterwards, and not before» |
| La firma del PDF es estándar | `tests/pdf-signature.test.ts`: «is valid for OpenSSL», con OpenSSL 3.5 |
| El documento no sale del navegador, ni al firmarlo ni al comprobarlo | Navegador: «firma un PDF en la cartera…» y «cualquiera comprueba quién firmó un PDF…» |
| La firma se crea con Cl@ve y una contraseña, y su clave solo se guarda cifrada | Navegador: «crea su identidad con una contraseña…». `packages/core/tests/signing.test.ts` |
| Crear otra firma anula la anterior, y se anula sin la cartera | Navegador: «crear otra anula la anterior…». `tests/signature.test.ts` |
| El certificado de una persona no pasa por el de un organismo, ni al revés | `packages/core/tests/signing.test.ts` |
| De una firma, en la red solo queda la raíz | Navegador: «en la red no hay nada personal» |
| El sello de tiempo es estándar | `packages/core/tests/timestamp.test.ts`: «is valid for OpenSSL», con OpenSSL 3.5 |
| Se rechaza el sello de otra firma, el de un organismo que no sella y el de una clave revocada | `packages/core/tests/timestamp.test.ts` |
| La cartera se actualiza con un botón, y si falla la descarga sigue la que había | Navegador: «la cartera se actualiza con un botón…», con una carpeta simulada. Elegir la de verdad y el reinicio, a mano |
| Quien pone la fecha no recibe la firma ni el documento | `tests/timestamp.test.ts`: «puts the date on a signature, from its imprint alone» |

## Cartera con identidades

| Criterio | Dónde se comprueba |
|---|---|
| Bloqueada, ni en lo guardado ni en el archivo se leen el nombre, el DNI, las claves o la contraseña. Abierta, tampoco está la clave de la firma | Navegador: «crea su identidad con una contraseña…», «se bloquea sola…» y «cambia la contraseña…» |
| Se bloquea a los 15 minutos, y la página no consigue nada hasta que se abre | Navegador: «se bloquea sola…» |
| Sin identidad, o con la de otra persona abierta, no se emite nada | Navegador: «sin identidad en la cartera…» y «cada identidad tiene su contraseña…» |
| Al cambiar la contraseña, la firma es la misma y la anterior deja de abrirla | Navegador: «cambia la contraseña…» |
| En otro ordenador, lo exportado firma un PDF que se da por válido y demuestra un certificado pedido antes | Navegador: «se lleva a otro ordenador…» |
| Se rechaza el archivo con otra contraseña, otro DNI, alterado o con la firma anulada | El mismo paso y «crear otra anula la anterior…». `packages/core/tests/identity.test.ts` |
| La cartera 0.4 conserva su firma y no deja nada sin cifrar | Navegador: «la cartera de antes conserva la firma…» |

**A mano, en PRE:** actualizar la cartera, firmar un PDF, exportar, quitar la identidad e importarla.
