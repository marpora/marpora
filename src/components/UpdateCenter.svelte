<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { invoke } from '@tauri-apps/api/core'
  import { desktop } from '../lib/files'
  import { version } from '../../package.json'
  import { translator, errorMessage, type Language } from '../lib/i18n'
  import { UpdateController, nativeUpdates, type UpdateState, type UpdateProgress } from '../lib/updates'
  let { language, automatic, blocked, prepare, onopen, oninstalling }: { language: Language; automatic: boolean; blocked: boolean; prepare: () => Promise<boolean>; onopen: (open: boolean) => void; oninstalling: (installing: boolean) => void } = $props()
  const t = $derived(translator(language))
  let updateState = $state<UpdateState>({ phase: 'idle', update: null, progress: null, error: null })
  let supported = $state(false), visible = $state(false), dialog = $state<HTMLDialogElement>()
  const controller = new UpdateController(nativeUpdates, value => updateState = value)
  const running = $derived(['checking','downloading','verifying','preparing','installing'].includes(updateState.phase))
  export async function open() { visible = true; onopen(true); await tick(); dialog?.showModal(); if (supported && ['idle','current','error'].includes(updateState.phase)) void controller.check() }
  function close() { if (['preparing','installing'].includes(updateState.phase)) return; visible = false; onopen(false) }
  $effect(() => { oninstalling(updateState.phase === 'installing') })
  onMount(() => {
    if (!desktop) return
    let disposed = false, unlisten: (() => void) | undefined, timer: ReturnType<typeof setInterval> | undefined
    void (async () => {
      const status = await invoke<{ supported: boolean } | null>('updater_status')
      if (disposed || !status?.supported) return
      supported = true
      const { listen } = await import('@tauri-apps/api/event')
      const stop = await listen<UpdateProgress>('update-progress', event => controller.progress(event.payload))
      if (disposed) { stop(); return }; unlisten = stop
      if (automatic) void controller.check(false)
      timer = setInterval(() => { if (automatic && !blocked && document.visibilityState === 'visible') void controller.check(false) }, 6 * 60 * 60 * 1000)
    })().catch(() => { /* Offline startup must remain a local editor. */ })
    return () => { disposed = true; unlisten?.(); clearInterval(timer) }
  })
</script>
{#if updateState.update && !visible && !blocked}<div class="notice update-notice" role="status"><span>{t('updateAvailable', { version: updateState.update.version })}</span><button onclick={open}>{t('reviewUpdate')}</button></div>{/if}
{#if visible}
<dialog bind:this={dialog} class="workspace-dialog update-dialog" onclose={close} oncancel={event => { if (['preparing','installing'].includes(updateState.phase)) event.preventDefault(); else close() }}>
  <h2>{t('softwareUpdates')}</h2><p>{t('installedVersion', { version })}</p>
  {#if !supported}<p>{t('updateUnsupported')}</p>
  {:else}
    {#if updateState.update}<h3>{t('updateAvailable', { version: updateState.update.version })}</h3><pre class="update-notes">{updateState.update.notes || t('noUpdateNotes')}</pre>{/if}
    <p aria-live="polite">{t(updateState.phase === 'checking' ? 'checkingUpdates' : updateState.phase === 'current' ? 'upToDate' : updateState.phase === 'downloading' ? 'downloadingUpdate' : updateState.phase === 'verifying' ? 'verifyingUpdate' : updateState.phase === 'ready' ? 'updateReady' : updateState.phase === 'preparing' ? 'savingBeforeUpdate' : updateState.phase === 'installing' ? 'installingUpdate' : 'updateHint')}</p>
    {#if updateState.phase === 'downloading' || updateState.phase === 'verifying'}<progress max="100" value={updateState.progress ?? undefined} aria-label={t('downloadingUpdate')}></progress>{/if}
    {#if updateState.error}<p class="update-error" role="alert">{errorMessage(updateState.error, language)}</p>{/if}
    {#if blocked}<p>{t('updateBlocked')}</p>{/if}
  {/if}
  <div class="media-actions">
    <button class="quiet-button" disabled={['preparing','installing'].includes(updateState.phase)} onclick={() => { dialog?.close(); close() }}>{t('close')}</button>
    {#if supported}
      {#if updateState.phase === 'ready'}<button class="quiet-button media-primary" disabled={blocked} onclick={() => controller.install(prepare)}>{t('installUpdate')}</button>
      {:else if updateState.update && !running}<button class="quiet-button media-primary" disabled={blocked} onclick={() => controller.download()}>{t('downloadUpdate')}</button>
      {:else}<button class="quiet-button" disabled={running || blocked} onclick={() => controller.check()}>{t('checkUpdates')}</button>{/if}
    {/if}
  </div>
</dialog>
{/if}
