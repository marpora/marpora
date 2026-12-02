<script lang="ts">
  import { translator, type Language } from '../lib/i18n'
  // Toolbar entry for Marpora Cloud (desktop). Signed out it opens sign-in;
  // signed in it shows the open deck's course, uploads and the account.
  let { language, user, folder, pending, readCourse, onsignin, onaccount, onhistory, onupload, oncourse, onretry }: {
    language: Language
    user: { email: string } | null
    /** Display name of the open deck's folder, or null when no saved deck is open. */
    folder: string | null
    /** Records waiting in the upload queue. */
    pending: number
    readCourse: () => Promise<{ name: string } | null>
    onsignin: () => void
    onaccount: () => void
    onhistory: () => void
    onupload: () => void
    oncourse: () => void
    onretry: () => void
  } = $props()
  const t = $derived(translator(language))
  let open = $state(false)
  // undefined while the folder's link is read.
  let course = $state<{ name: string } | null | undefined>(undefined)

  function toggle() {
    if (!user) { onsignin(); return }
    open = !open
    if (open && folder) { course = undefined; readCourse().then(value => course = value, () => course = null) }
  }
  function act(action: () => void) { open = false; action() }
</script>

<svelte:window onpointerdown={event => { if (!(event.target as Element).closest('.cloud-anchor')) open = false }} onkeydown={event => { if (open && event.key === 'Escape') { event.preventDefault(); open = false } }}/>
<div class="cloud-anchor">
  {#if user}
    <button class="icon-button cloud-button" aria-label={t('cloudMenu')} title={user.email} aria-expanded={open} onclick={toggle} data-testid="cloud-button">
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 15.5h8.5a3.5 3.5 0 0 0 .3-7 5 5 0 0 0-9.6 1.3A3 3 0 0 0 6 15.5Z"/></svg>
      {#if pending > 0}<span class="cloud-badge" data-testid="cloud-pending-badge"></span>{/if}
    </button>
  {:else}
    <button class="quiet-button cloud-button" onclick={toggle} data-testid="cloud-button">
      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 15.5h8.5a3.5 3.5 0 0 0 .3-7 5 5 0 0 0-9.6 1.3A3 3 0 0 0 6 15.5Z"/></svg>{t('accountSignIn')}
    </button>
  {/if}
  {#if open && user}
    <div class="cloud-menu" role="region" aria-label={t('cloudMenu')} data-testid="cloud-menu">
      <div class="cloud-who"><strong>{t('cloudMenu')}</strong><span title={user.email}>{user.email}</span></div>
      {#if folder}
        <div class="cloud-section">
          <span class="cloud-label">{t('cloudCourseFor', { folder })}</span>
          <div class="cloud-course">
            <span data-testid="cloud-course">{course === undefined ? '…' : course ? course.name : t('cloudNoCourse')}</span>
            <button class="quiet-button" disabled={course === undefined} onclick={() => act(oncourse)}>{course ? t('cloudChangeCourse') : t('cloudChooseCourse')}</button>
          </div>
          <button class="cloud-action" onclick={() => act(onupload)} data-testid="upload-folder">{t('accountUploadFolder')}</button>
          <small>{t('accountRecordsText')}</small>
        </div>
      {:else}
        <div class="cloud-section"><small>{t('cloudOpenDeck')}</small></div>
      {/if}
      {#if pending > 0}
        <div class="cloud-section cloud-pending"><span>{t('cloudPending', { count: pending })}</span><button class="quiet-button" onclick={() => act(onretry)}>{t('cloudRetry')}</button></div>
      {/if}
      <button class="cloud-action" onclick={() => act(onhistory)} data-testid="history-button">{t('cloudHistory')}</button>
      <button class="cloud-action" onclick={() => act(onaccount)} data-testid="account-button">{t('cloudAccount')}</button>
    </div>
  {/if}
</div>

<style>
  .cloud-anchor { position: relative; }
  .cloud-button { position: relative; }
  .cloud-button svg { fill: none; }
  .cloud-badge { position: absolute; top: 6px; right: 6px; width: 7px; height: 7px; border-radius: 50%; background: var(--color-accent-2); box-shadow: 0 0 0 2px var(--color-paper-3); }
  .cloud-menu { position: absolute; top: calc(100% + 12px); right: 0; z-index: var(--z-dropdown); width: 300px; padding: 6px; display: grid; gap: 2px; background: var(--color-paper-3); border: 1px solid var(--color-rule); border-radius: 8px; color: var(--color-ink); font-size: 12px; }
  .cloud-who { display: grid; gap: 2px; padding: 8px 10px 10px; border-bottom: 1px solid var(--color-rule); }
  .cloud-who span { color: var(--color-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cloud-section { display: grid; gap: 6px; padding: 10px; border-bottom: 1px solid var(--color-rule); }
  .cloud-section small { color: var(--color-muted); font-size: 11px; line-height: 1.5; }
  .cloud-label { color: var(--color-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cloud-course, .cloud-pending { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .cloud-course span { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cloud-course .quiet-button, .cloud-pending .quiet-button { min-height: 28px; flex: none; border: 1px solid var(--color-rule); border-radius: 6px; }
  .cloud-section .cloud-action { justify-self: stretch; margin-top: 2px; border: 1px solid var(--color-rule); border-radius: 6px; background: var(--color-paper); }
  .cloud-action { min-height: 34px; padding: 0 10px; text-align: left; font-size: 12px; font-weight: 600; border-radius: 6px; }
  .cloud-section .cloud-action { text-align: center; }
</style>
