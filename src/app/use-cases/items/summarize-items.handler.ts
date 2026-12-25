import { ItemRepository } from '../../ports/item.repository.js';
import { TextCompletion } from '../../ports/text-completion.port.js';
import { Caller } from '../../../domain/entities/item.js';

const SYSTEM = 'Resume en español, en dos o tres frases, la lista de items que te pasan. Solo el resumen.';

// Con el modelo que tienen configurado en Cracoa la organización y quien pregunta.
export class SummarizeItemsHandler {
    constructor(private items: ItemRepository) {}

    async execute(caller: Caller, ai: TextCompletion): Promise<string> {
        const items = await this.items.list(caller.organization);
        if (items.length === 0) return 'Todavía no hay items.';

        const prompt = items.map((item) => `- ${item.title}${item.notes ? `: ${item.notes}` : ''}`).join('\n');
        return ai.complete({ system: SYSTEM, prompt });
    }
}
