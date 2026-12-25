import { Hono } from 'hono';
import type { CracoaEnv } from '@raventoolslabs/cracoa-app-kit/server';
import { AppDeps } from '../hono-app.js';
import { CreateItemHandler } from '../../../app/use-cases/items/create-item.handler.js';
import { ListItemsHandler } from '../../../app/use-cases/items/list-items.handler.js';
import { SummarizeItemsHandler } from '../../../app/use-cases/items/summarize-items.handler.js';
import { Caller } from '../../../domain/entities/item.js';

export const itemsRoutes = ({ items, auth, completion }: AppDeps) => {
    const list = new ListItemsHandler(items);
    const create = new CreateItemHandler(items);
    const summarize = new SummarizeItemsHandler(items);

    // Cracoa solo deja pasar con una organización activa.
    const callerOf = (session: CracoaEnv['Variables']['cracoa']): Caller => ({
        organization: session.user.organization!.id,
        userId: session.user.id,
    });

    return new Hono<CracoaEnv>()
        .use(auth)
        .get('/', async (c) => c.json({ items: await list.execute(callerOf(c.get('cracoa'))) }))
        .post('/', async (c) => {
            const body = await c.req.json().catch(() => ({}));
            return c.json(await create.execute(callerOf(c.get('cracoa')), body), 201);
        })
        .post('/summary', async (c) => {
            const session = c.get('cracoa');
            return c.json({ text: await summarize.execute(callerOf(session), completion(session)) });
        });
};
