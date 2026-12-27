import { Badge, Button, ButtonLink, Icon } from '@comun/ui/components';
import { type ReactNode, useEffect, useState } from 'react';
import { SIGNATURE_URL } from '../config.js';
import { changePassword, forgetIdentity, isExported, type Open } from '../identity.js';
import { lock } from '../storage.js';
import { Export } from './export.js';
import { Fields, NewPasswordFields, PasswordField, passwordProblem, useSlowForm } from './password-form.js';
import { idLabel, Intro, lastDay, Screen, Warning } from './pieces.js';
import { useActive } from './use-open.js';

type View = 'home' | 'password' | 'export' | 'remove';

/** La cartera abierta. */
export function Home({ open, notice }: { open: Open; notice: ReactNode }) {
    const [view, setView] = useState<View>('home');
    const active = useActive(open);
    const back = () => setView('home');

    if (view === 'password') return <ChangePassword open={open} onBack={back} onExport={() => setView('export')} />;
    if (view === 'export') return <Export open={open} onBack={back} />;
    if (view === 'remove') return <Remove open={open} onBack={back} onExport={() => setView('export')} />;

    const { subject, notAfter } = open.info;
    const expired = notAfter <= new Date();
    return (
        <Screen title="Mi cartera">
            {notice}
            <section className="rounded-[14px] border border-line bg-surface p-4">
                <div className="flex items-center gap-3.5">
                    <Badge tone={active ? 'brand' : 'warning'} icon={active ? 'check' : 'ban'} />
                    <div className="min-w-0">
                        <h1 className="text-[17px] font-semibold tracking-tight">{subject.name}</h1>
                        <p className="mt-0.5 text-[13.5px] leading-normal text-ink-soft">
                            {idLabel(subject.idNumber)}
                            <br />
                            {active
                                ? `Vale hasta el ${lastDay(notAfter)}`
                                : expired
                                  ? 'Tu firma ha caducado'
                                  : 'Tu firma está anulada'}
                        </p>
                    </div>
                </div>
                {!active && (
                    <p className="mt-3.5 text-[13.5px] leading-relaxed text-ink-mute">
                        Lo que firmaste antes sigue valiendo. Para firmar más, crea otra con Cl@ve.
                    </p>
                )}
                <ButtonLink
                    variant="primary"
                    href={active ? '#sign' : SIGNATURE_URL}
                    target="_blank"
                    className="mt-4 h-11 w-full"
                >
                    {active ? 'Firmar un PDF' : 'Crear otra firma'}
                </ButtonLink>
            </section>
            <div className="mt-3.5 divide-y divide-line-soft rounded-[14px] border border-line">
                <Row onClick={() => setView('password')}>Cambiar la contraseña</Row>
                {active && <Row onClick={() => setView('export')}>Exportar certificados</Row>}
                <Row onClick={() => setView('remove')}>Quitar de este ordenador</Row>
            </div>
            <Button onClick={lock} className="mt-3.5 h-11 w-full">
                Bloquear
            </Button>
            <p className="mt-2.5 text-center text-[13px] text-ink-mute">Se bloquea sola a los 15 minutos sin usarla.</p>
        </Screen>
    );
}

const Row = ({ onClick, children }: { onClick: () => void; children: string }) => (
    <button
        type="button"
        onClick={onClick}
        className="flex min-h-12 w-full items-center gap-2.5 px-3.5 text-left text-[14.5px]"
    >
        <span className="flex-1">{children}</span>
        <span className="text-ink-mute">
            <Icon name="right" size={16} />
        </span>
    </button>
);

interface ViewProps {
    open: Open;
    onBack: () => void;
    onExport: () => void;
}

function ChangePassword({ open, onBack, onExport }: ViewProps) {
    const [done, setDone] = useState(false);
    const { busy, onSubmit, alert } = useSlowForm(async (form) => {
        const problem = passwordProblem(form);
        if (problem) return problem;
        const changed = await changePassword(open.id, String(form.get('password')), String(form.get('next')));
        setDone(changed);
        return changed ? null : 'Esa no es tu contraseña actual. Escríbela otra vez.';
    });

    if (done) {
        return (
            <Screen
                title="Contraseña"
                footer={
                    <>
                        <Button onClick={onBack}>Ahora no</Button>
                        <Button variant="primary" onClick={onExport}>
                            Exportar certificados
                        </Button>
                    </>
                }
            >
                <Intro badge={{ tone: 'brand', icon: 'check' }} title="Contraseña cambiada">
                    Tu firma es la misma. Vuelve a exportar tus certificados: los archivos anteriores se abren con la
                    contraseña antigua.
                </Intro>
                <Warning>
                    Si crees que alguien tiene un archivo antiguo y su contraseña, anula tu firma con Cl@ve.
                </Warning>
            </Screen>
        );
    }
    return (
        <Screen
            title="Contraseña"
            onBack={onBack}
            footer={
                <Button variant="primary" type="submit" form="password" disabled={busy}>
                    {busy ? 'Un momento…' : 'Cambiar la contraseña'}
                </Button>
            }
        >
            <Intro title="Cambia la contraseña" />
            <form id="password" onSubmit={onSubmit}>
                <Fields>
                    <PasswordField label="Contraseña actual" />
                    <NewPasswordFields label="Contraseña nueva" repeat="Repite la nueva" />
                    {alert}
                </Fields>
            </form>
            {/* Con el error a la vista no caben los dos. */}
            {!alert && (
                <p className="mt-[18px] text-[13.5px] leading-relaxed text-ink-mute">
                    Los archivos que ya exportaste se siguen abriendo con la contraseña actual.
                </p>
            )}
        </Screen>
    );
}

function Remove({ open, onBack, onExport }: ViewProps) {
    const { name, idNumber } = open.info.subject;
    const [exported, setExported] = useState(true);
    useEffect(() => {
        void isExported(open.id).then(setExported);
    }, [open.id]);

    return (
        <Screen
            title="Quitar"
            onBack={onBack}
            footer={
                <>
                    <Button onClick={onBack}>Cancelar</Button>
                    <Button variant="danger" onClick={() => forgetIdentity(open.id)}>
                        Quitar
                    </Button>
                </>
            }
        >
            <Intro title="¿Quitar esta identidad de este ordenador?">{`${name} · ${idLabel(idNumber)}`}</Intro>
            <p className="mt-3.5 text-sm leading-relaxed text-ink-soft">
                Tu firma no se anula. Para volver a usarla aquí tendrás que importarla.
            </p>
            {!exported && (
                <>
                    <Warning>
                        <strong className="font-semibold">No has exportado tus certificados.</strong> Sin ellos tendrás
                        que crear otra firma con Cl@ve.
                    </Warning>
                    <Button onClick={onExport} className="mt-3.5 h-11 w-full">
                        Exportar certificados
                    </Button>
                </>
            )}
        </Screen>
    );
}
