import { documentIdOf } from '@comun/core/csv';
import {
    announcementDate,
    type AnnouncementFailure,
    checkAnnouncement,
    type PrintedAnnouncement,
    readAnnouncement,
} from '@comun/core/trust';
import { PUBLIC_API, readDocument } from './registry';

export type Verification =
    | {
          status: 'authentic';
          organism: string;
          authority: string;
          identifier: string;
          pdfUrl: string;
          registeredAt: Date;
          /** null, si el sello aún está pendiente. */
          anchoredAt: Date | null;
          printed: PrintedAnnouncement | null;
      }
    | { status: 'mismatch'; failure: AnnouncementFailure | null }
    | { status: 'revoked' }
    | { status: 'preparing' }
    | { status: 'unavailable'; anchoredAt: Date | null };

interface Published {
    signature: string | null;
    proof: string | null;
    blockHeader: string | null;
}

const decode = (value: string | null) => (value ? Uint8Array.from(atob(value), (char) => char.charCodeAt(0)) : null);

/** El anuncio que guarda el boletín, o null si no hay ninguno con ese identificador. */
const download = async (documentId: string) => {
    const url = `${PUBLIC_API}/announcements/${documentId}`;
    const signal = AbortSignal.timeout(15_000);
    const [detail, file] = await Promise.all([fetch(url, { signal }), fetch(`${url}/pdf`, { signal })]);
    if (detail.status === 404) return null;
    if (!detail.ok || !file.ok) throw new Error('The bulletin is unavailable');

    const { signature, proof, blockHeader } = (await detail.json()) as Published;
    return {
        pdf: new Uint8Array(await file.arrayBuffer()),
        signature: decode(signature),
        proof: decode(proof),
        blockHeader: decode(blockHeader),
    };
};

/** Lo comprueba este navegador: del servidor salen los datos, no el resultado. */
export const verifyAnnouncement = async (csv: string): Promise<Verification> => {
    const documentId = documentIdOf(csv);
    const [published, registered] = await Promise.allSettled([download(documentId), readDocument(documentId)]);
    const file = published.status === 'fulfilled' ? published.value : null;

    // Sin la red no se sabe si sigue vigente, pero el sello externo no depende de ella.
    if (registered.status === 'rejected') {
        return { status: 'unavailable', anchoredAt: file && announcementDate({ csv, ...file }) };
    }
    const entry = registered.value;
    if (entry.status === 'revoked' || entry.status === 'expired') return { status: 'revoked' };
    if (published.status === 'rejected') return { status: 'unavailable', anchoredAt: null };
    if (entry.status !== 'active') return file ? { status: 'preparing' } : { status: 'mismatch', failure: null };
    // Está en la red, pero el boletín no da el documento: no hay qué comprobar.
    if (!file) return { status: 'unavailable', anchoredAt: null };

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
        anchoredAt: announcementDate({ csv, ...file }),
        printed: readAnnouncement(file.pdf),
    };
};
