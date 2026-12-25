import pg from 'pg';
import { createCracoa } from '@raventoolslabs/cracoa-app-kit/server';
import { AppDeps } from './http/hono-app.js';
import { APP_SLUG, Config } from '../app/config.js';
import { BesuAdapter } from '../infrastructure/chain/besu.adapter.js';
import { PgItemRepository } from '../infrastructure/db/repositories/item.repository.js';
import { FileKeyStore } from '../infrastructure/keys/file-key-store.js';

// El único sitio donde se juntan las implementaciones de verdad.
export const appDeps = (config: Config, pool: pg.Pool): AppDeps => {
    const cracoa = createCracoa({ apiUrl: config.cracoaApiUrl, slug: APP_SLUG, secret: config.appSecret });
    const keys = new FileKeyStore(config.keysPath);

    return {
        items: new PgItemRepository(pool),
        chain: new BesuAdapter(config.besuUrl, keys),
        keys,
        adminOrganization: config.adminOrganization,
        auth: cracoa.auth,
        mcpAuth: cracoa.mcpAuth,
        completion: (session) => ({
            complete: async (input) => (await cracoa.complete(session, input)).text,
        }),
    };
};
