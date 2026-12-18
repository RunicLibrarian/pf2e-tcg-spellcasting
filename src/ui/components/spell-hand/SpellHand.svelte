<script lang="ts">
  import type { Readable } from 'svelte/store';
  import type { SpellCardView, SpellHandViewModel } from '../../SpellHandApp';

  let {
    view,
    onCast,
    onDiscard,
  }: {
    view: Readable<SpellHandViewModel>;
    onCast: (card: SpellCardView) => void;
    onDiscard: (card: SpellCardView) => void;
  } = $props();

  let cantripsOpen = $state(false);
  let hoveredCard = $state<SpellCardView | null>(null);
</script>

{#snippet spellCard(card: SpellCardView, dealIndex: number, animate: boolean)}
  <article
    class:spell-hand__card--signature={card.signature}
    class:spell-hand__card--dealing={animate}
    class="spell-hand__card"
    style={`--deal-index: ${dealIndex};`}
    onmouseenter={() => (hoveredCard = card)}
    onfocusin={() => (hoveredCard = card)}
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
        {#if !card.isCantrip}
          <button type="button" onclick={() => onDiscard(card)}>{$view.labels.discard}</button>
        {/if}
      </div>
    {/if}
  </article>
{/snippet}

<section
  class="spell-hand"
  aria-label={$view.labels.title}
  onmouseleave={() => (hoveredCard = null)}
>
  {#if hoveredCard}
    <aside class="spell-hand__preview" aria-live="polite">
      <h3>{hoveredCard.name}</h3>
      <div class="spell-hand__preview-meta">
        <span>{hoveredCard.rankLabel}</span>
        {#if hoveredCard.range}
          <span><strong>{$view.labels.range}:</strong> {hoveredCard.range}</span>
        {/if}
        {#if hoveredCard.targets}
          <span><strong>{$view.labels.targets}:</strong> {hoveredCard.targets}</span>
        {/if}
      </div>
      {#if hoveredCard.traits.length}
        <p class="spell-hand__preview-traits">{hoveredCard.traits.join(' · ')}</p>
      {/if}
      <p>{hoveredCard.description || $view.labels.empty}</p>
    </aside>
  {/if}

  {#if cantripsOpen}
    <div class="spell-hand__cantrip-menu" id="spell-hand-cantrip-menu">
      <header>
        <h3>{$view.labels.cantripDeckTitle}</h3>
        <button type="button" aria-label={$view.labels.close} onclick={() => (cantripsOpen = false)}>
          {$view.labels.close}
        </button>
      </header>
      {#if $view.cantrips.length}
        <div class="spell-hand__cantrip-grid">
          {#each $view.cantrips as card, index (card.id)}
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
    <button
      class="spell-hand__cantrip-toggle"
      type="button"
      aria-controls="spell-hand-cantrip-menu"
      aria-expanded={cantripsOpen}
      disabled={!$view.cantrips.length}
      onclick={() => (cantripsOpen = !cantripsOpen)}
    >
      {$view.labels.cantripDeck} ({$view.cantrips.length})
    </button>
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
</section>
