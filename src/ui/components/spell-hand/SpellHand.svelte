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
</script>

<section class="spell-hand" aria-label={$view.labels.title}>
  <header class="spell-hand__header">
    <h2>{$view.labels.title}</h2>
    <span>{$view.actorName} · {$view.labels.handCount.replace('{count}', String($view.cards.length))}</span>
  </header>

  {#if $view.cards.length}
    <div class="spell-hand__cards">
      {#each $view.cards as card (card.id)}
        <article class:spell-hand__card--signature={card.signature} class="spell-hand__card">
          <div class="spell-hand__card-top">
            <img src={card.img} alt="" />
            <div class="spell-hand__card-title">
              <strong>{card.name}</strong>
              {#if card.signature}
                <span class="spell-hand__signature">{$view.labels.signature}</span>
              {/if}
            </div>
          </div>
          {#if $view.interactive}
            <div class="spell-hand__actions">
              <button type="button" disabled={!card.castable || card.played} onclick={() => onCast(card)}>
                {$view.labels.cast}
              </button>
              <button type="button" onclick={() => onDiscard(card)}>{$view.labels.discard}</button>
            </div>
          {/if}
        </article>
      {/each}
    </div>
  {:else}
    <p class="spell-hand__empty">{$view.labels.empty}</p>
  {/if}
</section>
