import { useEffect, useState } from 'react';
import { isRevoked, readSignature, type Signature } from '../signature.js';

/** La firma de esta cartera: undefined, mientras se lee; null, si no hay o se ha anulado. */
export const useSignature = (): Signature | null | undefined => {
    const [signature, setSignature] = useState<Signature | null>();
    useEffect(() => {
        void readSignature().then(async (found) => {
            setSignature(found);
            // Sin red se enseña la que hay: al firmar hace falta la red para la fecha.
            if (found && (await isRevoked(found).catch(() => false))) setSignature(null);
        });
    }, []);
    return signature;
};
