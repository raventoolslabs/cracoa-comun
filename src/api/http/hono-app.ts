import { Hono, MiddlewareHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { CracoaEnv, CracoaSession } from '@raventoolslabs/cracoa-app-kit/server';
import { itemsRoutes } from './routes/items.routes.js';
import { publicRoutes } from './routes/public.routes.js';
import { registryRoutes } from './routes/registry.routes.js';
import { handleMcp } from '../mcp/mcp-server.js';
import { AnnouncementRepository } from '../../app/ports/announcement.repository.js';
import { Chain } from '../../app/ports/chain.port.js';
import { ItemRepository } from '../../app/ports/item.repository.js';
import { KeyStore } from '../../app/ports/key-store.port.js';
import { TextCompletion } from '../../app/ports/text-completion.port.js';
import { ChainUnavailableError, ValidationError } from '../../domain/errors.js';

export interface AppDeps {
    items: ItemRepository;
    announcements: AnnouncementRepository;
    chain: Chain;
    keys: KeyStore;
    // La organización de Cracoa cuyos administradores llevan el registro.
    adminOrganization: string;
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
        .route('/api/registry', registryRoutes(deps))
        .route('/api/public', publicRoutes(deps))
        .all('/mcp', deps.mcpAuth, (c) => handleMcp(c.req.raw, c.get('cracoaCaller'), deps.items))
        .onError((error, c) => {
            if (error instanceof ValidationError) return c.json({ error: error.message, code: 'VALIDATION' }, 400);
            if (error instanceof ChainUnavailableError) {
                console.error(error.message);
                return c.json({ error: error.message, code: 'CHAIN_UNAVAILABLE' }, 503);
            }
            // Los de Hono (cuerpo demasiado grande…) ya traen su respuesta.
            if (error instanceof HTTPException) return error.getResponse();

            console.error(error);
            return c.json({ error: 'Internal server error' }, 500);
        });
