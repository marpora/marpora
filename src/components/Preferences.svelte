<script lang="ts">
  import { desktop } from '../lib/files'
  import { languageList, translator } from '../lib/i18n'
  import type { Preferences } from '../lib/preferences'
  let { value, onchange, onclose, onupdates, account = null, onaccount }: { value: Preferences; onchange: (value: Preferences) => void; onclose: () => void; onupdates: () => void; account?: { email: string } | null; onaccount?: () => void } = $props()
  const t = $derived(translator(value.language))
  const colors = ['system', 'blue', 'teal', 'rose', 'amber'] as const
</script>

<div class="preferences-panel" role="region" aria-label={t('preferences')}>
  <div class="preferences-heading"><strong>{t('preferences')}</strong><button class="icon-button" onclick={onclose} aria-label={t('close')}>×</button></div>
  <label for="language">{t('language')}</label>
  <select id="language" value={value.language} onchange={(event) => onchange({ ...value, language: event.currentTarget.value as Preferences['language'] })}>
    {#each languageList as item}<option value={item.code}>{item.label}</option>{/each}
  </select>
  <label for="appearance">{t('appearance')}</label>
  <select id="appearance" value={value.appearance} onchange={(event) => onchange({ ...value, appearance: event.currentTarget.value as Preferences['appearance'] })}>
    <option value="system">{t('system')}</option><option value="light">{t('light')}</option><option value="dark">{t('dark')}</option>
  </select>
  <label for="accent">{t('accent')}</label>
  <select id="accent" value={value.accent} onchange={(event) => onchange({ ...value, accent: event.currentTarget.value as Preferences['accent'] })}>
    {#each colors as color}<option value={color}>{t(color)}</option>{/each}
  </select>
  {#if desktop}<label for="auto-updates">{t('autoUpdates')}</label><input id="auto-updates" type="checkbox" checked={value.autoUpdates} onchange={event => onchange({ ...value, autoUpdates: event.currentTarget.checked })}/>
  <button class="quiet-button updates-preference" onclick={onupdates}>{t('checkUpdates')}</button>{/if}
  {#if onaccount}<span class="account-preference-label">{t('account')}</span><button class="quiet-button account-preference" onclick={onaccount} title={account?.email || undefined} data-testid="account-button">{account ? account.email || t('accountSignedIn') : t('accountSignIn')}</button>{/if}
  <p>{t('preferencesHint')}</p>
</div>
