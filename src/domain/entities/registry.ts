import type { KeyOwner, RegisteredKey } from '@comun/core/trust';

type Hex = `0x${string}`;

export interface RegistryKey extends RegisteredKey {
    /** 0, abierta; 1, sustituida; 2, revocada; 3, cerrada con la baja. */
    closure: number;
}

interface Entry extends KeyOwner {
    name: string;
    account: Hex;
    keys: readonly RegistryKey[];
    /** En segundos; 0, si sigue de alta. */
    removedAt: bigint;
}

export interface OrganismEntry extends Entry {
    /** El código de la entidad que lo certifica. */
    authority: string;
    /** El bit n es el tipo documental TDn del ENI. */
    documentTypes: bigint;
    addedAt: bigint;
    documents: number;
}

export interface AuthorityEntry extends Entry {
    acceptedAt: bigint;
}

export interface Registry {
    registrar: string;
    bulletin: string;
    organisms: OrganismEntry[];
    authorities: AuthorityEntry[];
}

/** Lo que cambia la lista de entidades certificadoras: necesita las dos firmas. */
export type ProposedChange =
    | { type: 'accept'; code: string; name: string; account: Hex; certificate: Hex; endorsement: Hex }
    | { type: 'set-key'; code: string; certificate: Hex; endorsement: Hex }
    | { type: 'revoke-key'; code: string; key: number; since: bigint }
    | { type: 'remove'; code: string };

/** TD11, certificado. */
export const CERTIFICATE = 11;
export const CERTIFICATES = 1n << BigInt(CERTIFICATE);

/** Lo que tiene que cumplir quien se da de alta; null, si está bien. */
export const holderProblem = ({ code, name }: { code: string; name: string }): string | null => {
    if (!/^[A-Z0-9]{9}$/.test(code)) return 'El código tiene 9 letras mayúsculas o números.';
    // Es un laboratorio: que nadie lo confunda con uno real.
    if (!/^[^<>]+ \(simulad[oa]\)$/.test(name)) return 'El nombre tiene que acabar en «(simulado)» o «(simulada)».';
    return null;
};

const TIME_ZONE = 'Europe/Madrid';

/** El primer instante de un día (AAAA-MM-DD) en España, en segundos; null si no es una fecha. */
export const startOfDay = (day: string): bigint | null => {
    for (const offset of ['+01:00', '+02:00']) {
        const date = new Date(`${day}T00:00:00${offset}`);
        if (Number.isNaN(date.getTime())) return null;
        if (date.toLocaleString('sv', { timeZone: TIME_ZONE }) === `${day} 00:00:00`) {
            return BigInt(date.getTime() / 1000);
        }
    }
    return null;
};
