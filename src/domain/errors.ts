// Lo que manda quien llama no vale: la API responde 400 y el MCP, un error que lee el agente.
export class ValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'ValidationError';
    }
}
