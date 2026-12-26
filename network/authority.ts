// Crea la clave de una entidad certificadora simulada y su certificado, para proponerla en la administración:
// pnpm network:authority PRB000004 "Entidad Certificadora Dos (simulada)". Repetido, crea otra clave para la misma.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fingerprintOf, issueCertificate, toPem } from '@comun/core/x509';
import { FileKeyStore } from '../src/infrastructure/keys/file-key-store.js';

const [code, name] = process.argv.slice(2);
// Es un laboratorio: que nadie la confunda con una real.
if (!code || !name || !/\(simulad[oa]\)$/.test(name)) {
    console.error('Usage: pnpm network:authority <code> "<name> (simulada)"');
    process.exit(1);
}

const directory = process.env.KEYS_PATH || join(import.meta.dirname, 'data', 'keys');
const keys = await new FileKeyStore(directory).createKeyPair(code);
const holder = { code, name };
const notBefore = new Date();
const notAfter = new Date();
notAfter.setUTCFullYear(notAfter.getUTCFullYear() + 10);
const certificate = issueCertificate({
    subject: holder,
    publicKey: keys.publicKey,
    issuer: { ...holder, ...keys },
    notBefore,
    notAfter,
    isAuthority: true,
});

const fingerprint = fingerprintOf(keys.publicKey);
const file = `${code}-${fingerprint.slice(0, 8)}.pem`;
writeFileSync(file, toPem(certificate));
console.log(`${file}\nFingerprint: ${fingerprint.match(/.{4}/g)!.join(' ')}`);
