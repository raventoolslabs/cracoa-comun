import type { Announcement } from '../../domain/entities/announcement.js';

export type AnnouncementSummary = Omit<Announcement, 'pdf' | 'signature'>;

/** Lo que se completa después de crearlo; el documento no cambia. */
export type Completion = Partial<Pick<Announcement, 'signature' | 'registeredAt'>>;

export interface AnnouncementRepository {
    /** Los últimos, del más nuevo al más antiguo. */
    list(organization: string): Promise<AnnouncementSummary[]>;
    find(organization: string, documentId: string): Promise<Announcement | null>;
    /** Lo que ya está anunciado. */
    sources(organization: string): Promise<Set<string>>;
    nextNumber(organization: string, year: number): Promise<number>;
    /** A los que les falta el registro en la red. */
    unfinished(organization: string): Promise<Announcement[]>;
    create(announcement: Announcement): Promise<void>;
    /** Guarda solo lo que se le da. */
    complete(announcement: Announcement, done: Completion): Promise<void>;
}
