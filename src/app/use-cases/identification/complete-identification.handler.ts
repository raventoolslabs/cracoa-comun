import { IdentificationError } from '../../../domain/errors.js';
import type { Identification } from './identification.js';

export class CompleteIdentificationHandler {
    constructor(private readonly deps: Identification) {}

    /**
     * El código con el que se pide el certificado. Lo recibe quien se ha identificado y solo vale en el navegador que empezó:
     * así nadie aprovecha la identificación de otra persona con una petición preparada por él.
     */
    async execute(response: string, relay: string): Promise<string> {
        const { provider, pending, identified } = this.deps;
        const request = pending.take(relay);
        if (!request) throw new IdentificationError('Unknown, expired or repeated request');

        const person = await provider.identify(response, request.requestId);
        return identified.issue({ person, browser: request.browser });
    }
}
