import { ItemRepository } from '../../ports/item.repository.js';
import { Caller, Item } from '../../../domain/entities/item.js';

export class ListItemsHandler {
    constructor(private items: ItemRepository) {}

    execute(caller: Caller): Promise<Item[]> {
        return this.items.list(caller.organization);
    }
}
