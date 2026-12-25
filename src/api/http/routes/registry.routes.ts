import { Hono } from 'hono';
import type { CracoaEnv } from '@raventoolslabs/cracoa-app-kit/server';
import { AppDeps } from '../hono-app.js';
import { registryAdmin } from '../middlewares/registry-admin.middleware.js';
import { GetStatusHandler } from '../../../app/use-cases/registry/get-status.handler.js';

export const registryRoutes = ({ auth, adminOrganization, chain, keys }: AppDeps) => {
    const status = new GetStatusHandler(chain, keys);

    return new Hono<CracoaEnv>()
        .use(auth, registryAdmin(adminOrganization))
        .get('/status', async (c) => c.json(await status.execute()));
};
