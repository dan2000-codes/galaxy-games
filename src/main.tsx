/** App entry point: shared fonts and the Galaxy Games shell (which loads each game). */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Fonts are bundled (no requests to Google Fonts), so everything works fully offline.
import '@fontsource/orbitron/latin-500.css';
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/exo-2/latin-400.css';
import '@fontsource/exo-2/latin-600.css';
import '@fontsource/exo-2/latin-700.css';
import { App } from './shell/App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
