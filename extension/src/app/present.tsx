import { ISSUER_URL, PUBLIC_URL } from '../config.js';
import type { Pending } from '../messages.js';
import { prove } from '../presentation.js';
import { walletSeed } from '../storage.js';
import { Request } from './request.js';

/** Demostrar que el certificado es de esta cartera, a quien creó el enlace. */
export function Present({ pending }: { pending: Extract<Pending, { type: 'present' }> }) {
    const run = async () => ({ proof: prove(ISSUER_URL, pending.request, await walletSeed()) });

    return (
        <Request pending={pending} title="¿Demostrar que estás en el padrón de Madrid?" action="Demostrar" run={run}>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                Te lo piden desde un enlace de {new URL(PUBLIC_URL).host}.
            </p>
            <div className="mt-4 rounded-[14px] border border-line bg-surface px-4 py-3.5 text-sm leading-normal text-ink-soft">
                <h2 className="text-[15px] font-semibold text-ink">Verán</h2>
                <p className="mt-0.5">Que estás en el padrón de Madrid y hasta cuándo vale tu certificado.</p>
                <h2 className="mt-3.5 text-[15px] font-semibold text-ink">No verán</h2>
                <p className="mt-0.5">Tu nombre, tu DNI o NIE, tu domicilio ni el código del certificado.</p>
            </div>
            <p className="mt-4 rounded-xl border border-warning/25 bg-warning/10 px-4 py-3 text-sm leading-relaxed text-warning">
                Sigue solo si esperabas esta petición. La cartera no puede saber quién la hace.
            </p>
        </Request>
    );
}
