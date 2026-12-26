'use client';

import { type ChangeEvent, type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { parseCsv } from '@comun/core/csv';
import { isPdf } from '@comun/core/pdf-signature';
import { Alert, Badge, Button, ButtonLink, Field, Heading, Outcome } from '@comun/ui/components';
import { day, shortName } from '../../../lib/format';
import { type Verification, verifyAnnouncement } from '../../../lib/verify-announcement';
import { CertificateCheck } from './certificate';
import { Checks } from './checks';
import { Paper } from './paper';
import { PdfCheck } from './pdf';
import { LinkCheck } from './presentation';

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
    const [asking, setAsking] = useState(false);
    const [file, setFile] = useState<File | null>(null);

    if (csv) return <Result key={csv} csv={csv} />;
    if (asking) return <LinkCheck onClose={() => setAsking(false)} />;
    if (file) return <PdfCheck file={file} onClose={() => setFile(null)} />;
    return <CodeForm initial={hash} onAsk={() => setAsking(true)} onFile={setFile} />;
}

function CodeForm({ initial, onAsk, onFile }: { initial: string; onAsk: () => void; onFile: (file: File) => void }) {
    const [error, setError] = useState(Boolean(initial));
    const [notPdf, setNotPdf] = useState(false);
    const input = useRef<HTMLInputElement>(null);

    const pick = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        if (isPdf(new Uint8Array(await file.slice(0, 1024).arrayBuffer()))) return onFile(file);
        setNotPdf(true);
    };

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const csv = parseCsv(String(new FormData(event.currentTarget).get('csv')));
        setError(!csv);
        if (csv) window.location.hash = csv;
    };

    return (
        <>
            <h1 className="text-[30px] leading-[1.12] font-semibold text-balance sm:text-[38px]">
                Comprueba un documento
            </h1>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Escribe su código de verificación. Sirve para los certificados y para los anuncios del boletín.
            </p>

            <form onSubmit={submit} className="mt-8 flex max-w-[620px] flex-col gap-4">
                <Field
                    code
                    label="Código de verificación"
                    name="csv"
                    defaultValue={initial}
                    placeholder="7K4Q-M2XH-9TRB-…"
                    maxLength={60}
                    aria-invalid={error}
                    hint="Está al pie del documento: 28 letras y números. Los guiones y las mayúsculas dan igual."
                />
                {error && <Alert>Ese código no está completo o tiene algún carácter que no se usa. Revísalo.</Alert>}
                <div>
                    <Button type="submit" variant="primary" className="w-full sm:w-auto">
                        Comprobar
                    </Button>
                </div>
            </form>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-12">
                <h2 className="mb-3.5 font-semibold tracking-tight">Otras formas de comprobar</h2>
                <div className="grid gap-3.5 sm:grid-cols-2">
                    <Way
                        title="Un PDF firmado"
                        text="Mira quién lo firmó, cuándo y si ha cambiado. El archivo no sale de este navegador."
                        action="Elegir PDF"
                        onClick={() => input.current?.click()}
                    />
                    <Way
                        title="Un certificado, sin ver el DNI"
                        text="La persona lo demuestra con su cartera. No sabrás quién es."
                        action="Crear enlace"
                        onClick={onAsk}
                    />
                </div>
                <input ref={input} type="file" accept="application/pdf" className="hidden" onChange={pick} />
                {notPdf && (
                    <div className="mt-3.5">
                        <Alert>Ese archivo no es un PDF, o está dañado.</Alert>
                    </div>
                )}
            </div>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-12">
                <h2 className="font-semibold tracking-tight">¿Has llegado con un QR?</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-mute">
                    Mira que la dirección de esta página sea la que está escrita en el documento. Una web falsa podría
                    decir siempre que es válido.
                </p>
            </div>
        </>
    );
}

const Way = (props: { title: string; text: string; action: string; onClick: () => void }) => (
    <section className="flex flex-col rounded-[14px] border border-line bg-surface p-[18px]">
        <h3 className="font-semibold tracking-tight">{props.title}</h3>
        <p className="mt-1.5 mb-4 flex-1 text-sm leading-relaxed text-ink-mute">{props.text}</p>
        <div>
            <Button onClick={props.onClick} className="h-11 w-full sm:w-auto">
                {props.action}
            </Button>
        </div>
    </section>
);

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
            .catch((): Verification => ({ status: 'unavailable' }))
            .then((found) => current && setResult(found));
        return () => {
            current = false;
        };
    }, [csv, attempt]);

    if (!result) {
        return (
            <p role="status" className="text-base text-ink-soft">
                Comprobando el código…
            </p>
        );
    }
    if (result.status === 'authentic') return <Authentic csv={csv} result={result} />;
    if (result.status === 'other') return <CertificateCheck csv={csv} onChangeCode={another} />;

    const retry = () => {
        setResult(null);
        setAttempt(attempt + 1);
    };
    return <Other result={result} retry={retry} />;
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
    content: 'El documento que da el boletín no es el que se registró con ese código. No te fíes de él.',
    signature: 'El documento no lleva una firma válida del organismo que lo publicó. No te fíes de él.',
    issuer: 'Ninguna entidad aceptada responde de la clave de quien lo firmó. No te fíes de él.',
};

function Other({
    result,
    retry,
}: {
    result: Exclude<Verification, { status: 'authentic' | 'other' }>;
    retry: () => void;
}) {
    const isCertificate = result.status === 'revoked' && result.certificate;
    const again = <Button onClick={retry}>Volver a comprobar</Button>;
    const view = {
        mismatch: {
            tone: 'danger' as const,
            icon: 'cross' as const,
            title: 'No coincide',
            text: result.status === 'mismatch' ? MISMATCH[result.failure] : '',
            action: <Button onClick={another}>Comprobar otro</Button>,
        },
        revoked: {
            tone: 'danger' as const,
            icon: 'ban' as const,
            title: 'Revocado o caducado',
            text: isCertificate
                ? 'Este certificado ya no es válido. Pide uno nuevo a la persona.'
                : 'Este documento ya no es válido.',
            action: <Button onClick={another}>Comprobar otro</Button>,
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
            text: 'El registro o el boletín no responden. Eso no significa que el documento no sea válido.',
            action: again,
        },
    }[result.status];

    return <Outcome {...view} />;
}
