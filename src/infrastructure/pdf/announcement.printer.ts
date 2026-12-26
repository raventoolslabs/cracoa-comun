import { formatCsv, verificationQr } from '@comun/core/csv';
import { announcementXmp } from '@comun/core/trust';
import PDFDocument from 'pdfkit';
import type { AnnouncementPrinter } from '../../app/ports/announcement-printer.port.js';
import { isoDay, longDate, type NewAnnouncement, numberOf } from '../../domain/entities/announcement.js';

const INK = '#0b1020';
const SOFT = '#334155';
const MUTE = '#5a6a80';
const LINE = '#dce2ea';
const WARNING = '#a14a07';
const MARGIN = 64;
const QR_SIZE = 92;

// En dos líneas iguales, para compararla por partes.
const groups = (fingerprint: string): string =>
    fingerprint
        .match(/.{32}/g)!
        .map((half) => half.match(/.{4}/g)!.join(' '))
        .join('\n');

// ponytail: fuentes estándar sin incrustar, así que no es PDF/A; con una fuente propia, pdfkit lo genera.
export class PdfAnnouncementPrinter implements AnnouncementPrinter {
    constructor(private readonly publicUrl: string) {}

    async print(announcement: NewAnnouncement): Promise<Uint8Array> {
        const { title, body, fingerprints, csv, capturedOn } = announcement;
        const doc = new PDFDocument({
            // Desde la 1.4 lleva metadatos XMP.
            pdfVersion: '1.7',
            size: 'A4',
            margin: MARGIN,
            lang: 'es',
            displayTitle: true,
            info: { Title: title, Author: 'Boletín Común (simulado)', Subject: 'PRUEBA, SIN VALIDEZ LEGAL' },
        });
        const chunks: Buffer[] = [];
        const finished = new Promise<void>((resolve, reject) => doc.on('end', resolve).on('error', reject));
        doc.on('data', (chunk: Buffer) => chunks.push(chunk));

        const number = numberOf(announcement);
        const publishedOn = isoDay(capturedOn);
        doc.appendXML(
            announcementXmp({ number, publishedOn, title, body, fingerprints, csv, publicUrl: this.publicUrl }),
        );

        const width = doc.page.width - MARGIN * 2;
        const rule = (y: number, color: string, thickness: number) =>
            doc
                .moveTo(MARGIN, y)
                .lineTo(MARGIN + width, y)
                .lineWidth(thickness)
                .stroke(color);

        doc.roundedRect(MARGIN, MARGIN, width, 26, 4).lineWidth(1).stroke(WARNING);
        doc.font('Helvetica-Bold').fontSize(10).fillColor(WARNING);
        doc.text('PRUEBA, SIN VALIDEZ LEGAL', MARGIN, MARGIN + 9, { width, align: 'center' });

        const top = MARGIN + 50;
        doc.fillColor(INK).fontSize(11).text('Boletín Común (simulado)', MARGIN, top);
        doc.font('Helvetica').text(`N.º ${number}`, MARGIN, top, { width, align: 'right' });
        rule(top + 22, INK, 1.5);

        doc.font('Helvetica-Bold')
            .fontSize(20)
            .text(title, MARGIN, top + 44, { width });
        // A mediodía: el mismo día en cualquier huso de España.
        const date = longDate(new Date(`${publishedOn}T12:00:00Z`));
        doc.moveDown(0.3).font('Helvetica').fontSize(11).fillColor(MUTE).text(date);
        doc.moveDown(1.2).fillColor(SOFT).text(body, { width, lineGap: 4 });

        for (const { label, value } of fingerprints) {
            doc.moveDown(1.2).font('Helvetica-Bold').fontSize(11).fillColor(INK).text(label);
            doc.moveDown(0.3).font('Courier').fontSize(10).text(groups(value), { width, lineGap: 3 });
        }

        const footer = doc.page.height - MARGIN - QR_SIZE;
        rule(footer - 16, LINE, 1);
        const modules = verificationQr(this.publicUrl, csv);
        const size = QR_SIZE / modules.length;
        modules.forEach((row, y) =>
            row.forEach((dark, x) => dark && doc.rect(MARGIN + x * size, footer + y * size, size, size)),
        );
        doc.fill(INK);

        const left = MARGIN + QR_SIZE + 20;
        doc.font('Helvetica').fontSize(10).fillColor(MUTE);
        doc.text('Código de verificación', left, footer + 18);
        doc.font('Courier')
            .fillColor(INK)
            .text(formatCsv(csv), left, footer + 34);
        doc.font('Helvetica').fillColor(MUTE);
        doc.text(`Compruébalo en ${new URL(this.publicUrl).host}`, left, footer + 50);

        doc.end();
        await finished;
        return new Uint8Array(Buffer.concat(chunks));
    }
}
