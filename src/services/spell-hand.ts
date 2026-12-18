export interface SpellCard {
  id: string;
  entryId: string;
  spellId: string;
  rank: number;
  signature: boolean;
  prepared?: boolean;
  slotGroupId?: string;
  slotId?: number;
  expended?: boolean;
}

export interface SpellHandState {
  combatId: string;
  lastDrawTurn: string;
  deck: SpellCard[];
  hand: (SpellCard & { played?: boolean })[];
  discard: SpellCard[];
  exhausted?: SpellCard[];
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

export function reconcilePreparedCards(
  state: SpellHandState,
  preparedCards: readonly SpellCard[],
  preparedEntryIds: ReadonlySet<string>,
): SpellHandState {
  const preparedById = new Map(preparedCards.map((card) => [card.id, card]));
  const legacyCardsBySpell = new Map<string, SpellCard[]>();
  for (const card of preparedCards) {
    const key = `${card.entryId}:${card.spellId}:${card.rank}`;
    const matching = legacyCardsBySpell.get(key) ?? [];
    matching.push(card);
    legacyCardsBySpell.set(key, matching);
  }

  const next: SpellHandState = {
    ...state,
    deck: [],
    hand: [],
    discard: [],
    exhausted: [],
  };
  const seen = new Set<string>();

  const currentCard = (card: SpellCard): SpellCard | undefined => {
    if (card.prepared === false) return undefined;
    if (card.prepared === true) return preparedById.get(card.id);
    if (!preparedEntryIds.has(card.entryId)) return undefined;

    const key = `${card.entryId}:${card.spellId}:${card.rank}`;
    return legacyCardsBySpell.get(key)?.find((candidate) => !seen.has(candidate.id));
  };

  const reconcileZone = (
    cards: readonly (SpellCard & { played?: boolean })[],
    zone: 'deck' | 'hand' | 'discard' | 'exhausted',
  ): void => {
    for (const card of cards) {
      if (card.prepared === false || (card.prepared === undefined && !preparedEntryIds.has(card.entryId))) {
        if (zone !== 'exhausted') next[zone].push(card);
        continue;
      }

      const current = currentCard(card);
      if (!current || seen.has(current.id)) continue;
      seen.add(current.id);

      const refreshed = {
        ...current,
        ...(zone === 'hand' && 'played' in card ? { played: card.played } : {}),
      };
      if (current.expended) {
        next.exhausted?.push(refreshed);
      } else if (zone === 'exhausted') {
        next.deck.push(refreshed);
      } else {
        next[zone].push(refreshed);
      }
    }
  };

  reconcileZone(state.deck, 'deck');
  reconcileZone(state.hand, 'hand');
  reconcileZone(state.discard, 'discard');
  reconcileZone(state.exhausted ?? [], 'exhausted');

  for (const card of preparedCards) {
    if (seen.has(card.id)) continue;
    seen.add(card.id);
    if (card.expended) next.exhausted?.push(card);
    else next.deck.push(card);
  }

  return next;
}

export function isSpellHandState(value: unknown): value is SpellHandState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<SpellHandState>;
  return (
    typeof state.combatId === 'string' &&
    typeof state.lastDrawTurn === 'string' &&
    Array.isArray(state.deck) &&
    Array.isArray(state.hand) &&
    Array.isArray(state.discard) &&
    (state.exhausted === undefined || Array.isArray(state.exhausted))
  );
}
