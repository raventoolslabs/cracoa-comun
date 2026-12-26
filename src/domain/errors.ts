// Lo que manda quien llama no vale: la API responde 400 y el MCP, un error que lee el agente.
export class ValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'ValidationError';
    }
}

export type IssuanceErrorCode =
    | 'invalid_request'
    | 'invalid_grant'
    | 'unsupported_grant_type'
    | 'invalid_token'
    | 'invalid_credential_request'
    | 'unknown_credential_configuration'
    | 'invalid_proof'
    | 'invalid_nonce'
    | 'temporarily_unavailable';

// Emitir un certificado, con los códigos de OpenID4VCI y OAuth: los lee la cartera. El detalle no lleva datos de nadie.
export class IssuanceError extends Error {
    constructor(
        readonly code: IssuanceErrorCode,
        message: string = code,
    ) {
        super(message);
        this.name = 'IssuanceError';
    }
}

// No se sabe quién pide: `failed`, si la identificación no es buena; `unknown`, si no está en el padrón. Sin datos de nadie.
export class IdentificationError extends Error {
    constructor(
        readonly reason: 'failed' | 'unknown',
        message: string,
    ) {
        super(message);
        this.name = 'IdentificationError';
    }
}

// Un enlace para demostrar un certificado que ha caducado, ya tiene respuesta o no existe.
export class LinkExpiredError extends Error {
    constructor() {
        super('The link is not valid anymore');
        this.name = 'LinkExpiredError';
    }
}

// La red no responde. Lo que no depende de ella sigue funcionando.
export class ChainUnavailableError extends Error {
    constructor(cause: unknown) {
        super('The chain is unavailable', { cause });
        this.name = 'ChainUnavailableError';
    }
}

// No se puede generar la prueba: falta el programa, ha fallado o hay demasiadas en espera.
export class ProverUnavailableError extends Error {
    constructor() {
        super('The prover is unavailable');
        this.name = 'ProverUnavailableError';
    }
}

// No se puede poner la fecha a una firma: falta quien lo haga o no tiene una clave que valga.
export class TimestampUnavailableError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'TimestampUnavailableError';
    }
}

const REJECTIONS: Record<string, string> = {
    AlreadyRegistered: 'Ese código o esa cuenta ya están en el registro.',
    AlreadyRevoked: 'Ese certificado ya está revocado.',
    Inactive: 'Ya está de baja en el registro.',
    InvalidDate: 'La fecha tiene que estar dentro de la vigencia de la clave.',
    NotPending: 'Esa propuesta ya está resuelta.',
    SameSigner: 'Tiene que firmar otra persona.',
    Unknown: 'No está en el registro.',
};

// Un contrato no acepta la operación: lo que se pide no encaja con el estado del registro.
export class RegistryRejection extends Error {
    constructor(readonly reason: string) {
        super(REJECTIONS[reason] ?? 'El registro no acepta esta operación.');
        this.name = 'RegistryRejection';
    }
}
