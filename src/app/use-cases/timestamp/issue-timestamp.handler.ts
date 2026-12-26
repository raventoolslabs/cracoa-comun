import { createTimestamp } from '@comun/core/timestamp';
import { readCertificate } from '@comun/core/x509';
import { TimestampUnavailableError } from '../../../domain/errors.js';
import type { Chain } from '../../ports/chain.port.js';
import type { KeyStore } from '../../ports/key-store.port.js';
import { bytesOf, openKeyOf } from '../registry/certification.js';

export interface TimestampDeps {
    chain: Chain;
    keys: KeyStore;
    /** El código del organismo que pone la fecha; null, si no hay ninguno. */
    tsa: string | null;
}

/** Pone la fecha a una firma. Solo recibe su huella: no sabe quién firma ni qué. */
export class IssueTimestampHandler {
    constructor(private readonly deps: TimestampDeps) {}

    async execute(imprint: Uint8Array): Promise<Uint8Array> {
        const { chain, keys, tsa } = this.deps;
        if (!tsa) throw new TimestampUnavailableError('COMUN_TSA is not set');
        const { organisms, authorities } = await chain.registry();
        const organism = organisms.find(({ code }) => code === tsa);
        const authority = authorities.find(({ code }) => code === organism?.authority);
        const key = openKeyOf(organism?.keys ?? []);
        // Un sello que nadie aceptaría es peor que no ponerlo: con él se firmaría un documento que no vale.
        if (!key || organism?.removedAt !== 0n || authority?.removedAt !== 0n) {
            throw new TimestampUnavailableError(`${tsa} has no key in force`);
        }
        const certificate = bytesOf(key.certificate);
        const info = readCertificate(certificate);
        if (!info?.isTimestamper) throw new TimestampUnavailableError(`${tsa} is not certified for timestamps`);
        const pair = await keys.keyPair(info.publicKey);
        if (!pair) throw new TimestampUnavailableError(`No signing key in custody for ${tsa}`);
        return createTimestamp(imprint, new Date(), { certificate, secretKey: pair.secretKey });
    }
}
