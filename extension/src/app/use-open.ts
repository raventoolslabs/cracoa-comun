import { useEffect, useState } from 'react';
import { type Open, readOpen } from '../identity.js';
import { isActive } from '../status.js';
import { onOpenChange } from '../storage.js';

/** La identidad con la que está abierta la cartera: undefined, mientras se lee; null, si está bloqueada. */
export const useOpen = (): Open | null | undefined => {
    const [open, setOpen] = useState<Open | null>();
    useEffect(() => {
        const read = () => void readOpen().then(setOpen);
        read();
        return onOpenChange(read);
    }, []);
    return open;
};

/** Si se puede firmar con ella. Sin red se supone que sí: al firmar hace falta la red para la fecha. */
export const useActive = ({ certificate, info }: Open): boolean => {
    const [active, setActive] = useState(info.notAfter > new Date());
    useEffect(() => {
        void isActive(certificate, info).then(setActive, () => {});
    }, [certificate, info]);
    return active;
};
