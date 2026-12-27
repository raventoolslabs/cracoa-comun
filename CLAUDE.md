# Cracoa Común

App servida por Cracoa bajo `/comun`. No tiene login, organizaciones, permisos ni claves de IA propios: los hereda
de Cracoa con `@raventoolslabs/cracoa-app-kit`.

## Cómo encaja con Cracoa

- **Sesión**: `cracoa.auth` (`src/api/deps.ts`) pregunta a Cracoa quién es (`GET /api/apps/comun/me`) con la cookie
  `session` o el Bearer. Sin sesión, 401; sin acceso a la app, 403. Quién entra lo decide el admin de cada
  organización en Cracoa (Administración → Aplicaciones).
- **IA**: `cracoa.complete(session, { system, prompt })` usa el modelo que tienen configurado la organización y el
  usuario. Sin herramientas ni conversación.
- **Agente**: `/mcp` es el servidor MCP que llama el agente de Cracoa con un JWT de 5 minutos (`cracoa.mcpAuth`). Lo
  marcado `readOnlyHint` se ejecuta al momento; lo demás, el usuario lo confirma en el chat.
- **Asistente**: `<CracoaAssistant app="comun" screen={…}>` en la web; `screen` es lo que hay en pantalla (JSON de
  hasta 4000 caracteres), que el asistente lee como dato.

## Reglas

- **Capas** (como Cracoa): `domain` (entidades, sin dependencias) ← `app` (casos de uso y sus puertos) ←
  `infrastructure` (implementaciones) y `api` (HTTP y MCP). `src/api/deps.ts` es el único sitio que las junta.
- Un caso de uso, una clase con `execute`. La API y el MCP llaman a los mismos.
- **Todo dato es de una organización**: cada tabla lleva `organization` y cada consulta filtra por ella. Los ids de
  Cracoa (organización, usuario) se guardan sin clave foránea: son de otro esquema.
- **Base de datos**: el esquema `app_comun`, con su propio rol, en el Postgres de Cracoa. `init.sql` se ejecuta en
  cada arranque: todo idempotente (`IF NOT EXISTS`).
- Código en inglés; comentarios en español, breves, del porqué.
- Los imports relativos llevan `.js` (ESM).
- `/api` es de Cracoa: la API de la app va por `/comun/api/*`, que `web/proxy.ts` reenvía al backend.

## Comprobar

`pnpm check`: lint, tipos, tests del backend (`node:test`) y tipos de la web. `pnpm build` compila las dos partes. `pnpm e2e`,
la aceptación en un navegador, con una red y una base desechables.

## Cracoa Común

Piloto de una infraestructura de confianza poscuántica para lo público: un organismo emite un certificado firmado con
ML-DSA-65 y cualquiera comprueba un dato suyo con el CSV y el DNI o NIE, sin ver el documento. Primer caso: «empadronada
en Madrid». El plan completo está en [docs/plan-piloto.md](docs/plan-piloto.md). **Es un laboratorio de
autoridades simuladas:** cada documento y certificado lleva «PRUEBA, SIN VALIDEZ LEGAL», y la web lo dice en el pie y junto a Cl@ve.

- **Puede entrar una persona real** con su certificado (Cl@ve). Son suyos el nombre y el DNI o NIE; lo demás del padrón es inventado.
  En la base no queda su nombre, y su DNI, solo mientras tiene una firma activa. En tests, código y documentos, solo personas ficticias.

- **Zonas**: la administración (organismos, claves, entidades certificadoras, boletín) va en `/comun` con sesión de
  Cracoa; la zona pública (verificador, boletín, registro, emisión con Cl@ve de pruebas) en su
  propio dominio (`COMUN_PUBLIC_URL`), sin sesión. La wallet es una extensión de navegador (`extension/`).
- **Piezas**: `@comun/core` (TS puro: ML-DSA, árbol de datos, CSV, firma de PDF) lo comparten backend, web y extensión;
  `@comun/ui` (tokens de Cracoa y piezas) la web y la extensión; `contracts/` (Foundry), `network/` (Besu QBFT) y
  `stark/` (RISC Zero) van fuera del workspace de pnpm.
- **Formato del árbol**: [docs/formato-arbol.md](docs/formato-arbol.md). Lo implementan igual `stark/` y `@comun/core`.
- **Firmas y sellos de tiempo**: [docs/firma.md](docs/firma.md). CMS con ML-DSA-65; OpenSSL 3.5 tiene que validarlos.
- **Nada personal en la cadena**: ni nombres, ni DNI o NIE, ni valor del CSV, ni hashes de datos; solo la raíz.
- **Skills**: `ddd-architecture`, `web-ui`, `write-code`, `cracoa-proyects` y `graphify` en `.claude/skills/`.

Las tareas son del proyecto COMUN de Cracoa Proyects (`COMUN-n`), por épicas F0 a F7, una por fase del plan.
