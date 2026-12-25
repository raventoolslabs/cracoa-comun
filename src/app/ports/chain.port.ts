import type { AuthorityChange } from '../../domain/entities/announcement.js';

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
    proposalCount(): Promise<number>;
    /** El cambio de una propuesta, o null si no llegó a confirmarse. */
    confirmedChange(proposal: number): Promise<AuthorityChange | null>;
    /** Quien publica el boletín, con su clave en vigor. */
    bulletin(): Promise<KeyHolder>;
    registerAnnouncement(entry: { csv: string; capturedOn: number; pdfHash: Uint8Array; url: string }): Promise<void>;
    /** Cuándo se registró un documento, o null si no está. */
    registeredAt(documentId: string): Promise<Date | null>;
}
