import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { AppDeps } from '../hono-app.js';
import { AnnouncementSummary } from '../../../app/ports/announcement.repository.js';
import { ReadContractHandler } from '../../../app/use-cases/registry/read-contract.handler.js';
import { isoDay, numberOf } from '../../../domain/entities/announcement.js';
import { ValidationError } from '../../../domain/errors.js';

// Estricto: un bloque antiguo o un estado alterado no se ignoran, se rechazan.
const ethCall = z.object({
    id: z.union([z.number(), z.string().max(64)]),
    method: z.literal('eth_call'),
    params: z.tuple([z.strictObject({ to: z.string(), data: z.string() }), z.literal('latest')]),
});

const summaryOf = (announcement: AnnouncementSummary) => ({
    documentId: announcement.documentId,
    csv: announcement.csv,
    number: numberOf(announcement),
    publishedOn: isoDay(announcement.capturedOn),
    title: announcement.title,
    summary: announcement.summary,
    // null, si el sello de fecha aún no está en Bitcoin.
    anchoredAt: announcement.anchoredAt,
});

const base64 = (bytes: Uint8Array | null) => bytes && Buffer.from(bytes).toString('base64');

/** Sin sesión. El límite de peticiones por IP lo pone Caddy (README, «Dominio público»). */
export const publicRoutes = ({ chain, announcements, adminOrganization }: AppDeps) => {
    const read = new ReadContractHandler(chain);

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
                    proof: base64(found.proof),
                    blockHeader: base64(found.blockHeader),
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
            // JSON-RPC reducido: el navegador que comprueba usa viem como si hablara con un nodo.
            .post('/chain', bodyLimit({ maxSize: 4096 }), async (c) => {
                const request = ethCall.safeParse(await c.req.json().catch(() => null));
                if (!request.success) throw new ValidationError('Only eth_call on the latest block is available');

                const [{ to, data }] = request.data.params;
                return c.json({ jsonrpc: '2.0', id: request.data.id, ...(await read.execute(to, data)) });
            })
    );
};
