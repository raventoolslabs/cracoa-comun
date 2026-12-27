'use client';

import { useEffect, useId, useRef } from 'react';

// Las piezas de Cracoa (su packages/ui) en pequeño, para la web y la extensión: @cracoa/ui no se publica.
const BUTTON = {
    primary: 'bg-primary text-primary-ink hover:bg-primary-hover font-medium',
    secondary: 'border border-line bg-canvas text-ink hover:bg-surface',
    danger: 'bg-danger text-danger-ink hover:bg-danger-hover font-medium',
    clave: 'border-2 border-clave bg-white text-clave-ink hover:bg-clave-soft font-medium',
};

const buttonClass = (variant: keyof typeof BUTTON, className: string) =>
    `inline-flex h-10 items-center justify-center gap-2 rounded-[10px] px-4 text-sm disabled:opacity-50 ${BUTTON[variant]} ${className}`;

export function Button({
    variant = 'secondary',
    className = '',
    ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTON }) {
    return <button type="button" className={buttonClass(variant, className)} {...props} />;
}

/** Un enlace con aspecto de botón. */
export const ButtonLink = ({
    variant = 'secondary',
    className = '',
    ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: keyof typeof BUTTON }) => (
    <a className={buttonClass(variant, className)} {...props} />
);

const PILL = {
    brand: 'text-brand-deep bg-brand/10 border-brand/25',
    neutral: 'text-ink-mute bg-surface-2 border-line',
    warning: 'text-warning bg-warning/10 border-warning/25',
    danger: 'text-danger bg-danger/10 border-danger/25',
};

export const Pill = ({ tone = 'neutral', children }: { tone?: keyof typeof PILL; children: React.ReactNode }) => (
    <span
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium ${PILL[tone]}`}
    >
        {children}
    </span>
);

export const Alert = ({ children }: { children: React.ReactNode }) => (
    <p role="alert" className="rounded-xl border border-danger/25 bg-danger/10 px-4 py-3 text-sm text-danger">
        {children}
    </p>
);

const Svg = ({ children, size = 16 }: { children: React.ReactNode; size?: number }) => (
    <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="flex-none"
    >
        {children}
    </svg>
);

// Un sello con una marca de verificación: el certificado que se comprueba.
export const ComunIcon = () => (
    <span className="text-brand">
        <Svg size={28}>
            <circle cx="12" cy="9" r="6" />
            <path d="M9.5 9l1.8 1.8L14.5 7.5" />
            <path d="M8.5 14L7 21l5-2.5 5 2.5-1.5-7" />
        </Svg>
    </span>
);

const ICONS = {
    left: 'M15 6l-6 6 6 6',
    right: 'M9 6l6 6-6 6',
    down: 'M6 9l6 6 6-6',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    cross: 'M6 6l12 12M18 6L6 18',
    clock: 'M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0M12 7v5l3 2',
    ban: 'M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0M5.7 5.7l12.6 12.6',
    download: 'M12 4v11M7 10.5l5 5l5-5M5 20h14',
    wallet: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 7a2 2 0 0 1 2-2h10v2M16 13.5h.01',
    offline: 'M3 3l18 18M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-3.4-2.2M8.5 16a5 5 0 0 1 7 0M12 20h.01',
};

/** De trazo, con el color del texto. */
export const Icon = ({ name, size = 18 }: { name: keyof typeof ICONS; size?: number }) => (
    <Svg size={size}>
        <path d={ICONS[name]} />
    </Svg>
);

const INPUT =
    'w-full rounded-[10px] border border-line bg-canvas px-3 text-ink placeholder:text-ink-mute focus:border-brand focus:outline-none [&[readonly]]:bg-surface-2 aria-invalid:border-danger';
const CONTROL = `h-10 text-sm ${INPUT}`;
const LARGE = `h-12 text-base ${INPUT}`;

/**
 * Un campo de formulario con su etiqueta. Con options, un desplegable; con code, para copiar un código a mano; con large, del
 * alto de los de contraseña.
 */
export function Field({
    label,
    hint,
    options,
    code,
    large,
    ...props
}: {
    label: string;
    hint?: string;
    code?: boolean;
    large?: boolean;
    options?: readonly { value: string; label: string }[];
} & React.InputHTMLAttributes<HTMLInputElement>) {
    const id = useId();
    const described = hint ? `${id}-hint` : undefined;

    return (
        <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={id} className="text-sm font-medium text-ink">
                {label}
            </label>
            {options ? (
                <select id={id} name={props.name} required={props.required} className={CONTROL}>
                    {options.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
            ) : (
                <input
                    id={id}
                    aria-describedby={described}
                    {...(code && { autoComplete: 'off', autoCapitalize: 'characters', spellCheck: false })}
                    className={`${code ? `font-mono ${LARGE}` : large || props.type === 'password' ? LARGE : CONTROL} file:mr-3 file:h-full file:border-0 file:bg-transparent file:p-0 file:text-sm file:font-medium file:text-brand`}
                    {...props}
                />
            )}
            {hint && (
                <span id={described} className="text-[13px] leading-normal text-ink-mute">
                    {hint}
                </span>
            )}
        </div>
    );
}

/** El título de lo que sustituye a la pantalla anterior: el foco va a él para que un lector de pantalla lo anuncie. */
export function Heading({ children, className }: { children: string; className: string }) {
    const ref = useRef<HTMLHeadingElement>(null);
    useEffect(() => ref.current?.focus(), []);

    return (
        <h1 ref={ref} tabIndex={-1} className={`font-semibold text-balance outline-none ${className}`}>
            {children}
        </h1>
    );
}

/** El estado de un resultado, en grande. */
export const Badge = ({ tone, icon }: { tone: keyof typeof PILL; icon: keyof typeof ICONS }) => (
    <span className={`flex size-11 flex-none items-center justify-center rounded-full border sm:size-14 ${PILL[tone]}`}>
        <Icon name={icon} size={24} />
    </span>
);

export type OutcomeProps = React.ComponentProps<typeof Badge> & {
    title: string;
    text: string;
    action: React.ReactNode;
};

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

// <dialog> nativo: foco atrapado, Esc y fondo sin código propio.
export function Modal({
    open,
    onClose,
    title,
    size = 'md',
    children,
}: {
    open: boolean;
    onClose: () => void;
    title: string;
    size?: 'md' | 'lg';
    children: React.ReactNode;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        if (open && !ref.current?.open) ref.current?.showModal();
        if (!open) ref.current?.close();
    }, [open]);

    return (
        <dialog
            ref={ref}
            onClose={onClose}
            aria-label={title}
            className={`m-auto w-[calc(100%-2rem)] rounded-[18px] bg-canvas p-0 text-ink shadow-2xl backdrop:bg-ink/45 ${size === 'lg' ? 'max-w-[600px]' : 'max-w-[440px]'}`}
        >
            {open && children}
        </dialog>
    );
}

export const ModalFooter = ({ children }: { children: React.ReactNode }) => (
    <div className="flex flex-wrap items-center justify-end gap-2.5 px-6 pt-[18px] pb-[22px] *:flex-1 sm:*:flex-none">
        {children}
    </div>
);
