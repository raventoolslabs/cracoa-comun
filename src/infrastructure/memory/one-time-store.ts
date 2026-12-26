import { randomBytes } from 'node:crypto';
import type { OneTimeStore } from '../../app/ports/one-time-store.port.js';

const MAX_ENTRIES = 10_000;

// ponytail: en memoria, porque hay un solo backend; con varios, una tabla o Redis. Al reiniciar hay que pedirlo otra vez.
export class MemoryOneTimeStore<T> implements OneTimeStore<T> {
    private readonly entries = new Map<string, { value: T; expiresAt: number }>();

    constructor(private readonly seconds: number) {}

    issue(value: T, code = randomBytes(32).toString('base64url')): string {
        this.entries.delete(code);
        // Todos duran lo mismo: los primeros son los más antiguos.
        for (const [first, { expiresAt }] of this.entries) {
            if (expiresAt > Date.now() && this.entries.size < MAX_ENTRIES) break;
            this.entries.delete(first);
        }
        this.entries.set(code, { value, expiresAt: Date.now() + this.seconds * 1000 });
        return code;
    }

    has(code: string): boolean {
        const entry = this.entries.get(code);
        return entry !== undefined && entry.expiresAt > Date.now();
    }

    peek(code: string): T | null {
        return this.has(code) ? this.entries.get(code)!.value : null;
    }

    take(code: string): T | null {
        const value = this.peek(code);
        this.entries.delete(code);
        return value;
    }
}
