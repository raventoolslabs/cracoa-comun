import { Hono, MiddlewareHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { CracoaEnv } from '@raventoolslabs/cracoa-app-kit/server';
import { publicRoutes } from './routes/public.routes.js';
import { claveRoutes } from './routes/clave.routes.js';
import { issuerRoutes } from './routes/issuer.routes.js';
import { presentationRoutes } from './routes/presentation.routes.js';
import { registryRoutes } from './routes/registry.routes.js';
import { handleMcp } from '../mcp/mcp-server.js';
import { AnnouncementRepository } from '../../app/ports/announcement.repository.js';
import { CertificateRepository } from '../../app/ports/certificate.repository.js';
import { Chain } from '../../app/ports/chain.port.js';
import { KeyStore } from '../../app/ports/key-store.port.js';
import { ProposalRepository } from '../../app/ports/proposal.repository.js';
import { ResidenceProver } from '../../app/ports/residence-prover.port.js';
import type { IssuanceDeps } from '../../app/use-cases/issuance/issuer.js';
import type { PresentationDeps } from '../../app/use-cases/presentation/presentation.js';
import {
    ChainUnavailableError,
    IssuanceError,
    LinkExpiredError,
    ProverUnavailableError,
    RegistryRejection,
    TimestampUnavailableError,
    ValidationError,
} from '../../domain/errors.js';

export interface AppDeps {
    announcements: AnnouncementRepository;
    certificates: CertificateRepository;
    // null, si no está el ejecutable: no se comprueban los 3 años en el padrón.
    prover: ResidenceProver | null;
    chain: Chain;
    keys: KeyStore;
    // null, si no hay quien ponga la fecha: no se firman documentos.
    tsa: string | null;
    proposals: ProposalRepository;
    // null, si falta el organismo emisor o Cl@ve: no se emiten certificados.
    issuance: IssuanceDeps | null;
    // null, si falta el dominio público.
    presentation: PresentationDeps | null;
    // Tras la segunda firma: hay algo que anunciar en el boletín.
    onConfirmed: () => void;
    // La organización de Cracoa cuyos administradores llevan el registro.
    adminOrganization: string;
    // La sesión de Cracoa (cracoa.auth) y el token de su agente (cracoa.mcpAuth): los tests ponen los suyos.
    auth: MiddlewareHandler<CracoaEnv>;
    mcpAuth: MiddlewareHandler<CracoaEnv>;
}

const ISSUANCE_STATUS: Record<string, 401 | 503> = { invalid_token: 401, temporarily_unavailable: 503 };

// /api/* lo recibe por /comun/api/* (web/proxy.ts); /mcp solo lo llama Cracoa, por la red interna.
export const createApp = (deps: AppDeps) =>
    new Hono<CracoaEnv>()
        .get('/health', (c) => c.text('ok'))
        .route('/api/registry', registryRoutes(deps))
        .route('/api/public/issuer', issuerRoutes(deps.issuance))
        .route('/api/public/clave', claveRoutes(deps.issuance))
        .route('/api/public/presentations', presentationRoutes(deps.presentation))
        .route('/api/public', publicRoutes(deps))
        .all('/mcp', deps.mcpAuth, (c) => handleMcp(c.req.raw, deps))
        .onError((error, c) => {
            if (error instanceof ValidationError) return c.json({ error: error.message, code: 'VALIDATION' }, 400);
            if (error instanceof LinkExpiredError) return c.json({ error: error.message, code: 'LINK_EXPIRED' }, 410);
            if (error instanceof RegistryRejection) return c.json({ error: error.message, code: error.reason }, 409);
            if (error instanceof IssuanceError) {
                if (error.code === 'temporarily_unavailable') console.error(`Issuer: ${error.message}`);
                return c.json({ error: error.code }, ISSUANCE_STATUS[error.code] ?? 400);
            }
            if (error instanceof ChainUnavailableError) {
                console.error(error.message);
                return c.json({ error: 'La red del registro no responde.', code: 'CHAIN_UNAVAILABLE' }, 503);
            }
            if (error instanceof ProverUnavailableError) {
                return c.json({ error: error.message, code: 'PROVER_UNAVAILABLE' }, 503);
            }
            if (error instanceof TimestampUnavailableError) {
                console.error(`Timestamp: ${error.message}`);
                return c.json({ error: 'No timestamps now', code: 'TIMESTAMP_UNAVAILABLE' }, 503);
            }
            // Los de Hono (cuerpo demasiado grande…) ya traen su respuesta.
            if (error instanceof HTTPException) return error.getResponse();

            console.error(error);
            return c.json({ error: 'Internal server error' }, 500);
        });
