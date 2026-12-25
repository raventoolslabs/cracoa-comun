'use client';

import { ThemeProvider } from 'next-themes';

// El mismo tema que Cracoa: next-themes lo guarda en localStorage, que es del dominio, así que lo comparten.
export function Providers({ children }: { children: React.ReactNode }) {
    return (
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
            {children}
        </ThemeProvider>
    );
}
