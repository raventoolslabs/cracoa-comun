// El modelo de Cracoa en nombre de quien pregunta (cracoa.complete de @raventoolslabs/cracoa-app-kit).
export interface TextCompletion {
    complete(input: { system: string; prompt: string }): Promise<string>;
}
