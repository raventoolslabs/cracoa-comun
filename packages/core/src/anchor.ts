import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { DetachedTimestampFile, makeMerkleTree, OpSHA256, Timestamp, verifyAgainstRawHeader } from '@otskit/core';

// El sello de fecha con OpenTimestamps. Cada documento acaba con su propio .ots estándar, que valida cualquier cliente.
// Aquí no hay red: hablar con los calendarios y con Bitcoin es cosa del backend.

const DIGEST_PREFIX = utf8ToBytes('cracoa-comun:anchor:v1:');

// ponytail: 76 bits a cero, unas ocho veces menos trabajo que un bloque de 2026. Se baja si cae la dificultad de Bitcoin.
const MAX_BLOCK_HASH = 1n << 180n;

/** Lo que se sella: el identificador del documento con el hash de su contenido (el PDF o la raíz del árbol). */
export const anchorDigest = (documentId: string, contentHash: Uint8Array): Uint8Array => {
    if (contentHash.length !== 32) throw new Error('The content hash must be 32 bytes');
    return sha256(concatBytes(DIGEST_PREFIX, utf8ToBytes(documentId), contentHash));
};

export interface AnchorBatch {
    /** Lo único que sale hacia los calendarios. */
    root: Uint8Array;
    /** Un .ots por documento, en el mismo orden, con las respuestas de los calendarios. */
    seal: (replies: Uint8Array[]) => Uint8Array[];
}

export const createBatch = (digests: Uint8Array[]): AnchorBatch => {
    const files = digests.map((digest) => DetachedTimestampFile.fromHash(new OpSHA256(), digest));
    const tree = makeMerkleTree(files.map((file) => file.timestamp));

    return {
        root: tree.msg,
        seal: (replies) => {
            for (const reply of replies) {
                try {
                    tree.merge(Timestamp.deserialize(reply, tree.msg));
                } catch {
                    // Un calendario que responde mal no estropea lo que dicen los demás.
                }
            }
            if (tree.getAttestations().length === 0) throw new Error('No calendar returned a valid timestamp');
            return files.map((file) => file.serializeToBytes());
        },
    };
};

export interface PendingAnchor {
    calendar: string;
    commitment: Uint8Array;
}

/** Lo que hay que volver a pedir a cada calendario; vacío si el sello ya está en Bitcoin. */
export const pendingAnchors = (proof: Uint8Array): PendingAnchor[] => {
    const { timestamp } = DetachedTimestampFile.deserialize(proof);
    if (timestamp.hasBitcoinAttestation()) return [];
    return timestamp
        .allAttestations()
        .flatMap(({ msg, attestation }) =>
            attestation.kind === 'pending' ? [{ calendar: attestation.uri, commitment: msg }] : [],
        );
};

const findNode = (node: Timestamp, message: string): Timestamp | undefined => {
    if (bytesToHex(node.msg) === message) return node;
    for (const { stamp } of node.branches) {
        const found = findNode(stamp, message);
        if (found) return found;
    }
};

/** El .ots con lo que el calendario ha añadido desde que se selló. */
export const upgradeProof = (proof: Uint8Array, { commitment }: PendingAnchor, reply: Uint8Array): Uint8Array => {
    const file = DetachedTimestampFile.deserialize(proof);
    const node = findNode(file.timestamp, bytesToHex(commitment));
    if (!node) throw new Error('The commitment is not in the proof');
    node.merge(Timestamp.deserialize(reply, commitment));
    return file.serializeToBytes();
};

/** El bloque de Bitcoin que confirma el sello, o null si aún está pendiente. */
export const anchorHeight = (proof: Uint8Array): number | null => {
    const heights = DetachedTimestampFile.deserialize(proof)
        .timestamp.getAttestations()
        .flatMap((attestation) => (attestation.kind === 'bitcoin' ? [attestation.height] : []));
    return heights.length > 0 ? Math.min(...heights) : null;
};

/**
 * La fecha en la que el documento ya existía, o null si la prueba no vale. Solo necesita el .ots y la cabecera de 80
 * bytes del bloque, así que funciona sin la red del registro. La hora es la que declaró el minero: vale el día.
 */
export const verifyAnchor = (proof: Uint8Array, header: Uint8Array, digest: Uint8Array): Date | null => {
    // El trabajo que lleva la cabecera hace inviable inventársela, venga de donde venga.
    if (header.length !== 80 || BigInt(`0x${bytesToHex(sha256(sha256(header)).reverse())}`) >= MAX_BLOCK_HASH)
        return null;

    try {
        const file = DetachedTimestampFile.deserialize(proof);
        if (bytesToHex(file.fileDigest()) !== bytesToHex(digest)) return null;

        for (const { msg, attestation } of file.timestamp.allAttestations()) {
            if (attestation.kind !== 'bitcoin') continue;
            try {
                return new Date(verifyAgainstRawHeader(msg, header) * 1000);
            } catch {
                // De otro bloque: puede haber un sello por calendario.
            }
        }
    } catch {
        // Lo que llega mal formado es, sin más, una prueba no válida.
    }
    return null;
};
