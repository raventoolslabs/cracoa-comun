import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isPublicHost, publicPath } from '../web/public-zone.js';

describe('public zone', () => {
    it('recognizes its host whatever the case and the port', () => {
        const url = 'https://comun.example.com';

        for (const host of ['comun.example.com', 'COMUN.example.com', 'comun.example.com:443']) {
            assert.equal(isPublicHost(host, url), true, host);
        }
        for (const host of ['cracoa.example.com', 'comun.example.com.evil.com', 'localhost:6302', '', null]) {
            assert.equal(isPublicHost(host, url), false, String(host));
        }
        // En desarrollo, sin dominio público, no hay zona pública.
        assert.equal(isPublicHost('localhost:6302', ''), false);
    });

    it('only serves what hangs from /public', () => {
        assert.equal(publicPath('/'), '/public');
        for (const path of ['/public', '/public/verify', '/api/public/bulletin', '/icon.svg']) {
            assert.equal(publicPath(path), path);
        }
        for (const path of [
            '/api/registry',
            '/api/public',
            '/api/publicity',
            '/publicity',
            '/organisms',
            '/_next/image',
        ]) {
            assert.equal(publicPath(path), null, path);
        }
    });
});
