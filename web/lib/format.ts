const TIME_ZONE = 'Europe/Madrid';

export const day = (date: string | Date): string =>
    new Date(date).toLocaleDateString('es', { dateStyle: 'medium', timeZone: TIME_ZONE });

export const longDay = (date: string | Date): string =>
    new Date(date).toLocaleDateString('es', { dateStyle: 'long', timeZone: TIME_ZONE });

export const time = (date: Date): string => date.toLocaleTimeString('es', { timeStyle: 'short', timeZone: TIME_ZONE });

/** Las fechas de los contratos, en segundos. */
export const dayOf = (seconds: bigint): string => day(new Date(Number(seconds) * 1000));

/** Una huella en grupos de cuatro, para compararla a ojo. */
export const groups = (fingerprint: string): string => fingerprint.match(/.{4}/g)?.join(' ') ?? '';

/** Sin el «(simulado)» del nombre, para una frase. */
export const shortName = (name: string): string => name.replace(/ \(simulad[oa]\)$/, '');

export const withArticle = (name: string): string => (name.startsWith('Entidad ') ? `la ${name}` : name);
