import { createHash } from 'node:crypto';
import { anchorDigest, createBatch } from '@comun/core/anchor';
import { generateCsv } from '@comun/core/csv';
import { DOCUMENT_CONTEXT, sign } from '@comun/core/pqc';
import { fingerprintOf } from '@comun/core/x509';
import {
    type Announcement,
    type AnnouncementContent,
    changeContent,
    dayOf,
    genesisContent,
    newAnnouncement,
} from '../../../domain/entities/announcement.js';
import type { AnnouncementPrinter } from '../../ports/announcement-printer.port.js';
import type { AnnouncementRepository } from '../../ports/announcement.repository.js';
import type { Chain } from '../../ports/chain.port.js';
import type { KeyStore } from '../../ports/key-store.port.js';
import type { Timestamper } from '../../ports/timestamper.port.js';

const sha256 = (data: Uint8Array): Uint8Array => new Uint8Array(createHash('sha256').update(data).digest());

/** El sello liga el documento con su identificador. */
export const digestOf = ({ documentId, pdf }: Announcement): Uint8Array => anchorDigest(documentId, sha256(pdf));

/**
 * Publica un anuncio por cada cambio confirmado que aún no lo tenga. Lo que se anuncia sale de la red, así que se puede
 * repetir sin miedo: si algo falla o el servidor se para a medias, la siguiente vez sigue por donde iba.
 */
export class PublishAnnouncementsHandler {
    private running: Promise<void> | null = null;

    constructor(
        private readonly deps: {
            organization: string;
            announcements: AnnouncementRepository;
            chain: Chain;
            keys: KeyStore;
            printer: AnnouncementPrinter;
            timestamper: Timestamper;
            /** La dirección pública del PDF, que queda en la red. */
            urlOf: (documentId: string) => string;
        },
    ) {}

    // ponytail: la exclusión es de este proceso; con varios backends, un bloqueo en Postgres.
    execute(): Promise<void> {
        this.running ??= this.run().finally(() => (this.running = null));
        return this.running;
    }

    private async run(): Promise<void> {
        const { announcements, organization } = this.deps;
        const errors: unknown[] = [];
        // Un paso que falla no detiene a los demás: el sello no necesita la red, y un anuncio no espera por otro.
        const attempt = async (step: () => Promise<void>) => step().catch((error) => void errors.push(error));

        await attempt(() => this.createMissing(attempt));
        const unfinished = await announcements.unfinished(organization);
        for (const announcement of unfinished.filter(({ registeredAt }) => !registeredAt)) {
            await attempt(() => this.register(announcement));
        }
        await attempt(() => this.stamp(unfinished.filter(({ proof }) => !proof)));

        if (errors.length > 0) throw new AggregateError(errors, 'Some announcements are not finished');
    }

    private async createMissing(attempt: (step: () => Promise<void>) => Promise<void>): Promise<void> {
        const { announcements, organization, chain } = this.deps;
        const announced = await announcements.sources(organization);

        // El primero y sin él ninguno: da las huellas con las que se comprueban los demás.
        if (!announced.has('genesis')) await this.create('genesis', await this.genesis());

        const count = await chain.proposalCount();
        for (let id = 0; id < count; id++) {
            if (announced.has(`proposal:${id}`)) continue;
            await attempt(async () => {
                const change = await chain.confirmedChange(id);
                if (change) await this.create(`proposal:${id}`, changeContent(change));
            });
        }
    }

    private async genesis(): Promise<AnnouncementContent> {
        const { startedAt, holders } = await this.deps.chain.genesis();
        for (const { code, publicKey } of holders) {
            // Si las huellas salieran solo de la red, publicarlas no probaría nada.
            if (!(await this.deps.keys.keyPair(publicKey))) throw new Error(`The genesis key of ${code} is not ours`);
        }
        return genesisContent(
            holders.map(({ name, publicKey }) => ({ name, fingerprint: fingerprintOf(publicKey) })),
            startedAt,
        );
    }

    private async create(source: string, content: AnnouncementContent): Promise<void> {
        const { announcements, organization, printer } = this.deps;
        const capturedOn = dayOf(new Date());
        const number = await announcements.nextNumber(organization, Math.floor(capturedOn / 10_000));
        const announcement = newAnnouncement(content, { organization, source, number, capturedOn, csv: generateCsv() });
        await announcements.create({ ...announcement, pdf: await printer.print(announcement) });
    }

    private async register(announcement: Announcement): Promise<void> {
        const { announcements, chain, keys, urlOf } = this.deps;
        const { documentId, csv, capturedOn, pdf } = announcement;

        // Pudo registrarse justo antes de una caída.
        if (!(await chain.registeredAt(documentId))) {
            const { code, publicKey } = await chain.bulletin();
            const pair = publicKey && (await keys.keyPair(publicKey));
            if (!pair) throw new Error(`No signing key in custody for ${code}`);
            // Se firma ahora, y no al crearlo, porque vale la clave en vigor cuando se registra.
            const signature = sign(pdf, pair.secretKey, { context: DOCUMENT_CONTEXT });
            await announcements.complete(announcement, { signature });
            await chain.registerAnnouncement({ csv, capturedOn, pdfHash: sha256(pdf), url: urlOf(documentId) });
        }
        await announcements.complete(announcement, { registeredAt: await chain.registeredAt(documentId) });
    }

    private async stamp(pending: Announcement[]): Promise<void> {
        if (pending.length === 0) return;
        const batch = createBatch(pending.map(digestOf));
        const proofs = batch.seal(await this.deps.timestamper.submit(batch.root));
        for (const [i, announcement] of pending.entries()) {
            await this.deps.announcements.complete(announcement, { proof: proofs[i] });
        }
    }
}
