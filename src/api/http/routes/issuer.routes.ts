import { CONFIGURATION_ID, type Credential, PRE_AUTHORIZED_CODE } from '@comun/core/issuance';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie } from 'hono/cookie';
import { z } from 'zod';
import { BROWSER_COOKIE } from './clave.routes.js';
import { CreateOfferHandler } from '../../../app/use-cases/issuance/create-offer.handler.js';
import { IssueCertificateHandler } from '../../../app/use-cases/issuance/issue-certificate.handler.js';
import type { IssuanceDeps } from '../../../app/use-cases/issuance/issuer.js';
import { IssuanceError, ValidationError } from '../../../domain/errors.js';
import { TOKEN_SECONDS } from '../../../app/config.js';

const offerBody = z.union([z.object({ code: z.string().max(100) }), z.object({ idNumber: z.string().max(20) })]);
// Sin credential_identifier: solo hay un tipo de certificado, y se pide por su configuración.
const credentialBody = z.object({
    credential_configuration_id: z.string(),
    proofs: z.object({ jwt: z.array(z.string()).length(1) }),
});

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

const json = (c: Context) => c.req.json().catch(() => null);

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
            throw new IssuanceError('temporarily_unavailable', 'COMUN_ISSUER is not set');
        });
    }

    const { issuerUrl, residents, offers, tokens, nonces } = deps;
    const createOffer = new CreateOfferHandler(deps);
    const issue = new IssueCertificateHandler(deps);

    return (
        routes
            .get('/openid-credential-issuer', (c) =>
                c.json({
                    credential_issuer: issuerUrl,
                    credential_endpoint: `${issuerUrl}/credential`,
                    nonce_endpoint: `${issuerUrl}/nonce`,
                    credential_configurations_supported: {
                        [CONFIGURATION_ID]: {
                            // Propio: docs/formato-arbol.md.
                            format: 'comun-tree',
                            cryptographic_binding_methods_supported: ['jwk'],
                            proof_types_supported: { jwt: { proof_signing_alg_values_supported: ['ML-DSA-65'] } },
                            credential_metadata: {
                                display: [{ name: 'Certificado de empadronamiento', locale: 'es' }],
                            },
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
            // El login falso: se elige quién se es. Se borra al cambiar la pantalla (COMUN-44).
            .get('/residents', async (c) =>
                c.json({ residents: (await residents.list()).map(({ idNumber, name }) => ({ idNumber, name })) }),
            )
            .post('/offers', async (c) => {
                const body = offerBody.safeParse(await json(c));
                if (!body.success) throw new ValidationError('Falta la persona.');
                if ('idNumber' in body.data) return c.json(await createOffer.execute(body.data.idNumber), 201);

                const { resident, offer } = await createOffer.identified(body.data.code, getCookie(c, BROWSER_COOKIE));
                return c.json({ offer, resident: { idNumber: resident.idNumber, name: resident.name } }, 201);
            })
            .post('/token', async (c) => {
                const form = await c.req.parseBody().catch(() => null);
                if (!form?.grant_type) throw new IssuanceError('invalid_request');
                if (form.grant_type !== PRE_AUTHORIZED_CODE) throw new IssuanceError('unsupported_grant_type');
                const code = form['pre-authorized_code'];
                if (typeof code !== 'string') throw new IssuanceError('invalid_request');

                const idNumber = offers.take(code);
                if (!idNumber) throw new IssuanceError('invalid_grant');
                return c.json({
                    access_token: tokens.issue(idNumber),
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
                if (credential_configuration_id !== CONFIGURATION_ID) {
                    throw new IssuanceError('unknown_credential_configuration');
                }

                const { certificate, organism, csv, pdf } = await issue.execute({ token, proof: proofs.jwt[0] });
                const credential: Credential = {
                    csv,
                    organism,
                    expires_at: certificate.expiresAt.getTime() / 1000,
                    fields: certificate.fields.map(({ salt, ...field }) => ({ ...field, salt: base64(salt) })),
                    signature: base64(certificate.signature),
                    pdf: base64(pdf),
                };
                return c.json({ credentials: [{ credential }] });
            })
    );
};
