import { useEffect, useState } from 'react';
import { Badge, Button, Heading, Outcome, type OutcomeProps } from '@comun/ui/components';
import { longDay, shortName, time, withArticle } from '../../../lib/format';
import { type PdfVerification, verifyPdf } from '../../../lib/verify-pdf';
import { Check, Facts } from './checks';

/** Un PDF firmado. El fichero se lee aquí y no se envía a ningún sitio. */
export function PdfCheck({ file, onClose }: { file: File; onClose: () => void }) {
    const [result, setResult] = useState<PdfVerification | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let current = true;
        // Lo que no se pueda leer no es una respuesta sobre la firma.
        file.arrayBuffer()
            .then((buffer) => verifyPdf(new Uint8Array(buffer)))
            .catch((): PdfVerification => ({ status: 'unavailable' }))
            .then((found) => current && setResult(found));
        return () => {
            current = false;
        };
    }, [file, attempt]);

    if (!result) {
        return (
            <p role="status" className="text-base text-ink-soft">
                Comprobando la firma…
            </p>
        );
    }
    if (result.status === 'valid') return <Valid result={result} name={file.name} onAnother={onClose} />;

    const retry = () => {
        setResult(null);
        setAttempt(attempt + 1);
    };
    const waiting = result.status === 'preparing' || result.status === 'unavailable';
    const action =
        result.status === 'unsigned' ? (
            <Button variant="primary" onClick={onClose}>
                Escribir el código
            </Button>
        ) : waiting ? (
            <Button onClick={retry}>Volver a comprobar</Button>
        ) : (
            <Button onClick={onClose}>Comprobar otro</Button>
        );
    return <Outcome {...OUTCOMES[result.status]} action={action} />;
}

function Valid({
    result,
    name,
    onAnother,
}: {
    result: Extract<PdfVerification, { status: 'valid' }>;
    name: string;
    onAnother: () => void;
}) {
    const { person, time: signedAt, revokedAt, authority, tsa } = result;
    const data = [
        ['Firmado por', person.name],
        [/^\d/.test(person.idNumber) ? 'DNI' : 'NIE', person.idNumber],
        ['Fecha', `${longDay(signedAt)}, ${time(signedAt)}`],
        ['Documento', name],
    ];

    return (
        <>
            <div className="flex items-start gap-4 sm:items-center">
                <Badge tone="brand" icon="check" />
                <Heading className="text-[28px] leading-[1.12] sm:text-4xl">Firma válida</Heading>
            </div>
            <Facts data={data} />
            {revokedAt && (
                <section className="mt-4 rounded-[14px] border border-line bg-surface px-[18px] py-4">
                    <h2 className="font-semibold">Después anuló su firma</h2>
                    <p className="mt-1 text-sm leading-normal text-ink-mute">
                        El {longDay(revokedAt)}. Lo que firmó antes, como este documento, sigue valiendo.
                    </p>
                </section>
            )}
            <section className="mt-8">
                <h2 className="font-semibold tracking-tight">Qué se ha comprobado</h2>
                <ul className="mt-3.5 grid gap-x-7 gap-y-3.5 sm:grid-cols-2">
                    <Check title="El documento no ha cambiado" text="Es exactamente el que se firmó." />
                    <Check
                        title="La firma es de esa persona"
                        text={`Se identificó con Cl@ve y lo certificó ${withArticle(shortName(authority))}.`}
                    />
                    <Check
                        title="La fecha es de fiar"
                        text={`La puso el servicio de ${shortName(tsa)}, que está en el registro.`}
                    />
                    <Check title="Su firma estaba activa ese día" text="No la había anulado ni había caducado." />
                </ul>
            </section>
            <div className="mt-7 border-t border-line-soft pt-5">
                <h2 className="font-semibold tracking-tight">Ten en cuenta</h2>
                <p className="mt-1 max-w-[620px] text-sm leading-relaxed text-ink-mute">
                    Se comprueba quién lo firmó y que no ha cambiado, no que sea verdad lo que dice.
                </p>
            </div>
            <Button onClick={onAnother} className="mt-6 h-11 w-full sm:w-auto">
                Comprobar otro
            </Button>
        </>
    );
}

const OUTCOMES: Record<Exclude<PdfVerification['status'], 'valid'>, Omit<OutcomeProps, 'action'>> = {
    changed: {
        tone: 'danger',
        icon: 'cross',
        title: 'El documento ha cambiado',
        text: 'No es el que se firmó. No te fíes de él y pide el original.',
    },
    inactive: {
        tone: 'danger',
        icon: 'ban',
        title: 'Firma no válida',
        text: 'Cuando se firmó, esa firma ya estaba anulada o caducada.',
    },
    untrusted: {
        tone: 'danger',
        icon: 'cross',
        title: 'Firma no válida',
        text: 'Ninguna entidad aceptada responde de quien lo firmó o de la fecha. No te fíes de ella.',
    },
    preparing: {
        tone: 'neutral',
        icon: 'clock',
        title: 'En preparación',
        text: 'La firma de esa persona todavía no está en el registro. Suele tardar menos de un minuto.',
    },
    unsigned: {
        tone: 'neutral',
        icon: 'cross',
        title: 'Este PDF no está firmado',
        text: 'Si es un certificado o un anuncio, compruébalo con el código que lleva al pie.',
    },
    foreign: {
        tone: 'neutral',
        icon: 'cross',
        title: 'Aquí no se puede comprobar',
        text: 'Lleva una firma que no se hizo con esta cartera. Compruébala donde te indique quien te lo envió.',
    },
    unavailable: {
        tone: 'warning',
        icon: 'offline',
        title: 'No se puede comprobar ahora',
        text: 'El registro no responde. Eso no significa que la firma no sea válida.',
    },
};
