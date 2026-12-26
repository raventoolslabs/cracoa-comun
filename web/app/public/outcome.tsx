'use client';

import { type ComponentProps, type ReactNode, useEffect, useRef } from 'react';
import { Badge } from '@comun/ui/components';

/** El resultado sustituye a lo que había: el foco va a él para que un lector de pantalla lo anuncie. */
export function Heading({ children, className }: { children: string; className: string }) {
    const ref = useRef<HTMLHeadingElement>(null);
    useEffect(() => ref.current?.focus(), []);

    return (
        <h1 ref={ref} tabIndex={-1} className={`font-semibold text-balance outline-none ${className}`}>
            {children}
        </h1>
    );
}

export type OutcomeProps = ComponentProps<typeof Badge> & { title: string; text: string; action: ReactNode };

/** Cómo ha acabado algo, con lo que se puede hacer ahora. */
export const Outcome = ({ tone, icon, title, text, action }: OutcomeProps) => (
    <div className="flex gap-4">
        <Badge tone={tone} icon={icon} />
        <div className="min-w-0">
            <Heading className="text-[26px] leading-[1.15] sm:text-3xl">{title}</Heading>
            <p className="mt-2 max-w-[520px] text-[15px] leading-relaxed text-ink-soft">{text}</p>
            <div className="mt-4">{action}</div>
        </div>
    </div>
);
