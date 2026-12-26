import type { Resident } from '../../domain/entities/certificate.js';

/** El padrón. */
export interface Residents {
    find(idNumber: string): Promise<Resident | null>;
}
