import type { Metadata } from 'next';
import { Registry } from './registry';

export const metadata: Metadata = { title: 'Organismos · Cracoa Común' };

export default function OrganismsPage() {
    return (
        <>
            <h1 className="text-[30px] leading-[1.12] font-semibold text-balance sm:text-[38px]">Organismos</h1>
            <p className="mt-3.5 max-w-[620px] text-base leading-relaxed text-ink-soft sm:text-[17px]">
                Quién puede emitir documentos, quién lo certifica y desde cuándo. Puedes consultarlo sin registrarte.
            </p>
            <Registry />
        </>
    );
}
