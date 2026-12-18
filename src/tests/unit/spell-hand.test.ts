import { describe, expect, it } from 'vitest';
import {
  discardCard,
  discardPlayedCards,
  drawToLimit,
  markCardPlayed,
  reconcilePreparedCards,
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

  it('keeps expended prepared slots out of the deck until their slot is restored', () => {
    const prepared: SpellCard = {
      ...cards[0],
      id: 'prepared:entry:1:0:spell-0',
      prepared: true,
      slotGroupId: '1',
      slotId: 0,
      expended: false,
    };
    const expended = { ...prepared, expended: true };
    const initial = state([], [], [prepared]);
    const spent = reconcilePreparedCards(initial, [expended], new Set(['entry']));

    expect(spent.discard).toHaveLength(0);
    expect(spent.exhausted).toEqual([expended]);
    expect(drawToLimit(spent, 1).hand).toHaveLength(0);

    const restored = reconcilePreparedCards(spent, [prepared], new Set(['entry']));
    expect(restored.exhausted).toHaveLength(0);
    expect(drawToLimit(restored, 1).hand.map((card) => card.id)).toEqual([prepared.id]);
  });

  it('migrates existing prepared cards to slot identities', () => {
    const legacy = { ...cards[0], id: 'legacy-prepared-card' };
    const prepared: SpellCard = {
      ...legacy,
      id: 'prepared:entry:1:0:spell-0',
      prepared: true,
      slotGroupId: '1',
      slotId: 0,
      expended: false,
    };
    const migrated = reconcilePreparedCards(state([legacy]), [prepared], new Set(['entry']));

    expect(migrated.deck).toEqual([prepared]);
  });
});
