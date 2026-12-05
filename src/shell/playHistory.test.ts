import { describe, expect, it } from 'vitest';
import { orderGames, type PlayHistory } from './playHistory';

const games = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
const ids = (h: PlayHistory) => orderGames(games, h).map((g) => g.id);

describe('library order', () => {
  it('with no history, keeps the usual order', () => {
    expect(ids({})).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('puts the last game played first, then the rest by how often, then the unplayed', () => {
    const h: PlayHistory = {
      b: { last: 100, count: 2 },
      c: { last: 300, count: 1 }, // played last
      d: { last: 200, count: 9 }, // played most
    };
    expect(ids(h)).toEqual(['c', 'd', 'b', 'a', 'e']);
  });

  it('breaks a tie in play count by which was played more recently', () => {
    const h: PlayHistory = {
      a: { last: 500, count: 1 },
      b: { last: 100, count: 3 },
      e: { last: 200, count: 3 },
    };
    expect(ids(h)).toEqual(['a', 'e', 'b', 'c', 'd']);
  });
});
