import { createContext, useContext } from 'react';

/** Lets HUD buttons reach the shell (e.g. the back-to-library button) without prop drilling. */
export const ShellContext = createContext<{ onExit: () => void }>({ onExit: () => {} });
export const useShell = () => useContext(ShellContext);
