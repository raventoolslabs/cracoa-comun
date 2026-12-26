import { IdentificationError } from '../../../domain/errors.js';
import type { Residents } from '../../ports/residents.port.js';
import type { Identification } from './identification.js';

export class CompleteIdentificationHandler {
    constructor(private readonly deps: Identification & { residents: Residents }) {}

    /**
     * El código con el que se pide el certificado. Lo recibe quien se ha identificado y solo vale en el navegador que empezó:
     * así nadie aprovecha la identificación de otra persona con una petición preparada por él.
     */
    async execute(response: string, relay: string): Promise<string> {
        const { provider, pending, identified, residents } = this.deps;
        const request = pending.take(relay);
        if (!request) throw new IdentificationError('failed', 'Unknown, expired or repeated request');

        const idNumber = await provider.identify(response, request.requestId);
        // Puede haber entrado con su certificado de verdad: de quien no está en el padrón ficticio no se guarda nada.
        if (!(await residents.find(idNumber))) throw new IdentificationError('unknown', 'Not a fictional resident');
        return identified.issue({ idNumber, browser: request.browser });
    }
}
