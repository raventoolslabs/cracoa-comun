import type { KeyPair } from '@comun/core/pqc';
import type { Hex } from './chain.port.js';

/** La custodia de las claves privadas. Las de las cuentas de la red no salen de infrastructure. */
export interface KeyStore {
    hasAccount(address: Hex): Promise<boolean>;
    /** Cuentas ya autorizadas en la red, para quien se dé de alta. Pueden estar ya usadas. */
    reserveAccounts(): Promise<Hex[]>;
    keyPair(publicKey: Uint8Array): Promise<KeyPair | null>;
    /** Vuelve cuando la clave ya está guardada: una inscrita en la red y perdida no se recupera. */
    createKeyPair(code: string): Promise<KeyPair>;
}
