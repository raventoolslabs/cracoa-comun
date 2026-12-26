import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

// El dominio público queda fijo al compilar: la cartera no actúa en ningún otro, tampoco en el de Cracoa.
const manifest = (publicUrl: string): Plugin => ({
    name: 'manifest',
    generateBundle() {
        const { protocol, hostname } = new URL(publicUrl);
        const matches = [`${protocol}//${hostname}/*`];
        const contents = {
            manifest_version: 3,
            name: 'Cartera Común (prueba, sin validez legal)',
            description: 'Guarda y comparte certificados simulados de Cracoa Común.',
            version: '0.1.0',
            minimum_chrome_version: '120',
            icons: { 128: 'icon-128.png' },
            action: { default_title: 'Cartera Común', default_popup: 'index.html' },
            background: { service_worker: 'background.js', type: 'module' },
            permissions: ['storage'],
            host_permissions: matches,
            content_scripts: [
                { matches, js: ['page.js'], run_at: 'document_start', world: 'MAIN' },
                { matches, js: ['bridge.js'], run_at: 'document_start' },
            ],
        };
        this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify(contents, null, 4) });
    },
});

export default defineConfig(({ mode }) => {
    const name = 'COMUN_PUBLIC_URL';
    const publicUrl = process.env[name] || loadEnv(mode, '..', name)[name] || 'http://localhost:6302';

    return {
        define: { 'import.meta.env.COMUN_PUBLIC_URL': JSON.stringify(publicUrl) },
        plugins: [react(), tailwindcss(), manifest(publicUrl)],
        build: {
            target: 'chrome120',
            modulePreload: false,
            rollupOptions: {
                // page y bridge no importan nada: Chrome no los carga como módulos.
                input: {
                    index: 'index.html',
                    page: 'src/page.ts',
                    bridge: 'src/bridge.ts',
                    background: 'src/background.ts',
                },
                output: { entryFileNames: '[name].js' },
            },
        },
    };
});
