import { provesResidence, RESIDENCE_PROGRAM } from '@comun/core/residence';
import { PUBLIC_API } from './registry';

/** «Más de 3 años en el padrón»: demostrado, no consta o no se puede saber ahora. */
export type Residence = 'proven' | 'unproven' | 'unavailable';

const WAIT = 2_000;
const PATIENCE = 120_000;

interface Verifier {
    default: () => Promise<unknown>;
    verify: (proof: Uint8Array, program: Uint8Array) => Uint8Array;
}

/** 1,5 MB de WebAssembly (stark/verify-wasm): solo se descargan si hacen falta. Fuera del empaquetado: lo sirve web/public. */
const loadVerifier = async (): Promise<Verifier> => {
    const url = '/comun/public/residence/verify_wasm.js';
    const verifier: Verifier = await import(/* turbopackIgnore: true */ url);
    await verifier.default();
    return verifier;
};

/** La prueba, o null si no se cumple. Se genera al pedirla: mientras, el servidor responde 202. */
const download = async (documentId: string, access: string): Promise<Uint8Array | null> => {
    for (const start = Date.now(); Date.now() - start < PATIENCE;) {
        const response = await fetch(`${PUBLIC_API}/certificates/${documentId}/residence`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ access }),
            signal: AbortSignal.timeout(15_000),
        });
        if (response.status === 200) return new Uint8Array(await response.arrayBuffer());
        if (response.status === 204) return null;
        if (response.status !== 202) throw new Error(`The issuer answered ${response.status}`);
        await new Promise((resolve) => setTimeout(resolve, WAIT));
    }
    throw new Error('The proof took too long');
};

/** `root` es la raíz del certificado, ya comprobada. Lo que no se pueda verificar no es una respuesta. */
export const verifyResidence = async (documentId: string, access: string, root: Uint8Array): Promise<Residence> => {
    try {
        const proof = await download(documentId, access);
        if (!proof) return 'unproven';
        const { verify } = await loadVerifier();
        // Lanza un error si la prueba no es buena o no es de ese programa.
        return provesResidence(verify(proof, RESIDENCE_PROGRAM), root, new Date()) ? 'proven' : 'unavailable';
    } catch (error) {
        console.error(error);
        return 'unavailable';
    }
};
