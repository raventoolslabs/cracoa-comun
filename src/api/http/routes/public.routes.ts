import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { AppDeps } from '../hono-app.js';
import { attemptLimit } from '../middlewares/attempt-limit.middleware.js';
import { AnnouncementSummary } from '../../../app/ports/announcement.repository.js';
import { ReadContractHandler } from '../../../app/use-cases/registry/read-contract.handler.js';
import { DiscloseCertificateHandler } from '../../../app/use-cases/verification/disclose-certificate.handler.js';
import { isoDay, numberOf } from '../../../domain/entities/announcement.js';
import { ValidationError } from '../../../domain/errors.js';

// Estricto: un bloque antiguo o un estado alterado no se ignoran, se rechazan.
const ethCall = z.object({
    id: z.union([z.number(), z.string().max(64)]),
    method: z.literal('eth_call'),
    params: z.tuple([z.strictObject({ to: z.string(), data: z.string() }), z.literal('latest')]),
});

const accessBody = z.object({ access: z.string().regex(/^[0-9a-f]{64}$/) });

const summaryOf = (announcement: AnnouncementSummary) => ({
    documentId: announcement.documentId,
    csv: announcement.csv,
    number: numberOf(announcement),
    publishedOn: isoDay(announcement.capturedOn),
    title: announcement.title,
    summary: announcement.summary,
});

const base64 = (bytes: Uint8Array | null) => bytes && Buffer.from(bytes).toString('base64');

/** Sin sesión. */
export const publicRoutes = ({ chain, announcements, certificates, adminOrganization }: AppDeps) => {
    const read = new ReadContractHandler(chain);
    const disclose = new DiscloseCertificateHandler(certificates, adminOrganization);
    const attempts = attemptLimit();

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
                    signature: base64(found.signature),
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
                const body = accessBody.safeParse(await c.req.json().catch(() => null));
                if (!body.success) throw new ValidationError('The access is missing');

                const found = await disclose.execute(c.req.param('documentId'), body.data.access);
                if (!found) return c.json({ error: 'Certificate not found', code: 'NOT_FOUND' }, 404);
                return c.json({
                    disclosures: found.disclosures.map(({ salt, path, ...item }) => ({
                        ...item,
                        salt: base64(salt),
                        path: path.map(base64),
                    })),
                    signature: base64(found.signature),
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
