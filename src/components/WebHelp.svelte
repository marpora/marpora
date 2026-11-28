<script lang="ts">
  import { onMount } from 'svelte'
  import { translator, type Language } from '../lib/i18n'
  let { language, onclose }: { language: Language; onclose: () => void } = $props()
  const t = $derived(translator(language))
  let dialog: HTMLDialogElement
  onMount(() => dialog.showModal())
</script>
<dialog class="workspace-dialog web-help" bind:this={dialog} onclose={onclose} aria-labelledby="web-help-title">
  <h2 id="web-help-title">{t('onlineTitle')}</h2>
  <p>{t('onlineLocal')}</p>
  <ul><li>{t('onlineStorage')}</li><li>{t('onlineCopies')}</li><li>{t('onlinePresentation')}</li><li>{t('onlineRemote')}</li></ul>
  <p>{t('onlineDesktop')}</p>
  <div class="media-actions"><a class="quiet-button" href={language === 'zh' ? '/zh/#download' : '/#download'} target="_blank" rel="noopener">{t('getDesktop')}</a><button class="quiet-button media-primary" onclick={() => dialog.close()}>{t('close')}</button></div>
</dialog>
