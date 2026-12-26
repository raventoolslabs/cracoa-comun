import type { ComponentProps, ReactNode } from 'react';
import { Badge, Heading } from '@comun/ui/components';

export type OutcomeProps = ComponentProps<typeof Badge> & { title: string; text: string; action: ReactNode };

/** Cómo ha acabado algo, con lo que se puede hacer ahora. */
export const Outcome = ({ tone, icon, title, text, action }: OutcomeProps) => (
    <div className="flex gap-4">
        <Badge tone={tone} icon={icon} />
        <div className="min-w-0">
            <Heading className="text-[26px] leading-[1.15] sm:text-3xl">{title}</Heading>
            <p className="mt-2 max-w-[520px] text-[15px] leading-relaxed text-ink-soft">{text}</p>
            <div className="mt-4 flex flex-wrap gap-2.5">{action}</div>
        </div>
    </div>
);
