import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, describe, it, type TestContext } from 'node:test';
import { X509Certificate } from 'node:crypto';
import { encrypt } from 'xml-encryption';
import { type Answer, claveKeys, readRequest, responseXml, sign } from '../e2e/clave.js';
import { type AppDeps, createApp } from '../src/api/http/hono-app.js';
import type { Identified, PendingIdentification } from '../src/app/use-cases/identification/identification.js';
import type { IssuanceDeps } from '../src/app/use-cases/issuance/issuer.js';
import { ClaveAdapter } from '../src/infrastructure/clave/clave.adapter.js';
import { MemoryOneTimeStore } from '../src/infrastructure/memory/one-time-store.js';

const GATEWAY = 'https://clave.example.org';
const RETURN_URL = 'https://comun.example.org/comun/api/public/clave/response';
const [dir, otherDir] = [0, 1].map(() => mkdtempSync(join(tmpdir(), 'comun-clave-')));
const [keys, otherKeys] = [claveKeys(dir), claveKeys(otherDir)];
after(() => [dir, otherDir].forEach((path) => rmSync(path, { recursive: true })));

const provider = new ClaveAdapter({
    url: `${GATEWAY}/Proxy2/ServiceProvider`,
    provider: 'P0000000A_X00000000',
    credentials: keys.provider,
    gatewayCertificate: keys.gateway,
    returnUrl: RETURN_URL,
});

let identified: MemoryOneTimeStore<Identified>;
let app: ReturnType<typeof createApp>;
let logged: string[];

beforeEach((test) => {
    logged = [];
    const { mock } = test as TestContext;
    for (const level of ['log', 'warn', 'error'] as const) {
        mock.method(console, level, (...args: unknown[]) => void logged.push(args.map(String).join(' ')));
    }
    identified = new MemoryOneTimeStore<Identified>(300);
    const identification = {
        provider,
        pending: new MemoryOneTimeStore<PendingIdentification>(600),
        identified,
    };
    const issuance = { identification } as unknown as IssuanceDeps;
    app = createApp({ issuance } as AppDeps);
});

/** Como el navegador: la petición, y lo que hace falta para contestarla. */
const start = async () => {
    const response = await app.request('/api/public/clave/start', { method: 'POST' });
    assert.equal(response.status, 200);
    const { url, fields } = (await response.json()) as { url: string; fields: Record<string, string> };
    const { requestId, returnUrl } = readRequest(fields.SAMLRequest, keys.provider);
    const answer: Answer = { requestId, returnUrl, issuer: GATEWAY, idNumber: '99999999R' };
    return { url, answer, relay: fields.RelayState, cookie: response.headers.get('set-cookie')! };
};
const respond = async (xml: string, relay: string) => {
    const body = new URLSearchParams({ SAMLResponse: Buffer.from(xml).toString('base64'), RelayState: relay });
    const response = await app.request('/api/public/clave/response', { method: 'POST', body });
    assert.equal(response.status, 303);
    return response.headers.get('location')!.replace('/comun/public/certificate', '');
};
const signed = (answer: Answer) => sign(responseXml(answer), keys.gateway);

const FAILED = '#error=failed';

describe('identifying with Cl@ve', () => {
    it('goes back to the page that started, and only to those it knows', async () => {
        for (const [page, expected] of [
            ['signature', '/comun/public/signature'],
            ['https://other.example.org', '/comun/public/certificate'],
        ]) {
            for (const idNumber of ['99999999R', undefined]) {
                const started = await app.request('/api/public/clave/start', {
                    method: 'POST',
                    body: JSON.stringify({ page }),
                });
                const { fields } = (await started.json()) as { fields: Record<string, string> };
                const request = readRequest(fields.SAMLRequest, keys.provider);
                const SAMLResponse = Buffer.from(signed({ ...request, issuer: GATEWAY, idNumber })).toString('base64');
                const body = new URLSearchParams({ SAMLResponse, RelayState: fields.RelayState });
                const back = await app.request('/api/public/clave/response', { method: 'POST', body });
                assert.equal(back.headers.get('location')!.split('#')[0], expected);
            }
        }
    });

    it('sends a signed request and keeps a secret in the browser', async () => {
        const { url, answer, cookie } = await start();
        assert.equal(url, `${GATEWAY}/Proxy2/ServiceProvider`);
        assert.equal(answer.returnUrl, RETURN_URL);
        for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/comun/api/public']) {
            assert.ok(cookie.includes(flag), flag);
        }
    });

    it('accepts who Cl@ve identifies, with a DNI or a NIE', async () => {
        for (const idNumber of ['99999999R', 'X0000000T']) {
            const { answer, relay } = await start();
            assert.match(await respond(signed({ ...answer, idNumber }), relay), /^#code=[\w-]{43}$/);
        }
        const high = await start();
        assert.match(await respond(signed({ ...high.answer, level: 'high' }), high.relay), /^#code=/);
    });

    it('accepts encrypted data', async () => {
        const { answer, relay } = await start();
        const xml = responseXml(answer);
        const assertion = /<saml2:Assertion .*<\/saml2:Assertion>/.exec(xml)![0];
        const namespace = '<saml2:Assertion xmlns:saml2="urn:oasis:names:tc:SAML:2.0:assertion" ';
        const certificate = new X509Certificate(keys.provider);
        const encrypted = await new Promise<string>((resolve, reject) =>
            encrypt(
                assertion.replace('<saml2:Assertion ', namespace),
                {
                    rsa_pub: certificate.publicKey.export({ type: 'spki', format: 'pem' }) as string,
                    pem: certificate.toString(),
                    encryptionAlgorithm: 'http://www.w3.org/2009/xmlenc11#aes256-gcm',
                    keyEncryptionAlgorithm: 'http://www.w3.org/2001/04/xmlenc#rsa-oaep-mgf1p',
                },
                (error, result) => (error ? reject(error) : resolve(result)),
            ),
        );
        const wrapped = xml.replace(assertion, `<saml2:EncryptedAssertion>${encrypted}</saml2:EncryptedAssertion>`);
        assert.match(await respond(sign(wrapped, keys.gateway), relay), /^#code=/);
    });

    it('rejects a response that is altered, unsigned or from someone else', async () => {
        const forged: Record<string, (answer: Answer) => string> = {
            'another person': (answer) => signed(answer).replaceAll('99999999R', '00000000T'),
            unsigned: responseXml,
            // El certificado que va dentro es el de quien firma, y no el de la pasarela.
            'another signer': (answer) => sign(responseXml(answer), otherKeys.gateway),
            'a second assertion': (answer) => {
                const extra = /<saml2:Assertion .*<\/saml2:Assertion>/.exec(
                    responseXml({ ...answer, idNumber: '00000000T' }),
                )![0];
                return signed(answer).replace('<saml2:Assertion ', `${extra}<saml2:Assertion `);
            },
            'a wrapped response': (answer) =>
                responseXml({ ...answer, idNumber: '00000000T' }).replace(
                    '</saml2p:Response>',
                    `<saml2p:Extensions>${signed(answer)}</saml2p:Extensions></saml2p:Response>`,
                ),
            'another issuer': (answer) => signed({ ...answer, issuer: 'https://other.example.org' }),
            nonsense: () => 'nope',
        };
        for (const [name, forge] of Object.entries(forged)) {
            const { answer, relay } = await start();
            assert.equal(await respond(forge(answer), relay), FAILED, name);
        }
    });

    it('rejects a response that is repeated, expired, or for another request or service', async () => {
        const { answer, relay } = await start();
        const xml = signed(answer);
        assert.match(await respond(xml, relay), /^#code=/);
        assert.equal(await respond(xml, relay), FAILED, 'repeated');
        const next = await start();
        assert.equal(await respond(xml, next.relay), FAILED, 'repeated in another request');

        const hour = 3_600_000;
        const changes: Record<string, Partial<Answer>> = {
            expired: { now: new Date(Date.now() - hour) },
            'not yet valid': { now: new Date(Date.now() + hour) },
            'another request': { requestId: '_other' },
            'another service': { returnUrl: 'https://other.example.org/response' },
        };
        for (const [name, change] of Object.entries(changes)) {
            const { answer, relay } = await start();
            assert.equal(await respond(signed({ ...answer, ...change }), relay), FAILED, name);
        }
    });

    it('rejects who cancels, a low level and an identifier that is not a DNI or NIE', async () => {
        for (const change of [{ idNumber: undefined }, { level: 'low' }, { idNumber: 'SE/ES/194911172296' }]) {
            const { answer, relay } = await start();
            assert.equal(await respond(signed({ ...answer, ...change }), relay), FAILED, JSON.stringify(change));
        }
        // Un error firmado no pasa por bueno con un estado falso delante, en lo que no cubre la firma.
        const { answer, relay } = await start();
        const cancelled = signed({ ...answer, idNumber: undefined });
        const success = '<!-- <saml2p:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/> -->';
        assert.equal(await respond(success + cancelled, relay), FAILED);
    });

    it('lets anyone in with their own name, and writes nothing about them', async () => {
        const { answer, relay } = await start();
        const back = await respond(signed({ ...answer, idNumber: '12345678Z', name: 'ELENA  RUIZ GÓMEZ' }), relay);
        assert.deepEqual(identified.take(back.replace('#code=', ''))!.person, {
            idNumber: '12345678Z',
            name: 'ELENA RUIZ GÓMEZ',
        });
        for (const wrong of [{ level: 'low' }, { name: ' ' }]) {
            const failed = await start();
            assert.equal(await respond(signed({ ...failed.answer, ...wrong }), failed.relay), FAILED);
        }
        assert.equal(logged.length, 2);
        assert.doesNotMatch(logged.join('\n'), /12345678Z|99999999R|elena|saml/i);
    });
});

describe('without Cl@ve', () => {
    it('identifies nobody', async () => {
        app = createApp({ issuance: null } as AppDeps);
        assert.equal((await app.request('/api/public/clave/start', { method: 'POST' })).status, 503);
    });
});
