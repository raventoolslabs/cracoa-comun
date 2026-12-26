import { hasSignature, HOLE_SIZE, isPdf, MARK, UNKNOWN } from '@comun/core/pdf-signature';
import type { Person } from '@comun/core/x509';
import {
    EncryptedPDFError,
    PDFDocument,
    type PDFFont,
    PDFHexString,
    PDFName,
    PDFNumber,
    PDFString,
    rgb,
    StandardFonts,
} from '@cantoo/pdf-lib';

const MAX_SIZE = 20 * 1024 * 1024;

export type PdfProblem = 'large' | 'broken' | 'encrypted' | 'signed';

const load = (bytes: Uint8Array) => PDFDocument.load(bytes, { updateMetadata: false });

/** Las páginas de un PDF que se puede firmar, o por qué no se puede. */
export const inspectPdf = async (bytes: Uint8Array): Promise<{ pages: number } | PdfProblem> => {
    if (bytes.length > MAX_SIZE) return 'large';
    if (!isPdf(bytes)) return 'broken';
    if (hasSignature(bytes)) return 'signed';
    try {
        const pages = (await load(bytes)).getPageCount();
        if (pages === 0) return 'broken';
        // Se prepara de prueba: si no se va a poder, mejor saberlo antes de pedir la contraseña.
        await preparePdf(bytes, { person: { idNumber: '', name: '' }, name: '', now: new Date(), host: '' });
        return { pages };
    } catch (error) {
        return error instanceof EncryptedPDFError ? 'encrypted' : 'broken';
    }
};

export interface SheetData {
    person: Person;
    /** El nombre del fichero. */
    name: string;
    now: Date;
    /** Dónde se comprueba. */
    host: string;
}

const MARGIN = 64;
const [WIDTH, HEIGHT] = [595, 842];
const INK = rgb(0.043, 0.063, 0.125);
const SOFT = rgb(0.2, 0.255, 0.333);
const MUTE = rgb(0.353, 0.416, 0.502);
const LINE = rgb(0.863, 0.886, 0.918);
const WARNING = rgb(0.631, 0.29, 0.027);

export const longTime = (date: Date): string => {
    const timeZone = 'Europe/Madrid';
    const day = date.toLocaleDateString('es', { dateStyle: 'long', timeZone });
    return `${day}, ${date.toLocaleTimeString('es', { timeStyle: 'short', timeZone })}`;
};

/** En una línea y con las letras que tiene la fuente: un nombre de fichero puede llevar cualquier cosa. */
const fit = (text: string, font: PDFFont, size: number, width: number): string => {
    const known = new Set(font.getCharacterSet());
    let line = [...text.normalize('NFC')].map((char) => (known.has(char.codePointAt(0)!) ? char : '?')).join('');
    if (font.widthOfTextAtSize(line, size) <= width) return line;
    while (font.widthOfTextAtSize(`${line}…`, size) > width) line = line.slice(0, -1);
    return `${line}…`;
};

/** La hoja final: quién firma, para quien lea el documento. */
const addSheet = async (doc: PDFDocument, { person, name, now, host }: SheetData) => {
    const pages = doc.getPageCount();
    const [regular, bold] = [
        await doc.embedFont(StandardFonts.Helvetica),
        await doc.embedFont(StandardFonts.HelveticaBold),
    ];
    const page = doc.addPage([WIDTH, HEIGHT]);
    const width = WIDTH - MARGIN * 2;
    // Desde arriba, como se lee.
    const write = (text: string, top: number, size: number, color = INK, font = regular, x = MARGIN) =>
        page.drawText(fit(text, font, size, width), { x, y: HEIGHT - top - size, size, color, font });
    const rule = (top: number, color: ReturnType<typeof rgb>, thickness: number) => {
        const y = HEIGHT - top;
        page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + width, y }, color, thickness });
    };

    const legal = 'PRUEBA, SIN VALIDEZ LEGAL';
    page.drawRectangle({
        x: MARGIN,
        y: HEIGHT - MARGIN - 26,
        width,
        height: 26,
        borderColor: WARNING,
        borderWidth: 1,
    });
    write(legal, MARGIN + 8, 10, WARNING, bold, (WIDTH - bold.widthOfTextAtSize(legal, 10)) / 2);

    const day = longTime(now).split(',')[0];
    write('Cracoa Común', 114, 11, INK, bold);
    write(day, 114, 11, INK, regular, WIDTH - MARGIN - regular.widthOfTextAtSize(day, 11));
    rule(136, INK, 1.5);
    write('Hoja de firma', 158, 20, INK, bold);
    write('Este documento lleva una firma electrónica. Cubre todas sus páginas, también esta.', 194, 11, SOFT);

    const count = `, ${pages} ${pages === 1 ? 'página' : 'páginas'}`;
    const rows = [
        ['Firmado por', person.name],
        [/^\d/.test(person.idNumber) ? 'DNI' : 'NIE', person.idNumber],
        ['Fecha', longTime(now)],
        ['Documento', fit(name, regular, 12, width - regular.widthOfTextAtSize(count, 12)) + count],
    ];
    for (const [i, [label, value]] of rows.entries()) {
        write(label, 228 + i * 44, 10, MUTE);
        write(value, 243 + i * 44, 12);
    }

    rule(HEIGHT - 116, LINE, 1);
    write(`Compruébala en ${host}, en «Comprobar», con este archivo.`, HEIGHT - 100, 10, MUTE);
    write('Una copia en papel no se puede comprobar.', HEIGHT - 83, 10, MUTE);
    return page;
};

/** Una copia con la hoja de firma y el sitio para la firma, que pone signPdf (@comun/core/pdf-signature). */
export const preparePdf = async (bytes: Uint8Array, data: SheetData): Promise<Uint8Array> => {
    const doc = await load(bytes);
    const page = await addSheet(doc, data);
    const { context, catalog } = doc;

    const signature = context.register(
        context.obj({
            Type: 'Sig',
            Filter: 'Adobe.PPKLite',
            SubFilter: 'ETSI.CAdES.detached',
            [MARK]: 1,
            ByteRange: [0, UNKNOWN, UNKNOWN, UNKNOWN],
            Contents: PDFHexString.of('0'.repeat(HOLE_SIZE * 2)),
            M: PDFString.fromDate(data.now),
        }),
    );
    // Sin dibujo: la hoja ya dice quién firma.
    const field = context.register(
        context.obj({
            Type: 'Annot',
            Subtype: 'Widget',
            FT: 'Sig',
            Rect: [0, 0, 0, 0],
            V: signature,
            T: PDFString.of(MARK),
            // Se imprime y no se puede mover.
            F: 132,
            P: page.ref,
        }),
    );
    page.node.set(PDFName.of('Annots'), context.obj([field]));
    const form = catalog.getOrCreateAcroForm();
    form.addField(field);
    // Hay firmas, y otro programa solo puede añadir al final.
    form.dict.set(PDFName.of('SigFlags'), PDFNumber.of(3));
    return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
};
