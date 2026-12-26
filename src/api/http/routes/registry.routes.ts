import { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { CracoaEnv } from '@raventoolslabs/cracoa-app-kit/server';
import { AppDeps } from '../hono-app.js';
import { registryAdmin } from '../middlewares/registry-admin.middleware.js';
import { AddOrganismHandler } from '../../../app/use-cases/registry/add-organism.handler.js';
import { ChangeOrganismKeyHandler } from '../../../app/use-cases/registry/change-organism-key.handler.js';
import { GetRegistryHandler } from '../../../app/use-cases/registry/get-registry.handler.js';
import { GetStatusHandler } from '../../../app/use-cases/registry/get-status.handler.js';
import { ProposeChangeHandler } from '../../../app/use-cases/registry/propose-change.handler.js';
import { RemoveOrganismHandler } from '../../../app/use-cases/registry/remove-organism.handler.js';
import { ResolveProposalHandler } from '../../../app/use-cases/registry/resolve-proposal.handler.js';
import { RevokeCertificateHandler } from '../../../app/use-cases/registry/revoke-certificate.handler.js';
import { RevokeOrganismKeyHandler } from '../../../app/use-cases/registry/revoke-organism-key.handler.js';
import { Caller } from '../../../domain/entities/caller.js';
import { ValidationError } from '../../../domain/errors.js';

const code = z.string().max(20);
const name = z.string().trim().min(1, 'Escribe el nombre.').max(120, 'El nombre es demasiado largo.');
const certificate = z.string().min(1, 'Elige el archivo del certificado.');

const change = z.discriminatedUnion('type', [
    z.object({ type: z.literal('accept'), code, name, certificate }),
    z.object({ type: z.literal('set-key'), code, certificate }),
    z.object({ type: z.literal('remove'), code }),
]);
const organism = z.object({ code, name, authority: code, role: z.enum(['issuer', 'timestamper']).default('issuer') });
const revocation = z.object({ key: z.int().min(0), since: z.iso.date('Elige una fecha.') });

const bodyOf = async <T>(c: Context, schema: z.ZodType<T>): Promise<T> => {
    const body = schema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) throw new ValidationError(body.error.issues[0].message);
    return body.data;
};

export const registryRoutes = (deps: AppDeps) => {
    const { auth, adminOrganization, chain, keys, proposals, onConfirmed } = deps;
    const status = new GetStatusHandler(chain, keys);
    const registry = new GetRegistryHandler(chain, keys, proposals);
    const propose = new ProposeChangeHandler(chain, keys, proposals);
    const resolve = new ResolveProposalHandler(chain, proposals, onConfirmed);
    const addOrganism = new AddOrganismHandler(chain, keys);
    const changeKey = new ChangeOrganismKeyHandler(chain, keys);
    const revokeKey = new RevokeOrganismKeyHandler(chain);
    const revokeCertificate = new RevokeCertificateHandler(chain);
    const removeOrganism = new RemoveOrganismHandler(chain);

    const callerOf = (c: Context<CracoaEnv>): Caller => {
        const { user } = c.get('cracoa');
        return { organization: user.organization!.id, userId: user.id, name: user.name ?? user.email };
    };
    const proposalOf = (c: Context<CracoaEnv>): number => {
        const id = Number(c.req.param('id'));
        if (!Number.isSafeInteger(id) || id < 0) throw new ValidationError('Esa propuesta no existe.');
        return id;
    };

    return new Hono<CracoaEnv>()
        .use(auth, registryAdmin(adminOrganization), bodyLimit({ maxSize: 64 * 1024 }))
        .get('/', async (c) => c.json(await registry.execute(callerOf(c))))
        .get('/status', async (c) => c.json(await status.execute()))
        .post('/proposals', async (c) => c.json(await propose.execute(callerOf(c), await bodyOf(c, change)), 201))
        .post('/proposals/:id/confirm', async (c) => {
            await resolve.execute(callerOf(c), proposalOf(c), true);
            return c.body(null, 204);
        })
        .post('/proposals/:id/reject', async (c) => {
            await resolve.execute(callerOf(c), proposalOf(c), false);
            return c.body(null, 204);
        })
        .post('/organisms', async (c) => {
            await addOrganism.execute(await bodyOf(c, organism));
            return c.body(null, 201);
        })
        .post('/organisms/:code/key', async (c) => {
            await changeKey.execute(c.req.param('code'));
            return c.body(null, 204);
        })
        .post('/organisms/:code/revocation', async (c) => {
            const { key, since } = await bodyOf(c, revocation);
            await revokeKey.execute(c.req.param('code'), key, since);
            return c.body(null, 204);
        })
        .post('/certificates/:documentId/revocation', async (c) => {
            await revokeCertificate.execute(c.req.param('documentId'));
            return c.body(null, 204);
        })
        .delete('/organisms/:code', async (c) => {
            await removeOrganism.execute(c.req.param('code'));
            return c.body(null, 204);
        });
};
