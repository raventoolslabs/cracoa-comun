import type { AuthorityChange } from '../../domain/entities/announcement.js';
import type { ProposedChange, Registry } from '../../domain/entities/registry.js';

export type Hex = `0x${string}`;

/** Lo que responde un contrato a una consulta: el resultado o el error con el que la rechaza. */
export type CallResult = { result: Hex } | { error: { code: number; message: string; data?: string } };

/** Quien escribe en la red y, por tanto, tiene que tener sus claves en custodia. */
export interface KeyHolder {
    code: string;
    account: Hex;
    /** La clave ML-DSA en vigor; null si no firma con ninguna. */
    publicKey: Uint8Array | null;
}

export interface Chain {
    /** Una consulta tal cual a un contrato: no escribe nada. */
    call(to: Hex, data: Hex): Promise<CallResult>;
    blockNumber(): Promise<bigint>;
    /** Los dos firmantes del registro y las entidades y organismos de alta. */
    keyHolders(): Promise<KeyHolder[]>;
    /** Con quién arrancó el registro: el registrador, el boletín y la primera entidad certificadora. */
    genesis(): Promise<{ startedAt: Date; holders: { code: string; name: string; publicKey: Uint8Array }[] }>;
    registry(): Promise<Registry>;
    pendingProposals(): Promise<{ id: number; change: ProposedChange }[]>;
    /** Firma la primera persona. Devuelve el número de la propuesta. */
    propose(change: ProposedChange): Promise<number>;
    /** Firma la segunda: el cambio se aplica. */
    confirm(proposal: number): Promise<void>;
    reject(proposal: number): Promise<void>;
    /** Las cuatro siguientes escriben con la cuenta de la entidad que certifica al organismo. */
    addOrganism(
        authority: Hex,
        organism: { code: string; name: string; account: Hex; documentTypes: bigint; certificate: Uint8Array },
    ): Promise<void>;
    setOrganismKey(authority: Hex, code: string, certificate: Uint8Array): Promise<void>;
    revokeOrganismKey(authority: Hex, code: string, key: number, since: bigint): Promise<void>;
    removeOrganism(authority: Hex, code: string): Promise<void>;
    proposalCount(): Promise<number>;
    /** El cambio de una propuesta, o null si no llegó a confirmarse. */
    confirmedChange(proposal: number): Promise<AuthorityChange | null>;
    /** Quien publica el boletín, con su clave en vigor. */
    bulletin(): Promise<KeyHolder>;
    registerAnnouncement(entry: { csv: string; capturedOn: number; pdfHash: Uint8Array; url: string }): Promise<void>;
    /** Un lote de certificados, con la cuenta de quien los emite. O entran todos o ninguno. */
    registerCertificates(
        account: Hex,
        entries: { documentId: string; capturedOn: number; expiresAt: Date; root: Uint8Array }[],
    ): Promise<void>;
    /** Quién emitió un documento y de qué tipo es, o null si no está. */
    documentOwner(documentId: string): Promise<{ organism: string; documentType: number } | null>;
    /** Con la cuenta de quien lo emitió. No se puede deshacer. */
    revokeDocument(account: Hex, documentId: string): Promise<void>;
    /** Cuándo se registró un documento, o null si no está. */
    registeredAt(documentId: string): Promise<Date | null>;
}
