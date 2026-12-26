import { announcementXmp } from '@comun/core/trust';
import type { AnnouncementPrinter } from '../../app/ports/announcement-printer.port.js';
import { isoDay, longDay, type NewAnnouncement, numberOf } from '../../domain/entities/announcement.js';
import { INK, MUTE, printSheet, SOFT } from './sheet.js';

// En dos líneas iguales, para compararla por partes.
const groups = (fingerprint: string): string =>
    fingerprint
        .match(/.{32}/g)!
        .map((half) => half.match(/.{4}/g)!.join(' '))
        .join('\n');

export class PdfAnnouncementPrinter implements AnnouncementPrinter {
    constructor(private readonly publicUrl: string) {}

    print(announcement: NewAnnouncement): Promise<Uint8Array> {
        const { publicUrl } = this;
        const { title, body, fingerprints, csv, capturedOn } = announcement;
        const number = numberOf(announcement);
        const xmp = announcementXmp({
            number,
            publishedOn: isoDay(capturedOn),
            title,
            body,
            fingerprints,
            csv,
            publicUrl,
        });
        const sheet = { author: 'Boletín Común (simulado)', reference: `N.º ${number}`, title, csv, publicUrl, xmp };

        return printSheet(sheet, (doc, width) => {
            doc.moveDown(0.3).font('Helvetica').fontSize(11).fillColor(MUTE).text(longDay(capturedOn));
            doc.moveDown(1.2).fillColor(SOFT).text(body, { width, lineGap: 4 });

            for (const { label, value } of fingerprints) {
                doc.moveDown(1.2).font('Helvetica-Bold').fontSize(11).fillColor(INK).text(label);
                doc.moveDown(0.3).font('Courier').fontSize(10).text(groups(value), { width, lineGap: 3 });
            }
        });
    }
}
