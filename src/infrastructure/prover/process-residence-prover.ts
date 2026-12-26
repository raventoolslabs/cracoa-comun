import { spawn } from 'node:child_process';
import { buffer } from 'node:stream/consumers';
import type { ResidenceProver } from '../../app/ports/residence-prover.port.js';

const TIMEOUT = 120_000;

/** El ejecutable de stark/prover. En otro proceso, y con la prioridad más baja: usa todos los núcleos durante segundos. */
export class ProcessResidenceProver implements ResidenceProver {
    constructor(private readonly path: string) {}

    async prove(witness: Uint8Array): Promise<Uint8Array> {
        const child = spawn('nice', ['-n', '19', this.path], { stdio: ['pipe', 'pipe', 'ignore'], timeout: TIMEOUT });
        const exit = new Promise<number | string | null>((resolve, reject) => {
            child.on('error', reject);
            child.on('close', (code, signal) => resolve(signal ?? code));
        });
        // Si muere antes de leerla, lo dice su código de salida.
        child.stdin.on('error', () => {});
        child.stdin.end(witness);
        const [proof, code] = await Promise.all([buffer(child.stdout), exit]);
        // Sin su mensaje: la entrada lleva la fecha.
        if (code !== 0) throw new Error(`the prover ended with ${code}`);
        return new Uint8Array(proof);
    }
}
