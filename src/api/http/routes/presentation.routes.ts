import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { disclosedJson } from '../disclosed.js';
import { LINK_SECONDS } from '../../../app/config.js';
import { AnswerLinkHandler } from '../../../app/use-cases/presentation/answer-link.handler.js';
import { FindHolderNonceHandler } from '../../../app/use-cases/presentation/find-holder-nonce.handler.js';
import { OpenLinkHandler } from '../../../app/use-cases/presentation/open-link.handler.js';
import type { PresentationDeps } from '../../../app/use-cases/presentation/presentation.js';
import { ReadAnswerHandler } from '../../../app/use-cases/presentation/read-answer.handler.js';
import { IssuanceError, ValidationError } from '../../../domain/errors.js';

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const linkBody = z.object({ id: hash });
const answerBody = z.object({ proof: z.string() });
const holderBody = z.object({ document: z.string().length(30), access: hash });

const read = async <T>(c: Context, schema: z.ZodType<T>): Promise<T> => {
    const body = schema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) throw new ValidationError('The request is not well formed');
    return body.data;
};
const NOT_FOUND = { error: 'Certificate not found', code: 'NOT_FOUND' };

/** Demostrar un certificado sin dar el DNI. En las rutas va la huella del reto, que no sirve para contestar. */
export const presentationRoutes = (deps: PresentationDeps | null) => {
    const routes = new Hono().use(bodyLimit({ maxSize: 16_384 })).use(async (c, next) => {
        await next();
        c.header('Cache-Control', 'no-store');
    });
    if (!deps) {
        return routes.all('*', () => {
            throw new IssuanceError('temporarily_unavailable', 'COMUN_PUBLIC_URL is not set');
        });
    }

    const open = new OpenLinkHandler(deps);
    const answer = new AnswerLinkHandler(deps);
    const readAnswer = new ReadAnswerHandler(deps);
    const holderNonce = new FindHolderNonceHandler(deps);

    return (
        routes
            .post('/', async (c) => {
                open.execute((await read(c, linkBody)).id);
                return c.json({ expires_in: LINK_SECONDS }, 201);
            })
            // Sin límite de intentos: lo que hay que saber es el CSV, que no se puede adivinar.
            .post('/holder-nonce', async (c) => {
                const { document, access } = await read(c, holderBody);
                const nonce = await holderNonce.execute(document, access);
                return nonce ? c.json({ nonce }) : c.json(NOT_FOUND, 404);
            })
            // 204, si aún no han contestado; 410, si el enlace ya no vale.
            .get('/:id', (c) => {
                const found = readAnswer.execute(c.req.param('id'));
                return found ? c.json({ ...disclosedJson(found), proof: found.proof }) : c.body(null, 204);
            })
            .post('/:id', async (c) => {
                const accepted = await answer.execute(c.req.param('id'), (await read(c, answerBody)).proof);
                return accepted ? c.body(null, 204) : c.json(NOT_FOUND, 404);
            })
    );
};
