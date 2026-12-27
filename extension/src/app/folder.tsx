import { Alert, Button, ButtonLink, Heading, Outcome } from '@comun/ui/components';
import { type ReactNode, useState } from 'react';
import { INSTALL_URL } from '../config.js';
import { chooseFolder } from '../update.js';
import { Tab } from './pieces.js';

type Answer = Awaited<ReturnType<typeof chooseFolder>>;

const PROBLEMS: Record<Exclude<Answer, 'chosen'>, string> = {
    wrong: 'Esa no es la carpeta de la cartera. Elige la que descomprimiste al instalarla. No se ha cambiado nada en ella.',
    denied: 'Sin permiso para guardar en la carpeta no se puede actualizar. Elígela otra vez y permítelo.',
};

/** Dónde está la cartera: se pide una vez, al instalarla. */
export function Folder() {
    const [answer, setAnswer] = useState<Answer | null>(null);

    if (!window.showDirectoryPicker) {
        return (
            <Tab>
                <Outcome
                    tone="neutral"
                    icon="ban"
                    title="Aquí hay que hacerlo a mano"
                    text="Este navegador no deja que la cartera se actualice con un botón. Descárgala otra vez y sustituye la carpeta."
                    action={
                        <ButtonLink variant="primary" href={INSTALL_URL}>
                            Ver cómo se hace
                        </ButtonLink>
                    }
                />
            </Tab>
        );
    }
    if (answer === 'chosen') {
        return (
            <Tab>
                <Outcome
                    tone="brand"
                    icon="check"
                    title="Todo listo"
                    text="Cuando haya una versión nueva, la cartera te enseñará un botón. Púlsalo y se actualizará en el momento."
                    action={<Button onClick={() => window.close()}>Cerrar</Button>}
                />
            </Tab>
        );
    }

    const choose = async () => {
        setAnswer(null);
        setAnswer(await chooseFolder());
    };

    return (
        <Tab>
            <Heading className="text-[30px] leading-[1.12] sm:text-[38px]">Elige la carpeta de la cartera</Heading>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Solo se pide esta vez. Después, cuando haya una versión nueva, bastará con pulsar un botón.
            </p>
            <Button variant="primary" onClick={choose} className="mt-7 h-11 w-full sm:w-auto sm:px-5">
                Elegir la carpeta
            </Button>
            {answer && (
                <div className="mt-4 max-w-[620px]">
                    <Alert>{PROBLEMS[answer]}</Alert>
                </div>
            )}

            <ol className="mt-8 max-w-[620px] sm:mt-10">
                <Step number={1} title="Busca la carpeta">
                    Es la que descomprimiste al instalarla. Se llama <Code>cartera-comun</Code>, si no le cambiaste el
                    nombre.
                </Step>
                <Step number={2} title="Permite que guarde cambios en ella">
                    El navegador te lo pregunta. Es para poner ahí la versión nueva.
                </Step>
                <Step number={3} title="Ya está">
                    No tendrás que descargar nada más. Al actualizarla se conserva lo que guardas en ella.
                </Step>
            </ol>
            <div className="max-w-[620px] border-t border-line-soft pt-5">
                <h2 className="font-semibold">¿No sabes dónde está la carpeta?</h2>
                <p className="mt-1 mb-3.5 text-sm leading-relaxed text-ink-mute">
                    Abre <Code>chrome://extensions</Code> y pulsa «Detalles» en la cartera: ahí pone desde qué carpeta
                    está cargada.
                </p>
                <Button onClick={() => chrome.tabs.create({ url: 'chrome://extensions' })} className="h-11">
                    Abrir esa página
                </Button>
            </div>
        </Tab>
    );
}

const Code = ({ children }: { children: string }) => (
    <code className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[.92em] text-ink">{children}</code>
);

const Step = ({ number, title, children }: { number: number; title: string; children: ReactNode }) => (
    <li className="flex gap-4 border-t border-line-soft py-[18px]">
        <span
            aria-hidden="true"
            className="flex size-7 flex-none items-center justify-center rounded-full border border-line bg-surface-2 text-[13.5px] font-semibold"
        >
            {number}
        </span>
        <div className="min-w-0">
            <h2 className="mt-0.5 font-semibold">{title}</h2>
            <p className="mt-1 text-[14.5px] leading-relaxed text-ink-soft">{children}</p>
        </div>
    </li>
);
