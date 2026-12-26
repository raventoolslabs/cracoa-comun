import { type FormEvent, useState } from 'react';
import { formatCsv } from '@comun/core/csv';
import { parseIdNumber } from '@comun/core/disclosure';
import { Alert, Badge, Button, Field, Heading } from '@comun/ui/components';
import { day, shortName, withArticle } from '../../../lib/format';
import { type CertificateVerification, verifyCertificate } from '../../../lib/verify-certificate';
import { Outcome, type OutcomeProps } from '../outcome';
import { Check } from './checks';
import { Residence } from './residence';

type State = 'form' | 'checking' | CertificateVerification;

/** Un código que no es de ningún anuncio: con el DNI o NIE de la persona se comprueba su certificado. */
export function CertificateCheck({ csv, onChangeCode }: { csv: string; onChangeCode: () => void }) {
    const [idNumber, setIdNumber] = useState('');
    const [state, setState] = useState<State>('form');

    const check = async (id: string) => {
        setIdNumber(id);
        setState('checking');
        // Lo que no se pueda leer no es una respuesta sobre el certificado.
        setState(await verifyCertificate(csv, id).catch((): CertificateVerification => ({ status: 'unavailable' })));
    };

    if (state === 'form') return <IdForm csv={csv} initial={idNumber} onSubmit={check} onChangeCode={onChangeCode} />;
    if (state === 'checking') {
        return (
            <p role="status" className="text-base text-ink-soft">
                Comprobando el certificado…
            </p>
        );
    }
    if (state.status === 'confirmed') return <Confirmed result={state} idNumber={idNumber} onAnother={onChangeCode} />;

    const another = <Button onClick={onChangeCode}>Comprobar otro</Button>;
    const again = <Button onClick={() => check(idNumber)}>Volver a comprobar</Button>;
    const rewrite = (
        <Button variant="primary" onClick={() => setState('form')}>
            Volver a escribirlo
        </Button>
    );
    if (state.status === 'mismatch' && !state.failure) return <Outcome {...UNKNOWN} action={rewrite} />;
    const action = state.status === 'preparing' || state.status === 'unavailable' ? again : another;
    return <Outcome {...OUTCOMES[state.status]} action={action} />;
}

function IdForm({
    csv,
    initial,
    onSubmit,
    onChangeCode,
}: {
    csv: string;
    initial: string;
    onSubmit: (idNumber: string) => void;
    onChangeCode: () => void;
}) {
    const [error, setError] = useState(false);

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const idNumber = parseIdNumber(String(new FormData(event.currentTarget).get('id-number')));
        setError(!idNumber);
        if (idNumber) onSubmit(idNumber);
    };

    return (
        <>
            <Heading className="text-[30px] leading-[1.12] sm:text-[38px]">¿De quién es el certificado?</Heading>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Para comprobar un certificado hace falta también el DNI o NIE de la persona.
            </p>

            <div className="mt-6 flex max-w-[620px] items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2.5">
                <div className="min-w-0 flex-1">
                    <p className="text-[13px] text-ink-mute">Código de verificación</p>
                    <p className="font-mono text-sm leading-normal break-words">{formatCsv(csv)}</p>
                </div>
                <button
                    type="button"
                    onClick={onChangeCode}
                    aria-label="Cambiar el código"
                    className="h-11 text-sm font-medium text-brand hover:text-brand-deep"
                >
                    Cambiar
                </button>
            </div>

            <form onSubmit={submit} className="mt-5 flex max-w-[620px] flex-col gap-4">
                <div className="sm:max-w-[320px]">
                    <Field
                        code
                        label="DNI o NIE de la persona"
                        name="id-number"
                        defaultValue={initial}
                        placeholder="99999999R"
                        maxLength={20}
                        aria-invalid={error}
                        hint="Con su letra. No sale de este navegador."
                    />
                </div>
                {error && <Alert>La letra no corresponde a ese número. Revísalo.</Alert>}
                <div>
                    <Button type="submit" variant="primary" className="w-full sm:w-auto">
                        Comprobar
                    </Button>
                </div>
            </form>

            <div className="mt-9 max-w-[620px] border-t border-line-soft pt-5 sm:mt-11">
                <h2 className="font-semibold tracking-tight">Qué vas a ver</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-mute">
                    Si esa persona está en el padrón de Madrid. También puedes comprobar si lleva más de 3 años. No
                    verás su nombre, su domicilio ni ningún otro dato.
                </p>
            </div>
        </>
    );
}

function Confirmed({
    result,
    idNumber,
    onAnother,
}: {
    result: Extract<CertificateVerification, { status: 'confirmed' }>;
    idNumber: string;
    onAnother: () => void;
}) {
    const { municipality, organism, authority, expiresAt } = result;
    const data = [
        ['Municipio', municipality],
        [/^\d/.test(idNumber) ? 'DNI' : 'NIE', idNumber],
        ['Lo confirma', organism],
        // Caduca al empezar un día: el último que vale es el anterior.
        ['Válido hasta', day(new Date(expiresAt.getTime() - 1))],
    ];

    return (
        <>
            <div className="flex items-start gap-4 sm:items-center">
                <Badge tone="brand" icon="check" />
                <Heading className="text-[28px] leading-[1.12] sm:text-4xl">Empadronamiento confirmado</Heading>
            </div>

            <dl className="mt-5 grid gap-px overflow-hidden rounded-[14px] border border-line bg-line-soft sm:mt-7 sm:grid-cols-2">
                {data.map(([label, value]) => (
                    <div key={label} className="bg-canvas px-[18px] py-3.5">
                        <dt className="text-[13px] text-ink-mute">{label}</dt>
                        <dd className="mt-0.5 font-semibold">{value}</dd>
                    </div>
                ))}
            </dl>
            <Residence certificate={result} />

            <section className="mt-8">
                <h2 className="font-semibold tracking-tight">Qué se ha comprobado</h2>
                <ul className="mt-3.5 grid gap-x-7 gap-y-3.5 sm:grid-cols-2">
                    <Check title="El DNI o NIE es el del certificado" text="Y el municipio no se ha cambiado." />
                    <Check title={`Lo emitió el ${shortName(organism)}`} text="Con una clave en vigor ese día." />
                    <Check
                        title="Quien lo emitió está certificado"
                        text={`Por ${withArticle(shortName(authority))}, que el registrador aceptó.`}
                    />
                    <Check title="Sigue vigente" text="Nadie lo ha revocado. Consultado ahora mismo." />
                </ul>
            </section>

            <div className="mt-7 border-t border-line-soft pt-5">
                <h2 className="font-semibold tracking-tight">Ten en cuenta</h2>
                <p className="mt-1 max-w-[620px] text-sm leading-relaxed text-ink-mute">
                    Solo se confirman el municipio y el DNI o NIE. El nombre, el domicilio y lo demás que ponga el PDF
                    no se comprueban aquí. Si la persona está delante, pídele su DNI o NIE para saber que es ella.
                </p>
            </div>
            <Button onClick={onAnother} className="mt-6 w-full sm:w-auto">
                Comprobar otro
            </Button>
        </>
    );
}

type Text = Omit<OutcomeProps, 'action'>;

const UNKNOWN: Text = {
    tone: 'neutral',
    icon: 'cross',
    title: 'No coincide',
    text: 'Ese código y ese DNI o NIE no van juntos. Revisa los dos: es fácil confundir una letra.',
};

const OUTCOMES: Record<Exclude<CertificateVerification['status'], 'confirmed'>, Text> = {
    // Algo de lo recibido no cuadra con el registro.
    mismatch: {
        tone: 'danger',
        icon: 'cross',
        title: 'No coincide',
        text: 'Los datos no son los que se registraron con ese código. No te fíes de este certificado.',
    },
    revoked: {
        tone: 'danger',
        icon: 'ban',
        title: 'Revocado o caducado',
        text: 'Este certificado ya no es válido. Pide uno nuevo a la persona.',
    },
    preparing: {
        tone: 'neutral',
        icon: 'clock',
        title: 'En preparación',
        text: 'El certificado existe, pero todavía no está en el registro. Suele tardar menos de un minuto.',
    },
    blocked: {
        tone: 'warning',
        icon: 'clock',
        title: 'Demasiados intentos',
        text: 'Ha habido muchos intentos que no coinciden desde tu conexión. Vuelve a probar dentro de una hora.',
    },
    unavailable: {
        tone: 'warning',
        icon: 'offline',
        title: 'No se puede comprobar ahora',
        text: 'El registro no responde. Eso no significa que el certificado no sea válido.',
    },
};
