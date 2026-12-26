import { LinkExpiredError } from '../../../domain/errors.js';
import type { Answer, PresentationDeps } from './presentation.js';

/** La respuesta a un enlace, o null si aún no ha llegado. */
export class ReadAnswerHandler {
    constructor(private readonly deps: Pick<PresentationDeps, 'links' | 'answers'>) {}

    execute(id: string): Answer | null {
        const answer = this.deps.answers.peek(id);
        if (!answer && !this.deps.links.has(id)) throw new LinkExpiredError();
        return answer;
    }
}
