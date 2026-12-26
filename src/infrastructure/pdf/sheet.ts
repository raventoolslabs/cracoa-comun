import { formatCsv, verificationQr } from '@comun/core/csv';
import PDFDocument from 'pdfkit';

export const INK = '#0b1020';
export const SOFT = '#334155';
export const MUTE = '#5a6a80';
export const LINE = '#dce2ea';
const WARNING = '#a14a07';
export const MARGIN = 64;
const QR_SIZE = 92;

export interface Sheet {
    /** Quien lo firma; también va en la cabecera. */
    author: string;
    /** A la derecha de la cabecera. */
    reference: string;
    title: string;
    csv: string;
    publicUrl: string;
    /** Metadatos XMP, si los lleva. */
    xmp?: string;
}

/**
 * Una hoja A4 con lo que llevan todos los documentos: el aviso de que es una prueba, la cabecera y, al pie, el QR y el
 * código para comprobarlo. `body` escribe lo demás, debajo del título.
 */
// ponytail: fuentes estándar sin incrustar, así que no es PDF/A; con una fuente propia, pdfkit lo genera.
export const printSheet = async (
    { author, reference, title, csv, publicUrl, xmp }: Sheet,
    body: (doc: PDFKit.PDFDocument, width: number) => void,
): Promise<Uint8Array> => {
    const doc = new PDFDocument({
        // Desde la 1.4 lleva metadatos XMP.
        pdfVersion: '1.7',
        size: 'A4',
        margin: MARGIN,
        lang: 'es',
        displayTitle: true,
        info: { Title: title, Author: author, Subject: 'PRUEBA, SIN VALIDEZ LEGAL' },
    });
    const chunks: Buffer[] = [];
    const finished = new Promise<void>((resolve, reject) => doc.on('end', resolve).on('error', reject));
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    if (xmp) doc.appendXML(xmp);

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
    doc.fillColor(INK).fontSize(11).text(author, MARGIN, top);
    doc.font('Helvetica').text(reference, MARGIN, top, { width, align: 'right' });
    rule(top + 22, INK, 1.5);

    doc.font('Helvetica-Bold')
        .fontSize(20)
        .text(title, MARGIN, top + 44, { width });
    body(doc, width);

    const footer = doc.page.height - MARGIN - QR_SIZE;
    rule(footer - 16, LINE, 1);
    const modules = verificationQr(publicUrl, csv);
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
    doc.text(`Compruébalo en ${new URL(publicUrl).host}`, left, footer + 50);

    doc.end();
    await finished;
    return new Uint8Array(Buffer.concat(chunks));
};
