import { documentIdOf } from '@comun/core/csv';
import { type CertificateKey, createFields, dniCode, type Field, holderAccessOf, rootOf } from '@comun/core/disclosure';
import { dayOf } from '@comun/core/residence';
import { fingerprintOf } from '@comun/core/x509';
import { isoDay } from './announcement.js';
import { startOfDay } from './registry.js';

/** Una persona del padrón ficticio. */
export interface Resident {
    /** DNI o NIE, ya normalizado. */
    idNumber: string;
    name: string;
    address: string;
    /** YYYYMMDD */
    registeredSince: string;
    /** Personas en el domicilio, con ella. */
    household: number;
}

export interface Certificate {
    documentId: string;
    organization: string;
    /** El código de quien lo emite. */
    organism: string;
    /** YYYYMMDD, como en la red. */
    capturedOn: number;
    expiresAt: Date;
    fields: Field<CertificateKey>[];
    /**
     * El nonce con el que se pidió, del que la cartera saca otra vez su clave, y lo que hay que saber para recibirlo. null en los
     * anteriores a la versión 3 de la cartera.
     */
    holder: { nonce: string; access: string } | null;
    root: Uint8Array;
    signature: Uint8Array;
    registeredAt: Date | null;
}

const MUNICIPALITY = 'Madrid';
const VALID_DAYS = 90;

/** Al empezar un día en España, contado desde otro: una hora exacta delataría el momento de la emisión. */
export const startsOn = (capturedOn: number, move: (day: Date) => void): Date => {
    const day = new Date(isoDay(capturedOn));
    move(day);
    return new Date(Number(startOfDay(day.toISOString().slice(0, 10))) * 1000);
};

export const expiryOf = (capturedOn: number): Date =>
    startsOn(capturedOn, (day) => day.setUTCDate(day.getUTCDate() + VALID_DAYS));

/** Todo menos la firma, que es de quien lo emite. */
export const newCertificate = async (
    resident: Resident,
    {
        csv,
        holder,
        now,
        ...rest
    }: {
        csv: string;
        holder: { publicKey: Uint8Array; nonce: string };
        now: Date;
        organization: string;
        organism: string;
    },
): Promise<Omit<Certificate, 'signature'>> => {
    const capturedOn = dayOf(now);
    const fields = createFields({
        name: resident.name,
        dni_code: await dniCode(resident.idNumber, csv),
        municipality: MUNICIPALITY,
        address: resident.address,
        registered_since: resident.registeredSince,
        household: String(resident.household),
        holder_key: fingerprintOf(holder.publicKey),
        issued_on: String(capturedOn),
    });
    return {
        ...rest,
        documentId: documentIdOf(csv),
        capturedOn,
        expiresAt: expiryOf(capturedOn),
        fields,
        holder: { nonce: holder.nonce, access: holderAccessOf(csv) },
        root: rootOf(fields),
        registeredAt: null,
    };
};
