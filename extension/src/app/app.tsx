import type { Credential } from '@comun/core/issuance';
import { Badge, ButtonLink, Heading, Icon } from '@comun/ui/components';
import { useEffect, useState } from 'react';
import { REQUEST_URL } from '../config.js';
import type { Pending } from '../messages.js';
import { listCertificates, pendingOffer } from '../storage.js';
import { Detail } from './detail.js';
import { dayOf, Screen, StatusPill, valueOf } from './pieces.js';
import { Receive } from './receive.js';

export function App() {
    const [certificates, setCertificates] = useState<Credential[] | null>(null);
    const [offer, setOffer] = useState<Pending | null>(null);
    const [open, setOpen] = useState<string | null>(null);

    useEffect(() => {
        const refresh = async () => setCertificates(await listCertificates());
        const load = async () => {
            // Solo la ventana que abre background.ts enseña la oferta.
            if (window.location.hash === '#receive') setOffer(await pendingOffer());
            await refresh();
        };
        void load();
        chrome.storage.local.onChanged.addListener(refresh);
        return () => chrome.storage.local.onChanged.removeListener(refresh);
    }, []);

    if (!certificates) return null;
    if (offer) return <Receive offer={offer} onSaved={() => setOffer(null)} />;

    const certificate = certificates.find(({ csv }) => csv === open);
    if (certificate) return <Detail certificate={certificate} onBack={() => setOpen(null)} />;
    return certificates.length > 0 ? <List certificates={certificates} onOpen={setOpen} /> : <Empty />;
}

const Empty = () => (
    <Screen title="Mi cartera">
        <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <Badge tone="neutral" icon="wallet" />
            <Heading className="mt-2 text-xl">Aún no tienes certificados</Heading>
            <p className="mb-3 max-w-[270px] text-sm leading-relaxed text-ink-mute">
                Pide el primero en la web del Ayuntamiento simulado y aparecerá aquí.
            </p>
            <ButtonLink variant="primary" href={REQUEST_URL} target="_blank" className="h-11">
                Pedir un certificado
            </ButtonLink>
        </div>
    </Screen>
);

const List = ({ certificates, onOpen }: { certificates: Credential[]; onOpen: (csv: string) => void }) => (
    <Screen
        title="Mi cartera"
        footer={
            <ButtonLink href={REQUEST_URL} target="_blank">
                Pedir otro certificado
            </ButtonLink>
        }
    >
        <Heading className="mb-3.5 text-[21px]">Tus certificados</Heading>
        <ul className="flex flex-col gap-2.5">
            {certificates.map((certificate) => (
                <li key={certificate.csv}>
                    <button
                        type="button"
                        onClick={() => onOpen(certificate.csv)}
                        className="flex w-full items-center gap-2.5 rounded-[14px] border border-line py-3.5 pr-3 pl-4 text-left hover:bg-surface"
                    >
                        <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-semibold tracking-tight">
                                Empadronamiento en {valueOf(certificate, 'municipality')}
                            </span>
                            <span className="mt-0.5 mb-2 block text-[13px] text-ink-mute">
                                Emitido el {dayOf(valueOf(certificate, 'issued_on'))}
                            </span>
                            <StatusPill certificate={certificate} />
                        </span>
                        <span className="text-ink-mute">
                            <Icon name="right" />
                        </span>
                    </button>
                </li>
            ))}
        </ul>
    </Screen>
);
