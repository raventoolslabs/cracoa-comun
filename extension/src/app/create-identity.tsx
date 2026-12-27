import { generateKeyPair } from '@comun/core/pqc';
import { Button } from '@comun/ui/components';
import { useState } from 'react';
import { ISSUER_URL } from '../config.js';
import { createIdentity } from '../identity.js';
import { claimSignature } from '../issuance.js';
import type { Pending } from '../messages.js';
import { Export } from './export.js';
import { Fields, NewPasswordFields, passwordProblem } from './password-form.js';
import { idLabel, Intro, lastDay, Screen, Warning } from './pieces.js';
import { answerTo, Request } from './request.js';
import { useOpen } from './use-open.js';

/** Tras identificarse en Cl@ve: se elige la contraseña y se crea la firma. Sustituye a la que tuviera esa persona. */
export function CreateIdentity({ pending }: { pending: Extract<Pending, { type: 'createSignature' }> }) {
    const [created, setCreated] = useState(false);
    const run = async (form: FormData) => {
        const { seed: signing, ...keys } = generateKeyPair();
        const certificate = await claimSignature(ISSUER_URL, pending.code, { seed: signing, ...keys });
        await createIdentity({ certificate, signing }, String(form.get('next')));
        return 'created' as const;
    };
    if (created) return <Ready />;

    return (
        <Request
            pending={pending}
            header="Tu identidad"
            title="Elige una contraseña"
            action="Crear identidad"
            reject="Cancelar"
            check={passwordProblem}
            run={run}
            onDone={async (answer) => {
                await answerTo(pending, answer);
                // La ventana sigue, para exportarla.
                if (answer === 'created') setCreated(true);
                else window.close();
            }}
        >
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                La cartera te la pedirá al abrirla y cada vez que firmes un documento.
            </p>
            <Fields>
                <NewPasswordFields label="Contraseña" repeat="Repítela" />
            </Fields>
            <Warning>
                <strong className="font-semibold">Nadie puede recuperarla.</strong> Si la olvidas, tendrás que crear
                otra firma con Cl@ve.
            </Warning>
        </Request>
    );
}

function Ready() {
    const open = useOpen();
    const [exporting, setExporting] = useState(false);
    if (!open) return null;
    if (exporting) return <Export open={open} onBack={() => window.close()} />;

    const { subject, notAfter } = open.info;
    return (
        <Screen
            title="Tu identidad"
            footer={
                <>
                    <Button onClick={() => window.close()}>Ahora no</Button>
                    <Button variant="primary" onClick={() => setExporting(true)}>
                        Exportar certificados
                    </Button>
                </>
            }
        >
            <Intro badge={{ tone: 'brand', icon: 'check' }} title="Tu identidad está lista" />
            <section className="mt-4 rounded-[14px] border border-line bg-surface p-4">
                <h2 className="text-[17px] font-semibold tracking-tight">{subject.name}</h2>
                <p className="mt-0.5 text-[13.5px] leading-normal text-ink-soft">
                    {idLabel(subject.idNumber)}
                    <br />
                    Vale hasta el {lastDay(notAfter)}
                </p>
            </section>
            <p className="mt-[18px] text-sm leading-relaxed text-ink-soft">
                <strong className="font-semibold">Exporta tus certificados.</strong> Si cambias de ordenador, podrás
                seguir con esta misma firma.
            </p>
        </Screen>
    );
}
