/**
 * The contract between the Galaxy Games shell and each game.
 *
 * A game is a React component that fills its parent box. The shell always keeps it mounted:
 * while it sits in the library it is a live, shrunk-down preview (`active: false`), and when the
 * player opens it the same instance grows to fill the screen (`active: true`).
 */
import type { ComponentType } from 'react';

export interface GameProps {
  /** true when the game fills the screen and has the player's attention; false while it is a library preview. */
  active: boolean;
  /**
   * false while another game fills the screen and covers this one: stop rendering to save power.
   * (The last frame stays on the canvas, so the card still looks right while it shrinks back.)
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
}

export interface GameEntry extends GameMeta {
  /** The game itself; lazy-loaded so each game is its own code chunk. */
  Component: ComponentType<GameProps>;
}
