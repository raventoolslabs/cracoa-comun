import { Alert, Button, ButtonLink, Field, Heading, Outcome } from '@comun/ui/components';
import { type DragEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import { PUBLIC_URL, SIGNATURE_URL } from '../config.js';
import { inspectPdf, type PdfProblem } from '../pdf.js';
import { type Signature, signWithPassword } from '../signature.js';
import { Tab } from './pieces.js';
import { useSignature } from './use-signature.js';

interface Chosen {
    bytes: Uint8Array;
    name: string;
    pages: number;
}

/** El nombre de la copia firmada; `failed`, si no se ha podido poner la fecha. */
type Result = { name: string } | 'failed' | 'revoked';

/** Firmar un PDF: el documento y la contraseña no salen de aquí. */
export function Sign() {
    const signature = useSignature();
    const [chosen, setChosen] = useState<Chosen | null>(null);
    const [result, setResult] = useState<Result | null>(null);

    if (signature === undefined) return null;
    if (result === 'failed') {
        return (
            <Tab>
                <Outcome
                    tone="warning"
                    icon="offline"
                    title="No se ha firmado"
                    text="No se ha podido poner la fecha, y sin ella la firma no serviría. Prueba dentro de un rato."
                    action={<Button onClick={() => setResult(null)}>Volver a intentarlo</Button>}
                />
            </Tab>
        );
    }
    if (signature && result && result !== 'revoked') {
        const another = () => {
            setResult(null);
            setChosen(null);
        };
        return (
            <Tab>
                <Outcome
                    tone="brand"
                    icon="check"
                    title="Documento firmado"
                    text={`Se ha descargado ${result.name}. Cualquiera puede comprobarlo en ${new URL(PUBLIC_URL).host}.`}
                    action={<Button onClick={another}>Firmar otro</Button>}
                />
            </Tab>
        );
    }
    if (!signature || result === 'revoked') {
        return (
            <Tab>
                <Outcome
                    tone="warning"
                    icon="ban"
                    title="No tienes una firma activa"
                    text="No la has creado todavía, la has anulado o ha caducado. Crea una para firmar documentos."
                    action={
                        <ButtonLink variant="primary" href={SIGNATURE_URL}>
                            Crear mi firma
                        </ButtonLink>
                    }
                />
            </Tab>
        );
    }
    return (
        <Tab>
            {chosen ? (
                <Confirm chosen={chosen} signature={signature} onChange={() => setChosen(null)} onDone={setResult} />
            ) : (
                <Pick onPick={setChosen} />
            )}
        </Tab>
    );
}

const PROBLEMS: Record<PdfProblem, string> = {
    signed: 'Ese documento ya lleva una firma. Aquí solo se puede firmar una vez.',
    encrypted: 'Ese PDF está protegido con contraseña. Quítasela y vuelve a elegirlo.',
    broken: 'Ese archivo no es un PDF, o está dañado.',
    large: 'Ese archivo pasa de 20 MB.',
};

const Title = () => <Heading className="text-[30px] leading-[1.12] sm:text-[38px]">Firma un PDF</Heading>;

function Pick({ onPick }: { onPick: (chosen: Chosen) => void }) {
    const input = useRef<HTMLInputElement>(null);
    const [problem, setProblem] = useState<PdfProblem | null>(null);

    const pick = async (file: File | undefined) => {
        if (!file) return;
        setProblem(null);
        const bytes = new Uint8Array(await file.arrayBuffer());
        const found = await inspectPdf(bytes);
        if (typeof found === 'string') return setProblem(found);
        onPick({ bytes, name: file.name, ...found });
    };
    const drop = (event: DragEvent) => {
        event.preventDefault();
        void pick(event.dataTransfer.files[0]);
    };

    return (
        <>
            <Title />
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Se firma aquí, en tu cartera. El documento no sale de tu navegador.
            </p>
            <div
                onDragOver={(event) => event.preventDefault()}
                onDrop={drop}
                className="mt-7 flex min-h-[190px] max-w-[620px] flex-col items-center justify-center gap-3.5 rounded-[14px] border-[1.5px] border-dashed border-ink-mute bg-surface p-6 text-center"
            >
                <p className="text-[15px] leading-normal text-ink-soft">
                    <span className="hidden sm:inline">Arrastra aquí el archivo o elígelo.</span>
                    <span className="sm:hidden">Elige el archivo que quieres firmar.</span>
                </p>
                <Button variant="primary" className="h-11 px-5" onClick={() => input.current?.click()}>
                    Elegir PDF
                </Button>
                <input
                    ref={input}
                    type="file"
                    accept="application/pdf"
                    className="hidden"
                    onChange={(event) => {
                        void pick(event.target.files?.[0]);
                        // Para poder elegir otra vez el mismo.
                        event.target.value = '';
                    }}
                />
                <p className="text-[13px] text-ink-mute">Hasta 20 MB, sin contraseña y sin otras firmas.</p>
            </div>
            {problem && (
                <div className="mt-4 max-w-[620px]">
                    <Alert>{PROBLEMS[problem]}</Alert>
                </div>
            )}
        </>
    );
}

const sizeOf = (bytes: number): string =>
    bytes < 1024 * 1024
        ? `${Math.max(1, Math.round(bytes / 1024))} KB`
        : `${(bytes / 1024 / 1024).toLocaleString('es', { maximumFractionDigits: 1 })} MB`;

const urlOf = (bytes: Uint8Array) =>
    URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));

function Confirm({
    chosen,
    signature,
    onChange,
    onDone,
}: {
    chosen: Chosen;
    signature: Signature;
    onChange: () => void;
    onDone: (result: Result) => void;
}) {
    const { bytes, name, pages } = chosen;
    const [busy, setBusy] = useState(false);
    const [wrong, setWrong] = useState(false);
    const [url, setUrl] = useState<string>();
    useEffect(() => {
        const created = urlOf(bytes);
        setUrl(created);
        return () => URL.revokeObjectURL(created);
    }, [bytes]);

    const sign = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const password = String(new FormData(event.currentTarget).get('password'));
        setBusy(true);
        setWrong(false);
        try {
            const signed = await signWithPassword(chosen, signature, password);
            if (signed === 'wrong') {
                setWrong(true);
                return setBusy(false);
            }
            if (signed === 'revoked') return onDone('revoked');
            const link = document.createElement('a');
            link.href = urlOf(signed);
            link.download = `${name.replace(/\.pdf$/i, '')}-firmado.pdf`;
            link.click();
            onDone({ name: link.download });
        } catch (error) {
            console.error(error);
            onDone('failed');
        }
    };

    return (
        <>
            <Title />
            <section className="mt-7 flex max-w-[620px] flex-wrap items-center gap-3 rounded-[14px] border border-line bg-surface p-[18px] sm:p-[22px]">
                <div className="min-w-0 flex-[1_1_200px]">
                    <p className="font-semibold break-words">{name}</p>
                    <p className="mt-0.5 text-sm text-ink-mute">
                        {pages} {pages === 1 ? 'página' : 'páginas'} · {sizeOf(bytes.length)}
                    </p>
                </div>
                <div className="flex gap-2.5 *:h-11">
                    <ButtonLink href={url} target="_blank">
                        Ver
                    </ButtonLink>
                    <Button onClick={onChange} disabled={busy}>
                        Cambiar
                    </Button>
                </div>
            </section>

            <form onSubmit={sign} className="mt-5 flex max-w-[620px] flex-col gap-[18px]">
                <div className="sm:max-w-[320px]">
                    <Field
                        label="Contraseña de tu firma"
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        required
                        aria-invalid={wrong}
                    />
                </div>
                {wrong && <Alert>Esa no es la contraseña de tu firma. Escríbela otra vez.</Alert>}
                <div>
                    <Button type="submit" variant="primary" disabled={busy} className="h-11 w-full sm:w-auto">
                        {busy ? 'Firmando…' : 'Firmar y descargar'}
                    </Button>
                </div>
            </form>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-11">
                <h2 className="font-semibold tracking-tight">Qué cambia en el documento</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-mute">
                    Se añade una hoja al final con tu nombre, tu DNI y la fecha. Quien reciba el PDF los verá. Tu
                    archivo original no se toca: se descarga una copia firmada.
                </p>
            </div>
        </>
    );
}
