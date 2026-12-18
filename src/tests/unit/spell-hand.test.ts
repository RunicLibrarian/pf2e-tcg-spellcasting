import { describe, expect, it } from 'vitest';
import {
  discardCard,
  discardPlayedCards,
  drawToLimit,
  markCardPlayed,
  type SpellCard,
  type SpellHandState,
} from '@/services/spell-hand';

const cards: SpellCard[] = Array.from({ length: 7 }, (_, index) => ({
  id: `card-${index}`,
  entryId: 'entry',
  spellId: `spell-${index}`,
  rank: 1,
  signature: false,
}));

function state(
  deck: SpellCard[] = [],
  hand: SpellHandState['hand'] = [],
  discard: SpellCard[] = [],
): SpellHandState {
  return { combatId: 'combat', lastDrawTurn: '', deck, hand, discard };
}

describe('spell hand', () => {
  it('draws to the hand limit and refills from the discard pile when the deck is exhausted', () => {
    const initial = state(cards.slice(2, 5), [], cards.slice(0, 2));
    const result = drawToLimit(initial, 5, () => 0);

    expect(result.hand).toHaveLength(5);
    expect(result.deck).toHaveLength(0);
    expect(result.discard).toHaveLength(0);
    expect(new Set(result.hand.map((card) => card.id)).size).toBe(5);
  });

  it('moves a manually discarded card to the discard pile without changing other cards', () => {
    const initial = state(cards.slice(2), cards.slice(0, 2));
    const result = discardCard(initial, 'card-0');

    expect(result.hand.map((card) => card.id)).toEqual(['card-1']);
    expect(result.discard.map((card) => card.id)).toEqual(['card-0']);
    expect(discardCard(initial, 'missing')).toBe(initial);
  });

  it('keeps cast cards in hand until the turn ends, then discards only played cards', () => {
    const initial = state([], cards.slice(0, 2));
    const cast = markCardPlayed(initial, 'card-0');

    expect(cast.hand).toHaveLength(2);
    const ended = discardPlayedCards(cast);
    expect(ended.hand.map((card) => card.id)).toEqual(['card-1']);
    expect(ended.discard.map((card) => card.id)).toEqual(['card-0']);
  });

  it('leaves the hand unchanged when a cantrip is cast', () => {
    const initial = state([], cards.slice(0, 2));
    expect(markCardPlayed(initial, 'card-0', true)).toBe(initial);
  });
});
