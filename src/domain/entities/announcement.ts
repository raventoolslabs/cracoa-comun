import { documentIdOf } from '@comun/core/csv';

/** Un cambio ya confirmado en la lista de entidades certificadoras. Las huellas, en hexadecimal. */
export type AuthorityChange = { name: string; since: Date } & (
    | { type: 'accepted'; fingerprint: string }
    | { type: 'key-changed'; fingerprint: string; previous: string | null }
    | { type: 'key-revoked'; fingerprint: string }
    | { type: 'removed' }
);

export interface AnnouncementContent {
    title: string;
    summary: string;
    body: string;
    fingerprints: { label: string; value: string }[];
}

export interface Announcement extends AnnouncementContent {
    documentId: string;
    organization: string;
    /** Qué se anuncia: `genesis` o `proposal:<n>`. Uno solo por cada uno. */
    source: string;
    /** Empieza en 1 cada año. */
    number: number;
    /** YYYYMMDD, como en la red. */
    capturedOn: number;
    csv: string;
    pdf: Uint8Array;
    /** Desde aquí, lo que se va completando después de crearlo. */
    signature: Uint8Array | null;
    registeredAt: Date | null;
    /** El .ots; confirmado cuando hay también cabecera del bloque de Bitcoin. */
    proof: Uint8Array | null;
    blockHeader: Uint8Array | null;
    anchoredAt: Date | null;
}

export type NewAnnouncement = Omit<Announcement, 'pdf'>;

const TIME_ZONE = 'Europe/Madrid';

export const dayOf = (date: Date): number =>
    Number(date.toLocaleDateString('sv', { timeZone: TIME_ZONE }).replaceAll('-', ''));

export const isoDay = (day: number): string => String(day).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');

export const longDate = (date: Date): string =>
    date.toLocaleDateString('es', { timeZone: TIME_ZONE, dateStyle: 'long' });

export const numberOf = ({ number, capturedOn }: Pick<Announcement, 'number' | 'capturedOn'>): string =>
    `${number}/${Math.floor(capturedOn / 10_000)}`;

// Los titulares van sin el «(simulada)» del nombre, que sí está en el texto.
const short = (name: string): string => name.replace(/ \(simulad[oa]\)$/, '');
const the = (name: string): string => (name.startsWith('Entidad ') ? `la ${name}` : name);

export const genesisContent = (
    keys: { name: string; fingerprint: string }[],
    startedAt: Date,
): AnnouncementContent => ({
    title: 'Puesta en marcha del registro',
    summary: 'Las huellas de las claves con las que arranca, publicadas fuera de la red.',
    body:
        `El registro de organismos empieza a funcionar el ${longDate(startedAt)}. Estas son las huellas de las claves con ` +
        'las que arranca. Compáralas con las que da la red: si no son iguales, no te fíes.',
    fingerprints: keys.map(({ name, fingerprint }) => ({ label: name, value: fingerprint })),
});

export const changeContent = (change: AuthorityChange): AnnouncementContent => {
    const name = short(change.name);
    const since = longDate(change.since);
    const signed = 'El cambio lleva las dos firmas que exige el registro.';

    switch (change.type) {
        case 'accepted':
            return {
                title: `Alta de ${the(name)}`,
                summary: 'El registrador la acepta para certificar organismos.',
                body: `El registrador acepta a ${the(change.name)} para certificar organismos, con efecto desde el ${since}. ${signed}`,
                fingerprints: [{ label: 'Huella de su clave', value: change.fingerprint }],
            };
        case 'key-changed':
            return {
                title: `Cambio de clave de ${the(name)}`,
                summary: change.previous
                    ? 'La clave anterior se cierra y la nueva entra en vigor.'
                    : 'La clave nueva entra en vigor.',
                body:
                    `Desde el ${since}, ${the(change.name)} usa una clave nueva. ` +
                    (change.previous
                        ? 'La anterior queda cerrada, pero lo que se firmó con ella se sigue comprobando. '
                        : '') +
                    signed,
                fingerprints: [
                    { label: 'Huella de la clave nueva', value: change.fingerprint },
                    ...(change.previous ? [{ label: 'Huella de la clave anterior', value: change.previous }] : []),
                ],
            };
        case 'key-revoked':
            return {
                title: `Revocación de una clave de ${the(name)}`,
                summary: `La clave no es de fiar desde el ${since}.`,
                body: `Se revoca una clave de ${the(change.name)}. Lo que se firmó con ella desde el ${since} no es de fiar. ${signed}`,
                fingerprints: [{ label: 'Huella de la clave revocada', value: change.fingerprint }],
            };
        case 'removed':
            return {
                title: `Baja de ${the(name)}`,
                summary: 'Ya no puede certificar organismos.',
                body:
                    `El registrador retira a ${the(change.name)} de la lista, con efecto desde el ${since}. Sus organismos dejan de ` +
                    `poder emitir documentos. Los que ya emitieron se siguen comprobando. ${signed}`,
                fingerprints: [],
            };
    }
};

export const newAnnouncement = (
    content: AnnouncementContent,
    { csv, ...rest }: Pick<Announcement, 'organization' | 'source' | 'number' | 'capturedOn' | 'csv'>,
): NewAnnouncement => ({
    ...content,
    ...rest,
    csv,
    documentId: documentIdOf(csv),
    signature: null,
    registeredAt: null,
    proof: null,
    blockHeader: null,
    anchoredAt: null,
});
