import { fingerprintOf, readCertificate } from '@comun/core/x509';
import type { Caller } from '../../../domain/entities/caller.js';
import type { ProposedChange, Registry, RegistryKey } from '../../../domain/entities/registry.js';
import type { Chain, Hex } from '../../ports/chain.port.js';
import type { KeyStore } from '../../ports/key-store.port.js';
import type { ProposalRepository } from '../../ports/proposal.repository.js';
import { bytesOf, isTimestamper, signingKeysOf } from './certification.js';

const CLOSURES = ['open', 'replaced', 'revoked', 'removed'] as const;

const dateOf = (seconds: bigint): Date | null => (seconds === 0n ? null : new Date(Number(seconds) * 1000));

const fingerprint = (certificate: Hex): string | null => {
    const info = readCertificate(bytesOf(certificate));
    return info && fingerprintOf(info.publicKey);
};

const keyView = ({ certificate, validFrom, validUntil, closure }: RegistryKey) => ({
    fingerprint: fingerprint(certificate),
    validFrom: dateOf(validFrom),
    validUntil: dateOf(validUntil),
    closure: CLOSURES[closure],
});

/** Lo que ya es público en la red: organismos, entidades certificadoras y sus claves. */
export const registryView = ({ registrar, bulletin, organisms, authorities }: Registry) => ({
    organisms: organisms.map(({ code, name, authority, addedAt, removedAt, documentTypes, documents, keys }) => ({
        code,
        name,
        authority,
        addedAt: dateOf(addedAt),
        removedAt: dateOf(removedAt),
        issues: [8, 11].filter((type) => documentTypes & (1n << BigInt(type))),
        timestamps: isTimestamper({ keys }),
        documents,
        // El registro no puede funcionar sin ellos.
        essential: code === registrar || code === bulletin,
        keys: keys.map(keyView),
    })),
    authorities: authorities.map(({ code, name, acceptedAt, removedAt, keys }) => ({
        code,
        name,
        acceptedAt: dateOf(acceptedAt),
        removedAt: dateOf(removedAt),
        organisms: organisms.filter((organism) => organism.authority === code && organism.removedAt === 0n).length,
        essential: isEssential(code, { registrar, bulletin, organisms }),
        keys: keys.map(keyView),
    })),
});

/** Si certifica al registrador o al boletín: sin ella no se podría publicar nada más. */
export const isEssential = (
    authority: string,
    { registrar, bulletin, organisms }: Pick<Registry, 'registrar' | 'bulletin' | 'organisms'>,
): boolean => organisms.some((entry) => entry.authority === authority && [registrar, bulletin].includes(entry.code));

const proposalView = (change: ProposedChange, { authorities }: Registry) => ({
    type: change.type,
    code: change.code,
    name: change.type === 'accept' ? change.name : (authorities.find(({ code }) => code === change.code)?.name ?? ''),
    fingerprint: 'certificate' in change ? fingerprint(change.certificate) : null,
});

/** Todo lo que ve la administración. */
export class GetRegistryHandler {
    constructor(
        private readonly chain: Chain,
        private readonly keys: KeyStore,
        private readonly proposals: ProposalRepository,
    ) {}

    async execute({ organization, userId }: Caller) {
        const [registry, pending, records] = await Promise.all([
            this.chain.registry(),
            this.chain.pendingProposals(),
            this.proposals.list(organization),
        ]);
        const { organisms, authorities } = registryView(registry);

        return {
            organisms,
            authorities: await Promise.all(
                authorities.map(async (authority, i) => ({
                    ...authority,
                    // Solo certifica desde aquí la entidad cuyas claves custodia el servidor.
                    canCertify: (await signingKeysOf(registry.authorities[i], this.keys)) !== null,
                })),
            ),
            proposals: pending.map(({ id, change }) => {
                const record = records.find((entry) => entry.id === id);
                return {
                    id,
                    ...proposalView(change, registry),
                    // null, si no consta: entonces solo se puede rechazar.
                    proposedBy: record?.proposedBy.name ?? null,
                    proposedAt: record?.proposedAt ?? null,
                    mine: record?.proposedBy.userId === userId,
                };
            }),
        };
    }
}
