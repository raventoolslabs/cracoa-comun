import { startOfDay } from '../../../domain/entities/registry.js';
import { ValidationError } from '../../../domain/errors.js';
import type { Chain } from '../../ports/chain.port.js';
import { findOrganism } from './certification.js';

/** La clave deja de ser de fiar desde un día, que puede ser anterior a hoy. */
export class RevokeOrganismKeyHandler {
    constructor(private readonly chain: Chain) {}

    async execute(code: string, key: number, day: string): Promise<void> {
        const { organism, authority } = findOrganism(await this.chain.registry(), code);
        const start = startOfDay(day);
        const entry = organism.keys[key];
        if (start === null || start * 1000n > Date.now())
            throw new ValidationError('Elige una fecha que no sea futura.');
        if (!entry) throw new ValidationError('Esa clave no está en el registro.');
        // El día en que empezó a valer, cuenta desde ese momento.
        const isFirstDay = entry.validFrom - start < 86_400n;
        const since = start < entry.validFrom && isFirstDay ? entry.validFrom : start;
        await this.chain.revokeOrganismKey(authority.account, code, key, since);
    }
}
