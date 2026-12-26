import { Icon } from '@comun/ui/components';
import { shortName, withArticle } from '../../../lib/format';
import type { Verification } from '../../../lib/verify-announcement';

export function Checks({
    result,
    organism,
}: {
    result: Extract<Verification, { status: 'authentic' }>;
    organism: string;
}) {
    const checks = [
        ['El documento no ha cambiado', 'Es idéntico al que se publicó.'],
        [`Lo firmó el ${organism}`, 'Con una clave en vigor ese día.'],
        ['El boletín está certificado', `Por ${withArticle(shortName(result.authority))}, que el registrador aceptó.`],
        ['Sigue vigente', 'Nadie lo ha revocado. Consultado ahora mismo.'],
    ];

    return (
        <section>
            <h2 className="font-semibold tracking-tight">Qué se ha comprobado</h2>
            <ul className="mt-3.5 flex flex-col gap-3.5">
                {checks.map(([title, text]) => (
                    <Check key={title} title={title} text={text} />
                ))}
            </ul>
            <p className="mt-[18px] text-sm leading-relaxed text-ink-mute">
                La comprobación la hace tu navegador con los datos públicos del registro.
            </p>
            <details className="mt-[18px] border-t border-line-soft pt-1 text-[13px] leading-relaxed text-ink-mute">
                <summary className="cursor-pointer text-sm leading-[44px] font-medium text-ink">
                    Detalles técnicos
                </summary>
                <dl>
                    <dt>Identificador</dt>
                    <dd className="mb-2 font-mono break-all text-ink-soft">{result.identifier}</dd>
                    <dt>Firma</dt>
                    <dd className="text-ink-soft">ML-DSA-65</dd>
                </dl>
            </details>
        </section>
    );
}

/** Lo que se ha confirmado, en una tabla. */
export const Facts = ({ data }: { data: string[][] }) => (
    <dl className="mt-5 grid gap-px overflow-hidden rounded-[14px] border border-line bg-line-soft sm:mt-7 sm:grid-cols-2">
        {data.map(([label, value]) => (
            <div key={label} className="min-w-0 bg-canvas px-[18px] py-3.5">
                <dt className="text-[13px] text-ink-mute">{label}</dt>
                <dd className="mt-0.5 font-semibold break-words">{value}</dd>
            </div>
        ))}
    </dl>
);

export const Check = ({ title, text }: { title: string; text: string }) => (
    <li className="flex gap-2.5">
        <span className="mt-0.5 text-brand">
            <Icon name="check" />
        </span>
        <div className="text-sm leading-normal">
            <strong className="font-semibold">{title}</strong>
            <br />
            <span className="text-ink-mute">{text}</span>
        </div>
    </li>
);
