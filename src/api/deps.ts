import pg from 'pg';
import { createCracoa } from '@raventoolslabs/cracoa-app-kit/server';
import { AppDeps } from './http/hono-app.js';
import { ConfirmAnchorsHandler } from '../app/use-cases/bulletin/confirm-anchors.handler.js';
import { PublishAnnouncementsHandler } from '../app/use-cases/bulletin/publish-announcements.handler.js';
import { OpenTimestampsAdapter } from '../infrastructure/anchor/opentimestamps.adapter.js';
import { APP_SLUG, Config } from '../app/config.js';
import { BesuAdapter } from '../infrastructure/chain/besu.adapter.js';
import { PgAnnouncementRepository } from '../infrastructure/db/repositories/announcement.repository.js';
import { PgItemRepository } from '../infrastructure/db/repositories/item.repository.js';
import { FileKeyStore } from '../infrastructure/keys/file-key-store.js';
import { PdfAnnouncementPrinter } from '../infrastructure/pdf/announcement.printer.js';

// El único sitio donde se juntan las implementaciones de verdad.
export const appDeps = (config: Config, pool: pg.Pool): AppDeps => {
    const cracoa = createCracoa({ apiUrl: config.cracoaApiUrl, slug: APP_SLUG, secret: config.appSecret });
    const keys = new FileKeyStore(config.keysPath);

    return {
        items: new PgItemRepository(pool),
        announcements: new PgAnnouncementRepository(pool),
        chain: new BesuAdapter(config.besuUrl, keys),
        keys,
        adminOrganization: config.adminOrganization,
        auth: cracoa.auth,
        mcpAuth: cracoa.mcpAuth,
        completion: (session) => ({
            complete: async (input) => (await cracoa.complete(session, input)).text,
        }),
    };
};

/** Lo que el boletín hace solo, cada cierto tiempo. */
export const bulletinTasks = ({ announcements, chain, keys, adminOrganization }: AppDeps, publicUrl: string) => {
    const timestamper = new OpenTimestampsAdapter();

    return {
        publish: new PublishAnnouncementsHandler({
            organization: adminOrganization,
            announcements,
            chain,
            keys,
            printer: new PdfAnnouncementPrinter(publicUrl),
            timestamper,
            urlOf: (documentId) => new URL(`/comun/api/public/announcements/${documentId}/pdf`, publicUrl).href,
        }),
        confirmAnchors: new ConfirmAnchorsHandler(adminOrganization, announcements, timestamper),
    };
};
