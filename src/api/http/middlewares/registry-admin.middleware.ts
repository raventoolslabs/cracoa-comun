import { createMiddleware } from 'hono/factory';
import type { CracoaEnv } from '@raventoolslabs/cracoa-app-kit/server';

/** Tras la sesión de Cracoa: solo los administradores de la organización que lleva el registro. */
export const registryAdmin = (organization: string) =>
    createMiddleware<CracoaEnv>(async (c, next) => {
        const { user } = c.get('cracoa');
        // El rol es el de la organización activa.
        if (user.role !== 'admin' || user.organization?.id !== organization) {
            return c.json({ error: 'Only the registry administrators can do this', code: 'FORBIDDEN' }, 403);
        }
        await next();
    });
