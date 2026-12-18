<script lang="ts">
  import { fly } from 'svelte/transition';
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

{#snippet spellPreview(card: SpellCardView)}
  <aside class="spell-hand__preview" aria-live="polite">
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
    onmouseenter={() => (hoveredCard = card)}
    onfocusin={() => (hoveredCard = card)}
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
        {#if !card.isCantrip}
          <button type="button" onclick={() => onDiscard(card)}>{$view.labels.discard}</button>
        {/if}
      </div>
    {/if}
  </article>
{/snippet}

<section class="spell-hand" aria-label={$view.labels.title}>
  {#if hoveredCard && !cantripsOpen}
    {@render spellPreview(hoveredCard)}
  {/if}

  {#if cantripsOpen}
    <div class="spell-hand__cantrip-menu" id="spell-hand-cantrip-menu">
      <header>
        <h3>{$view.labels.cantripDeckTitle}</h3>
        <button type="button" aria-label={$view.labels.close} onclick={() => (cantripsOpen = false)}>
          {$view.labels.close}
        </button>
      </header>
      {#if hoveredCard}
        {@render spellPreview(hoveredCard)}
      {/if}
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
