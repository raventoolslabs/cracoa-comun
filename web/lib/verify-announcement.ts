import { documentIdOf } from '@comun/core/csv';
import { checkAnnouncement, type Failure, type PrintedAnnouncement, readAnnouncement } from '@comun/core/trust';
import { PUBLIC_API, readDocument } from './registry';

export type Verification =
    | {
          status: 'authentic';
          organism: string;
          authority: string;
          identifier: string;
          pdfUrl: string;
          registeredAt: Date;
          printed: PrintedAnnouncement | null;
      }
    | { status: 'mismatch'; failure: Failure }
    // null, si no se sabe qué documento era.
    | { status: 'revoked'; certificate: boolean | null }
    | { status: 'preparing' }
    // El boletín no lo tiene: es de un certificado, o no existe.
    | { status: 'other' }
    | { status: 'unavailable' };

/** El tipo documental de los anuncios en la red (DocumentRegistry.PUBLICATION). */
const ANNOUNCEMENT = 8;

interface Published {
    signature: string | null;
}

const decode = (value: string | null) => (value ? Uint8Array.from(atob(value), (char) => char.charCodeAt(0)) : null);

/** El anuncio que guarda el boletín, o null si no hay ninguno con ese identificador. */
const download = async (documentId: string) => {
    const url = `${PUBLIC_API}/announcements/${documentId}`;
    const signal = AbortSignal.timeout(15_000);
    const [detail, file] = await Promise.all([fetch(url, { signal }), fetch(`${url}/pdf`, { signal })]);
    if (detail.status === 404) return null;
    if (!detail.ok || !file.ok) throw new Error('The bulletin is unavailable');

    const { signature } = (await detail.json()) as Published;
    return {
        pdf: new Uint8Array(await file.arrayBuffer()),
        signature: decode(signature),
    };
};

/** Lo comprueba este navegador: del servidor salen los datos, no el resultado. */
export const verifyAnnouncement = async (csv: string): Promise<Verification> => {
    const documentId = documentIdOf(csv);
    const [published, registered] = await Promise.allSettled([download(documentId), readDocument(documentId)]);
    const file = published.status === 'fulfilled' ? published.value : null;

    // Sin la red no se sabe si sigue vigente.
    if (registered.status === 'rejected') return { status: 'unavailable' };
    const entry = registered.value;
    if (entry.status === 'revoked' || entry.status === 'expired') {
        return { status: 'revoked', certificate: published.status === 'fulfilled' ? !file : null };
    }
    if (published.status === 'rejected') return { status: 'unavailable' };
    if (!file) {
        // Un anuncio que está en la red y el boletín no da: no hay qué comprobar.
        const missing = entry.status === 'active' && entry.document.documentType === ANNOUNCEMENT;
        return { status: missing ? 'unavailable' : 'other' };
    }
    if (entry.status !== 'active') return { status: 'preparing' };

    const { document, organism, authority } = entry;
    const failure = checkAnnouncement({ csv, ...file, ...entry });
    if (failure) return { status: 'mismatch', failure };

    return {
        status: 'authentic',
        organism: organism.name,
        authority: authority.name,
        identifier: `ES_${organism.code}_${Math.floor(document.capturedOn / 10_000)}_${documentId}`,
        pdfUrl: `${PUBLIC_API}/announcements/${documentId}/pdf`,
        registeredAt: new Date(Number(document.registeredAt) * 1000),
        printed: readAnnouncement(file.pdf),
    };
};
