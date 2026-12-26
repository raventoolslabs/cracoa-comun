import { createMiddleware } from 'hono/factory';

const WINDOW = 3_600_000;
const MAX_CLIENTS = 10_000;

/**
 * Corta a quien falla muchas veces en una hora (404) desde la misma IP: sin esto, con un CSV ajeno se podrían probar DNI hasta
 * acertar. Acertar no cuenta, para no molestar a quien comprueba muchos certificados. Con `every`, cuenta todo.
 */
export const attemptLimit = ({ max = 30, every = false } = {}) => {
    // ponytail: en memoria, porque hay un solo backend; con varios, a la base de datos.
    const failures = new Map<string, { count: number; until: number }>();

    return createMiddleware(async (c, next) => {
        // La pone Caddy, que no acepta la que traiga la petición; al backend solo se llega a través de él.
        const client = c.req.header('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
        const now = Date.now();
        const current = failures.get(client);
        if (current && current.until > now && current.count >= max) {
            c.header('Retry-After', String(Math.ceil((current.until - now) / 1000)));
            return c.json({ error: 'Too many attempts', code: 'TOO_MANY_ATTEMPTS' }, 429);
        }

        await next();
        if (!every && c.res.status !== 404) return;
        // Se lee otra vez: puede haber cambiado mientras se respondía.
        const latest = failures.get(client);
        if (latest && latest.until > now) latest.count++;
        else {
            // Al borrar y volver a poner queda la última: la primera es siempre la más antigua.
            failures.delete(client);
            if (failures.size >= MAX_CLIENTS) failures.delete(failures.keys().next().value!);
            failures.set(client, { count: 1, until: now + WINDOW });
        }
    });
};
