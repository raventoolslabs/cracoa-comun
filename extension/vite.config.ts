import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import wallet from './package.json' with { type: 'json' };

// Pública. Fija el identificador de la extensión: sin ella sale de la ruta de la carpeta, y al moverla Chrome la tomaría por
// otra y se perdería la identidad.
// prettier-ignore
const KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA21/S9IQGjok/NwfKjwwY+z8bfAOkJUpkWeNdpHz5DdsC10NdfbAD9CrdbGpkQFv1N1O4xX6+re8JiM2HI3XU6O6nzydXHWujQ/hgRZvzHUnBCHZ59GOGaDKEZAk0E5vHcNBXnXszEG/eyxLsR8+OyYQ88Io7mao+0RPx/0rZG6vv6gF/mJdQOTq2+3GpqOJpLpRzrEEdSjEjFXDK9HST6+VgpB/c1OLltVIL+LSov7bgIzbgb+jfp5L4iueq0fAWVPmbByOFJFcP0NhR5ca2Zdp69XPtqj6RRgPBKcPzol4wgKtwTw6+cU0p76u8XIUprx31ZHenG3cxB9apTcidEQIDAQAB';

// El dominio público queda fijo al compilar: la cartera no actúa en ningún otro, tampoco en el de Cracoa.
const manifest = (publicUrl: string): Plugin => ({
    name: 'manifest',
    generateBundle() {
        const { protocol, hostname } = new URL(publicUrl);
        const matches = [`${protocol}//${hostname}/*`];
        const contents = {
            manifest_version: 3,
            key: KEY,
            name: 'Cartera Común (prueba, sin validez legal)',
            description: 'Tu identidad y tu firma en Cracoa Común, con organismos simulados.',
            version: wallet.version,
            minimum_chrome_version: '120',
            icons: { 128: 'icon-128.png' },
            action: { default_title: 'Cartera Común', default_popup: 'index.html' },
            background: { service_worker: 'background.js', type: 'module' },
            permissions: ['storage', 'alarms'],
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
