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
}
