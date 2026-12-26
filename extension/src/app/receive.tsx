import { ISSUER_URL, PUBLIC_URL } from '../config.js';
import { claim } from '../issuance.js';
import type { Pending } from '../messages.js';
import { walletSeed } from '../storage.js';
import { Request } from './request.js';

/** Pedir un certificado. Lo descarga la página: la cartera no lo guarda. */
export function Receive({ pending }: { pending: Extract<Pending, { type: 'receive' }> }) {
    const run = async () => {
        const { csv, expires_at, pdf } = await claim(ISSUER_URL, pending.code, await walletSeed());
        return { csv, expires_at, pdf };
    };

    return (
        <Request pending={pending} title="¿Pedir este certificado?" action="Confirmar" run={run}>
            <p className="mt-2 mb-4 text-sm leading-relaxed text-ink-soft">
                Lo emite el <strong className="font-semibold">Ayuntamiento de Madrid (simulado)</strong> desde{' '}
                {new URL(PUBLIC_URL).host}.
            </p>
            <div className="rounded-[14px] border border-line bg-surface px-4 py-3.5">
                <h2 className="text-base font-semibold">Certificado de empadronamiento</h2>
                <p className="mt-1 text-[13.5px] leading-normal text-ink-mute">
                    Incluye tu nombre, DNI o NIE, municipio, domicilio, desde cuándo estás en el padrón y cuántas
                    personas viven contigo.
                </p>
            </div>
            <p className="mt-4 text-[13.5px] leading-relaxed text-ink-soft">
                Se descargará en PDF, con un código. Quien tenga ese código y tu DNI o NIE podrá comprobar que estás en
                el padrón de Madrid y si llevas más de 3 años.
            </p>
            <p className="mt-3 text-[13.5px] leading-relaxed text-ink-mute">La cartera no guarda el certificado.</p>
        </Request>
    );
}
