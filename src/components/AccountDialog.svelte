<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { htmlLang, translator, type Language } from '../lib/i18n'
  import { cloudErrorKey, CloudError, deleteCloudAccount, deviceLabel, fetchAccount, forgetToken, requestCode, revokeDevice, signOutToken, storeToken, verifyCode, type CloudAccount } from '../lib/cloud'
  let { language, signedIn, onsignedin, onsignedout, onclose }: {
    language: Language
    signedIn: { email: string; token: string } | null
    onsignedin: (email: string, token: string) => void
    onsignedout: () => void
    /** Upload the session records beside the active deck; absent without a saved deck. */
    onclose: () => void
  } = $props()
  const t = $derived(translator(language))
  const when = $derived(new Intl.DateTimeFormat(htmlLang(language), { dateStyle: 'medium', timeStyle: 'short' }))

  let mode = $state<'email' | 'code' | 'account' | 'delete'>(untrack(() => signedIn) ? 'account' : 'email')
  let email = $state(''), invite = $state(''), code = $state('')
  let busy = $state(false), error = $state(''), resendAt = $state(0), now = $state(Date.now())
  let details = $state<CloudAccount | null>(null)
  let dialog: HTMLElement

  function fail(cause: unknown) {
    error = cause instanceof CloudError ? t(cloudErrorKey(cause)) : t('accountKeychain', { error: cause instanceof Error ? cause.message : String(cause) })
  }
  async function run(task: () => Promise<void>) {
    if (busy) return
    busy = true; error = ''
    try { await task() } catch (cause) { fail(cause) } finally { busy = false }
  }
  async function sendCode(address: string, inviteCode: string) {
    await requestCode(address, inviteCode, language)
    resendAt = Date.now() + 30_000; code = ''
  }
  const submitEmail = () => run(async () => { email = email.trim(); await sendCode(email, invite); mode = 'code' })
  const submitCode = () => run(async () => {
    const result = await verifyCode(email, code, deviceLabel())
    await storeToken(result.token)
    onsignedin(result.email, result.token)
    mode = 'account'; code = ''; invite = ''
    await load(result.token)
  })
  async function load(token: string) {
    try { details = await fetchAccount(token) }
    catch (cause) {
      if (cause instanceof CloudError && cause.code === 'unauthorized') { await forgetToken().catch(() => {}); onsignedout(); mode = 'email'; error = t('accountErrorSignedOut') }
      else fail(cause)
    }
  }
  const signOut = () => run(async () => {
    if (!signedIn) return
    // Revoke on the service when reachable; forgetting locally always signs out here.
    await signOutToken(signedIn.token).catch(() => {})
    await forgetToken()
    onsignedout(); details = null; mode = 'email'
  })
  const revoke = (id: string) => run(async () => { if (signedIn) { await revokeDevice(signedIn.token, id); await load(signedIn.token) } })
  const startDelete = () => run(async () => { if (signedIn) { await sendCode(signedIn.email, ''); mode = 'delete' } })
  const confirmDelete = () => run(async () => {
    if (!signedIn) return
    await deleteCloudAccount(signedIn.token, code)
    await forgetToken().catch(() => {})
    onsignedout(); details = null; code = ''; mode = 'email'
  })
  const resend = () => run(async () => { await sendCode(mode === 'delete' && signedIn ? signedIn.email : email, mode === 'delete' ? '' : invite) })

  // Escape closes from anywhere, even after the focused control disappeared.
  function escape(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); if (!busy) onclose() }
  }
  function keys(event: KeyboardEvent) {
    if (event.key !== 'Tab') return
    const targets = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'))
    const first = targets[0], last = targets.at(-1)
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }
  onMount(() => {
    dialog.focus()
    if (signedIn) void load(signedIn.token)
    const timer = setInterval(() => now = Date.now(), 1000)
    return () => clearInterval(timer)
  })
  const wait = $derived(Math.max(0, Math.ceil((resendAt - now) / 1000)))
</script>
<svelte:window onkeydown={escape}/>
<div class="presentation-dialog-backdrop">
  <div class="presentation-dialog account-dialog" bind:this={dialog} tabindex="-1" onkeydown={keys} role="dialog" aria-modal="true" aria-labelledby="account-title" data-testid="account-dialog">
    <div class="account-heading"><h2 id="account-title">{t('account')}</h2><button class="icon-button" onclick={onclose} disabled={busy} aria-label={t('close')}>×</button></div>
    {#if mode === 'email'}
      <p>{t('accountIntro')}</p>
      <form onsubmit={event => { event.preventDefault(); void submitEmail() }}>
        <label for="account-email">{t('accountEmail')}</label>
        <input id="account-email" type="email" autocomplete="email" required bind:value={email} disabled={busy}/>
        <label for="account-invite">{t('accountInvite')}</label>
        <input id="account-invite" autocomplete="off" autocapitalize="characters" spellcheck="false" bind:value={invite} disabled={busy}/>
        {#if error}<p class="presentation-error" role="alert">{error}</p>{/if}
        <div class="presentation-dialog-actions"><button class="presentation-primary" type="submit" disabled={busy || !email.trim()}>{t('accountSendCode')}</button></div>
      </form>
    {:else if mode === 'code' || mode === 'delete'}
      {#if mode === 'delete'}<p class="account-danger">{t('accountDeleteText')}</p>{/if}
      <p role="status">{t('accountCodeSent', { email: mode === 'delete' ? signedIn?.email || '' : email })}</p>
      <form onsubmit={event => { event.preventDefault(); void (mode === 'delete' ? confirmDelete() : submitCode()) }}>
        <label for="account-code">{t('accountCode')}</label>
        <input id="account-code" class="account-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern={'[0-9]{6}'} required bind:value={code} disabled={busy}/>
        {#if error}<p class="presentation-error" role="alert">{error}</p>{/if}
        <div class="presentation-dialog-actions">
          {#if mode === 'code'}<button class="quiet-button" type="button" disabled={busy} onclick={() => { mode = 'email'; error = ''; code = '' }}>{t('accountOtherEmail')}</button>
          {:else}<button class="quiet-button" type="button" disabled={busy} onclick={() => { mode = 'account'; error = ''; code = '' }}>{t('cancel')}</button>{/if}
          <button class="quiet-button" type="button" disabled={busy || wait > 0} onclick={resend}>{wait > 0 ? t('accountResendIn', { seconds: wait }) : t('accountResend')}</button>
          <button class={mode === 'delete' ? 'presentation-primary account-delete' : 'presentation-primary'} type="submit" disabled={busy || !/^\d{6}$/.test(code.trim())}>{mode === 'delete' ? t('accountDeleteConfirm') : t('accountVerify')}</button>
        </div>
      </form>
    {:else}
      <p>{t('accountSignedInAs', { email: signedIn?.email || '' })}</p>
      <h3>{t('accountDevices')}</h3>
      {#if details}
        <ul class="account-devices" data-testid="account-devices">
          {#each details.devices as device (device.id)}
            <li><span><strong>{device.name}</strong>{#if device.current}{` · ${t('accountThisDevice')}`}{/if}<small>{t('accountLastUsed', { date: when.format(new Date(device.lastUsedAt)) })}</small></span>
              {#if !device.current}<button class="quiet-button" disabled={busy} onclick={() => revoke(device.id)}>{t('accountSignOut')}</button>{/if}</li>
          {/each}
        </ul>
      {:else if !error}<p role="status">{t('accountLoading')}</p>{/if}
      {#if error}<p class="presentation-error" role="alert">{error}</p>{/if}
      <div class="presentation-dialog-actions">
        <button class="quiet-button account-delete-link" disabled={busy} onclick={startDelete}>{t('accountDelete')}</button>
        <button class="presentation-primary" disabled={busy} onclick={signOut}>{t('accountSignOut')}</button>
      </div>
    {/if}
  </div>
</div>
<style>
  .account-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .account-heading h2 { margin: 0; }
  .account-dialog input { width: 100%; padding: 10px; border: 1px solid var(--color-rule); border-radius: 5px; background: var(--color-paper-2); color: var(--color-ink); font: inherit; }
  .account-dialog label { margin-top: 16px; }
  .account-code { font: 600 22px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace !important; letter-spacing: .3em; }
  .account-dialog h3 { margin: 20px 0 8px; font-size: 14px; }
  .account-devices { list-style: none; margin: 0; padding: 0; border: 1px solid var(--color-rule); border-radius: 6px; }
  .account-devices li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; }
  .account-devices li + li { border-top: 1px solid var(--color-rule); }
  .account-devices small { display: block; color: var(--color-muted); }
  .account-danger { color: var(--color-warning-ink) !important; }
  .account-delete { background: var(--color-error); }
  .account-delete-link { margin-right: auto; }
</style>
