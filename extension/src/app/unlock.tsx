import type { PersonCertificateInfo } from '@comun/core/x509';
import { Badge, Button, ButtonLink, Field, Icon } from '@comun/ui/components';
import { type ReactNode, useState } from 'react';
import { SIGNATURE_URL } from '../config.js';
import { unlock } from '../identity.js';
import { Fields, PasswordField, useSlowForm } from './password-form.js';
import { idLabel, Intro, Screen, TextButton } from './pieces.js';

const WRONG = 'El DNI o la contraseña no son correctos. Revísalos.';

const IdField = ({ value }: { value?: string }) => (
    // Sin autocompletar: Chrome guardaría el DNI sin cifrar.
    <Field
        large
        label="DNI o NIE"
        name="idNumber"
        autoComplete="off"
        spellCheck={false}
        maxLength={20}
        required
        readOnly={Boolean(value)}
        defaultValue={value}
        hint={value && 'El que has usado con Cl@ve.'}
    />
);

const useUnlock = (idNumber?: string) =>
    useSlowForm(async (form) => {
        const opened = await unlock(idNumber ?? String(form.get('idNumber')), String(form.get('password')));
        return opened ? null : WRONG;
    });

/** Abrir la cartera. Al abrirse, quien la enseña pasa a lo siguiente. */
export function Unlock({ notice, onAdd }: { notice?: ReactNode; onAdd?: () => void }) {
    const { busy, onSubmit, alert } = useUnlock();
    const [forgotten, setForgotten] = useState(false);
    if (forgotten) return <Forgotten onBack={() => setForgotten(false)} />;

    return (
        <Screen title="Mi cartera">
            {notice}
            <Intro title="Abre tu cartera" />
            <form onSubmit={onSubmit}>
                <Fields>
                    <IdField />
                    <PasswordField />
                    {alert}
                    <Button type="submit" variant="primary" disabled={busy} className="h-11 w-full">
                        {busy ? 'Abriendo…' : 'Abrir'}
                    </Button>
                </Fields>
            </form>
            <div className="mt-3.5 border-t border-line-soft pt-2">
                <TextButton onClick={() => setForgotten(true)}>He olvidado la contraseña</TextButton>
                {onAdd && <TextButton onClick={onAdd}>Añadir otra identidad</TextButton>}
            </div>
        </Screen>
    );
}

/** Abrirla para contestar a la página. `idNumber`, si ella sabe de quién es la petición. */
export function UnlockRequest({
    idNumber,
    children,
    onCancel,
}: {
    idNumber?: string;
    children: string;
    onCancel: () => void;
}) {
    const { busy, onSubmit, alert } = useUnlock(idNumber);
    const [forgotten, setForgotten] = useState(false);
    if (forgotten) return <Forgotten onBack={() => setForgotten(false)} />;

    return (
        <Screen
            title="Petición"
            footer={
                <>
                    <Button onClick={onCancel} disabled={busy}>
                        Cancelar
                    </Button>
                    <Button variant="primary" type="submit" form="unlock" disabled={busy}>
                        {busy ? 'Abriendo…' : 'Abrir'}
                    </Button>
                </>
            }
        >
            <Intro title="Abre tu cartera para seguir">{children}</Intro>
            <form id="unlock" onSubmit={onSubmit}>
                <Fields>
                    <IdField value={idNumber} />
                    <PasswordField />
                    {alert}
                </Fields>
            </form>
            <div className="mt-2">
                <TextButton onClick={() => setForgotten(true)}>He olvidado la contraseña</TextButton>
            </div>
        </Screen>
    );
}

/** La primera vez con contraseña, para quien ya tenía una firma en la cartera anterior. */
export function Migrate({ info, notice }: { info: PersonCertificateInfo; notice?: ReactNode }) {
    const { idNumber, name } = info.subject;
    const { busy, onSubmit, alert } = useSlowForm(async (form) =>
        (await unlock(idNumber, String(form.get('password'))))
            ? null
            : 'Esa no es la contraseña de tu firma. Escríbela otra vez.',
    );
    const [forgotten, setForgotten] = useState(false);
    if (forgotten) return <Forgotten onBack={() => setForgotten(false)} />;

    return (
        <Screen title="Mi cartera">
            {notice}
            <Intro title="Ahora tu cartera tiene contraseña">
                Es la misma con la que firmas. Escríbela para terminar de actualizar: tu firma se conserva.
            </Intro>
            <section className="mt-5 flex items-center gap-3.5 rounded-[14px] border border-line bg-surface p-4">
                <Badge tone="brand" icon="check" />
                <div className="min-w-0">
                    <h2 className="text-[17px] font-semibold tracking-tight">{name}</h2>
                    <p className="mt-0.5 text-[13.5px] text-ink-soft">{idLabel(idNumber)}</p>
                </div>
            </section>
            <form onSubmit={onSubmit}>
                <Fields>
                    <PasswordField label="Contraseña de tu firma" />
                    {alert}
                    <Button type="submit" variant="primary" disabled={busy} className="h-11 w-full">
                        {busy ? 'Un momento…' : 'Continuar'}
                    </Button>
                </Fields>
            </form>
            <div className="mt-2">
                <TextButton onClick={() => setForgotten(true)}>He olvidado la contraseña</TextButton>
            </div>
        </Screen>
    );
}

const CONSEQUENCES = [
    { icon: 'check', text: 'Lo que ya firmaste sigue valiendo.' },
    { icon: 'ban', text: 'La firma anterior se anula, y lo que exportaste deja de servir.' },
    {
        icon: 'ban',
        text: 'Los certificados que pediste ya no se podrán demostrar sin dar el DNI. Puedes pedir otros.',
    },
] as const;

const Forgotten = ({ onBack }: { onBack: () => void }) => (
    <Screen
        title="Contraseña"
        onBack={onBack}
        footer={
            <ButtonLink variant="primary" href={SIGNATURE_URL} target="_blank">
                Continuar con Cl@ve
            </ButtonLink>
        }
    >
        <Intro title="Vuelve a empezar con Cl@ve">
            Nadie puede recuperar tu contraseña. Te identificas, eliges otra y se crea una firma nueva.
        </Intro>
        <ul className="mt-[18px] flex flex-col gap-3.5">
            {CONSEQUENCES.map(({ icon, text }) => (
                <li key={text} className="flex gap-2.5 text-sm leading-normal">
                    <span className={`mt-0.5 ${icon === 'check' ? 'text-brand' : 'text-ink-mute'}`}>
                        <Icon name={icon} />
                    </span>
                    {text}
                </li>
            ))}
        </ul>
    </Screen>
);
