import { documentIdOf } from '@comun/core/csv';
import { holderAccessOf } from '@comun/core/disclosure';
import { issuerUrlOf, linkIdOf, type PresentationRequest, readPresentation } from '@comun/core/issuance';
import type { Failure } from '@comun/core/trust';
import { fingerprintOf } from '@comun/core/x509';
import { PUBLIC_API, readDocument } from './registry';
import { type Confirmed, type Disclosed, judge } from './verify-certificate';

// Demostrar un certificado sin dar el DNI. Quien comprueba crea un reto, que va detrás de # en el enlace; quien lo demuestra lo
// firma con la clave del certificado. El servidor solo guarda la respuesta unos minutos: la comprueba quien la pidió.

const API = `${PUBLIC_API}/presentations`;
const WAIT = 2_000;

const call = (path: string, body?: unknown) =>
    fetch(`${API}${path}`, {
        ...(body !== undefined && {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        }),
        signal: AbortSignal.timeout(15_000),
    });
const failed = (response: Response) => new Error(`The server answered ${response.status}`);

// --- Quien comprueba ---

export interface Link {
    nonce: string;
    url: string;
    until: Date;
}

/** El reto lo crea este navegador: así una respuesta antigua no puede pasar por nueva. */
export const createLink = async (): Promise<Link> => {
    const random = crypto.getRandomValues(new Uint8Array(32));
    const nonce = Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const response = await call('', { id: linkIdOf(nonce) });
    if (!response.ok) throw failed(response);
    const { expires_in }: { expires_in: number } = await response.json();
    const url = new URL(`/comun/public/present#${nonce}`, window.location.origin).href;
    return { nonce, url, until: new Date(Date.now() + expires_in * 1000) };
};

export type Answer = Disclosed & { proof: string };

/** La respuesta, o null si el enlace caduca antes. Un fallo de la conexión no lo caduca: se vuelve a preguntar. */
export const waitForAnswer = async ({ nonce, until }: Link, signal: AbortSignal): Promise<Answer | null> => {
    while (!signal.aborted && Date.now() < until.getTime()) {
        const response = await call(`/${linkIdOf(nonce)}`).catch(() => null);
        if (response?.status === 200) return response.json();
        if (response?.status === 410) return null;
        await new Promise((resolve) => setTimeout(resolve, WAIT));
    }
    return null;
};

export type PresentationVerification =
    Confirmed | { status: 'mismatch'; failure: Failure | null } | { status: 'revoked' } | { status: 'preparing' };

/** Lo comprueba este navegador: el reto, la clave del certificado y, con la red, lo mismo que en verify-certificate.ts. */
export const verifyAnswer = async ({ nonce }: Link, answer: Answer): Promise<PresentationVerification> => {
    const holder = readPresentation(answer.proof, issuerUrlOf(window.location.origin));
    if (!holder || holder.nonce !== nonce) return { status: 'mismatch', failure: null };

    const entry = await readDocument(holder.document);
    if (entry.status === 'revoked' || entry.status === 'expired') return { status: 'revoked' };
    if (entry.status !== 'active') return { status: 'preparing' };
    return judge(entry, { key: 'holder_key', value: fingerprintOf(holder.publicKey) }, answer);
};

// --- Quien lo demuestra ---

/** Lo que hay que pasarle a la cartera. El CSV no sale de aquí: al servidor llega una prueba de que se conoce. */
export const prepare = async (nonce: string, csv: string): Promise<PresentationRequest | 'foreign' | 'expired'> => {
    const link = await call(`/${linkIdOf(nonce)}`);
    // Con una respuesta ya puesta tampoco se puede contestar.
    if (link.status === 410 || link.status === 200) return 'expired';
    if (!link.ok) throw failed(link);

    const document = documentIdOf(csv);
    const found = await call('/holder-nonce', { document, access: holderAccessOf(csv) });
    if (found.status === 404) return 'foreign';
    if (!found.ok) throw failed(found);
    const { nonce: holderNonce }: { nonce: string } = await found.json();
    return { document, holderNonce, nonce };
};

export const sendProof = async (nonce: string, proof: string): Promise<'sent' | 'foreign' | 'expired'> => {
    const response = await call(`/${linkIdOf(nonce)}`, { proof });
    if (response.status === 404) return 'foreign';
    if (response.status === 410) return 'expired';
    if (!response.ok) throw failed(response);
    return 'sent';
};
