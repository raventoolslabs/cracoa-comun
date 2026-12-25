# Cracoa Común

App de Cracoa servida bajo `/comun`: backend Hono (`src/`) y web Next (`web/`). Hereda la sesión, la IA y el
agente de Cracoa (ver `CLAUDE.md`).

## Desarrollo

Con Cracoa en marcha (`pnpm dev` en su repo):

1. Crea el esquema y el rol en su Postgres, una vez (el SQL lo dio `ops/create-app`).
2. Registra la app en el `.env` de Cracoa y reinícialo:

   ```
   CRACOA_APPS=[{"slug":"comun","name":"Cracoa Común","url":"http://localhost:6302","mcpUrl":"http://localhost:6303/mcp","secret":"<CRACOA_APP_SECRET de .env>"}]
   ```

3. Da acceso en Cracoa → Administración → Aplicaciones (sin decidir, nadie entra).
4. `pnpm dev` aquí y abre Cracoa en `/comun`.

## Producción

`docker compose up -d --build` en el servidor de Cracoa, con `DATABASE_URL`, `CRACOA_APP_SECRET` y `NODE_AUTH_TOKEN`
en `.env`. En Cracoa, la entrada de `CRACOA_APPS` apunta a `http://comun-web:6302` y
`http://comun-api:6303/mcp`.
