import { Alert, Field } from '@comun/ui/components';
import { MIN_PASSWORD } from '@comun/core/signing';
import { type FormEvent, type ReactNode, useState } from 'react';

/** Un formulario que tarda, porque calcular una clave a partir de una contraseña es lento. `run` dice qué ha fallado. */
export function useSlowForm(run: (form: FormData) => Promise<string | null>) {
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setBusy(true);
        setProblem(null);
        const found = await run(form).catch((error) => {
            console.error(error);
            return 'No se ha podido hacer. Inténtalo otra vez.';
        });
        setProblem(found);
        setBusy(false);
    };
    return { busy, onSubmit, alert: problem && <Alert>{problem}</Alert> };
}

export const Fields = ({ children }: { children: ReactNode }) => (
    <div className="mt-5 flex flex-col gap-4">{children}</div>
);

export const PasswordField = ({ label = 'Contraseña', hint }: { label?: string; hint?: string }) => (
    <Field label={label} name="password" type="password" autoComplete="current-password" required hint={hint} />
);

/** Una contraseña nueva, dos veces. */
export const NewPasswordFields = ({ label, repeat }: { label: string; repeat: string }) => (
    <>
        <Field
            label={label}
            name="next"
            type="password"
            autoComplete="new-password"
            hint={`${MIN_PASSWORD} caracteres o más.`}
        />
        <Field label={repeat} name="repeated" type="password" autoComplete="new-password" />
    </>
);

export const passwordProblem = (form: FormData): string | null => {
    const password = String(form.get('next'));
    if (password.length < MIN_PASSWORD) return `La contraseña tiene que tener ${MIN_PASSWORD} caracteres o más.`;
    return password === form.get('repeated') ? null : 'Las dos contraseñas no son iguales. Escríbelas otra vez.';
};
