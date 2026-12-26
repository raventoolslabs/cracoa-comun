import { randomBytes } from 'node:crypto';
import type { Identification, StartPage } from './identification.js';

export class StartIdentificationHandler {
    constructor(private readonly deps: Pick<Identification, 'provider' | 'pending'>) {}

    /** `browser` se queda en el navegador que empieza; `relay` vuelve con la respuesta. */
    async execute(page: StartPage) {
        const { id, url, message } = await this.deps.provider.request();
        const browser = randomBytes(32).toString('base64url');
        return { url, message, browser, relay: this.deps.pending.issue({ page, requestId: id, browser }) };
    }
}
