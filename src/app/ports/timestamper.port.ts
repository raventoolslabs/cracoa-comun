import type { PendingAnchor } from '@comun/core/anchor';

// Los calendarios de OpenTimestamps y la cadena de Bitcoin. Hacia fuera solo sale un hash.
export interface Timestamper {
    /** Las respuestas de los calendarios que han contestado; al menos una. */
    submit(root: Uint8Array): Promise<Uint8Array[]>;
    /** Lo que falta para llegar a Bitcoin, o null si el calendario todavía no lo tiene. */
    upgrade(pending: PendingAnchor): Promise<Uint8Array | null>;
    /** Los 80 bytes de la cabecera de un bloque; quien verifica no se fía de su origen (verifyAnchor). */
    blockHeader(height: number): Promise<Uint8Array>;
}
