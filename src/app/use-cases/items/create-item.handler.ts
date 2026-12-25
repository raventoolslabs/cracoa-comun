import { randomUUID } from 'crypto';
import { ItemRepository } from '../../ports/item.repository.js';
import { Caller, Item, itemErrors } from '../../../domain/entities/item.js';
import { ValidationError } from '../../../domain/errors.js';

export class CreateItemHandler {
    constructor(private items: ItemRepository) {}

    async execute(caller: Caller, input: { title?: unknown; notes?: unknown }): Promise<Item> {
        const errors = itemErrors(input);
        if (errors.length) throw new ValidationError(errors.join('; '));

        const item: Item = {
            id: randomUUID(),
            organization: caller.organization,
            title: (input.title as string).trim(),
            notes: (input.notes as string | undefined) ?? '',
            createdBy: caller.userId,
            createdAt: new Date(),
        };
        await this.items.create(item);

        return item;
    }
}
