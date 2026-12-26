import { Icon } from '@comun/ui/components';
import { day, shortName, withArticle } from '../../../lib/format';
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
                {result.anchoredAt ? (
                    <Check
                        title="La fecha está confirmada"
                        text={`Un sello externo prueba que ya existía el ${day(result.anchoredAt)}.`}
                    />
                ) : (
                    <Check
                        pending
                        title="La fecha está pendiente de confirmar"
                        text="El sello externo tarda unas horas. Lo demás ya es válido."
                    />
                )}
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

const Check = ({ title, text, pending = false }: { title: string; text: string; pending?: boolean }) => (
    <li className="flex gap-2.5">
        <span className={`mt-0.5 ${pending ? 'text-ink-mute' : 'text-brand'}`}>
            <Icon name={pending ? 'clock' : 'check'} />
        </span>
        <div className="text-sm leading-normal">
            <strong className="font-semibold">{title}</strong>
            <br />
            <span className="text-ink-mute">{text}</span>
        </div>
    </li>
);
