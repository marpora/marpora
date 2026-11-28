<script lang="ts">
  import { onMount } from 'svelte'
  import { translator, type Language } from '../lib/i18n'
  let { language, workspace, onclose }: { language: Language; workspace: string | null; onclose: () => void } = $props()
  const t = $derived(translator(language))
  let dialog: HTMLDialogElement
  onMount(() => dialog.showModal())
</script>
<dialog class="workspace-dialog ai-dialog" bind:this={dialog} onclose={onclose}>
  <h2>{t('workWithAI')}</h2>
  <p>{t('aiLocalHint')}</p>
  <ol><li>{t('aiStepFolder')}{#if workspace}<code>{workspace}</code>{/if}</li><li>{t('aiStepWrite')}</li><li>{t('aiStepReview')}</li></ol>
  <pre><code>node scripts/marpora.mjs init /path/to/workspace
node scripts/marpora.mjs list --workspace /path/to/workspace
node scripts/marpora.mjs write deck.md --workspace /path/to/workspace --stdin</code></pre>
  <p>{t('aiCliHint')}</p>
  <div class="media-actions"><button class="quiet-button" onclick={onclose}>{t('close')}</button></div>
</dialog>
