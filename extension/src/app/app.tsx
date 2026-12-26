import { Badge, ButtonLink, Heading } from '@comun/ui/components';
import { useEffect, useState } from 'react';
import { REQUEST_URL } from '../config.js';
import type { Pending } from '../messages.js';
import { pendingRequest } from '../storage.js';
import { Screen } from './pieces.js';
import { Present } from './present.js';
import { Receive } from './receive.js';

export function App() {
    const [pending, setPending] = useState<Pending | null>();

    useEffect(() => {
        // Solo la ventana que abre background.ts enseña la petición.
        void (window.location.hash === '#request' ? pendingRequest() : Promise.resolve(null)).then(setPending);
    }, []);

    if (pending === undefined) return null;
    if (!pending) return <Home />;
    return pending.type === 'receive' ? <Receive pending={pending} /> : <Present pending={pending} />;
}

const Home = () => (
    <Screen title="Mi cartera">
        <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <Badge tone="brand" icon="check" />
            <Heading className="mt-2 text-xl">Tu cartera está lista</Heading>
            <p className="mb-3 max-w-[280px] text-sm leading-relaxed text-ink-mute">
                Se abre sola cuando pides un certificado, para que lo confirmes. No los guarda: se descargan en PDF.
            </p>
            <ButtonLink variant="primary" href={REQUEST_URL} target="_blank" className="h-11">
                Pedir un certificado
            </ButtonLink>
        </div>
    </Screen>
);
