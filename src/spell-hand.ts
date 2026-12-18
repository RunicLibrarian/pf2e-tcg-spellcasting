import type { ActorPF2e, SpellPF2e } from 'foundry-pf2e';
import { MODULE_ID } from './constants';
import {
  discardCard,
  discardPlayedCards,
  drawToLimit,
  isSpellHandState,
  markCardPlayed,
  reconcilePreparedCards,
  shuffle,
  type SpellCard,
  type SpellHandState,
} from './services/spell-hand';
import { SpellHandApp, type SpellCardView, type SpellHandLabels } from './ui/SpellHandApp';

const FLAG = 'spellHand';
const HAND_LIMIT = 5;
const lastActorByCombat = new Map<string, ActorPF2e>();
const actorLocks = new Map<string, Promise<void>>();

function hasTCGPlayerFeat(actor: ActorPF2e): boolean {
  return actor.items.some(
    (item) =>
      item.type === 'feat' &&
      ((item.system.slug ?? '').toLowerCase() === 'tcg-player' ||
        item.name.trim().toLowerCase() === 'tcg player'),
  );
}

function canManageActor(actor: ActorPF2e): boolean {
  return !game.user.isGM && actor.isOwner && hasTCGPlayerFeat(actor);
}

function currentFocusPoints(actor: ActorPF2e): number {
  const system = actor.system;
  if (!('resources' in system)) return 0;
  const resources = system.resources;
  if (!resources || typeof resources !== 'object' || !('focus' in resources)) return 0;
  const focus = resources.focus;
  return focus && typeof focus === 'object' && 'value' in focus && typeof focus.value === 'number'
    ? focus.value
    : 0;
}

function turnKey(combat: Combat): string {
  return `${combat.round ?? 0}:${combat.turn ?? 0}:${combat.combatant?.id ?? ''}`;
}

function removeFocusCards(actor: ActorPF2e, state: SpellHandState): SpellHandState {
  const isFocusCard = (card: SpellCard): boolean => {
    const item = actor.items.get(card.spellId);
    return item?.type === 'spell' && (item as SpellPF2e<ActorPF2e>).isFocusSpell;
  };
  const deck = state.deck.filter((card) => !isFocusCard(card));
  const hand = state.hand.filter((card) => !isFocusCard(card));
  const discard = state.discard.filter((card) => !isFocusCard(card));
  if (
    deck.length === state.deck.length &&
    hand.length === state.hand.length &&
    discard.length === state.discard.length
  ) {
    return state;
  }
  return { ...state, deck, hand, discard };
}

async function getState(actor: ActorPF2e): Promise<SpellHandState | undefined> {
  const flag = await actor.getFlag(MODULE_ID, FLAG);
  if (!isSpellHandState(flag)) return undefined;
  const state = removeFocusCards(actor, {
    ...flag,
    exhausted: Array.isArray(flag.exhausted) ? flag.exhausted : [],
  });
  return state;
}

async function setState(actor: ActorPF2e, state: SpellHandState): Promise<void> {
  await actor.setFlag(MODULE_ID, FLAG, state);
}

async function withActorLock<T>(actor: ActorPF2e, operation: () => Promise<T>): Promise<T> {
  const prior = actorLocks.get(actor.id) ?? Promise.resolve();
  let release = (): void => {};
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  actorLocks.set(actor.id, current);
  await prior;
  try {
    return await operation();
  } finally {
    release();
    if (actorLocks.get(actor.id) === current) actorLocks.delete(actor.id);
  }
}

type SpellCardKind = 'spell' | 'cantrip' | 'focus';

async function collectSpellCards(actor: ActorPF2e, kind: SpellCardKind): Promise<SpellCard[]> {
  const cards: SpellCard[] = [];
  const seenSpells = new Set<string>();
  for (const entry of actor.spellcasting?.spellcastingFeatures ?? []) {
    if (!entry.isPrepared && !entry.isSpontaneous && !entry.isFocusPool) continue;
    const data = await entry.spells?.getSpellData();
    for (const group of data?.groups ?? []) {
      for (const [slotId, active] of group.active.entries()) {
        if (!active || active.virtual) continue;
        const spell = active.spell;
        const isCantrip = spell.isCantrip || group.id === 'cantrips';
        const isFocusSpell = spell.isFocusSpell;
        if (
          (kind === 'cantrip' && (!isCantrip || group.id !== 'cantrips')) ||
          (kind === 'focus' && !isFocusSpell) ||
          (kind === 'spell' && (isCantrip || isFocusSpell))
        ) {
          continue;
        }
        const key = `${entry.id}:${spell.id}`;
        if (kind !== 'spell' && seenSpells.has(key)) continue;
        if (kind !== 'spell') seenSpells.add(key);
        const prepared = kind === 'spell' && entry.isPrepared;
        cards.push({
          id: kind !== 'spell'
            ? key
            : prepared
              ? `prepared:${entry.id}:${group.id}:${slotId}:${spell.id}`
              : foundry.utils.randomID(),
          entryId: entry.id,
          spellId: spell.id,
          rank: kind === 'cantrip' ? spell.rank : active.castRank ?? spell.rank,
          signature: Boolean(active.signature || spell.system.location.signature),
          prepared,
          ...(prepared
            ? { slotGroupId: String(group.id), slotId, expended: Boolean(active.expended) }
            : {}),
        });
      }
    }
  }

  return cards;
}

async function createDeck(actor: ActorPF2e, combatId: string): Promise<SpellHandState> {
  const cards = await collectSpellCards(actor, 'spell');
  const state: SpellHandState = {
    combatId,
    lastDrawTurn: '',
    deck: shuffle(cards),
    hand: [],
    discard: [],
    exhausted: [],
  };
  return reconcilePreparedCards(state, cards.filter((card) => card.prepared), preparedEntryIds(actor));
}

function preparedEntryIds(actor: ActorPF2e): Set<string> {
  return new Set(
    (actor.spellcasting?.spellcastingFeatures ?? [])
      .filter((entry) => entry.isPrepared)
      .map((entry) => entry.id),
  );
}

async function refreshPreparedCards(actor: ActorPF2e, state: SpellHandState): Promise<SpellHandState> {
  const cards = await collectSpellCards(actor, 'spell');
  return reconcilePreparedCards(state, cards.filter((card) => card.prepared), preparedEntryIds(actor));
}

async function finalizeTurn(actor: ActorPF2e, combatId: string): Promise<void> {
  if (!canManageActor(actor)) return;
  await withActorLock(actor, async () => {
    const state = await getState(actor);
    if (state?.combatId === combatId) await setState(actor, discardPlayedCards(state));
  });
}

function labels(): SpellHandLabels {
  return {
    title: game.i18n.localize('pf2e-tcg-spellcasting.hand.title'),
    cast: game.i18n.localize('pf2e-tcg-spellcasting.hand.cast'),
    discard: game.i18n.localize('pf2e-tcg-spellcasting.hand.discard'),
    signature: game.i18n.localize('pf2e-tcg-spellcasting.hand.signature'),
    empty: game.i18n.localize('pf2e-tcg-spellcasting.hand.empty'),
    handCount: game.i18n.localize('pf2e-tcg-spellcasting.hand.handCount'),
    cantripDeck: game.i18n.localize('pf2e-tcg-spellcasting.hand.cantripDeck'),
    cantripDeckTitle: game.i18n.localize('pf2e-tcg-spellcasting.hand.cantripDeckTitle'),
    focusDeck: game.i18n.localize('pf2e-tcg-spellcasting.hand.focusDeck'),
    focusDeckTitle: game.i18n.localize('pf2e-tcg-spellcasting.hand.focusDeckTitle'),
    focusPoints: game.i18n.localize('pf2e-tcg-spellcasting.hand.focusPoints'),
    deckCount: game.i18n.localize('pf2e-tcg-spellcasting.hand.deckCount'),
    close: game.i18n.localize('pf2e-tcg-spellcasting.hand.close'),
    move: game.i18n.localize('pf2e-tcg-spellcasting.hand.move'),
    popOut: game.i18n.localize('pf2e-tcg-spellcasting.hand.popOut'),
    range: game.i18n.localize('pf2e-tcg-spellcasting.hand.range'),
    targets: game.i18n.localize('pf2e-tcg-spellcasting.hand.targets'),
  };
}

function plainDescription(html: string): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  parsed.body.querySelectorAll('br, p, li, div, h1, h2, h3, h4, blockquote').forEach((element) => {
    element.append(' ');
  });
  return parsed.body.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

async function cardViews(
  actor: ActorPF2e,
  cards: readonly (SpellCard & { played?: boolean })[],
  kind: SpellCardKind,
): Promise<SpellCardView[]> {
  const views = await Promise.all(
    cards.map(async (card): Promise<SpellCardView | null> => {
      const item = actor.items.get(card.spellId);
      const entry = actor.spellcasting?.get(card.entryId);
      if (!item || item.type !== 'spell' || !entry) return null;

      const spell = item as SpellPF2e<ActorPF2e>;
      const chatData = await spell.getChatData(undefined, { castRank: card.rank });
      return {
        ...card,
        name: spell.name,
        img: spell.img,
        castable: entry.canCast(spell),
        played: Boolean(card.played),
        description: plainDescription(chatData.description.value),
        traits: chatData.traits?.filter((trait) => !trait.excluded).map((trait) => trait.label) ?? [],
        range: spell.system.range.value,
        targets: spell.system.target.value,
        rankLabel: game.i18n.format(
          kind === 'cantrip' ? 'pf2e-tcg-spellcasting.hand.cantripRank' : 'pf2e-tcg-spellcasting.hand.rank',
          { rank: card.rank },
        ),
        isCantrip: kind === 'cantrip',
        isFocusSpell: kind === 'focus',
      };
    }),
  );
  return views.filter((card): card is SpellCardView => card !== null);
}

async function showHand(actor: ActorPF2e, state: SpellHandState, interactive = true): Promise<void> {
  const [cantripCards, focusCards] = await Promise.all([
    collectSpellCards(actor, 'cantrip'),
    collectSpellCards(actor, 'focus'),
  ]);
  const [cards, cantrips, focusSpells] = await Promise.all([
    cardViews(actor, state.hand, 'spell'),
    cardViews(actor, cantripCards, 'cantrip'),
    cardViews(actor, focusCards, 'focus'),
  ]);
  const model = {
    actorName: actor.name,
    cards,
    cantrips,
    focusSpells,
    focusPoints: currentFocusPoints(actor),
    deckCount: state.deck.length,
    labels: labels(),
    interactive,
  };
  SpellHandApp.show(actor, model, (card) => castCard(actor, card), (card) => discardFromHand(actor, card));
}

async function prepareTurn(actor: ActorPF2e, combat: Combat): Promise<void> {
  if (!canManageActor(actor)) {
    SpellHandApp.hide();
    return;
  }

  const key = turnKey(combat);
  const state = await withActorLock(actor, async () => {
    let current = await getState(actor);
    if (!current || current.combatId !== combat.id) {
      current = await createDeck(actor, combat.id);
    } else if (current.lastDrawTurn !== key) {
      current = discardPlayedCards(current);
      current = await refreshPreparedCards(actor, current);
    }

    if (current.lastDrawTurn !== key) {
      current = drawToLimit(current, HAND_LIMIT);
      current.lastDrawTurn = key;
      await setState(actor, current);
    }
    return current;
  });

  await showHand(actor, state);
}

async function initializeCombatHand(actor: ActorPF2e, combatId: string): Promise<void> {
  if (!canManageActor(actor)) return;
  await withActorLock(actor, async () => {
    const state = await getState(actor);
    if (state?.combatId === combatId) return;
    const hand = drawToLimit(await createDeck(actor, combatId), HAND_LIMIT);
    await setState(actor, hand);
  });
}

async function showSelectedGMHand(): Promise<void> {
  const combat = game.combat;
  const controlled = canvas.tokens?.controlled ?? [];
  const token = controlled[controlled.length - 1];
  const actorId = token?.actor?.id;
  const actor = actorId ? game.actors.get(actorId) : undefined;
  if (!game.user.isGM || !combat?.active || !actor || !hasTCGPlayerFeat(actor)) {
    SpellHandApp.hide();
    return;
  }

  const state = await getState(actor);
  if (!state || state.combatId !== combat.id) {
    SpellHandApp.hide();
    return;
  }
  await showHand(actor, state, false);
}

async function showSelectedPlayerHand(): Promise<void> {
  const combat = game.combat;
  const controlled = canvas.tokens?.controlled ?? [];
  const token = controlled[controlled.length - 1];
  const actor = token?.actor;
  if (!combat?.active || !actor || !canManageActor(actor)) {
    SpellHandApp.hide();
    return;
  }

  await initializeCombatHand(actor, combat.id);
  const state = await getState(actor);
  if (!state || state.combatId !== combat.id) {
    SpellHandApp.hide();
    return;
  }
  await showHand(actor, state);
}

export async function forceDrawHand(actorId?: string): Promise<boolean> {
  const targetId = actorId ?? canvas.tokens?.controlled[0]?.actor?.id ?? game.user.character?.id;
  const actor = targetId ? game.actors.get(targetId) : undefined;
  if (!actor) {
    ui.notifications.warn(game.i18n.localize('pf2e-tcg-spellcasting.hand.noActor'));
    return false;
  }
  if (!hasTCGPlayerFeat(actor)) {
    ui.notifications.warn(game.i18n.localize('pf2e-tcg-spellcasting.hand.featRequired'));
    return false;
  }
  if (!game.user.isGM && !actor.isOwner) {
    ui.notifications.warn(game.i18n.localize('pf2e-tcg-spellcasting.hand.notOwner'));
    return false;
  }

  const combat = game.combat;
  if (!combat?.active) {
    ui.notifications.warn(game.i18n.localize('pf2e-tcg-spellcasting.hand.combatRequired'));
    return false;
  }

  try {
    const state = await withActorLock(actor, async () => {
      let current = await getState(actor);
      if (!current || current.combatId !== combat.id) {
        current = await createDeck(actor, combat.id);
      } else if (current.lastDrawTurn !== turnKey(combat)) {
        current = discardPlayedCards(current);
      }

      current = await refreshPreparedCards(actor, current);
      current = drawToLimit(current, HAND_LIMIT);
      current.lastDrawTurn = turnKey(combat);
      await setState(actor, current);
      return current;
    });

    if (game.user.isGM) {
      await showSelectedGMHand();
    } else {
      await showHand(actor, state);
    }
    if (state.hand.length === 0) {
      ui.notifications.warn(game.i18n.localize('pf2e-tcg-spellcasting.hand.noSpells'));
      return false;
    }
    return true;
  } catch (error) {
    console.error(`${MODULE_ID} | Failed to force-draw the spell hand`, error);
    ui.notifications.error(game.i18n.localize('pf2e-tcg-spellcasting.hand.updateFailed'));
    return false;
  }
}

async function castCard(actor: ActorPF2e, card: SpellCardView): Promise<void> {
  try {
    if (!canManageActor(actor)) {
      SpellHandApp.hide();
      return;
    }
    await withActorLock(actor, async () => {
      const item = actor.items.get(card.spellId);
      const entry = actor.spellcasting?.get(card.entryId);
      if (!item || item.type !== 'spell' || !entry) {
        ui.notifications.warn(game.i18n.localize('pf2e-tcg-spellcasting.hand.spellUnavailable'));
        return;
      }

      const state = await getState(actor);
      if (
        !card.isCantrip &&
        !card.isFocusSpell &&
        !state?.hand.some((heldCard) => heldCard.id === card.id && !heldCard.played)
      ) {
        return;
      }
      let stateToUpdate = state;
      let cardToCast = card;
      if (state && !card.isCantrip && !card.isFocusSpell) {
        const refreshed = await refreshPreparedCards(actor, state);
        const heldCard =
          refreshed.hand.find((candidate) => candidate.id === card.id && !candidate.played) ??
          (card.prepared === undefined
            ? refreshed.hand.find(
                (candidate) =>
                  candidate.prepared &&
                  candidate.entryId === card.entryId &&
                  candidate.spellId === card.spellId &&
                  candidate.rank === card.rank &&
                  !candidate.played,
              )
            : undefined);
        if (!heldCard) {
          await setState(actor, refreshed);
          ui.notifications.warn(game.i18n.localize('pf2e-tcg-spellcasting.hand.spellUnavailable'));
          return;
        }
        stateToUpdate = refreshed;
        cardToCast = { ...card, ...heldCard };
        await setState(actor, refreshed);
      }
      const castOptions =
        cardToCast.prepared && cardToCast.slotId !== undefined
          ? {
              slotId: cardToCast.slotId,
              ...(!cardToCast.signature ? { rank: cardToCast.rank as SpellPF2e['rank'] } : {}),
            }
          : cardToCast.isCantrip || cardToCast.isFocusSpell || cardToCast.signature
            ? {}
            : { rank: cardToCast.rank as SpellPF2e['rank'] };
      await entry.cast(item as SpellPF2e, castOptions);
      if (stateToUpdate && !cardToCast.isCantrip && !cardToCast.isFocusSpell) {
        const updated = markCardPlayed(stateToUpdate, cardToCast.id);
        if (updated !== stateToUpdate) await setState(actor, updated);
      }
    });
    const state = await getState(actor);
    if (state) await showHand(actor, state);
  } catch (error) {
    console.error(`${MODULE_ID} | Failed to cast a spell card`, error);
    ui.notifications.error(game.i18n.localize('pf2e-tcg-spellcasting.hand.castFailed'));
  }
}

async function discardFromHand(actor: ActorPF2e, card: SpellCardView): Promise<void> {
  try {
    if (!canManageActor(actor)) {
      SpellHandApp.hide();
      return;
    }
    await withActorLock(actor, async () => {
      const state = await getState(actor);
      if (state) await setState(actor, discardCard(state, card.id));
    });
    const state = await getState(actor);
    if (state) await showHand(actor, state);
  } catch (error) {
    console.error(`${MODULE_ID} | Failed to discard a spell card`, error);
    ui.notifications.error(game.i18n.localize('pf2e-tcg-spellcasting.hand.discardFailed'));
  }
}

async function handleCombatTurn(combat: Combat): Promise<void> {
  if (game.user.isGM) {
    await showSelectedGMHand();
    return;
  }

  const activeActorId = combat.combatant?.actor?.id;
  const nextActor = activeActorId ? game.actors.get(activeActorId) : undefined;
  if (!combat.active || !nextActor) {
    SpellHandApp.hide();
    lastActorByCombat.delete(combat.id);
    return;
  }

  const previousActor = lastActorByCombat.get(combat.id);
  if (previousActor && previousActor.id !== nextActor.id) {
    await finalizeTurn(previousActor, combat.id);
  }
  lastActorByCombat.set(combat.id, nextActor);
  if (canManageActor(nextActor)) {
    await prepareTurn(nextActor, combat);
  } else {
    await showSelectedPlayerHand();
  }
}

async function handleCombatStart(combat: Combat): Promise<void> {
  for (const combatant of combat.combatants) {
    const actorId = combatant.actor?.id;
    const actor = actorId ? game.actors.get(actorId) : undefined;
    if (actor) await initializeCombatHand(actor, combat.id);
  }
  await handleCombatTurn(combat);
}

function reportHookError(error: unknown): void {
  console.error(`${MODULE_ID} | Failed to update the spell hand`, error);
  ui.notifications.error(game.i18n.localize('pf2e-tcg-spellcasting.hand.updateFailed'));
}

export function registerSpellHandHooks(): void {
  Hooks.on('combatStart', (combat) => void handleCombatStart(combat).catch(reportHookError));
  Hooks.on('updateCombat', (combat, changed) => {
    if ('active' in changed && combat.active) {
      void handleCombatStart(combat).catch(reportHookError);
    } else if ('turn' in changed || 'round' in changed || 'active' in changed || 'combatantId' in changed) {
      void handleCombatTurn(combat).catch(reportHookError);
    }
  });
  Hooks.on('deleteCombat', (combat) => {
    lastActorByCombat.delete(combat.id);
    SpellHandApp.hide();
  });
  Hooks.on('updateActor', (actor) => {
    if (game.user.isGM) {
      if (canvas.tokens.controlled.some((token) => token.actor?.id === actor.id)) {
        void showSelectedGMHand().catch(reportHookError);
      }
      return;
    }
    const combat = game.combat;
    if (canvas.tokens.controlled.some((token) => token.actor?.id === actor.id)) {
      void showSelectedPlayerHand().catch(reportHookError);
    } else if (combat?.active && combat.combatant?.actor?.id === actor.id && !canManageActor(actor)) {
      SpellHandApp.hide();
    }
  });
  Hooks.on('controlToken', () => {
    if (game.user.isGM) void showSelectedGMHand().catch(reportHookError);
    else void showSelectedPlayerHand().catch(reportHookError);
  });
  Hooks.once('ready', () => {
    const combat = game.combat;
    if (combat?.active) void handleCombatTurn(combat).catch(reportHookError);
  });
}
