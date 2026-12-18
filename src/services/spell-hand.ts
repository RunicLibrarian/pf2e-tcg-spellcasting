export interface SpellCard {
  id: string;
  entryId: string;
  spellId: string;
  rank: number;
  signature: boolean;
}

export interface SpellHandState {
  combatId: string;
  lastDrawTurn: string;
  deck: SpellCard[];
  hand: (SpellCard & { played?: boolean })[];
  discard: SpellCard[];
}

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

export function drawToLimit(
  state: SpellHandState,
  limit: number,
  random: () => number = Math.random,
): SpellHandState {
  const next: SpellHandState = {
    ...state,
    deck: [...state.deck],
    hand: [...state.hand],
    discard: [...state.discard],
  };

  while (next.hand.length < limit) {
    if (next.deck.length === 0 && next.discard.length > 0) {
      next.deck = shuffle(next.discard, random);
      next.discard = [];
    }
    const card = next.deck.pop();
    if (!card) break;
    next.hand.push(card);
  }

  return next;
}

export function discardCard(state: SpellHandState, cardId: string): SpellHandState {
  const cardIndex = state.hand.findIndex((card) => card.id === cardId);
  if (cardIndex < 0) return state;

  const hand = [...state.hand];
  const [card] = hand.splice(cardIndex, 1);
  const { played: _played, ...discarded } = card;
  return { ...state, hand, discard: [...state.discard, discarded] };
}

export function markCardPlayed(state: SpellHandState, cardId: string, isCantrip = false): SpellHandState {
  if (isCantrip) return state;
  if (!state.hand.some((card) => card.id === cardId)) return state;
  return {
    ...state,
    hand: state.hand.map((card) => (card.id === cardId ? { ...card, played: true } : card)),
  };
}

export function discardPlayedCards(state: SpellHandState): SpellHandState {
  const played = state.hand.filter((card) => card.played);
  if (played.length === 0) return state;

  return {
    ...state,
    hand: state.hand.filter((card) => !card.played),
    discard: [...state.discard, ...played.map(({ played: _played, ...card }) => card)],
  };
}

export function isSpellHandState(value: unknown): value is SpellHandState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<SpellHandState>;
  return (
    typeof state.combatId === 'string' &&
    typeof state.lastDrawTurn === 'string' &&
    Array.isArray(state.deck) &&
    Array.isArray(state.hand) &&
    Array.isArray(state.discard)
  );
}
