import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { AppDeps } from '../hono-app.js';
import { base64, disclosedJson } from '../disclosed.js';
import { attemptLimit } from '../middlewares/attempt-limit.middleware.js';
import { AnnouncementSummary } from '../../../app/ports/announcement.repository.js';
import { ReadContractHandler } from '../../../app/use-cases/registry/read-contract.handler.js';
import { DiscloseCertificateHandler } from '../../../app/use-cases/verification/disclose-certificate.handler.js';
import { IssueTimestampHandler } from '../../../app/use-cases/timestamp/issue-timestamp.handler.js';
import { ProveResidenceHandler } from '../../../app/use-cases/verification/prove-residence.handler.js';
import { isoDay, numberOf } from '../../../domain/entities/announcement.js';
import { ValidationError } from '../../../domain/errors.js';

// Estricto: un bloque antiguo o un estado alterado no se ignoran, se rechazan.
const ethCall = z.object({
    id: z.union([z.number(), z.string().max(64)]),
    method: z.literal('eth_call'),
    params: z.tuple([z.strictObject({ to: z.string(), data: z.string() }), z.literal('latest')]),
});

const timestampBody = z.object({ imprint: z.string().regex(/^[0-9a-f]{128}$/) });
const accessBody = z.object({ access: z.string().regex(/^[0-9a-f]{64}$/) });

const accessIn = async (c: Context): Promise<string> => {
    const body = accessBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) throw new ValidationError('The access is missing');
    return body.data.access;
};
const NOT_FOUND = { error: 'Certificate not found', code: 'NOT_FOUND' };

const summaryOf = (announcement: AnnouncementSummary) => ({
    documentId: announcement.documentId,
    csv: announcement.csv,
    number: numberOf(announcement),
    publishedOn: isoDay(announcement.capturedOn),
    title: announcement.title,
    summary: announcement.summary,
});

/** Sin sesión. */
export const publicRoutes = (deps: AppDeps) => {
    const { chain, announcements, certificates, prover, adminOrganization } = deps;
    const read = new ReadContractHandler(chain);
    const disclose = new DiscloseCertificateHandler(certificates, adminOrganization);
    const residence = new ProveResidenceHandler(certificates, adminOrganization, prover);
    const timestamp = new IssueTimestampHandler(deps);
    const attempts = attemptLimit();
    const stamps = attemptLimit({ max: 60, every: true });

    return (
        new Hono()
            // El boletín sale de la base de datos: se lee aunque la red no responda.
            .get('/announcements', async (c) =>
                c.json({ announcements: (await announcements.list(adminOrganization)).map(summaryOf) }),
            )
            .get('/announcements/:documentId', async (c) => {
                const found = await announcements.find(adminOrganization, c.req.param('documentId'));
                if (!found) return c.json({ error: 'Announcement not found', code: 'NOT_FOUND' }, 404);
                return c.json({
                    ...summaryOf(found),
                    signature: found.signature && base64(found.signature),
                });
            })
            .get('/announcements/:documentId/pdf', async (c) => {
                const found = await announcements.find(adminOrganization, c.req.param('documentId'));
                if (!found) return c.json({ error: 'Announcement not found', code: 'NOT_FOUND' }, 404);
                return c.body(new Uint8Array(found.pdf), 200, {
                    'Content-Type': 'application/pdf',
                    'Content-Disposition': `inline; filename="anuncio-${numberOf(found).replace('/', '-')}.pdf"`,
                    'X-Content-Type-Options': 'nosniff',
                });
            })
            // En el cuerpo y no en la ruta: así el acceso no queda en los registros de nadie.
            .post('/certificates/:documentId/disclosure', attempts, bodyLimit({ maxSize: 1024 }), async (c) => {
                c.header('Cache-Control', 'no-store');
                const found = await disclose.execute(c.req.param('documentId'), await accessIn(c));
                if (!found) return c.json(NOT_FOUND, 404);
                return c.json(disclosedJson(found));
            })
            // La prueba; 202, si aún se está generando; 204, si no lleva más de 3 años.
            .post('/certificates/:documentId/residence', attempts, bodyLimit({ maxSize: 1024 }), async (c) => {
                c.header('Cache-Control', 'no-store');
                const proof = await residence.execute(c.req.param('documentId'), await accessIn(c));
                if (!proof) return c.json(NOT_FOUND, 404);
                if (proof === 'preparing') return c.body(null, 202);
                if (proof === 'unproven') return c.body(null, 204);
                return c.body(new Uint8Array(proof), 200, { 'Content-Type': 'application/octet-stream' });
            })
            // El sello RFC 3161 de una firma, para la cartera. Recibe la huella SHA-512, no la firma.
            .post('/timestamp', stamps, bodyLimit({ maxSize: 1024 }), async (c) => {
                const body = timestampBody.safeParse(await c.req.json().catch(() => null));
                if (!body.success) throw new ValidationError('The imprint is missing');
                const token = await timestamp.execute(new Uint8Array(Buffer.from(body.data.imprint, 'hex')));
                return c.body(new Uint8Array(token), 200, {
                    'Content-Type': 'application/timestamp-reply',
                    'Cache-Control': 'no-store',
                });
            })
            // JSON-RPC reducido: el navegador que comprueba usa viem como si hablara con un nodo.
            .post('/chain', bodyLimit({ maxSize: 4096 }), async (c) => {
                const request = ethCall.safeParse(await c.req.json().catch(() => null));
                if (!request.success) throw new ValidationError('Only eth_call on the latest block is available');

                const [{ to, data }] = request.data.params;
                return c.json({ jsonrpc: '2.0', id: request.data.id, ...(await read.execute(to, data)) });
            })
    );
};
