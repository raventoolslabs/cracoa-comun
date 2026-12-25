import { Item } from '../../domain/entities/item.js';

export interface ItemRepository {
    list(organization: string): Promise<Item[]>;
    create(item: Item): Promise<void>;
}
