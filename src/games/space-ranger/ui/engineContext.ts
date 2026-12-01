import { createContext, useContext } from 'react';
import type { Engine } from '../engine/Engine';

/** The running engine, for UI buttons (jump, dock services, launch…). null until it has started. */
export const EngineContext = createContext<Engine | null>(null);
export const useEngine = () => useContext(EngineContext);
