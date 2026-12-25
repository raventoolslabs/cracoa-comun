import type { NewAnnouncement } from '../../domain/entities/announcement.js';

export interface AnnouncementPrinter {
    /** El PDF, con su CSV y su QR. */
    print(announcement: NewAnnouncement): Promise<Uint8Array>;
}
