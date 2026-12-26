import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { setCookie } from 'hono/cookie';
import { CompleteIdentificationHandler } from '../../../app/use-cases/identification/complete-identification.handler.js';
import type { StartPage } from '../../../app/use-cases/identification/identification.js';
import { StartIdentificationHandler } from '../../../app/use-cases/identification/start-identification.handler.js';
import type { IssuanceDeps } from '../../../app/use-cases/issuance/issuer.js';
import { IDENTIFICATION_SECONDS, TOKEN_SECONDS } from '../../../app/config.js';
import { IdentificationError, IssuanceError } from '../../../domain/errors.js';

/** El secreto del navegador que empezó: sin él, el código de la vuelta no vale. */
export const BROWSER_COOKIE = 'comun_browser';

/** Identificarse con Cl@ve antes de pedir un certificado. */
export const claveRoutes = (deps: IssuanceDeps | null) => {
    const routes = new Hono().use(async (c, next) => {
        await next();
        c.header('Cache-Control', 'no-store');
    });
    if (!deps) {
        return routes.all('*', () => {
            throw new IssuanceError('temporarily_unavailable', 'COMUN_ISSUER or COMUN_CLAVE_URL is not set');
        });
    }

    const { identification, residents } = deps;
    const start = new StartIdentificationHandler(identification);
    const complete = new CompleteIdentificationHandler({ ...identification, residents });
    // Detrás de #: así no queda en los registros de nadie.
    const back = (c: Context, page: StartPage, result: string) => c.redirect(`/comun/public/${page}#${result}`, 303);

    return (
        routes
            .post('/start', bodyLimit({ maxSize: 1024 }), async (c) => {
                const body = await c.req.json().catch(() => null);
                const page = body?.page === 'signature' ? 'signature' : 'certificate';
                const { url, message, relay, browser } = await start.execute(page);
                setCookie(c, BROWSER_COOKIE, browser, {
                    path: '/comun/api/public',
                    httpOnly: true,
                    secure: true,
                    sameSite: 'Strict',
                    maxAge: IDENTIFICATION_SECONDS + 2 * TOKEN_SECONDS,
                });
                return c.json({ url, fields: { SAMLRequest: message, RelayState: relay } });
            })
            // La envía el navegador desde Cl@ve: llega sin la cookie, que es SameSite.
            .post('/response', bodyLimit({ maxSize: 256 * 1024 }), async (c) => {
                const form = await c.req.parseBody().catch(() => null);
                const [response, relay] = [form?.SAMLResponse, form?.RelayState];
                if (typeof response !== 'string' || typeof relay !== 'string')
                    return back(c, 'certificate', 'error=failed');
                const page = identification.pending.peek(relay)?.page ?? 'certificate';
                try {
                    return back(c, page, `code=${await complete.execute(response, relay)}`);
                } catch (error) {
                    if (!(error instanceof IdentificationError)) throw error;
                    console.warn(`Identification: ${error.message}`);
                    return back(c, page, `error=${error.reason}`);
                }
            })
    );
};
