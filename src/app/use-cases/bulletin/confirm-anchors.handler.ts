import { anchorHeight, pendingAnchors, upgradeProof, verifyAnchor } from '@comun/core/anchor';
import type { Announcement } from '../../../domain/entities/announcement.js';
import type { AnnouncementRepository } from '../../ports/announcement.repository.js';
import type { Timestamper } from '../../ports/timestamper.port.js';
import { digestOf } from './publish-announcements.handler.js';

/** Pide a los calendarios lo que falta para llegar a Bitcoin, unas horas después de sellar. */
export class ConfirmAnchorsHandler {
    constructor(
        private readonly organization: string,
        private readonly announcements: AnnouncementRepository,
        private readonly timestamper: Timestamper,
    ) {}

    async execute(): Promise<void> {
        const errors: unknown[] = [];
        for (const announcement of await this.announcements.unfinished(this.organization)) {
            if (!announcement.proof || announcement.blockHeader) continue;
            await this.confirm(announcement, announcement.proof, errors).catch((error) => errors.push(error));
        }
        if (errors.length > 0) throw new AggregateError(errors, 'Some timestamps could not be checked');
    }

    private async confirm(announcement: Announcement, proof: Uint8Array, errors: unknown[]): Promise<void> {
        for (const pending of pendingAnchors(proof)) {
            try {
                const reply = await this.timestamper.upgrade(pending);
                if (reply) proof = upgradeProof(proof, pending, reply);
            } catch (error) {
                // Con que responda un calendario basta.
                errors.push(error);
            }
        }
        const height = anchorHeight(proof);
        if (height === null) return;

        const header = await this.timestamper.blockHeader(height);
        const anchoredAt = verifyAnchor(proof, header, digestOf(announcement));
        if (!anchoredAt) throw new Error(`Block ${height} does not confirm ${announcement.documentId}`);
        await this.announcements.complete(announcement, { proof, blockHeader: header, anchoredAt });
    }
}
