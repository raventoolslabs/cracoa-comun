import { CERTIFICATE } from '../../../domain/entities/registry.js';
import { ValidationError } from '../../../domain/errors.js';
import type { Chain } from '../../ports/chain.port.js';

/** No hace falta saber de quién es: basta el identificador, que sale del código que trae la persona. */
export class RevokeCertificateHandler {
    constructor(private readonly chain: Chain) {}

    async execute(documentId: string): Promise<void> {
        if (!/^[0-9A-Z]{30}$/.test(documentId)) throw new ValidationError('Ese identificador no es de un certificado.');
        const [owner, { organisms }] = await Promise.all([this.chain.documentOwner(documentId), this.chain.registry()]);
        if (!owner) {
            throw new ValidationError(
                'Ese certificado no está en el registro. Si es de ahora mismo, espera un minuto.',
            );
        }
        if (owner.documentType !== CERTIFICATE) throw new ValidationError('Ese código es de un anuncio.');
        // También el de un organismo dado de baja: alguien tiene que poder retirar lo que emitió.
        await this.chain.revokeDocument(organisms.find(({ code }) => code === owner.organism)!.account, documentId);
    }
}
