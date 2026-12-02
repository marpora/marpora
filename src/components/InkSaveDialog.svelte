<script lang="ts">
  import { onMount } from 'svelte'
  import { translator, type Language } from '../lib/i18n'
  let { language, pages, busy, error, onsave, ondiscard }: {
    language: Language; pages: number; busy: boolean; error: string
    onsave: (format: 'pdf' | 'html') => void; ondiscard: () => void
  } = $props()
  const t = $derived(translator(language))
  let dialog: HTMLElement
  function keys(event: KeyboardEvent) {
    // Escape is what ends a presentation; never let a repeated key silently discard ink.
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); return }
    if (event.key !== 'Tab') return
    const targets = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled)'))
    const first = targets[0], last = targets.at(-1)
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }
  onMount(() => dialog.focus())
</script>
<div class="presentation-dialog-backdrop">
  <div class="presentation-dialog" bind:this={dialog} tabindex="-1" onkeydown={keys} role="dialog" aria-modal="true" aria-labelledby="ink-save-title" data-testid="ink-save-dialog">
    <h2 id="ink-save-title">{t('inkSaveTitle')}</h2>
    <p>{t('inkSaveText', { count: pages })}</p>
    {#if error}<p class="presentation-error" role="alert">{error}</p>{/if}
    <div class="presentation-dialog-actions">
      <button class="quiet-button" disabled={busy} onclick={ondiscard}>{t('inkDiscard')}</button>
      <button class="quiet-button" disabled={busy} onclick={() => onsave('html')}>{t('inkSaveHtml')}</button>
      <button class="presentation-primary" disabled={busy} onclick={() => onsave('pdf')}>{t('inkSavePdf')}</button>
    </div>
  </div>
</div>
