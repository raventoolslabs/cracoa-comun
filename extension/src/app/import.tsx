import { Button, ButtonLink, Field, Heading, Outcome } from '@comun/ui/components';
import { type FormEvent, useState } from 'react';
import { SIGNATURE_URL } from '../config.js';
import { importIdentity } from '../identity.js';
import { PickFile } from './pick-file.js';
import { Tab } from './pieces.js';

type Result = Awaited<ReturnType<typeof importIdentity>>;

/** Traer una identidad de otra cartera, en su propia pestaña. */
export function Import() {
    const [file, setFile] = useState<File | null>(null);
    const [result, setResult] = useState<Result | null>(null);

    if (typeof result === 'object' && result) {
        return (
            <Tab>
                <Outcome
                    tone="brand"
                    icon="check"
                    title="Identidad añadida"
                    text={`${result.name}. Ya puedes firmar desde esta cartera.`}
                    action={<Button onClick={() => window.close()}>Cerrar</Button>}
                />
            </Tab>
        );
    }
    if (result) {
        const again = <Button onClick={() => setResult(null)}>Volver a intentarlo</Button>;
        const outcomes = {
            wrong: (
                <Outcome
                    tone="danger"
                    icon="cross"
                    title="No se ha podido abrir"
                    text="El DNI o la contraseña no son los de este archivo, o está dañado."
                    action={again}
                />
            ),
            useless: (
                <Outcome
                    tone="warning"
                    icon="ban"
                    title="Este archivo ya no sirve"
                    text="Su firma está anulada o ha caducado. Lo que firmaste con ella sigue valiendo. Crea otra con Cl@ve."
                    action={
                        <ButtonLink variant="primary" href={SIGNATURE_URL}>
                            Crear otra firma
                        </ButtonLink>
                    }
                />
            ),
            offline: (
                <Outcome
                    tone="warning"
                    icon="offline"
                    title="No se puede comprobar ahora"
                    text="Falta saber si tu firma sigue activa. No se ha añadido nada: prueba dentro de un rato."
                    action={again}
                />
            ),
        };
        return <Tab>{outcomes[result]}</Tab>;
    }
    return (
        <Tab>
            <Heading className="text-[30px] leading-[1.12] sm:text-[38px]">Importa tus certificados</Heading>
            {file ? (
                <Open file={file} onChange={() => setFile(null)} onDone={setResult} />
            ) : (
                <>
                    <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                        Trae tu identidad de otra cartera. Tu firma es la misma y no hace falta Cl@ve.
                    </p>
                    <PickFile
                        accept=".ide"
                        action="Elegir archivo"
                        narrow="Elige el archivo que exportaste."
                        hint="Termina en .ide"
                        onPick={setFile}
                    />
                </>
            )}
        </Tab>
    );
}

function Open({ file, onChange, onDone }: { file: File; onChange: () => void; onDone: (result: Result) => void }) {
    const [busy, setBusy] = useState(false);
    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setBusy(true);
        onDone(await importIdentity(file, String(form.get('idNumber')), String(form.get('password'))));
    };

    return (
        <>
            <section className="mt-6 flex max-w-[620px] items-center gap-3 rounded-[14px] border border-line bg-surface px-[18px] py-3.5">
                <p className="min-w-0 flex-1 font-semibold break-words">{file.name}</p>
                <Button onClick={onChange} disabled={busy} className="h-11">
                    Cambiar
                </Button>
            </section>
            <form onSubmit={submit} className="mt-5 flex flex-col gap-4 sm:max-w-[320px]">
                <Field
                    large
                    label="DNI o NIE"
                    name="idNumber"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={20}
                    required
                />
                <Field
                    label="Contraseña"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    hint="La que tenías al exportarlos."
                />
                <div>
                    <Button type="submit" variant="primary" disabled={busy} className="h-11 w-full sm:w-auto">
                        {busy ? 'Un momento…' : 'Importar'}
                    </Button>
                </div>
            </form>
        </>
    );
}
