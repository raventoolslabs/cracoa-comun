'use client';

import { createContext, useContext } from 'react';
import type { Registry } from '../../lib/admin';

export const RegistryContext = createContext<{ registry: Registry; reload: () => Promise<void> } | null>(null);

/** El registro ya leído: el marco no pinta la página hasta tenerlo. */
export const useRegistry = () => useContext(RegistryContext)!;
