import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { generateKeyPair, type KeyPair } from '@comun/core/pqc';
import { hexToBytes } from 'viem';
import { nonceManager, type PrivateKeyAccount, privateKeyToAccount } from 'viem/accounts';
import type { Hex } from '../../app/ports/chain.port.js';
import type { KeyStore } from '../../app/ports/key-store.port.js';

/**
 * La carpeta que crea network/setup.ts: `*.key`, cuentas de la red; `*.seed`, claves ML-DSA. Se buscan por la dirección
 * o la clave pública inscritas en la red, no por el nombre del fichero.
 */
// ponytail: lee la carpeta en cada uso y las claves están sin cifrar; con más de unas decenas o fuera del laboratorio,
// caché y un HSM o un gestor de secretos.
export class FileKeyStore implements KeyStore {
    constructor(private readonly directory: string) {}

    /** Solo para el adaptador de la red. */
    async account(address: Hex): Promise<PrivateKeyAccount | null> {
        for (const file of await this.files('.key')) {
            const account = await this.readAccount(file);
            if (account.address.toLowerCase() === address.toLowerCase()) return account;
        }
        return null;
    }

    async hasAccount(address: Hex): Promise<boolean> {
        return (await this.account(address)) !== null;
    }

    async reserveAccounts(): Promise<Hex[]> {
        const files = (await this.files('.key')).filter((file) => file.startsWith('reserve-'));
        return Promise.all(files.map(async (file) => (await this.readAccount(file)).address));
    }

    async keyPair(publicKey: Uint8Array): Promise<KeyPair | null> {
        for (const file of await this.files('.seed')) {
            const keys = generateKeyPair(hexToBytes(`0x${await this.read(file, /^[0-9a-f]{64}$/)}`));
            if (Buffer.from(publicKey).equals(keys.publicKey)) return keys;
        }
        return null;
    }

    async createKeyPair(code: string): Promise<KeyPair> {
        if (!/^[A-Z0-9]{9}$/.test(code)) throw new Error('Invalid holder code');
        const numbers = (await this.files('.seed'))
            .filter((file) => file.startsWith(`${code}-`))
            .map((file) => Number.parseInt(file.slice(code.length + 1), 10));
        const keys = generateKeyPair();
        // wx: nunca encima de otra clave.
        await writeFile(
            join(this.directory, `${code}-${Math.max(0, ...numbers) + 1}.seed`),
            Buffer.from(keys.seed).toString('hex'),
            { flag: 'wx', mode: 0o600, flush: true },
        );
        return keys;
    }

    private async readAccount(file: string): Promise<PrivateKeyAccount> {
        // Con nonceManager, dos envíos a la vez de la misma cuenta no se pisan.
        return privateKeyToAccount((await this.read(file, /^0x[0-9a-f]{64}$/)) as Hex, { nonceManager });
    }

    private async files(extension: string): Promise<string[]> {
        return (await readdir(this.directory)).filter((file) => file.endsWith(extension)).sort();
    }

    // Se comprueba aquí para que el error de una librería no lleve la clave a los logs.
    private async read(file: string, format: RegExp): Promise<string> {
        const content = (await readFile(join(this.directory, file), 'utf8')).trim();
        if (!format.test(content)) throw new Error(`Malformed key file ${file}`);
        return content;
    }
}
