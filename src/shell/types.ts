/**
 * The contract between the Galaxy Games shell and each game.
 *
 * A game is a React component that fills its parent box. The library only shows each game's
 * preview GIF; a game's code is downloaded and the component mounted the first time it is opened.
 * After that it stays mounted (hidden behind its card, `active: false`) so it keeps its state if
 * the player opens it again.
 */
import type { ComponentType } from 'react';

export interface GameProps {
  /** true when the game fills the screen and has the player's attention; false once it is closed. */
  active: boolean;
  /**
   * false once the game has shrunk back behind its card: stop rendering to save power.
   * (It stays true during the shrink animation, so the game keeps drawing while it is on screen.)
   */
  visible: boolean;
  /** Ask the shell to return to the library. */
  onExit: () => void;
}

export interface GameMeta {
  /** URL-safe id, used in the address (#/play/<id>) and as the localStorage key prefix. */
  id: string;
  title: string;
  tagline: string;
  description: string;
  /** Short tags shown on the library card. */
  tags: string[];
  /** Accent colour for the card glow. */
  accent: string;
  /**
   * URL of the animated card preview (import it: `import preview from './preview.gif'`).
   * Recorded at 16:10 by `npm run previews` (scripts/capture-previews.mjs).
   */
  preview: string;
}

export interface GameEntry extends GameMeta {
  /** The game itself; lazy-loaded so each game is its own code chunk. */
  Component: ComponentType<GameProps>;
}
