---
name: web-ui
description: Componentes y reglas visuales obligatorias de Cracoa Común (web/ con Next.js + Tailwind v4, extension/ y las piezas comunes de packages/ui) — el look and feel de Cracoa, qué pieza usar, tokens de color, las dos zonas (administración y pública) y textos. Usar SIEMPRE antes de crear o modificar una pantalla, un componente o estilos bajo web/, extension/ o packages/ui/, y SIEMPRE antes de diseñar o rediseñar una interfaz (propone un mockup en Claude Design que hay que aceptar antes de escribir código).
---

# Interfaz de Cracoa Común

Común se ve como Cracoa. La marca es la de Cracoa (`/opt/code/cracoa/web/STYLE.md`) y sus tokens están copiados en
`packages/ui/tokens.css`, porque `@cracoa/ui` no se publica. Las piezas viven en `packages/ui/components.tsx`
(`@comun/ui`), que comparten la web y la extensión. Una pantalla nueva se monta con ellas; no se diseña de cero.

## Antes de diseñar: mockup en Claude Design

Si la tarea crea una pantalla o cambia la disposición o el aspecto de una existente, **primero se propone un mockup y
se espera a que lo acepten**. No hace falta para cambiar un texto, pasar un color a su token o arreglar un desbordamiento.

1. **Crearlo** con el servidor `claude-artifacts`: `guide` con `intent: "design"` y luego `create_from_type` con el
   slug que devuelva. Usa los tokens de `packages/ui/tokens.css` y las piezas de §1, y enseña claro y oscuro, y móvil a
   360 px. Precedentes: «Cracoa — Rediseño web» y el mockup aceptado de Cracoa Shield.
2. **Pedir la aceptación** con AskUserQuestion (Aceptar el mockup / Pedir cambios). Cada ronda es una versión nueva del
   mismo artefacto.
3. **Sin un «aceptar» explícito no se escribe código de interfaz.** Lo que no depende del diseño (API, contratos,
   `@comun/core`) puede avanzar mientras tanto.
4. **Registrarlo**: el enlace del mockup aceptado va como comentario en la incidencia `COMUN-n`.

## 0. Tres superficies

- **Administración** (`/comun` en el dominio de Cracoa): con sesión de Cracoa (`useCracoaUser`) y su asistente
  (`CracoaAssistant`). Organismos, claves, entidades certificadoras, anuncios.
- **Zona pública** (`COMUN_PUBLIC_URL`, la misma web): verificador, boletín, registro y emisión con Cl@ve de pruebas.
  Sin sesión de Cracoa y sin asistente. Sus páginas cuelgan de `web/app/public/` y su API, de `/api/public/*`: con ese
  `Host`, `web/proxy.ts` no sirve nada más (`web/public-zone.ts`).
- **Extensión** (`extension/`): la wallet. Vite + React + Tailwind v4 con los mismos tokens y piezas.

El aviso **«Prueba, sin validez legal»** va en la cabecera de la administración (`Pill tone="warning"`), en cada documento y
junto al botón de Cl@ve. En la zona pública basta con el pie, «Esto es un laboratorio», y la cartera no lo lleva. La persona titular nunca ve
claves, firmas, hashes ni la palabra blockchain: ve «certificado», «código de verificación» y «comprobar».

`fetch` no añade el `basePath`: la API de la app es `/comun/api/*`.

## 1. Qué usar para cada cosa

| Necesito… | Uso |
|---|---|
| Botón | `Button` (`variant`: `primary` · `secondary` · `danger`) |
| Diálogo | `Modal` + `ModalFooter`: `<dialog>` nativo, con foco atrapado y Esc |
| Estado o etiqueta corta | `Pill` (`tone`: `brand` · `neutral` · `warning`) |
| Error | `Alert` |
| Marca de la app | `ComunIcon` |

Si algo no encaja, **se amplía la pieza** en `packages/ui/components.tsx` (una variante, una prop), no se copia su
marcado en la página. Una pieza nueva entra en el paquete cuando la usan dos pantallas o la web y la extensión. Si hace
falta una que ya existe en `@cracoa/ui` (`Field`, `Table`, `Card`…), se copia de allí con sus clases.

## 2. Reglas de estilo

- **Color, solo con tokens**: `ink`, `ink-soft`, `ink-mute`, `line`, `line-soft`, `surface`, `surface-2`, `canvas`,
  `brand`, `brand-deep`, `primary`, `danger`, `warning`. Fondos suaves con opacidad del token (`bg-danger/10`). Nada de
  paleta de Tailwind (`red-600`, `slate-100`) ni hex, ni `dark:`: el modo oscuro lo resuelven los tokens (`next-themes`
  con `attribute="class"`, el mismo tema que Cracoa). Un color nuevo se añade como token en `:root` y `.dark`.
- `className` en una pieza es para colocarla (`flex-1`, márgenes), no para cambiar su color ni su padding.
- **Móvil primero**: nada se sale de 360 px. Textos largos (CSV, huellas) con `min-w-0` + `truncate` o `break-all`, y
  en `font-mono`.
- Tailwind solo ve las clases de `packages/ui` por el `@source` de `web/app/globals.css`: la extensión necesita el suyo.

## 3. Textos y fechas

- Los textos van en español, sin traducciones, como Cracoa Shield. ponytail: se añade i18n cuando alguien la pida.
- Fechas con `toLocaleDateString('es', { dateStyle: 'medium' })`. Un resultado de verificación siempre dice uno de los
  cinco del plan (`docs/plan-piloto.md`), con esas palabras.

## 4. Comprobarlo

- `pnpm check` desde la raíz (incluye los tipos de la web) y `pnpm build`.
- Con Playwright, la pantalla tocada a 1280 y a 360 px, en claro y oscuro, con la API simulada.
