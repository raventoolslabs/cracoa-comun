import type { CertificatePrinter, PrintedCertificate } from '../../app/ports/certificate-printer.port.js';
import { longDate, longDay } from '../../domain/entities/announcement.js';
import { INK, MUTE, printSheet, SOFT } from './sheet.js';

export class PdfCertificatePrinter implements CertificatePrinter {
    constructor(private readonly publicUrl: string) {}

    print({ resident, issuer, csv, capturedOn, expiresAt }: PrintedCertificate): Promise<Uint8Array> {
        const sheet = {
            author: issuer,
            reference: longDay(capturedOn),
            title: 'Certificado de empadronamiento',
            csv,
            publicUrl: this.publicUrl,
        };
        // Caduca al empezar un día: el último que vale es el anterior.
        const lastDay = longDate(new Date(expiresAt.getTime() - 1));
        const data = [
            ['Nombre', resident.name],
            [/^\d/.test(resident.idNumber) ? 'DNI' : 'NIE', resident.idNumber],
            ['Municipio', 'Madrid'],
            ['Domicilio', resident.address],
            ['En el padrón desde', longDay(Number(resident.registeredSince))],
            ['Personas en el domicilio', String(resident.household)],
        ];

        return printSheet(sheet, (doc, width) => {
            doc.moveDown(0.3).font('Helvetica').fontSize(11).fillColor(MUTE).text(`Válido hasta el ${lastDay}`);
            doc.moveDown(1.2)
                .fillColor(SOFT)
                .text('Según el padrón municipal, esta persona está empadronada en Madrid.', { width, lineGap: 4 });

            for (const [label, value] of data) {
                doc.moveDown(0.9).fontSize(10).fillColor(MUTE).text(label);
                doc.moveDown(0.15).fontSize(12).fillColor(INK).text(value, { width });
            }
        });
    }
}
