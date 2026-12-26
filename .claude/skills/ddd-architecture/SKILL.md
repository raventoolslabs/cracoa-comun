---
name: ddd-architecture
description: Arquitectura obligatoria de Cracoa Común — capas api, app, domain e infrastructure del backend, qué puede importar a qué, dónde viven @comun/core, los contratos, la red y el experimento STARK, y convenciones de nombres. Usar SIEMPRE antes de crear un fichero nuevo bajo src/, packages/, contracts/, network/ o stark/, al mover código entre capas o al decidir dónde colocar una funcionalidad.
---

# Arquitectura de Cracoa Común

Común es una app servida por Cracoa bajo `/comun` (plantilla `templates/app` de Cracoa). El backend sigue las capas de
Cracoa con una regla que sostiene todo lo demás: la tabla de dependencias. Si un import la rompe, el código está en la
capa equivocada.

```
src/                 backend Hono
  api/               http/ (hono-app, routes), mcp/ (servidor MCP del agente) y deps.ts
  app/               config.ts, use-cases/<agregado>/ y ports/
  domain/            entidades, value objects y errores
  infrastructure/    db (pg), chain (Besu), keys…
packages/core/       @comun/core: TS puro, sin E/S (pqc, disclosure, issuance, csv)
packages/ui/         @comun/ui: tokens y piezas de interfaz (skill web-ui)
web/                 Next con basePath /comun (skill web-ui)
extension/           la wallet, extensión MV3 (skill web-ui)
contracts/           Solidity con Foundry
network/             Besu QBFT en Docker
stark/               Rust con RISC Zero
```

## 1. Dependencias permitidas

```
  api             →  app  →  domain  →  @comun/core
  infrastructure  →  domain, app/ports
  cualquiera      →  app/config
```

Prohibido:

```
  domain  →  infrastructure, api, app
  app     →  api                 un caso de uso no conoce Hono ni el contexto de la petición
  app     →  infrastructure      salvo config; lo demás, por su puerto en app/ports
```

- `src/api/deps.ts` es **el único punto de composición**: instancia las implementaciones de `infrastructure` y se las
  pasa a las rutas y al MCP. Es el único sitio donde `api` toca `infrastructure`.
- Un caso de uso depende de la **interfaz** de `src/app/ports/` y la recibe por el constructor: se prueba con dobles,
  sin Postgres ni Besu.
- La API HTTP y el MCP llaman a los **mismos** casos de uso.

## 2. Qué va en cada sitio

### `src/api/`
Transporte: leer la petición, comprobar la sesión (`cracoa.auth`) o el token propio de la ruta, invocar el caso de uso y
dar forma a la respuesta. La traducción de un error de dominio a código HTTP vive aquí. Sin lógica de negocio ni SQL.

Las rutas públicas (las que llegan por el dominio público sin sesión de Cracoa) cuelgan de `/comun/api/public/*` y se
protegen con lo suyo: límite de intentos, sin datos de la organización que no sean públicos.

### `src/app/`
- `use-cases/<agregado>/<accion>.handler.ts`: un caso de uso por fichero, una clase con `execute`.
- `ports/`: interfaces de persistencia y de servicios externos (`chain`, `key-store`…).

### `src/domain/`
Entidades, value objects y errores: organismo, entidad certificadora, clave, documento, anuncio, certificado. Puede
importar `@comun/core` (puro, como una librería estándar). Sin `any` ni `snake_case`.

### `src/infrastructure/`
Implementaciones de los puertos: repositorios con `pg` y SQL a mano, el adaptador de la red (`infrastructure/chain`,
con viem y las ABI que genera Foundry) y la custodia de claves privadas. Aquí sí hay `snake_case` y
tipos del driver. Cada adaptador trae su conversión entre la forma externa y la entidad: una fila nunca sale de aquí.

### `packages/core/` (`@comun/core`)
Lo que tienen que hacer igual el backend, el navegador de quien verifica y la extensión: ML-DSA-65 (`pqc`), árbol de
Merkle y divulgación selectiva (`disclosure`), lo que comparten emisor y cartera (`issuance`), códigos CSV e
identificador ENI (`csv`). **Sin E/S**: ni red, ni disco, ni `node:` que no exista en el navegador. El formato del árbol es el de `docs/formato-arbol.md`, que también implementa
`stark/`: si cambia uno, cambian los dos.

### `contracts/`, `network/`, `stark/`
- `contracts/`: Foundry + OpenZeppelin, `forge test` en verde. Los contratos guardan estados y raíces, **nunca datos
  personales** (nombres, DNI, NIE, valor del CSV, hashes individuales de datos).
- `network/`: `docker compose` de los validadores QBFT y su génesis.
- `stark/`: workspace de Cargo (host, guest en `methods/`, bench). Solo STARK nativo: nada de Groth16.

## 3. Datos

- Todo dato es de una organización de Cracoa: cada tabla lleva `organization` y cada consulta filtra por ella. Los ids
  de Cracoa se guardan sin clave foránea.
- Esquema `app_comun`, con su propio rol. `init.sql` corre en cada arranque: todo idempotente (`IF NOT EXISTS`).
- Lo que es de una persona (padrón ficticio, certificados emitidos) se queda en la base o en la wallet, nunca en la
  cadena ni en un log.

## 4. Nombres e imports

- Ficheros y carpetas en kebab-case; clases e interfaces en PascalCase, sin prefijo `I`; constantes de módulo en
  UPPER_SNAKE_CASE.
- Sufijos: `.handler.ts`, `.repository.ts`, `.port.ts`, `.routes.ts`, `.adapter.ts`.
- Imports relativos con `.js` (ESM); entre paquetes, por su nombre (`@comun/core`).

## 5. Al añadir algo nuevo

1. ¿Qué concepto del piloto es? → entidad en `src/domain/`.
2. ¿Se calcula igual en el navegador? → función pura en `@comun/core`.
3. ¿Qué necesita del exterior? → interfaz en `src/app/ports/`.
4. ¿Qué hace? → caso de uso en `src/app/use-cases/`.
5. ¿Cómo se hace de verdad? → implementación en `src/infrastructure/`, cableada en `src/api/deps.ts`.
6. ¿Cómo se pide? → ruta en `src/api/http/routes/` y, si el agente debe poder, herramienta en `src/api/mcp/`.
