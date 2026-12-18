import { mount, unmount } from 'svelte';
import { writable, type Writable } from 'svelte/store';
import type { ActorPF2e } from 'foundry-pf2e';
import { MODULE_ID } from '../constants';
import type { SpellCard } from '../services/spell-hand';
import SpellHand from './components/spell-hand/SpellHand.svelte';

export interface SpellCardView extends SpellCard {
  name: string;
  img: string;
  castable: boolean;
  played: boolean;
  description: string;
  traits: string[];
  range: string;
  targets: string;
  rankLabel: string;
  isCantrip: boolean;
  isFocusSpell: boolean;
}

export interface SpellHandLabels {
  title: string;
  cast: string;
  discard: string;
  signature: string;
  empty: string;
  handCount: string;
  cantripDeck: string;
  cantripDeckTitle: string;
  focusDeck: string;
  focusDeckTitle: string;
  focusPoints: string;
  deckCount: string;
  close: string;
  move: string;
  popOut: string;
  range: string;
  targets: string;
}

export interface SpellHandViewModel {
  actorName: string;
  cards: SpellCardView[];
  cantrips: SpellCardView[];
  focusSpells: SpellCardView[];
  focusPoints: number;
  deckCount: number;
  labels: SpellHandLabels;
  interactive: boolean;
}

let activeApp: SpellHandApp | undefined;

const { ApplicationV2 } = foundry.applications.api;

interface DetachableWindow {
  detachWindow(): Promise<unknown>;
}

export class SpellHandApp extends ApplicationV2 {
  static override DEFAULT_OPTIONS = {
    id: 'pf2e-tcg-spell-hand',
    tag: 'section',
    classes: ['pf2e-tcg-spell-hand'],
    window: { title: 'pf2e-tcg-spellcasting.hand.title', icon: 'fa-solid fa-clone', resizable: false },
    position: { width: 850, height: 'auto' as const },
  };

  readonly actorId: string;
  readonly view: Writable<SpellHandViewModel>;
  #onCast: (card: SpellCardView) => Promise<void>;
  #onDiscard: (card: SpellCardView) => Promise<void>;
  #component?: ReturnType<typeof mount>;
  #root?: HTMLElement;

  private constructor(
    actor: ActorPF2e,
    model: SpellHandViewModel,
    onCast: (card: SpellCardView) => Promise<void>,
    onDiscard: (card: SpellCardView) => Promise<void>,
  ) {
    const width = Math.max(300, Math.min(850, window.innerWidth - 24));
    const cardWidth =
      window.innerWidth <= 650
        ? Math.max(120, Math.min(128, window.innerWidth * 0.24))
        : Math.max(120, Math.min(148, window.innerWidth * 0.15));
    const panelHeight = cardWidth * 1.4 + 90;
    const bottomOffset = window.innerWidth <= 650 ? 140 : 188;
    super({
      position: {
        left: Math.max(8, (window.innerWidth - width) / 2),
        top: Math.max(8, window.innerHeight - bottomOffset - panelHeight),
        width,
        height: 'auto',
      },
    });
    this.actorId = actor.id;
    this.view = writable(model);
    this.#onCast = onCast;
    this.#onDiscard = onDiscard;
  }

  static show(
    actor: ActorPF2e,
    model: SpellHandViewModel,
    onCast: (card: SpellCardView) => Promise<void>,
    onDiscard: (card: SpellCardView) => Promise<void>,
  ): SpellHandApp {
    if (activeApp?.actorId === actor.id) {
      activeApp.view.set(model);
      return activeApp;
    }

    activeApp?.close();
    activeApp = new SpellHandApp(actor, model, onCast, onDiscard);
    activeApp.render({ force: true });
    return activeApp;
  }

  static hide(): void {
    activeApp?.close();
  }

  protected override async _renderHTML(): Promise<HTMLElement> {
    if (!this.#component) {
      this.#root = document.createElement('div');
      this.#component = mount(SpellHand, {
        target: this.#root,
        props: {
          view: this.view,
          onCast: this.#onCast,
          onDiscard: this.#onDiscard,
          onMove: (deltaX: number, deltaY: number) => this.moveBy(deltaX, deltaY),
          onPopOut: () => this.popOut(),
        },
      });
    }
    return this.#root!;
  }

  protected override _replaceHTML(result: HTMLElement, content: HTMLElement): void {
    content.replaceChildren(result);
  }

  _canDetach(): boolean {
    return true;
  }

  private moveBy(deltaX: number, deltaY: number): void {
    const position = this.position;
    const maxLeft = Math.max(0, window.innerWidth - this.element.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - this.element.offsetHeight);
    this.setPosition({
      left: Math.max(0, Math.min(maxLeft, position.left + deltaX)),
      top: Math.max(0, Math.min(maxTop, position.top + deltaY)),
    });
  }

  private async popOut(): Promise<void> {
    try {
      // The v14 runtime provides this method, but the installed Foundry typings omit it.
      const detachable = this as unknown as DetachableWindow;
      await detachable.detachWindow();
    } catch (error) {
      console.error(`${MODULE_ID} | Failed to pop out the spell hand`, error);
      ui.notifications.error(game.i18n.localize('pf2e-tcg-spellcasting.hand.popOutFailed'));
    }
  }

  protected override async _preClose(): Promise<void> {
    if (this.#component) {
      unmount(this.#component);
      this.#component = undefined;
      this.#root = undefined;
    }
    if (activeApp === this) activeApp = undefined;
  }
}
