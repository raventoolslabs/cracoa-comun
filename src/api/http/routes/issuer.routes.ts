import {
    CONFIGURATION_ID,
    type Credential,
    PRE_AUTHORIZED_CODE,
    SIGNATURE_ID,
    type SignatureCredential,
} from '@comun/core/issuance';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie } from 'hono/cookie';
import { z } from 'zod';
import { BROWSER_COOKIE } from './clave.routes.js';
import { CreateOfferHandler } from '../../../app/use-cases/issuance/create-offer.handler.js';
import { IssueCertificateHandler } from '../../../app/use-cases/issuance/issue-certificate.handler.js';
import type { IssuanceDeps } from '../../../app/use-cases/issuance/issuer.js';
import { IssueSignatureHandler } from '../../../app/use-cases/signature/issue-signature.handler.js';
import { OpenSignatureHandler } from '../../../app/use-cases/signature/open-signature.handler.js';
import { RevokeSignatureHandler } from '../../../app/use-cases/signature/revoke-signature.handler.js';
import type { Resident } from '../../../domain/entities/certificate.js';
import { isoDay } from '../../../domain/entities/announcement.js';
import { IssuanceError, ValidationError } from '../../../domain/errors.js';
import { TOKEN_SECONDS } from '../../../app/config.js';

const codeBody = z.object({ code: z.string().max(100) });
// Sin credential_identifier: hay un certificado por configuración.
const credentialBody = z.object({
    credential_configuration_id: z.string(),
    proofs: z.object({ jwt: z.array(z.string()).length(1) }),
});

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

const json = (c: Context) => c.req.json().catch(() => null);

/** El código de quien se ha identificado y el secreto de su navegador. */
const identityIn = async (c: Context): Promise<[string, string | undefined]> => {
    const body = codeBody.safeParse(await json(c));
    if (!body.success) throw new ValidationError('Falta el código.');
    return [body.data.code, getCookie(c, BROWSER_COOKIE)];
};
const personOf = ({ idNumber, name }: Resident) => ({ idNumber, name });

const BINDING = {
    cryptographic_binding_methods_supported: ['jwk'],
    proof_types_supported: { jwt: { proof_signing_alg_values_supported: ['ML-DSA-65'] } },
};

/**
 * El emisor, con lo mínimo de OpenID4VCI 1.0: código pre-autorizado, nonce y entrega inmediata. Sus metadatos se piden en
 * /.well-known, fuera de /comun, y web/next.config.ts redirige aquí.
 */
export const issuerRoutes = (deps: IssuanceDeps | null) => {
    const routes = new Hono().use(bodyLimit({ maxSize: 16_384 })).use(async (c, next) => {
        await next();
        c.header('Cache-Control', 'no-store');
    });
    if (!deps) {
        return routes.all('*', () => {
            throw new IssuanceError('temporarily_unavailable', 'COMUN_ISSUER or COMUN_CLAVE_URL is not set');
        });
    }

    const { issuerUrl, offers, tokens, nonces } = deps;
    const createOffer = new CreateOfferHandler(deps);
    const issue = new IssueCertificateHandler(deps);
    const openSignature = new OpenSignatureHandler(deps);
    const issueSignature = new IssueSignatureHandler(deps);
    const revokeSignature = new RevokeSignatureHandler(deps);

    return routes
        .get('/openid-credential-issuer', (c) =>
            c.json({
                credential_issuer: issuerUrl,
                credential_endpoint: `${issuerUrl}/credential`,
                nonce_endpoint: `${issuerUrl}/nonce`,
                credential_configurations_supported: {
                    [CONFIGURATION_ID]: {
                        // Propio: docs/formato-arbol.md.
                        format: 'comun-tree',
                        ...BINDING,
                        credential_metadata: {
                            display: [{ name: 'Certificado de empadronamiento', locale: 'es' }],
                        },
                    },
                    [SIGNATURE_ID]: {
                        // Propio también: docs/firma.md.
                        format: 'comun-x509',
                        ...BINDING,
                        credential_metadata: { display: [{ name: 'Certificado de firma', locale: 'es' }] },
                    },
                },
            }),
        )
        .get('/oauth-authorization-server', (c) =>
            c.json({
                issuer: issuerUrl,
                token_endpoint: `${issuerUrl}/token`,
                response_types_supported: [],
                grant_types_supported: [PRE_AUTHORIZED_CODE],
                token_endpoint_auth_methods_supported: ['none'],
                'pre-authorized_grant_anonymous_access_supported': true,
            }),
        )
        .post('/offers', async (c) => {
            const { resident, offer } = await createOffer.execute(...(await identityIn(c)));
            return c.json({ offer, resident: personOf(resident) }, 201);
        })
        .post('/signatures', async (c) => {
            const { resident, current, offer, revocation } = await openSignature.execute(...(await identityIn(c)));
            const signature = current && {
                since: isoDay(current.capturedOn),
                expires_at: current.expiresAt.getTime() / 1000,
            };
            return c.json({ resident: personOf(resident), signature, offer, revocation }, 201);
        })
        .post('/signatures/revocation', async (c) => {
            await revokeSignature.execute(...(await identityIn(c)));
            return c.json({ revoked: true });
        })
        .post('/token', async (c) => {
            const form = await c.req.parseBody().catch(() => null);
            if (!form?.grant_type) throw new IssuanceError('invalid_request');
            if (form.grant_type !== PRE_AUTHORIZED_CODE) throw new IssuanceError('unsupported_grant_type');
            const code = form['pre-authorized_code'];
            if (typeof code !== 'string') throw new IssuanceError('invalid_request');

            const grant = offers.take(code);
            if (!grant) throw new IssuanceError('invalid_grant');
            return c.json({
                access_token: tokens.issue(grant),
                token_type: 'Bearer',
                expires_in: TOKEN_SECONDS,
            });
        })
        .post('/nonce', (c) => c.json({ c_nonce: nonces.issue(true) }))
        .post('/credential', async (c) => {
            const token = /^Bearer ([\w-]+)$/i.exec(c.req.header('Authorization') ?? '')?.[1];
            if (!token) throw new IssuanceError('invalid_token');
            const body = credentialBody.safeParse(await json(c));
            if (!body.success) throw new IssuanceError('invalid_credential_request');
            const { credential_configuration_id, proofs } = body.data;
            const request = { token, proof: proofs.jwt[0] };
            if (credential_configuration_id === SIGNATURE_ID) {
                const credential: SignatureCredential = { certificate: base64(await issueSignature.execute(request)) };
                return c.json({ credentials: [{ credential }] });
            }
            if (credential_configuration_id !== CONFIGURATION_ID) {
                throw new IssuanceError('unknown_credential_configuration');
            }

            const { certificate, organism, csv, pdf } = await issue.execute(request);
            const credential: Credential = {
                csv,
                organism,
                expires_at: certificate.expiresAt.getTime() / 1000,
                fields: certificate.fields.map(({ salt, ...field }) => ({ ...field, salt: base64(salt) })),
                signature: base64(certificate.signature),
                pdf: base64(pdf),
            };
            return c.json({ credentials: [{ credential }] });
        });
};
