import { residenceLimit, residenceWitness } from '@comun/core/residence';
import { disclose } from '@comun/core/disclosure';
import type { Certificate } from '../../../domain/entities/certificate.js';
import { ProverUnavailableError } from '../../../domain/errors.js';
import type { CertificateRepository } from '../../ports/certificate.repository.js';
import type { ResidenceProver } from '../../ports/residence-prover.port.js';
import { openCertificate } from './disclose-certificate.handler.js';

const MAX_WAITING = 20;
const MAX_KEPT = 50;

/** «Más de 3 años en el padrón», con una prueba que no enseña la fecha. Se genera al pedirla y se vuelve a preguntar por ella. */
export class ProveResidenceHandler {
    // ponytail: en memoria, 10 MB; al reiniciar se generan otra vez.
    private readonly proofs = new Map<string, Uint8Array>();
    private readonly waiting = new Set<string>();
    private readonly failed = new Set<string>();
    private last: Promise<void> = Promise.resolve();

    constructor(
        private readonly certificates: CertificateRepository,
        private readonly organization: string,
        private readonly prover: ResidenceProver | null,
    ) {}

    /** null, si no demuestra conocer el CSV y el DNI o NIE. */
    async execute(documentId: string, access: string): Promise<Uint8Array | 'preparing' | 'unproven' | null> {
        const found = await openCertificate(this.certificates, this.organization, documentId, access);
        if (!found) return null;

        const [since] = disclose(found.fields, ['registered_since']);
        const limit = residenceLimit(new Date());
        if (Number(since.value) >= limit) return 'unproven';

        // Una prueba de otro día también vale: su límite es anterior.
        const proof = this.proofs.get(documentId);
        if (proof) return proof;
        if (this.waiting.has(documentId)) return 'preparing';
        // El fallo se cuenta una vez; si se vuelve a pedir, se intenta de nuevo.
        if (!this.prover || this.failed.delete(documentId) || this.waiting.size >= MAX_WAITING) {
            throw new ProverUnavailableError();
        }
        this.enqueue(found, residenceWitness(since, limit), this.prover);
        return 'preparing';
    }

    private enqueue({ documentId }: Certificate, witness: Uint8Array, prover: ResidenceProver): void {
        this.waiting.add(documentId);
        this.last = this.last.then(async () => {
            try {
                if (this.proofs.size >= MAX_KEPT) this.proofs.delete(this.proofs.keys().next().value!);
                this.proofs.set(documentId, await prover.prove(witness));
            } catch (error) {
                console.error(`Prover: ${(error as Error).message}`);
                this.failed.add(documentId);
            } finally {
                this.waiting.delete(documentId);
            }
        });
    }
}
