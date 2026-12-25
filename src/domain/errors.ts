// Lo que manda quien llama no vale: la API responde 400 y el MCP, un error que lee el agente.
export class ValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'ValidationError';
    }
}

// La red no responde. Lo que no depende de ella sigue funcionando.
export class ChainUnavailableError extends Error {
    constructor(cause: unknown) {
        super('The chain is unavailable', { cause });
        this.name = 'ChainUnavailableError';
    }
}
