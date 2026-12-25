import pg from 'pg';
import { createCracoa } from '@raventoolslabs/cracoa-app-kit/server';
import { AppDeps } from './http/hono-app.js';
import { APP_SLUG, Config } from '../app/config.js';
import { PgItemRepository } from '../infrastructure/db/repositories/item.repository.js';

// El único sitio donde se juntan las implementaciones de verdad.
export const appDeps = (config: Config, pool: pg.Pool): AppDeps => {
    const cracoa = createCracoa({ apiUrl: config.cracoaApiUrl, slug: APP_SLUG, secret: config.appSecret });

    return {
        items: new PgItemRepository(pool),
        auth: cracoa.auth,
        mcpAuth: cracoa.mcpAuth,
        completion: (session) => ({
            complete: async (input) => (await cracoa.complete(session, input)).text,
        }),
    };
};
