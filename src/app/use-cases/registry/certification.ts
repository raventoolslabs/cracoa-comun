import { issueCertificate, readCertificate } from '@comun/core/x509';
import type { AuthorityEntry, OrganismEntry, Registry, RegistryKey } from '../../../domain/entities/registry.js';
import { ValidationError } from '../../../domain/errors.js';
import type { Chain, Hex } from '../../ports/chain.port.js';
import type { KeyStore } from '../../ports/key-store.port.js';

const YEARS = 5;
// El reloj de los nodos puede ir algo por detrás, y el certificado tiene que valer ya en su bloque.
export const BACKDATE_MS = 5 * 60_000;

export const bytesOf = (hex: Hex): Uint8Array => new Uint8Array(Buffer.from(hex.slice(2), 'hex'));

export const publicKeyOf = (key: RegistryKey | undefined): Uint8Array | null =>
    (key && readCertificate(bytesOf(key.certificate))?.publicKey) ?? null;

export const openKeyOf = (keys: readonly RegistryKey[]): RegistryKey | undefined =>
    keys.at(-1)?.validUntil === 0n ? keys.at(-1) : undefined;

/** Si pone la fecha a las firmas: lo dice el certificado de su última clave. */
export const isTimestamper = ({ keys }: Pick<OrganismEntry, 'keys'>): boolean =>
    keys.length > 0 && readCertificate(bytesOf(keys.at(-1)!.certificate))?.isTimestamper === true;

/** Las claves de la entidad, si las custodia este servidor: sin ellas no puede certificar a nadie desde aquí. */
export const signingKeysOf = async (authority: AuthorityEntry, keys: KeyStore) => {
    const publicKey = publicKeyOf(openKeyOf(authority.keys));
    if (authority.removedAt !== 0n || !publicKey || !(await keys.hasAccount(authority.account))) return null;
    return keys.keyPair(publicKey);
};

/** Crea y guarda una clave nueva para un organismo y devuelve su certificado. */
export const certifyNewKey = async (
    organism: { code: string; name: string },
    authority: AuthorityEntry,
    keys: KeyStore,
    timestamper = false,
): Promise<Uint8Array> => {
    const issuer = await signingKeysOf(authority, keys);
    if (!issuer) throw new ValidationError(`${authority.name} no puede certificar desde este servidor.`);

    const { publicKey } = await keys.createKeyPair(organism.code);
    const notBefore = new Date(Date.now() - BACKDATE_MS);
    const notAfter = new Date();
    notAfter.setUTCFullYear(notAfter.getUTCFullYear() + YEARS);
    return issueCertificate({
        subject: organism,
        publicKey,
        issuer: { ...authority, ...issuer },
        notBefore,
        notAfter,
        isTimestamper: timestamper,
    });
};

/** Una cuenta de reserva que no use nadie, ni en el registro ni en una propuesta pendiente. */
export const freeAccount = async (registry: Registry, chain: Chain, keys: KeyStore): Promise<Hex> => {
    const pending = (await chain.pendingProposals()).flatMap(({ change }) =>
        change.type === 'accept' ? [change.account] : [],
    );
    const used = new Set(
        [...registry.organisms, ...registry.authorities]
            .map(({ account }) => account)
            .concat(pending)
            .map((account) => account.toLowerCase()),
    );
    const free = (await keys.reserveAccounts()).find((account) => !used.has(account.toLowerCase()));
    if (!free) throw new ValidationError('No quedan cuentas de reserva en la red. Hay que autorizar más.');
    return free;
};

export const findOrganism = (registry: Registry, code: string) => {
    const organism = registry.organisms.find((entry) => entry.code === code);
    const authority = registry.authorities.find((entry) => entry.code === organism?.authority);
    if (!organism || !authority) throw new ValidationError('Ese organismo no está en el registro.');
    return { organism, authority };
};
