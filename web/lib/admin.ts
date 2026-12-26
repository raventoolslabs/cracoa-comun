// fetch no añade el basePath.
const API = '/comun/api/registry';

export interface Key {
    fingerprint: string | null;
    validFrom: string;
    validUntil: string | null;
    closure: 'open' | 'replaced' | 'revoked' | 'removed';
}

export interface Organism {
    code: string;
    name: string;
    authority: string;
    addedAt: string;
    removedAt: string | null;
    /** Tipos documentales del ENI: 8, anuncios; 11, certificados. */
    issues: number[];
    /** Si pone la fecha a las firmas. */
    timestamps: boolean;
    documents: number;
    essential: boolean;
    keys: Key[];
}

export interface Authority {
    code: string;
    name: string;
    acceptedAt: string;
    removedAt: string | null;
    organisms: number;
    essential: boolean;
    canCertify: boolean;
    keys: Key[];
}

export interface Proposal {
    id: number;
    type: 'accept' | 'set-key' | 'revoke-key' | 'remove';
    code: string;
    name: string;
    fingerprint: string | null;
    proposedBy: string | null;
    proposedAt: string | null;
    mine: boolean;
}

export interface Registry {
    organisms: Organism[];
    authorities: Authority[];
    proposals: Proposal[];
}

export class ApiError extends Error {
    constructor(
        message: string,
        readonly status: number,
    ) {
        super(message);
    }
}

const FAILED = 'No se ha podido hacer. Prueba dentro de un rato.';

const request = async (path: string, init?: RequestInit): Promise<Response> => {
    const res = await fetch(`${API}${path}`, init).catch(() => null);
    if (!res) throw new ApiError('No hay conexión con el servidor.', 0);
    if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        // Los mensajes para la persona llegan con estos códigos; los demás son internos.
        const readable = [400, 409, 503].includes(res.status) && body?.error;
        throw new ApiError(readable || FAILED, res.status);
    }
    return res;
};

export const readRegistry = async (): Promise<Registry> => (await request('')).json() as Promise<Registry>;

export const send = async (path: string, body: object = {}): Promise<void> => {
    await request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    });
};

export const remove = async (path: string): Promise<void> => {
    await request(path, { method: 'DELETE' });
};
