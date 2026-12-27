import { parseIdNumber } from '@comun/core/disclosure';
import {
    type Identity,
    identityIdOf,
    MAX_IDENTITY_FILE,
    openIdentity,
    readIdentityFile,
    sealIdentity,
    writeIdentityFile,
} from '@comun/core/identity';
import { type Sealed, unseal } from '@comun/core/signing';
import { type PersonCertificateInfo, readPersonCertificate } from '@comun/core/x509';
import { isActive } from './status.js';
import {
    deviceSalt,
    lock,
    removeIdentity,
    removeLegacy,
    storedIdentities,
    storedLegacy,
    storedOpen,
    storeIdentity,
    storeOpen,
} from './storage.js';

/** La identidad con la que está abierta la cartera. */
export interface Open {
    id: string;
    certificate: Uint8Array;
    info: PersonCertificateInfo;
    /** La semilla de sus certificados de empadronamiento. */
    holder: Uint8Array;
}

export const readOpen = async (): Promise<Open | null> => {
    const stored = await storedOpen();
    if (!stored) return null;
    const certificate = new Uint8Array(stored.certificate);
    const info = readPersonCertificate(certificate)!;
    return { id: stored.id, certificate, info, holder: new Uint8Array(stored.holder) };
};

const idOf = async (idNumber: string): Promise<string> => identityIdOf(idNumber, await deviceSalt());

/** Guarda la identidad de alguien en lugar de la que tuviera, y abre la cartera con ella. */
const keep = async (identity: Identity, sealed: Sealed, exported: boolean): Promise<void> => {
    const id = await idOf(readPersonCertificate(identity.certificate)!.subject.idNumber);
    await storeIdentity({ id, sealed, exported });
    await storeOpen({ id, certificate: [...identity.certificate], holder: [...identity.holder] });
};

// --- Lo que guardaba sin cifrar la cartera hasta la 0.4 ---

/** De quién es la firma de entonces, si la hay. */
export const readLegacy = async (): Promise<PersonCertificateInfo | null> => {
    const { signature } = await storedLegacy();
    return signature ? readPersonCertificate(new Uint8Array(signature.certificate)) : null;
};

/** La convierte en una identidad, con su misma contraseña, y borra lo que estaba sin cifrar. */
const migrate = async (password: string): Promise<boolean> => {
    const { seed, signature } = await storedLegacy();
    const signing = await unseal(signature!.seed, password);
    if (!signing) return false;
    const holder = seed ? new Uint8Array(seed) : crypto.getRandomValues(new Uint8Array(32));
    const identity = { certificate: new Uint8Array(signature!.certificate), signing, holder };
    await keep(identity, await sealIdentity(identity, password), false);
    await removeLegacy();
    return true;
};

// --- Abrir ---

/** Si la cartera tiene la identidad de esa persona, abierta o no. */
export const hasIdentity = async (idNumber: string): Promise<boolean> => {
    if ((await readLegacy())?.subject.idNumber === idNumber) return true;
    const identities = await storedIdentities();
    if (identities.length === 0) return false;
    const wanted = await idOf(idNumber);
    return identities.some(({ id }) => id === wanted);
};

export const isEmpty = async (): Promise<boolean> =>
    (await storedIdentities()).length === 0 && (await readLegacy()) === null;

/** false, si no está o no es su contraseña: no se dice cuál de las dos. */
export const unlock = async (written: string, password: string): Promise<boolean> => {
    const idNumber = parseIdNumber(written);
    if (!idNumber) return false;
    if ((await readLegacy())?.subject.idNumber === idNumber) return migrate(password);
    const id = await idOf(idNumber);
    const identity = await withPassword(id, password);
    if (!identity) return false;
    await storeOpen({ id, certificate: [...identity.certificate], holder: [...identity.holder] });
    return true;
};

/** La identidad entera, con la clave de la firma. null, si no es su contraseña. */
export const withPassword = async (id: string, password: string): Promise<Identity | null> => {
    const stored = (await storedIdentities()).find((identity) => identity.id === id);
    return stored ? openIdentity(stored.sealed, password) : null;
};

// --- Cambiarla ---

/** Con lo que se ha creado tras identificarse en Cl@ve. Si esa persona ya tenía una abierta, conserva sus certificados. */
export const createIdentity = async (
    { certificate, signing }: Pick<Identity, 'certificate' | 'signing'>,
    password: string,
): Promise<void> => {
    const { idNumber } = readPersonCertificate(certificate)!.subject;
    const [open, legacy, { seed }] = await Promise.all([readOpen(), readLegacy(), storedLegacy()]);
    // La de la cartera anterior es de quien tenía la firma o, si no la había, de quien la usa ahora.
    const inherits = Boolean(seed) && (!legacy || legacy.subject.idNumber === idNumber);
    const holder =
        open?.info.subject.idNumber === idNumber
            ? open.holder
            : inherits
              ? new Uint8Array(seed!)
              : crypto.getRandomValues(new Uint8Array(32));
    const identity = { certificate, signing, holder };
    await keep(identity, await sealIdentity(identity, password), false);
    if (inherits || legacy?.subject.idNumber === idNumber) await removeLegacy();
};

/** false, si la actual no es esa. */
export const changePassword = async (id: string, current: string, next: string): Promise<boolean> => {
    const identity = await withPassword(id, current);
    if (!identity) return false;
    await storeIdentity({ id, sealed: await sealIdentity(identity, next), exported: false });
    return true;
};

export const forgetIdentity = async (id: string): Promise<void> => {
    await removeIdentity(id);
    await lock();
};

// --- El archivo .ide ---

export const isExported = async (id: string): Promise<boolean> =>
    Boolean((await storedIdentities()).find((identity) => identity.id === id)?.exported);

/** Descarga el archivo y devuelve su nombre. null, si no es la contraseña. */
export const exportIdentity = async (id: string, password: string): Promise<string | null> => {
    // Está cifrado con ella, pero quien encuentre la cartera abierta no se lo puede llevar.
    if (!(await withPassword(id, password))) return null;
    const stored = (await storedIdentities()).find((identity) => identity.id === id)!;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([writeIdentityFile(stored.sealed)], { type: 'application/octet-stream' }));
    // En España: en UTC, de noche saldría el día anterior.
    const day = new Date().toLocaleDateString('sv', { timeZone: 'Europe/Madrid' });
    link.download = `cartera-comun-${day}.ide`;
    link.click();
    await storeIdentity({ ...stored, exported: true });
    return link.download;
};

/** Añade la identidad de un archivo. `wrong`, no es de ese DNI y contraseña; `useless`, su firma ya no vale. */
export const importIdentity = async (
    file: File,
    written: string,
    password: string,
): Promise<{ name: string } | 'wrong' | 'useless' | 'offline'> => {
    const sealed = file.size <= MAX_IDENTITY_FILE ? readIdentityFile(await file.text()) : null;
    const identity = sealed && (await openIdentity(sealed, password));
    if (!identity) return 'wrong';
    const info = readPersonCertificate(identity.certificate)!;
    if (info.subject.idNumber !== parseIdNumber(written)) return 'wrong';
    const active = await isActive(identity.certificate, info).catch(() => null);
    if (active === null) return 'offline';
    if (!active) return 'useless';
    await keep(identity, sealed!, true);
    // Si es de quien tenía la cartera anterior, ya no hace falta.
    if ((await readLegacy())?.subject.idNumber === info.subject.idNumber) await removeLegacy();
    return { name: info.subject.name };
};
