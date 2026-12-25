import { Hono, MiddlewareHandler } from 'hono';
import type { CracoaEnv, CracoaSession } from '@raventoolslabs/cracoa-app-kit/server';
import { itemsRoutes } from './routes/items.routes.js';
import { handleMcp } from '../mcp/mcp-server.js';
import { ItemRepository } from '../../app/ports/item.repository.js';
import { TextCompletion } from '../../app/ports/text-completion.port.js';
import { ValidationError } from '../../domain/errors.js';

export interface AppDeps {
    items: ItemRepository;
    // La sesión de Cracoa (cracoa.auth) y el token de su agente (cracoa.mcpAuth): los tests ponen los suyos.
    auth: MiddlewareHandler<CracoaEnv>;
    mcpAuth: MiddlewareHandler<CracoaEnv>;
    completion: (session: CracoaSession) => TextCompletion;
}

// /api/* lo recibe por /comun/api/* (web/proxy.ts); /mcp solo lo llama Cracoa, por la red interna.
export const createApp = (deps: AppDeps) =>
    new Hono<CracoaEnv>()
        .get('/health', (c) => c.text('ok'))
        .route('/api/items', itemsRoutes(deps))
        .all('/mcp', deps.mcpAuth, (c) => handleMcp(c.req.raw, c.get('cracoaCaller'), deps.items))
        .onError((error, c) => {
            if (error instanceof ValidationError) return c.json({ error: error.message, code: 'VALIDATION' }, 400);

            console.error(error);
            return c.json({ error: 'Internal server error' }, 500);
        });
