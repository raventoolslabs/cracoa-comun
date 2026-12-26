import { ValidationError } from '../../../domain/errors.js';
import type { PresentationDeps } from './presentation.js';

/** Un enlace nuevo. El reto lo crea quien comprueba: aquí solo llega su huella. */
export class OpenLinkHandler {
    constructor(private readonly deps: Pick<PresentationDeps, 'links' | 'answers'>) {}

    execute(id: string): void {
        const { links, answers } = this.deps;
        // Volver a abrirlo permitiría contestar dos veces.
        if (links.has(id) || answers.has(id)) throw new ValidationError('The link is already open');
        links.issue(true, id);
    }
}
