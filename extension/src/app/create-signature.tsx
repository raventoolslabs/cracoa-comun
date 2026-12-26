import { generateKeyPair } from '@comun/core/pqc';
import { MIN_PASSWORD, sealSeed } from '@comun/core/signing';
import { Field } from '@comun/ui/components';
import { ISSUER_URL } from '../config.js';
import { claimSignature } from '../issuance.js';
import type { Pending } from '../messages.js';
import { saveSignature } from '../storage.js';
import { Request } from './request.js';

const check = (form: FormData): string | null => {
    const password = String(form.get('password'));
    if (password.length < MIN_PASSWORD) return `La contraseña tiene que tener ${MIN_PASSWORD} caracteres o más.`;
    return password === form.get('repeated') ? null : 'Las dos contraseñas no son iguales. Escríbelas otra vez.';
};

/** Crear la firma: la clave se cifra con la contraseña antes de pedir su certificado, y solo se guarda así. */
export function CreateSignature({ pending }: { pending: Extract<Pending, { type: 'createSignature' }> }) {
    const run = async (form: FormData) => {
        const keys = generateKeyPair();
        const seed = await sealSeed(keys.seed, String(form.get('password')));
        await saveSignature({ certificate: [...(await claimSignature(ISSUER_URL, pending.code, keys))], seed });
        return 'created' as const;
    };

    return (
        <Request
            pending={pending}
            header="Tu firma"
            title="Elige una contraseña para firmar"
            action="Crear mi firma"
            reject="Cancelar"
            check={check}
            run={run}
        >
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                La cartera te la pedirá cada vez que firmes un documento.
            </p>
            <div className="mt-[18px] flex flex-col gap-4">
                <Field
                    label="Contraseña"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    hint={`${MIN_PASSWORD} caracteres o más.`}
                />
                <Field label="Repítela" name="repeated" type="password" autoComplete="new-password" />
            </div>
            <p className="mt-[18px] rounded-xl border border-warning/25 bg-warning/10 px-4 py-3 text-sm leading-relaxed text-warning">
                <strong className="font-semibold">Nadie puede recuperarla.</strong> Si la olvidas, anula esta firma con
                Cl@ve y crea otra.
            </p>
        </Request>
    );
}
