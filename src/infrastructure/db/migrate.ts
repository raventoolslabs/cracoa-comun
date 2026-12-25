import { readFile } from 'fs/promises';
import pg from 'pg';

// Junto a este fichero en src (tsx) y en dist (lo copia el build).
export const migrate = async (pool: pg.Pool) => {
    await pool.query(await readFile(new URL('./scripts/sql/init.sql', import.meta.url), 'utf8'));
};
