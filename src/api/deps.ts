import { readFileSync } from 'node:fs';
import pg from 'pg';
import { createCracoa } from '@raventoolslabs/cracoa-app-kit/server';
import { issuerUrlOf } from '@comun/core/issuance';
import { AppDeps } from './http/hono-app.js';
import { PublishAnnouncementsHandler } from '../app/use-cases/bulletin/publish-announcements.handler.js';
import { RegisterCertificatesHandler } from '../app/use-cases/issuance/register-certificates.handler.js';
import { APP_SLUG, Config, IDENTIFICATION_SECONDS, LINK_SECONDS, TOKEN_SECONDS } from '../app/config.js';
import { BesuAdapter } from '../infrastructure/chain/besu.adapter.js';
import { ClaveAdapter } from '../infrastructure/clave/clave.adapter.js';
import { PgAnnouncementRepository } from '../infrastructure/db/repositories/announcement.repository.js';
import { PgCertificateRepository } from '../infrastructure/db/repositories/certificate.repository.js';
import { PgProposalRepository } from '../infrastructure/db/repositories/proposal.repository.js';
import { PgSigningCertificateRepository } from '../infrastructure/db/repositories/signing-certificate.repository.js';
import { FileKeyStore } from '../infrastructure/keys/file-key-store.js';
import { MemoryOneTimeStore } from '../infrastructure/memory/one-time-store.js';
import { PdfAnnouncementPrinter } from '../infrastructure/pdf/announcement.printer.js';
import { PdfCertificatePrinter } from '../infrastructure/pdf/certificate.printer.js';
import { ProcessResidenceProver } from '../infrastructure/prover/process-residence-prover.js';
import { FictionalResidents } from '../infrastructure/residents/fictional-residents.js';

// El único sitio donde se juntan las implementaciones de verdad.
export const appDeps = (config: Config, pool: pg.Pool): Omit<AppDeps, 'onConfirmed'> => {
    const cracoa = createCracoa({ apiUrl: config.cracoaApiUrl, slug: APP_SLUG, secret: config.appSecret });
    const keys = new FileKeyStore(config.keysPath);
    const chain = new BesuAdapter(config.besuUrl, keys);
    const certificates = new PgCertificateRepository(pool);
    const { issuer, publicUrl, clave } = config;

    return {
        announcements: new PgAnnouncementRepository(pool),
        certificates,
        prover: config.proverPath ? new ProcessResidenceProver(config.proverPath) : null,
        chain,
        keys,
        tsa: config.tsa,
        proposals: new PgProposalRepository(pool),
        issuance:
            issuer && publicUrl && clave
                ? {
                      organization: config.adminOrganization,
                      issuer,
                      issuerUrl: issuerUrlOf(publicUrl),
                      chain,
                      keys,
                      residents: new FictionalResidents(),
                      identification: {
                          provider: new ClaveAdapter({
                              url: clave.url,
                              provider: clave.provider,
                              credentials: readFileSync(clave.credentialsPath, 'utf8'),
                              gatewayCertificate: readFileSync(clave.gatewayCertificatePath, 'utf8'),
                              returnUrl: new URL('/comun/api/public/clave/response', publicUrl).href,
                          }),
                          pending: new MemoryOneTimeStore(IDENTIFICATION_SECONDS),
                          identified: new MemoryOneTimeStore(TOKEN_SECONDS),
                      },
                      certificates,
                      signings: new PgSigningCertificateRepository(pool),
                      printer: new PdfCertificatePrinter(publicUrl),
                      offers: new MemoryOneTimeStore(TOKEN_SECONDS),
                      tokens: new MemoryOneTimeStore(TOKEN_SECONDS),
                      nonces: new MemoryOneTimeStore(TOKEN_SECONDS),
                  }
                : null,
        presentation: publicUrl
            ? {
                  organization: config.adminOrganization,
                  issuerUrl: issuerUrlOf(publicUrl),
                  certificates,
                  links: new MemoryOneTimeStore(LINK_SECONDS),
                  answers: new MemoryOneTimeStore(LINK_SECONDS),
              }
            : null,
        adminOrganization: config.adminOrganization,
        auth: cracoa.auth,
        mcpAuth: cracoa.mcpAuth,
    };
};

/** Lo que el servidor hace solo, cada cierto tiempo. */
export const backgroundTasks = (
    { announcements, chain, keys, issuance, adminOrganization }: Omit<AppDeps, 'onConfirmed'>,
    publicUrl: string,
) => ({
    publish: new PublishAnnouncementsHandler({
        organization: adminOrganization,
        announcements,
        chain,
        keys,
        printer: new PdfAnnouncementPrinter(publicUrl),
        urlOf: (documentId) => new URL(`/comun/api/public/announcements/${documentId}/pdf`, publicUrl).href,
    }),
    register: issuance && new RegisterCertificatesHandler(issuance),
});
