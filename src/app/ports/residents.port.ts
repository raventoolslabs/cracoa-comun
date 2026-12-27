import type { Person, Resident } from '../../domain/entities/certificate.js';

/** El padrón. */
export interface Residents {
    find(person: Person): Promise<Resident>;
}
