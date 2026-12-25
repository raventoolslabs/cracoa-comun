import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { AppDeps } from '../hono-app.js';
import { ReadContractHandler } from '../../../app/use-cases/registry/read-contract.handler.js';
import { ValidationError } from '../../../domain/errors.js';

// Estricto: un bloque antiguo o un estado alterado no se ignoran, se rechazan.
const ethCall = z.object({
    id: z.union([z.number(), z.string().max(64)]),
    method: z.literal('eth_call'),
    params: z.tuple([z.strictObject({ to: z.string(), data: z.string() }), z.literal('latest')]),
});

/** Sin sesión. El límite de peticiones por IP lo pone Caddy (README, «Dominio público»). */
export const publicRoutes = ({ chain }: AppDeps) => {
    const read = new ReadContractHandler(chain);

    // JSON-RPC reducido: el navegador que comprueba usa viem como si hablara con un nodo.
    return new Hono().post('/chain', bodyLimit({ maxSize: 4096 }), async (c) => {
        const request = ethCall.safeParse(await c.req.json().catch(() => null));
        if (!request.success) throw new ValidationError('Only eth_call on the latest block is available');

        const [{ to, data }] = request.data.params;
        return c.json({ jsonrpc: '2.0', id: request.data.id, ...(await read.execute(to, data)) });
    });
};
