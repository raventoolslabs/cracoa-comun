# Cracoa Común

App de Cracoa servida bajo `/comun`: backend Hono (`src/`) y web Next (`web/`). Hereda la sesión, la IA y el
agente de Cracoa (ver `CLAUDE.md`).

Es el piloto de [docs/plan-piloto.md](docs/plan-piloto.md): certificados firmados con ML-DSA-65 que se comprueban con
el CSV sin ver el documento. Laboratorio con autoridades simuladas, sin validez legal. Las tareas
están en el proyecto COMUN de Cracoa Proyects.

## Desarrollo

Con Cracoa en marcha (`pnpm dev` en su repo):

1. Crea el esquema y el rol en su Postgres, una vez (el SQL lo dio `ops/create-app`).
2. Registra la app en el `.env` de Cracoa y reinícialo:

   ```
   CRACOA_APPS=[{"slug":"comun","name":"Cracoa Común","url":"http://localhost:6302","mcpUrl":"http://localhost:6303/mcp","secret":"<CRACOA_APP_SECRET de .env>"}]
   ```

3. Da acceso en Cracoa → Administración → Aplicaciones (sin decidir, nadie entra).
4. Pon `COMUN_ADMIN_ORGANIZATION` en `.env` (`.env.example` dice de dónde sale).
5. `pnpm dev` aquí y abre Cracoa en `/comun`.

## Producción

En el servidor de Cracoa (1.23.0 o posterior), con el `.env` del despliegue: `DATABASE_URL`, `CRACOA_APP_SECRET`,
`COMUN_PUBLIC_URL` y `COMUN_ADMIN_ORGANIZATION`. Antes tiene que estar en marcha la red Besu, que deja
`network/.env`. El token de GitHub Packages solo hace falta para construir.

```bash
export NODE_AUTH_TOKEN="$(pnpm config get //npm.pkg.github.com/:_authToken)"
docker compose --env-file network/.env --env-file /opt/docker/comun/.env up -d --build
```

En Cracoa, la entrada de `CRACOA_APPS` apunta a `http://comun-web:6302` y `http://comun-api:6303/mcp`.

### Dominio público

La zona sin sesión es la misma web en otro dominio (`COMUN_PUBLIC_URL`). Allí solo existen `/comun`, que muestra la
portada, `/comun/public/*` y `/comun/api/public/*`; lo demás da 404 (`web/public-zone.ts`). En PRE es
`https://comun.pre.raventoolslabs.com`, que solo se alcanza por Tailscale.

El front de Cracoa importa los sitios de `./caddy/sites/*.caddy`:

```
comun.pre.raventoolslabs.com {
	import common
	tls /data/certs/comun.pre.raventoolslabs.com.fullchain.pem /data/certs/comun.pre.raventoolslabs.com.key.pem
	header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self' https://se-pasarela.clave.gob.es"
	redir / /comun
	reverse_proxy comun-web:6302 {
		# Fijo: es lo que activa el filtro de la zona pública.
		header_up Host comun.pre.raventoolslabs.com
	}
}
```

## Fase 1: núcleo ML-DSA (`packages/core/`)

`@comun/core/pqc` crea claves, firma y verifica con ML-DSA-65; lo usan igual el backend, la web y la extensión. Se
compila a `packages/core/dist` (`pnpm build:core`, que ya lanzan `dev`, `build` y `check`): tras cambiarlo con `pnpm dev`
en marcha, hay que repetirlo.

`@comun/core/csv` crea el código de verificación (28 caracteres, 140 bits), el identificador ENI que sale de él, el enlace y
el QR. El CSV va en el enlace detrás de `#`, para que no llegue a los logs.

`@comun/core/x509` emite, lee y comprueba los certificados de organismos y entidades certificadoras. Son X.509 estándar con
ML-DSA-65: los valida también OpenSSL 3.5.

Los tests pasan los vectores ACVP del NIST y lo contrastan con OpenSSL. Para regenerar los vectores:
`node packages/core/tests/vectors/fetch.mjs`.

## Fase 1: red Besu (`network/`)

Cuatro validadores QBFT con gas a cero, en Docker. Ocupan unos 2 GB de memoria. Para crearla hace falta Foundry: los
contratos van en el bloque génesis.

```bash
pnpm network:setup                                      # una vez: claves, cuentas y génesis
docker compose -f network/docker-compose.yml up -d
pnpm network:check                                      # bloques, permisos y registro de confianza
```

- El RPC está en `127.0.0.1:8545` y, para otros contenedores, en `http://besu-1:8545` dentro de la red `comun-chain`.
  Lee cualquiera; escriben las cuentas de `network/data/node-*/permissions_config.toml`. Para autorizar otra, se añade
  en los cuatro y se reinician.
- **El génesis** ya trae inscritos el registrador, el boletín y la primera entidad certificadora. La entidad certifica al
  registrador y él firma la inscripción de la entidad. `TrustRegistry` está en `0x…c0a001` y `DocumentRegistry`, en
  `0x…c0a002`. Cambiar un contrato obliga a crear la red de nuevo.
- **Las huellas** de sus claves quedan en `network/data/config/published.json`, para publicarlas fuera de la red.
- **Las claves privadas**, en `network/data/keys`: `*.key` son cuentas de la red y `*.seed`, claves ML-DSA. Las cuentas
  `reserve-*` ya están autorizadas y esperan a los organismos y entidades que se den de alta.
- `network/data` lleva las claves y la cadena, fuera de git. Para empezar de cero: `down`, borrar esa carpeta y repetir.
- Sin transacciones hay un bloque cada 30 s; con ellas, cada 2 s. Con un validador parado, sigue; con dos, se detiene y
  continúa sola cuando vuelven.

### El backend y la red

- `GET /comun/api/registry/status` dice si el servidor tiene las claves de todos los inscritos. Solo la ven los
  administradores de `COMUN_ADMIN_ORGANIZATION`, que son quienes llevan el registro.
- `POST /comun/api/public/chain` es para el navegador de quien comprueba, sin sesión: hace de nodo JSON-RPC, pero solo
  admite `eth_call` a los dos contratos. No hay límite de peticiones por IP: si el dominio deja
  de ser solo de Tailscale, hay que ponerlo en Caddy.
- `network/data/keys` se monta en `comun-api` con el usuario que creó la red. **La copia de seguridad de Cracoa no la
  incluye:** hay que copiarla aparte, porque una clave perdida no se recupera.

### La administración

En `/comun`, con sesión de Cracoa y solo para los administradores de `COMUN_ADMIN_ORGANIZATION`:

- **Organismos:** darlos de alta o de baja, cambiar su clave y revocarla con fecha. Sus claves se crean en
  `network/data/keys` y su cuenta sale de las de reserva.
- **Certificados:** se busca uno con su código, se ve su estado y se revoca, sin saber de quién es. No se puede deshacer.
  El código no sale del navegador.
- **Entidades certificadoras:** cada cambio lo propone una persona y lo firma otra. La red solo ve las dos cuentas del
  registrador, que están en el servidor: quien exige que sean dos usuarios de Cracoa es el backend, con la tabla
  `proposal`. Una propuesta hecha por otra vía no tiene autor y solo se puede rechazar.
- **Anuncios:** los del boletín. Se publican solos al confirmar un cambio.

Para proponer una entidad hace falta su certificado. El de una simulada se crea junto a su clave con
`pnpm network:authority PRB000004 "Entidad Certificadora Dos (simulada)"`, que deja el `.pem` en la carpeta actual y
escribe la huella. Solo puede certificar organismos una entidad cuya clave tenga este servidor.

El asistente de Cracoa lee el registro y los anuncios por `/mcp`, pero no cambia nada: las firmas se dan en la pantalla.

## Fase 2: contratos (`contracts/`)

Con [Foundry](https://getfoundry.sh); las librerías de Solidity las instala `pnpm install`. Desde `contracts/`:
`forge test` y `forge fmt`. Si cambia la interfaz de un contrato, `pnpm contracts:abi` actualiza la de
`@comun/core/contracts`.

`TrustRegistry` publica las entidades certificadoras, los organismos y sus claves:

- La lista de entidades la cambia el registrador con dos cuentas distintas: una propone y la otra confirma.
- Cada entidad certifica a sus organismos, cambia sus claves o las revoca con fecha. No puede tocar la lista ni los
  organismos de otra.
- Ninguna clave se borra. Una vale para lo registrado desde `validFrom` y antes de `validUntil`.
- El contrato controla quién escribe, pero no comprueba firmas ML-DSA: eso lo hace quien verifica.

`DocumentRegistry` guarda un NFT por documento, del organismo que lo emite y no transferible:

- El token es el identificador ENI del documento, que sale del CSV. `tokenURI` da los metadatos ENI en la propia cadena.
- De un documento personal solo guarda la raíz de su árbol. Se registran por lotes; en un bloque caben cien.
- Solo el boletín registra documentos públicos, con el CSV, el hash del PDF y el enlace.
- Revocar cambia el estado, sin borrarlo ni decir el motivo.

## Fase 2: boletín

Cada minuto, el backend busca en la red cambios confirmados en las entidades certificadoras que no tengan anuncio, y los
publica. El primero de todos lleva las huellas de las claves del arranque, y solo sale si el servidor tiene esas claves.

1. Crea el PDF, con su CSV y su QR, y lo guarda en `app_comun.announcement`. Desde ese momento está en el boletín.
2. Lo firma con la clave del boletín y lo registra en `DocumentRegistry`, con el CSV, el hash y el enlace.

Si algo falla, lo intenta de nuevo en el siguiente repaso, sin repetir lo ya hecho.

- **Sin `COMUN_PUBLIC_URL` no publica nada:** esa dirección queda para siempre en cada PDF y en la red. Cambiarla después
  rompe los enlaces de los anuncios antiguos.
- **Si se crea la red de nuevo,** hay que vaciar `app_comun.announcement`: los anuncios son de la red anterior.
- El boletín está en `/comun/public/bulletin`, y se lee aunque la red no responda. En `/comun/api/public/announcements` está
  lo que hace falta para comprobar cada anuncio: el PDF y la firma.
- La firma es del PDF completo, con el contexto `cracoa-comun:document:v1`. La comprueba también OpenSSL 3.5, con
  `openssl pkeyutl -verify -rawin` y `-pkeyopt context-string:cracoa-comun:document:v1`.

## Fase 2: verificador

- `/comun/public/verify#<CSV>` comprueba un anuncio y lo enseña. Lo hace el navegador (`web/lib/verify-announcement.ts` y
  `@comun/core/trust`): del servidor salen el PDF, su firma y lo que dicen los contratos, no el resultado.
- Comprueba que el PDF es el registrado, que lo firmó el boletín con una clave en vigor al registrarlo y que esa clave la
  certificó una entidad inscrita por el registrador. Después, si sigue vigente.
- El anuncio que se ve sale del propio PDF, que lleva su contenido en los metadatos XMP. Un texto aparte no iría firmado.
- Con la red apagada, el resultado es «No se puede comprobar ahora».
- `/comun/public/organisms` enseña los organismos, las entidades certificadoras y las huellas de sus claves.

## Fase 3: emisor

En `/comun/public/certificate` la persona se identifica con Cl@ve (fase 5), confirma en la cartera y la página descarga su
certificado de empadronamiento en PDF. Lo emite el organismo de `COMUN_ISSUER`: hay que darlo de alta antes en la administración, con permiso para
certificados. Sin esa variable, o sin las de Cl@ve, no se emite ninguno.

- **Protocolo:** OpenID4VCI 1.0, solo con código pre-autorizado. Las rutas cuelgan de `/comun/api/public/issuer` y los
  metadatos están en `/.well-known/openid-credential-issuer/comun/api/public/issuer`. El formato del certificado es propio
  ([docs/formato-arbol.md](docs/formato-arbol.md)).
- **Qué se guarda:** los datos del certificado con sus sales, su raíz y la firma (`app_comun.certificate`). El código de
  verificación y el PDF solo los recibe la persona: si los pierde, pide otro certificado.
- **La red:** cada minuto se registran juntos los pendientes, solo con su identificador, el día, la caducidad y la
  raíz. Hasta entonces el certificado está «En preparación». Caduca a los 90 días.
- **Las ofertas** duran cinco minutos, valen una vez y están en memoria: al reiniciar `comun-api` hay que pedirlo otra vez.

## Fase 3: cartera (`extension/`)

Una extensión de Chrome (Manifest V3) que guarda identidades: la firma de una persona y la semilla de la que sale la clave de cada
certificado, distinta en cada uno. Se abre para confirmar una petición, recibe el certificado, comprueba que es el suyo y se lo entrega a la
página, que lo descarga. No guarda ninguno.

- **Cada identidad** se crea con Cl@ve en «Mi firma» y va cifrada con su contraseña. Sin ella no se piden certificados.
- **Se abre con el DNI o NIE y la contraseña**, y se bloquea a los 15 minutos sin usarla, con «Bloquear» o al cerrar Chrome.
- **Se lleva a otro ordenador** con «Exportar certificados», que descarga un archivo `.ide`, y «Importar certificados». El formato y lo que no
  protege están en [docs/firma.md](docs/firma.md#identidad-en-la-cartera).
- **Quien olvida la contraseña** y no ha exportado nada vuelve a empezar con Cl@ve: otra firma, y la anterior se anula.
- **La cartera 0.4** guardaba una sola firma y la semilla, sin cifrar. Al actualizarla se escribe la contraseña de la firma, se convierte en
  una identidad y se borra lo que estaba sin cifrar.

La página reconoce una cartera anterior y pide actualizarla antes de emitir nada (`WALLET_VERSION`).

Se instala desde `/comun/public/wallet`, que da el zip y los pasos: en Windows y macOS, Chrome no deja instalar con un clic
una extensión de fuera de su tienda. El zip lo crea `pnpm --filter extension build` en `web/public/public`, y la imagen de
la web lo compila para el `COMUN_PUBLIC_URL` del despliegue.

**Se actualiza con un botón** (`extension/src/update.ts`). Al instalarla se elige una vez su carpeta. Después, al abrirla compara su versión
con la de `cartera-comun.json`, que se crea junto al zip; si hay otra posterior, la descarga, la escribe en esa carpeta y se reinicia.

- **Para sacar una versión**, sube `version` en `extension/package.json`. Sin eso, nadie recibe el cambio.
- **Se fía de lo que sirve nuestra web:** quien la controle puede cambiar la cartera de quien pulse el botón. El zip no va firmado.
- **Desde la página** («Actualizar la cartera»), Chrome suele pedir un segundo clic, ya en la cartera. Antes de Chrome 127 se abre en una
  pestaña.
- **Las anteriores a la 0.4** no tienen el botón: hay que descargar el zip y sustituir la carpeta una última vez.

Para desarrollar, carga la carpeta `extension/dist` en `chrome://extensions`:

- **El dominio** queda fijo al compilar, y la cartera no actúa en ningún otro. Sin `COMUN_PUBLIC_URL`, ni en el entorno ni
  en `.env`, es `http://localhost:6302`.
- **El identificador** de la extensión sale de `KEY` (`extension/vite.config.ts`): si cambia, todo el mundo se queda sin sus
  identidades, salvo quien las haya exportado.
- **Para probar todo en local**, `pnpm dev` necesita esa misma dirección en `COMUN_PUBLIC_URL` y **una red propia**: con ella
  puesta el servidor también publica y registra, y lo que se escribe en la red no se borra.

## Fase 6: demostrarlo sin dar el DNI

En `/comun/public/verify`, quien comprueba crea un enlace que vale 10 minutos y una respuesta. La titular lo abre, escribe el código de su
certificado y confirma en la cartera, que firma el reto. Quien comprueba ve el municipio, no el DNI, el nombre ni el código. El
formato está en [docs/formato-arbol.md](docs/formato-arbol.md#titular).

- **Los enlaces y las respuestas** están en memoria: al reiniciar `comun-api` hay que crear otro enlace.
- **Los certificados anteriores a la cartera 0.3** no sirven para esto: hay que pedir otro. Con el DNI se siguen comprobando.
- **Lo que no evita:** alguien puede reenviar a la titular un enlace ajeno y aprovechar su respuesta. Por eso la cartera avisa de que
  solo se confirme si se esperaba. Y enseñar dos veces el mismo certificado se puede relacionar.

## Fase 6: la firma de una persona

En `/comun/public/signature` la persona se identifica con Cl@ve y elige una contraseña en la cartera, que crea la clave. La certifica
durante un año la entidad que certifica al organismo de `COMUN_ISSUER`, así que este servidor tiene que custodiar su clave. En la misma
página se anula, también sin la cartera. El formato está en [docs/firma.md](docs/firma.md).

- **Qué se guarda:** el DNI o NIE, la raíz y las fechas (`app_comun.signing_certificate`). El DNI hace falta para anularla.
- **La red:** solo la raíz, en el mismo lote que los certificados. Hasta entonces, cerca de un minuto, no se puede comprobar.

## Fase 6: firmar y comprobar un PDF

La persona firma desde la cartera, en su propia pestaña: elige el PDF, escribe la contraseña y descarga una copia firmada, con una hoja más.
Cualquiera la comprueba en `/comun/public/verify`. El documento no sale del navegador en ninguno de los dos casos; al servicio de fecha solo
va la huella de la firma. El formato está en [docs/firma.md](docs/firma.md).

- **Antes de firmar**, la cartera mira en la red si la firma sigue activa. Si se ha anulado, no firma.
- **Para probar todos los bytes**, no una muestra: `EVERY_BYTE=0/4 npx tsx --test tests/pdf-signature.test.ts`, y lo mismo con `1/4`, `2/4`
  y `3/4` en otros procesos. Tarda unos minutos.

## Fase 6: servicio de fecha

Un organismo simulado pone la hora a las firmas (sello de tiempo, RFC 3161, con ML-DSA-65). Solo recibe la huella de cada firma. El
formato y las comprobaciones están en [docs/firma.md](docs/firma.md).

1. En `/comun`, Organismos → Añadir organismo, elige «Pone la fecha a las firmas».
2. Pon su código en `COMUN_TSA` y reinicia `comun-api`. Sin esa variable no se firma ningún documento.

## Fase 5: identificarse con Cl@ve

`src/infrastructure/clave` envía a la persona a Cl@ve y comprueba la respuesta firmada (SAML 2.0) con `node-saml`. Solo vale si la
firma la pasarela configurada, contesta a una petición de los últimos 10 minutos que no se ha usado, va dirigida a esta aplicación
e identifica a alguien con nivel sustancial o alto.

**Entra cualquiera con su certificado**, también una persona real. El certificado y la firma llevan el nombre y el DNI o NIE que da
Cl@ve; el domicilio, la antigüedad y las personas en casa son inventados (`src/infrastructure/residents`). Qué queda de ella:

| Dónde | Qué |
|---|---|
| Certificados emitidos | Del nombre, el domicilio y las personas en casa, solo la hoja del árbol. Del DNI o NIE, un código que no se puede probar sin el CSV |
| Firmas | El DNI o NIE, para poder anularla sin la cartera. Se borra al anularla o, si ha caducado, al arrancar el servidor |
| La red y los registros | Nada |

Antes de abrirlo a más gente faltan el informe jurídico que pide [el plan](docs/plan-piloto.md) y el alta de un organismo en Cl@ve.

La página recibe un código de un solo uso, y para pedir el certificado hacen falta ese código y la cookie del navegador que empezó:
quien prepare una petición para que la conteste otra persona no obtiene nada.

- **En local**, `pnpm clave` simula la pasarela en el puerto 6304, deja elegir persona y dice qué poner en `.env`. Crea sus claves en
  `.clave/`, sin versionar.
- **En el entorno de pruebas de Cl@ve** (Servicios Estables) se usa el proveedor de demostración del
  [kit oficial](https://administracionelectronica.gob.es/ctt/clave/descargas), con su certificado de pruebas 99999972C. Es compartido:
  pueden cambiarlo sin avisar. Un uso que no sea este laboratorio necesita el alta de un organismo, y entonces solo cambian las
  variables `COMUN_CLAVE_*` (`.env.example`).
- **El certificado de la pasarela** caduca el 14 de mayo de 2027. El vigente está en
  `https://se-pasarela.clave.gob.es/Proxy2/Certificates`.
- **El navegador tiene que enviar `Referer`** a Cl@ve: con `Referrer-Policy: no-referrer` responde `invalid.sp.domain`.

## Fase 4: comprobar un certificado

En `/comun/public/verify`, con el código del certificado y el DNI o NIE de la persona, el navegador confirma que está
empadronada en Madrid (`web/lib/verify-certificate.ts`). Del servidor salen dos datos con su firma, no el resultado, y solo a
quien demuestra que conoce los dos códigos ([docs/formato-arbol.md](docs/formato-arbol.md)). Tras 30 fallos en una hora desde
una conexión, responde 429.

**«Más de 3 años en el padrón»** se comprueba sin ver la fecha, con una prueba STARK:

- **La genera el servidor** al pedirla, con el ejecutable de `COMUN_PROVER` (`stark/prover`): una cada vez, con prioridad baja, y
  las últimas 50 quedan en memoria. La imagen de Docker ya lo lleva; compilarla la primera vez tarda una media hora.
  Sin esa variable, la respuesta es «No se puede comprobar ahora».
- **La comprueba el navegador** con 1,5 MB de WebAssembly (`stark/verify-wasm`), que solo se descargan al pedirlo. Los compila
  `web/Dockerfile` y, en local, `pnpm stark:web`.
- **El programa está guardado compilado** en `stark/prover/registered_before.bin`, y la web solo acepta su identificador
  (`RESIDENCE_PROGRAM`). Si cambia `stark/methods`, hay que actualizar los dos: `cargo test --release` en `stark/` avisa.

## Aceptación (`e2e/`)

`pnpm e2e` recorre la primera entrega y las fases 5 y 6 en un navegador, con el backend, la web y la cartera de verdad. Cada criterio y lo que lo
comprueba están en [docs/aceptacion.md](docs/aceptacion.md).

- **No toca ninguna red ni base de datos que ya exista:** arranca Anvil, un Postgres en Docker y un Cracoa y un Cl@ve simulados en los
  puertos 6412 a 6417, crea la red en una carpeta temporal y lo borra todo al acabar.
- **Necesita** Foundry, Docker y el Chromium de Playwright (`pnpm exec playwright-core install chromium`).
- **«Más de 3 años»** solo se prueba entero con `COMUN_PROVER`, la ruta del ejecutable de `stark/prover`.
- Con `E2E_SHOTS=carpeta` guarda cada pantalla a 1280 y 360 px, en claro y en oscuro.

## Fase 0: experimento STARK (`stark/`)

Necesita Rust (`rustup`) y RISC Zero (`curl -L https://risczero.com/install | bash && rzup install`). Desde `stark/`:

```bash
cargo test --release                  # la prueba se verifica; fecha, raíz o límite alterados se rechazan
cargo run --release --bin bench cycles     # solo cuenta ciclos, en segundos: para optimizar
cargo run --release --bin bench composite  # mide y deja la prueba en target/fase0/; también succinct y mldsa
cargo run --release --bin bench            # los tres modos seguidos; mldsa, la referencia, tarda mucho
```

La verificación en el navegador, con `rustup target add wasm32-unknown-unknown` y `wasm-bindgen-cli` de la misma
versión que `verify-wasm/Cargo.lock`:

```bash
(cd verify-wasm && cargo build --release --target wasm32-unknown-unknown)
wasm-bindgen --target web --out-dir verify-wasm/pkg verify-wasm/target/wasm32-unknown-unknown/release/verify_wasm.wasm
node verify-wasm/measure.mjs composite succinct   # Chromium headless de Playwright
```
