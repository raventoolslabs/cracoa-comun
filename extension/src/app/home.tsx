import { Badge, ButtonLink } from '@comun/ui/components';
import { REQUEST_URL, SIGNATURE_URL } from '../config.js';
import { Screen } from './pieces.js';
import { UpdateNotice } from './update-notice.js';
import { useSignature } from './use-signature.js';
import { useUpdate } from './use-update.js';

const longDay = (date: Date): string => date.toLocaleDateString('es', { dateStyle: 'long', timeZone: 'Europe/Madrid' });

export function Home() {
    const signature = useSignature();
    const [update, startUpdate] = useUpdate();
    if (signature === undefined) return null;

    const Title = signature ? 'h2' : 'h1';
    return (
        <Screen title="Mi cartera">
            <div className="flex flex-col gap-3.5">
                <UpdateNotice state={update} signed={Boolean(signature)} onUpdate={startUpdate} />
                {signature && (
                    <section className="rounded-[14px] border border-line bg-surface p-4">
                        <div className="flex items-center gap-3.5">
                            <Badge tone="brand" icon="check" />
                            <div className="min-w-0">
                                <p className="text-[13px] text-ink-mute">Tu firma</p>
                                <h1 className="mt-0.5 text-[17px] font-semibold tracking-tight">
                                    {signature.info.subject.name}
                                </h1>
                                {/* Caduca al empezar un día: el último que vale es el anterior. */}
                                <p className="mt-0.5 text-[13.5px] text-ink-soft">
                                    Vale hasta el {longDay(new Date(signature.info.notAfter.getTime() - 1))}
                                </p>
                            </div>
                        </div>
                        <ButtonLink variant="primary" href="#sign" target="_blank" className="mt-4 h-11 w-full">
                            Firmar un PDF
                        </ButtonLink>
                    </section>
                )}
                <section className="rounded-[14px] border border-line p-4">
                    <Title className="text-base font-semibold tracking-tight">Certificados</Title>
                    <p className="mt-1 mb-3.5 text-[13.5px] leading-relaxed text-ink-mute">
                        La cartera se abre sola cuando pides uno, para que lo confirmes. No los guarda: se descargan en
                        PDF.
                    </p>
                    <ButtonLink
                        variant={signature ? 'secondary' : 'primary'}
                        href={REQUEST_URL}
                        target="_blank"
                        className="h-11 w-full"
                    >
                        Pedir un certificado
                    </ButtonLink>
                </section>
                {!signature && (
                    <section className="rounded-[14px] border border-line p-4">
                        <h2 className="text-base font-semibold tracking-tight">Firma</h2>
                        <p className="mt-1 mb-3.5 text-[13.5px] leading-relaxed text-ink-mute">
                            Créala para firmar documentos PDF desde aquí. Necesitas identificarte con Cl@ve.
                        </p>
                        <ButtonLink href={SIGNATURE_URL} target="_blank" className="h-11 w-full">
                            Crear mi firma
                        </ButtonLink>
                    </section>
                )}
            </div>
        </Screen>
    );
}
