<script lang="ts">
  import { tick } from 'svelte';
  import { fly } from 'svelte/transition';
  import type { Readable } from 'svelte/store';
  import type { SpellCardView, SpellHandViewModel } from '../../SpellHandApp';

  let {
    view,
    onCast,
    onDiscard,
    onMove,
    onPopOut,
  }: {
    view: Readable<SpellHandViewModel>;
    onCast: (card: SpellCardView) => void;
    onDiscard: (card: SpellCardView) => void;
    onMove: (deltaX: number, deltaY: number) => void;
    onPopOut: () => Promise<void>;
  } = $props();

  let openDeck = $state<'cantrips' | 'focus' | null>(null);
  let hoveredCard = $state<SpellCardView | null>(null);
  let deckBelow = $state(false);
  let deckMaxHeight = $state(400);
  let previewBelow = $state(false);
  let previewMaxHeight = $state(300);
  let movePointerId: number | null = null;
  let lastPointer: { x: number; y: number } | null = null;
  let handElement = $state<HTMLElement>();
  let deckMenuElement = $state<HTMLDivElement>();
  let previewElement = $state<HTMLElement>();
  let deckCards = $derived(openDeck === 'focus' ? $view.focusSpells : $view.cantrips);

  function choosePlacement(
    anchor: HTMLElement,
    requiredHeight: number,
  ): { below: boolean; maxHeight: number } {
    const bounds = anchor.getBoundingClientRect();
    const above = Math.max(0, bounds.top - 12);
    const below = Math.max(0, window.innerHeight - bounds.bottom - 12);
    const placeBelow = requiredHeight <= above ? false : requiredHeight <= below ? true : below > above;

    return { below: placeBelow, maxHeight: Math.max(1, placeBelow ? below : above) };
  }

  function placement(anchor: HTMLElement, popup: HTMLElement): { below: boolean; maxHeight: number } {
    return choosePlacement(anchor, popup.scrollHeight);
  }

  function hoverCard(card: SpellCardView): void {
    hoveredCard = card;
    if (openDeck || !handElement) return;
    const position = choosePlacement(handElement, Math.min(window.innerHeight * 0.35, 352));
    previewBelow = position.below;
    previewMaxHeight = position.maxHeight;
  }

  function positionPopovers(): void {
    if (!handElement) return;
    if (openDeck && deckMenuElement) {
      const position = placement(handElement, deckMenuElement);
      deckBelow = position.below;
      deckMaxHeight = position.maxHeight;
    } else if (hoveredCard && previewElement) {
      const position = placement(handElement, previewElement);
      previewBelow = position.below;
      previewMaxHeight = position.maxHeight;
    }
  }

  $effect(() => {
    if (!openDeck && !hoveredCard) return;
    const resize = (): void => {
      void tick().then(positionPopovers);
    };
    window.addEventListener('resize', resize);
    resize();
    return () => window.removeEventListener('resize', resize);
  });

  function startMove(event: PointerEvent): void {
    if (event.button !== 0) return;
    const target = event.currentTarget;
    if (!(target instanceof HTMLElement)) return;
    event.preventDefault();
    movePointerId = event.pointerId;
    lastPointer = { x: event.clientX, y: event.clientY };
    target.setPointerCapture(event.pointerId);
  }

  function continueMove(event: PointerEvent): void {
    if (event.pointerId !== movePointerId || !lastPointer) return;
    const deltaX = event.clientX - lastPointer.x;
    const deltaY = event.clientY - lastPointer.y;
    lastPointer = { x: event.clientX, y: event.clientY };
    onMove(deltaX, deltaY);
    requestAnimationFrame(positionPopovers);
  }

  function endMove(event: PointerEvent): void {
    if (event.pointerId !== movePointerId) return;
    const target = event.currentTarget;
    if (target instanceof HTMLElement && target.hasPointerCapture(event.pointerId)) {
      target.releasePointerCapture(event.pointerId);
    }
    movePointerId = null;
    lastPointer = null;
  }

  function toggleDeck(deck: 'cantrips' | 'focus'): void {
    const open = openDeck !== deck;
    if (open && handElement) {
      const cardWidth =
        Number.parseFloat(getComputedStyle(handElement).getPropertyValue('--spell-card-width')) || 148;
      const position = choosePlacement(handElement, cardWidth * 1.4 + 90);
      deckBelow = position.below;
      deckMaxHeight = position.maxHeight;
    }
    openDeck = open ? deck : null;
    hoveredCard = null;
  }
</script>

{#snippet spellPreview(card: SpellCardView, inline = false)}
  <aside
    bind:this={previewElement}
    class="spell-hand__preview"
    class:spell-hand__preview--below={!inline && previewBelow}
    class:spell-hand__preview--inline={inline}
    style={`--popover-max-height: ${inline ? deckMaxHeight : previewMaxHeight}px;`}
    aria-live="polite"
  >
    <h3>{card.name}</h3>
    <div class="spell-hand__preview-meta">
      <span>{card.rankLabel}</span>
      {#if card.range}
        <span><strong>{$view.labels.range}:</strong> {card.range}</span>
      {/if}
      {#if card.targets}
        <span><strong>{$view.labels.targets}:</strong> {card.targets}</span>
      {/if}
    </div>
    {#if card.traits.length}
      <p class="spell-hand__preview-traits">{card.traits.join(' · ')}</p>
    {/if}
    <p>{card.description || $view.labels.empty}</p>
  </aside>
{/snippet}

{#snippet spellCard(card: SpellCardView, dealIndex: number, animate: boolean)}
  <article
    class:spell-hand__card--signature={card.signature}
    class:spell-hand__card--dealing={animate}
    class="spell-hand__card"
    style={`--deal-index: ${dealIndex};`}
    out:fly={{ y: -24, duration: animate ? 360 : 0 }}
    onmouseenter={() => hoverCard(card)}
    onfocusin={() => hoverCard(card)}
    onmouseleave={() => {
      if (hoveredCard?.id === card.id) hoveredCard = null;
    }}
    onfocusout={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null) && hoveredCard?.id === card.id) {
        hoveredCard = null;
      }
    }}
  >
    <header class="spell-hand__card-header">
      <strong>{card.name}</strong>
      <span class="spell-hand__rank">{card.rankLabel}</span>
    </header>
    {#if card.traits.length}
      <div class="spell-hand__traits">{card.traits.join(' ')}</div>
    {/if}
    <img class="spell-hand__art" src={card.img} alt="" />
    <p class="spell-hand__description">{card.description}</p>
    {#if card.signature}
      <span class="spell-hand__signature">{$view.labels.signature}</span>
    {/if}
    {#if $view.interactive}
      <div class="spell-hand__actions">
        <button type="button" disabled={!card.castable || card.played} onclick={() => onCast(card)}>
          {$view.labels.cast}
        </button>
        {#if !card.isCantrip && !card.isFocusSpell}
          <button type="button" onclick={() => onDiscard(card)}>{$view.labels.discard}</button>
        {/if}
      </div>
    {/if}
  </article>
{/snippet}

<section bind:this={handElement} class="spell-hand" aria-label={$view.labels.title}>
  {#if hoveredCard && !openDeck}
    {@render spellPreview(hoveredCard)}
  {/if}

  {#if openDeck}
    <div
      bind:this={deckMenuElement}
      class="spell-hand__deck-menu"
      class:spell-hand__deck-menu--below={deckBelow}
      id={`spell-hand-${openDeck}-menu`}
      style={`--popover-max-height: ${deckMaxHeight}px;`}
    >
      <header>
        <div>
          <h3>{openDeck === 'focus' ? $view.labels.focusDeckTitle : $view.labels.cantripDeckTitle}</h3>
          {#if openDeck === 'focus'}
            <span class="spell-hand__focus-points">
              {$view.labels.focusPoints.replace('{count}', String($view.focusPoints))}
            </span>
          {/if}
        </div>
        <button type="button" aria-label={$view.labels.close} onclick={() => (openDeck = null)}>
          {$view.labels.close}
        </button>
      </header>
      {#if hoveredCard}
        {@render spellPreview(hoveredCard, true)}
      {/if}
      {#if deckCards.length}
        <div class="spell-hand__deck-grid">
          {#each deckCards as card, index (card.id)}
            {@render spellCard(card, index, false)}
          {/each}
        </div>
      {:else}
        <p class="spell-hand__empty">{$view.labels.empty}</p>
      {/if}
    </div>
  {/if}

  <header class="spell-hand__header">
    <div>
      <h2>{$view.labels.title}</h2>
      <span>{$view.actorName} · {$view.labels.handCount.replace('{count}', String($view.cards.length))}</span>
    </div>
    <div class="spell-hand__header-actions">
      <button
        class="spell-hand__move"
        type="button"
        aria-label={$view.labels.move}
        title={$view.labels.move}
        onpointerdown={startMove}
        onpointermove={continueMove}
        onpointerup={endMove}
        onpointercancel={endMove}
      >
        <i class="fa-solid fa-arrows-up-down-left-right" aria-hidden="true"></i>
      </button>
      <button
        class="spell-hand__pop-out"
        type="button"
        aria-label={$view.labels.popOut}
        title={$view.labels.popOut}
        onclick={() => void onPopOut()}
      >
        <i class="fa-solid fa-up-right-from-square" aria-hidden="true"></i>
      </button>
      <button
        class="spell-hand__cantrip-toggle"
        type="button"
        aria-controls="spell-hand-cantrips-menu"
        aria-expanded={openDeck === 'cantrips'}
        disabled={!$view.cantrips.length}
        onclick={() => toggleDeck('cantrips')}
      >
        {$view.labels.cantripDeck} ({$view.cantrips.length})
      </button>
      <button
        class="spell-hand__focus-toggle"
        type="button"
        aria-controls="spell-hand-focus-menu"
        aria-expanded={openDeck === 'focus'}
        disabled={!$view.focusSpells.length}
        onclick={() => toggleDeck('focus')}
      >
        {$view.labels.focusDeck} ({$view.focusSpells.length})
      </button>
    </div>
  </header>

  {#if $view.cards.length}
    <div class="spell-hand__cards">
      {#each $view.cards as card, index (card.id)}
        {@render spellCard(card, index, true)}
      {/each}
    </div>
  {:else}
    <p class="spell-hand__empty">{$view.labels.empty}</p>
  {/if}
  <span class="spell-hand__deck-count" aria-label={$view.labels.deckCount.replace('{count}', String($view.deckCount))}>
    {$view.deckCount}
  </span>
</section>
