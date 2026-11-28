<script lang="ts">
  import { onMount } from 'svelte'
  import { translator, type Language } from '../lib/i18n'
  let { language, oncreate, onclose }: { language: Language; oncreate: (name: string, slides: boolean) => Promise<void>; onclose: () => void } = $props()
  const t = $derived(translator(language))
  let dialog: HTMLDialogElement
  let name = $state('Presentation.md'), slides = $state(true), busy = $state(false), error = $state('')
  onMount(() => { dialog.showModal() })
</script>
<dialog class="workspace-dialog" bind:this={dialog} onclose={onclose} oncancel={event => { if (busy) event.preventDefault() }}>
  <form onsubmit={async event => { event.preventDefault(); busy = true; error = ''; try { await oncreate(name, slides); onclose() } catch (cause) { error = String(cause) } finally { busy = false } }}>
    <h2>{t('newWorkspaceFile')}</h2>
    <label for="workspace-filename">{t('documentFilename')}</label><input id="workspace-filename" bind:value={name} required pattern="[^/\\:]+\.[mM][dD]" autocomplete="off" disabled={busy}/>
    <label class="checkbox-label"><input type="checkbox" bind:checked={slides} disabled={busy}/>{t('slides')}</label>
    {#if error}<p role="alert">{error}</p>{/if}
    <div class="media-actions"><button type="button" class="quiet-button" disabled={busy} onclick={onclose}>{t('cancel')}</button><button class="media-primary quiet-button" disabled={busy} type="submit">{t('create')}</button></div>
  </form>
</dialog>
