import type { Resident } from '../../domain/entities/certificate.js';

/** El padrón. */
export interface Residents {
    list(): Promise<Resident[]>;
    find(idNumber: string): Promise<Resident | null>;
}
