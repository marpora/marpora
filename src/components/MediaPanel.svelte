<script lang="ts">
  import { translator, type Language } from '../lib/i18n'
  import { mediaTypes, type MediaOptions } from '../lib/media'
  let { language, options = $bindable(), slides, disabled, oninsert, onapply }: { language: Language; options: MediaOptions; slides: boolean; disabled: boolean; oninsert: (files: File[]) => void; onapply: () => void } = $props()
  const t = $derived(translator(language))
  let input: HTMLInputElement
</script>
<div class="media-panel" role="group" aria-label={t('insertMedia')}>
  <p>{t('mediaHint')}</p>
  <label for="media-alt">{t('imageDescription')}</label><input id="media-alt" type="text" bind:value={options.alt} placeholder={t('imageDescription')}/>
  <label for="media-layout">{t('imageLayout')}</label><select id="media-layout" bind:value={options.layout} disabled={!slides}><option value="inline">{t('imageInline')}</option><option value="left">{t('imageLeft')}</option><option value="right">{t('imageRight')}</option><option value="background">{t('imageBackground')}</option></select>
  <label for="media-width">{t('imageWidth')}</label><input id="media-width" type="number" min="0" max="4096" step="10" bind:value={options.width}/>
  <p>{t('imageWidthHint')}</p>
  <div class="media-actions"><button class="quiet-button" {disabled} onclick={onapply}>{t('applyToImage')}</button><button class="media-primary quiet-button" {disabled} onclick={() => input.click()}>{t('chooseMedia')}</button></div>
  <input class="file-input" bind:this={input} type="file" accept={mediaTypes} multiple onchange={() => { const files = Array.from(input.files || []); input.value = ''; oninsert(files) }}/>
</div>
