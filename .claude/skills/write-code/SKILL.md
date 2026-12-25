---
name: write-code
description: Convenciones obligatorias al escribir o modificar código en Cracoa Común — código en inglés, comentarios en español y breves — junto al flujo de git que envuelve la tarea (pull de development, rama de trabajo, push y PR) y su incidencia COMUN-n en Cracoa Proyects (skill cracoa-proyects). Usar SIEMPRE antes de crear o editar cualquier fichero de código, test, SQL, Solidity, Rust, script o estilo, y al terminar la tarea.
---

# Escribir código en Cracoa Común

Dos partes, ambas obligatorias: el **flujo de git** que envuelve la tarea y las **convenciones de escritura** de cada
fichero que se toca.

## 1. Antes de escribir: preparar la rama

**Toda rama nace de `development` actualizado.** Nunca de `main`.

```bash
git fetch origin
git rev-parse --abbrev-ref HEAD          # en qué rama estamos
```

Si se está en una rama de trabajo, antes de crear la nueva **se pregunta** si debe salir de la actual o de
`development`: la actual puede tener cambios sin fusionar de los que depende lo ya probado.

```bash
git checkout development
git pull --ff-only origin development
git checkout -b <tipo>/<descripcion-en-kebab-case>-COMUN-n
```

Prefijos: `feat/`, `fix/`, `refactor/`, `chore/`, `docs/`, `test/`, `ci/`. Con cambios sin confirmar:
`git stash push -u`, actualizar, `git stash pop`. No se descarta trabajo ajeno sin preguntar.

La tarea se registra en Cracoa Proyects, proyecto **COMUN**, con la skill `cracoa-proyects`: se busca o se crea su
incidencia `COMUN-n` y se abre tramo con `tramo.sh start COMUN-n`.

## 2. Mientras se escribe

- **El código, en inglés**: variables, funciones, tipos, ficheros, rutas, columnas, tablas, eventos de los contratos,
  logs y errores internos.
- **El texto de cara a la persona, en español** (la interfaz va sin traducciones; ver skill `web-ui`).
- **Los comentarios, en español y breves**: el porqué, nunca el qué. Una o dos líneas, sin historia (eso es
  `git log`), sin bloques decorativos ni JSDoc que repita la firma. Al editar, se recorta el comentario redundante.
- **Markdown, skills, commits y PR, en español**. Commits con `tipo(ámbito): …` (`feat(contracts): revocar con fecha`).
- **Nada personal en la cadena ni en los logs**: ni nombres, ni DNI o NIE, ni valor del CSV, ni hashes de datos.
- **Criptografía con librerías mantenidas** (`@noble/post-quantum`, `node:crypto`, RustCrypto, RISC Zero, OpenZeppelin):
  no se implementa a mano. La aleatoriedad, siempre del CSPRNG (`crypto.getRandomValues`, `OsRng`).
- La arquitectura la fija la skill `ddd-architecture`.

## 3. Al terminar: comprobar, subir y abrir PR

```bash
pnpm check                         # lint, tipos y tests del backend; tipos de la web
(cd contracts && forge test)       # si se tocó contracts/
(cd stark && cargo test --release) # si se tocó stark/
git add -A && git commit
git push -u origin <rama>
```

PR **siempre contra `development`**:

```bash
gh pr list --head <rama> --state open        # comprobar si ya existe
gh pr create --base development --title "... (COMUN-n)" --body "..."
```

El título termina en `(COMUN-n)`: el webhook enlaza la PR, pasa la incidencia a En revisión y la cierra al fusionar.
El cuerpo explica qué cambia y por qué, sin enumerar ficheros. La rama se enlaza a la incidencia con
`POST /issues/COMUN-n/branches {name}`.

Tras cada push se cierra el tramo con `tramo.sh log COMUN-n "nota" [tipo]`. Si se sigue trabajando, se abre otro.
