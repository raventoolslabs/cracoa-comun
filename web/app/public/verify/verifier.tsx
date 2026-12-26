'use client';

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { parseCsv } from '@comun/core/csv';
import { Alert, Badge, Button, ButtonLink } from '@comun/ui/components';
import { day, shortName } from '../../../lib/format';
import { type Verification, verifyAnnouncement } from '../../../lib/verify-announcement';
import { Checks } from './checks';
import { Paper } from './paper';

const onHashChange = (listener: () => void) => {
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
};

/** El código va detrás de #: el QR trae hasta aquí sin que llegue a ningún servidor. */
export function Verifier() {
    const hash = useSyncExternalStore(
        onHashChange,
        () => window.location.hash.slice(1),
        () => '',
    );
    const csv = parseCsv(hash);

    return csv ? <Result key={csv} csv={csv} /> : <CodeForm initial={hash} />;
}

function CodeForm({ initial }: { initial: string }) {
    const [error, setError] = useState(Boolean(initial));

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const csv = parseCsv(String(new FormData(event.currentTarget).get('csv')));
        setError(!csv);
        if (csv) window.location.hash = csv;
    };

    return (
        <>
            <h1 className="text-[30px] leading-[1.12] font-semibold text-balance sm:text-[38px]">
                Comprueba un anuncio
            </h1>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Escribe su código de verificación. Verás el documento completo y si es auténtico.
            </p>

            <form onSubmit={submit} className="mt-8 flex max-w-[620px] flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                    <label htmlFor="csv" className="text-sm font-medium">
                        Código de verificación
                    </label>
                    <input
                        id="csv"
                        name="csv"
                        defaultValue={initial}
                        placeholder="7K4Q-M2XH-9TRB-…"
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        maxLength={60}
                        aria-describedby="csv-hint"
                        aria-invalid={error}
                        className="h-12 w-full rounded-[10px] border border-line bg-canvas px-3 font-mono text-base text-ink placeholder:text-ink-mute focus:border-brand focus:outline-none"
                    />
                    <span id="csv-hint" className="text-[13px] leading-normal text-ink-mute">
                        Está al pie del documento: 28 letras y números. Los guiones y las mayúsculas dan igual.
                    </span>
                </div>
                {error && <Alert>Ese código no está completo o tiene algún carácter que no se usa. Revísalo.</Alert>}
                <div>
                    <Button type="submit" variant="primary" className="w-full sm:w-auto">
                        Comprobar
                    </Button>
                </div>
            </form>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-12">
                <h2 className="font-semibold tracking-tight">¿Has llegado con un QR?</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-mute">
                    Mira que la dirección de esta página sea la que está escrita en el documento. Una web falsa podría
                    decir siempre «auténtico».
                </p>
            </div>
        </>
    );
}

const another = () => {
    window.location.hash = '';
};

function Result({ csv }: { csv: string }) {
    const [result, setResult] = useState<Verification | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let current = true;
        // Lo que no se pueda leer no es una respuesta sobre el anuncio.
        verifyAnnouncement(csv)
            .catch((): Verification => ({ status: 'unavailable', anchoredAt: null }))
            .then((found) => current && setResult(found));
        return () => {
            current = false;
        };
    }, [csv, attempt]);

    if (!result) {
        return (
            <p role="status" className="text-base text-ink-soft">
                Comprobando el anuncio…
            </p>
        );
    }
    if (result.status === 'authentic') return <Authentic csv={csv} result={result} />;

    const retry = () => {
        setResult(null);
        setAttempt(attempt + 1);
    };
    return <Other result={result} retry={retry} />;
}

/** El resultado sustituye a lo que había: el foco va a él para que un lector de pantalla lo anuncie. */
function Heading({ children, className }: { children: string; className: string }) {
    const ref = useRef<HTMLHeadingElement>(null);
    useEffect(() => ref.current?.focus(), []);

    return (
        <h1 ref={ref} tabIndex={-1} className={`font-semibold text-balance outline-none ${className}`}>
            {children}
        </h1>
    );
}

function Authentic({ csv, result }: { csv: string; result: Extract<Verification, { status: 'authentic' }> }) {
    return (
        <div data-wide>
            <div className="flex items-start gap-4 sm:items-center">
                <Badge tone="brand" icon="check" />
                <div className="min-w-0">
                    <Heading className="text-[28px] leading-[1.12] sm:text-4xl">Anuncio auténtico</Heading>
                    <p className="mt-1.5 text-base leading-normal text-ink-soft">
                        Publicado por el {result.organism} el {day(result.registeredAt)}. Sigue vigente.
                    </p>
                </div>
            </div>

            <div className="mt-7 grid items-start gap-8 sm:mt-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-12">
                <div className="lg:order-2">
                    <Checks result={result} organism={shortName(result.organism)} />
                </div>
                <div className="min-w-0">
                    {result.printed && <Paper announcement={result.printed} csv={csv} />}
                    <div className="mt-4 flex flex-wrap gap-2.5">
                        <ButtonLink href={result.pdfUrl} download>
                            Descargar PDF
                        </ButtonLink>
                        <Button onClick={another}>Comprobar otro</Button>
                    </div>
                </div>
            </div>
        </div>
    );
}

const MISMATCH = {
    unknown: 'Ningún anuncio tiene ese código. Revísalo: es fácil confundir una letra.',
    content: 'El documento que da el boletín no es el que se registró con ese código. No te fíes de él.',
    signature: 'El documento no lleva una firma válida del organismo que lo publicó. No te fíes de él.',
    issuer: 'Ninguna entidad aceptada responde de la clave de quien lo firmó. No te fíes de él.',
};

function Other({ result, retry }: { result: Exclude<Verification, { status: 'authentic' }>; retry: () => void }) {
    const again = <Button onClick={retry}>Volver a comprobar</Button>;
    const view = {
        mismatch: {
            tone: result.status === 'mismatch' && result.failure ? ('danger' as const) : ('neutral' as const),
            icon: 'cross' as const,
            title: 'No coincide',
            text: MISMATCH[(result.status === 'mismatch' && result.failure) || 'unknown'],
            action: <Button onClick={another}>Volver a escribirlo</Button>,
        },
        revoked: {
            tone: 'danger' as const,
            icon: 'ban' as const,
            title: 'Revocado o caducado',
            text: 'Este anuncio ya no es válido.',
            action: <ButtonLink href="/comun/public/bulletin">Ver el boletín</ButtonLink>,
        },
        preparing: {
            tone: 'neutral' as const,
            icon: 'clock' as const,
            title: 'En preparación',
            text: 'El anuncio existe, pero su registro en la red aún no está listo. Suele tardar menos de un minuto.',
            action: again,
        },
        unavailable: {
            tone: 'warning' as const,
            icon: 'offline' as const,
            title: 'No se puede comprobar ahora',
            text: 'El registro o el boletín no responden. Eso no significa que el anuncio no sea válido.',
            action: again,
        },
    }[result.status];

    return (
        <div className="flex gap-4">
            <Badge tone={view.tone} icon={view.icon} />
            <div className="min-w-0">
                <Heading className="text-[26px] leading-[1.15] sm:text-3xl">{view.title}</Heading>
                <p className="mt-2 max-w-[520px] text-[15px] leading-relaxed text-ink-soft">{view.text}</p>
                {result.status === 'unavailable' && result.anchoredAt && (
                    <p className="mt-2 max-w-[520px] text-[15px] leading-relaxed text-ink-soft">
                        Lo que sí se sabe es su fecha: un sello externo prueba que ya existía el{' '}
                        {day(result.anchoredAt)}.
                    </p>
                )}
                <div className="mt-4">{view.action}</div>
            </div>
        </div>
    );
}
