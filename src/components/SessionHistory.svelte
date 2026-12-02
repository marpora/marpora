<script lang="ts">
  import { onMount } from 'svelte'
  import { translator, type Language } from '../lib/i18n'
  import { cloudErrorKey, CloudError, deleteRecord, getRecord, listCourses, listRecords, type CloudCourse, type CloudRecordSummary } from '../lib/cloud'
  import { recordFileName, sessionDetail, type SessionDetail } from '../lib/history'
  // Session history (desktop): the teacher's uploaded live records by course,
  // and one session's polls and feedback. Reads the cloud; local files stay as they are.
  let { language, token, initialCourse = null, onexport, onsignedout, onclose }: {
    language: Language
    token: string
    /** The open deck folder's course, shown first. */
    initialCourse?: string | null
    /** Save a record as a JSON file; resolves false when the teacher cancels. */
    onexport: (name: string, content: string) => Promise<boolean>
    onsignedout: () => void
    onclose: () => void
  } = $props()
  const t = $derived(translator(language))
  type Selection = string | 'none'

  let courses = $state<CloudCourse[] | null>(null), unfiled = $state(0)
  let selected = $state<Selection | null>(null)
  let records = $state<CloudRecordSummary[]>([]), next = $state<string | null>(null), listing = $state(false)
  let open = $state<{ summary: CloudRecordSummary; detail: SessionDetail | null; record: unknown } | null>(null)
  let busy = $state(false), confirmDelete = $state(false), error = $state(''), notice = $state('')
  let dialog: HTMLElement
  let request = 0

  const dateFormat = $derived(new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }))
  const when = (iso: string) => { const time = Date.parse(iso); return Number.isFinite(time) ? dateFormat.format(time) : iso }
  const percent = (share: number) => `${Math.round(share * 100)}%`

  function fail(cause: unknown) {
    if (cause instanceof CloudError && cause.code === 'unauthorized') { onsignedout(); return }
    error = t(cloudErrorKey(cause))
  }

  async function choose(course: Selection, more = false) {
    const ticket = ++request
    if (!more) { selected = course; records = []; next = null; open = null; confirmDelete = false }
    listing = true; error = ''
    try {
      const page = await listRecords(token, course, more ? next : null)
      if (ticket !== request) return
      records = more ? [...records, ...page.records] : page.records
      next = page.next
    } catch (cause) { if (ticket === request) fail(cause) } finally { if (ticket === request) listing = false }
  }

  async function show(summary: CloudRecordSummary) {
    busy = true; error = ''; notice = ''; confirmDelete = false
    try {
      const full = await getRecord(token, summary.id)
      open = { summary, detail: sessionDetail(full.record), record: full.record }
    } catch (cause) { fail(cause) } finally { busy = false }
  }

  async function download() {
    if (!open) return
    busy = true; error = ''; notice = ''
    try {
      const saved = await onexport(recordFileName(open.summary.id, open.summary.deckFile), JSON.stringify(open.record, null, 2) + '\n')
      if (saved) notice = t('historyDownloaded')
    } catch { error = t('historyDownloadFailed') } finally { busy = false }
  }

  async function remove() {
    if (!open) return
    const id = open.summary.id
    busy = true; error = ''
    try {
      await deleteRecord(token, id)
      records = records.filter(record => record.id !== id)
      if (courses) courses = courses.map(course => course.id === open?.summary.course ? { ...course, records: Math.max(0, course.records - 1) } : course)
      if (!open.summary.course) unfiled = Math.max(0, unfiled - 1)
      open = null; confirmDelete = false
    } catch (cause) { fail(cause) } finally { busy = false }
  }

  function escape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || busy) return
    event.preventDefault()
    if (confirmDelete) confirmDelete = false
    else if (open) open = null
    else onclose()
  }

  onMount(() => {
    dialog.focus()
    Promise.all([listCourses(token), listRecords(token, 'none')]).then(([list, none]) => {
      courses = list
      unfiled = none.records.length
      const first = list.find(course => course.id === initialCourse) ?? list.find(course => course.records > 0 && !course.archived) ?? list.find(course => !course.archived) ?? list[0]
      if (first) void choose(first.id)
      else if (unfiled) void choose('none')
    }, cause => { courses = []; fail(cause) })
  })
</script>

<svelte:window onkeydown={escape}/>
<div class="presentation-dialog-backdrop">
  <div class="history" bind:this={dialog} tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="history-title" data-testid="session-history">
    <header class="history-head">
      <h2 id="history-title">{t('historyTitle')}</h2>
      <button class="icon-button" onclick={onclose} disabled={busy} aria-label={t('close')}>×</button>
    </header>
    <div class="history-body">
      <nav class="history-courses" aria-label={t('historyCourses')}>
        <span class="history-label">{t('historyCourses')}</span>
        {#if courses === null}<span class="history-muted">…</span>{/if}
        {#each courses || [] as course (course.id)}
          <button class:active={selected === course.id} aria-current={selected === course.id ? 'true' : undefined} onclick={() => choose(course.id)}>
            <span>{course.name}</span><small>{course.archived ? t('historyArchived') : course.records}</small>
          </button>
        {/each}
        {#if unfiled}
          <button class:active={selected === 'none'} aria-current={selected === 'none' ? 'true' : undefined} onclick={() => choose('none')}><span>{t('historyNoCourse')}</span><small>{unfiled}{next && selected === 'none' ? '+' : ''}</small></button>
        {/if}
      </nav>

      <section class="history-main" aria-live="polite">
        {#if error}<p class="history-error" role="alert">{error}</p>{/if}
        {#if open}
          <button class="quiet-button history-back" onclick={() => { open = null; confirmDelete = false }} disabled={busy}>‹ {t('historyBack')}</button>
          {@const detail = open.detail}
          <div class="history-detail" data-testid="session-detail">
            <h3>{detail?.title || open.summary.title || open.summary.id}</h3>
            <p class="history-meta">{when(open.summary.startedAt)}{detail?.minutes ? ` · ${t('historyMinutes', { count: detail.minutes })}` : ''} · {t('liveParticipants', { count: open.summary.participants })}{open.summary.deckFile ? ` · ${open.summary.deckFile}` : ''}</p>
            {#if !detail}
              <p class="history-muted">{t('historyUnreadable')}</p>
            {:else}
              <h4>{t('historyPolls')}</h4>
              {#if !detail.polls.length}<p class="history-muted">{t('historyNoPolls')}</p>{/if}
              {#each detail.polls as poll, index (index)}
                <article class="history-poll" data-testid="history-poll">
                  <div class="history-poll-head"><small>{t('historySlide', { slide: poll.slide + 1 })}{poll.slideTitle ? ` · ${poll.slideTitle}` : ''}</small>
                    <strong>{[poll.correctShare === null ? '' : t('historyCorrectShare', { share: percent(poll.correctShare) }), poll.dontKnow ? t('historyDontKnowShare', { share: percent(poll.dontKnowShare) }) : '', t('historyVotes', { count: poll.votes })].filter(Boolean).join(' · ')}</strong></div>
                  <p>{poll.question}</p>
                  {#each poll.options as option (option.key)}
                    <div class="history-option" class:correct={option.correct}>
                      <span class="history-key">{option.key}</span>
                      <span class="history-text">{option.text}{#if option.correct}<em>{t('liveCorrect')}</em>{/if}</span>
                      <span class="history-bar"><span style:width={percent(option.share)}></span></span>
                      <span class="history-count">{option.count} · {percent(option.share)}</span>
                    </div>
                  {/each}
                  {#if poll.dontKnow}
                    <div class="history-option dont-know">
                      <span class="history-key">?</span>
                      <span class="history-text">{t('liveDontKnow')}</span>
                      <span class="history-bar"><span style:width={percent(poll.dontKnowShare)}></span></span>
                      <span class="history-count">{poll.dontKnow} · {percent(poll.dontKnowShare)}</span>
                    </div>
                  {/if}
                </article>
              {/each}
              <h4>{t('historyFeedback')}</h4>
              {#if !detail.feedback.length}<p class="history-muted">{t('historyNoFeedback')}</p>{:else}
                <table class="history-feedback" data-testid="history-feedback">
                  <thead><tr><th>{t('historySlideColumn')}</th><th title={t('historyUnclearHint')}>{t('historyUnclear')}</th><th>{t('historyLostTaps')}</th></tr></thead>
                  <tbody>{#each detail.feedback as row (row.slide)}<tr><td>{row.slide + 1}{row.title ? ` · ${row.title}` : ''}</td><td>{row.unclear || ''}</td><td>{row.lost || ''}</td></tr>{/each}</tbody>
                </table>
              {/if}
            {/if}
            <div class="history-actions">
              {#if confirmDelete}
                <span class="history-confirm">{t('historyDeleteConfirm')}</span>
                <button class="quiet-button" onclick={() => confirmDelete = false} disabled={busy}>{t('cancel')}</button>
                <button class="history-danger" onclick={remove} disabled={busy} data-testid="history-delete-confirm">{t('historyDeleteYes')}</button>
              {:else}
                {#if notice}<span class="history-muted" role="status">{notice}</span>{/if}
                <button class="quiet-button history-outline" onclick={download} disabled={busy}>{t('historyDownload')}</button>
                <button class="quiet-button history-outline" onclick={() => { confirmDelete = true; notice = '' }} disabled={busy}>{t('historyDelete')}</button>
              {/if}
            </div>
          </div>
        {:else if courses !== null && !courses.length && !unfiled}
          <p class="history-muted">{t('historyNoCourses')}</p>
        {:else}
          <ul class="history-list" data-testid="history-list">
            {#each records as record (record.id)}
              <li><button onclick={() => show(record)} disabled={busy}>
                <span class="history-when">{when(record.startedAt)}</span>
                <span class="history-name">{record.title || record.deckFile || record.id}</span>
                <span class="history-stats">{t('liveParticipants', { count: record.participants })} · {t('historyPollCount', { count: record.polls })} · {t('historyDidntFollow', { count: record.lost + record.fast })}</span>
              </button></li>
            {/each}
          </ul>
          {#if listing}<p class="history-muted">…</p>{:else if selected && !records.length && !error}<p class="history-muted">{t('historyEmpty')}</p>{/if}
          {#if next && !listing}<button class="quiet-button history-outline history-more" onclick={() => selected && choose(selected, true)}>{t('historyMore')}</button>{/if}
        {/if}
      </section>
    </div>
  </div>
</div>

<style>
  .history { width: min(920px, 100%); height: min(640px, calc(100vh - 48px)); display: grid; grid-template-rows: auto 1fr; background: var(--color-paper); color: var(--color-ink); border: 1px solid var(--color-rule); border-radius: 12px; box-shadow: 0 20px 80px #0004; overflow: hidden; }
  .history:focus { outline: none; }
  .history-head { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--color-rule); }
  .history-head h2 { margin: 0; font-size: 18px; letter-spacing: -.3px; }
  .history-body { display: grid; grid-template-columns: 220px 1fr; min-height: 0; }
  .history-courses { display: flex; flex-direction: column; gap: 2px; padding: 14px 10px; border-right: 1px solid var(--color-rule); background: var(--color-paper-2); overflow: auto; }
  .history-label { padding: 0 10px 6px; color: var(--color-muted); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .4px; }
  .history-courses button { display: flex; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 6px; text-align: left; font-size: 13px; background: transparent; }
  .history-courses button span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .history-courses button small { color: var(--color-muted); flex: none; }
  .history-courses button.active { background: var(--color-paper); font-weight: 600; box-shadow: inset 0 0 0 1px var(--color-rule); }
  .history-main { padding: 16px 20px 20px; overflow: auto; min-width: 0; }
  .history-muted { color: var(--color-muted); font-size: 13px; }
  .history-error { color: var(--color-warning-ink); font-size: 13px; }
  .history-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .history-list button { width: 100%; display: grid; grid-template-columns: auto 1fr; gap: 2px 14px; padding: 10px 12px; text-align: left; border: 1px solid var(--color-rule); border-radius: 8px; background: var(--color-paper); }
  .history-list button:hover:not(:disabled) { border-color: var(--color-accent); }
  .history-when { font-weight: 600; font-size: 13px; }
  .history-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
  .history-stats { grid-column: 1 / -1; color: var(--color-muted); font-size: 12px; }
  .history-outline { border: 1px solid var(--color-rule); border-radius: 6px; }
  .history-more { margin-top: 10px; }
  .history-back { margin: -4px 0 8px -8px; color: var(--color-muted); }
  .history-detail h3 { margin: 0; font-size: 18px; }
  .history-meta { margin: 4px 0 18px; color: var(--color-muted); font-size: 13px; }
  .history-detail h4 { margin: 20px 0 8px; font-size: 13px; }
  .history-poll { padding: 12px 14px; margin-bottom: 8px; border: 1px solid var(--color-rule); border-radius: 8px; }
  .history-poll-head { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; }
  .history-poll-head small { color: var(--color-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .history-poll-head strong { flex: none; }
  .history-poll p { margin: 6px 0 10px; font-size: 14px; }
  .history-option { display: grid; grid-template-columns: 22px minmax(0, 1.4fr) minmax(60px, 1fr) 72px; align-items: center; gap: 10px; padding: 3px 0; font-size: 13px; }
  .history-key { font-weight: 700; color: var(--color-muted); }
  .history-option.correct .history-key { color: var(--color-accent); }
  .history-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .history-text em { margin-left: 8px; font-style: normal; font-size: 11px; color: var(--color-accent); font-weight: 600; }
  .history-bar { height: 8px; border-radius: 4px; background: var(--color-paper-2); overflow: hidden; }
  .history-bar span { display: block; height: 100%; background: var(--color-muted); opacity: .45; }
  .history-option.correct .history-bar span { background: var(--color-accent); opacity: 1; }
  .history-option.dont-know { color: var(--color-muted); }
  .history-feedback th:nth-child(2), .history-feedback td:nth-child(2) { width: 120px; }
  .history-count { text-align: right; color: var(--color-muted); font-variant-numeric: tabular-nums; }
  .history-feedback { width: 100%; border-collapse: collapse; font-size: 13px; }
  .history-feedback th { text-align: left; color: var(--color-muted); font-weight: 600; font-size: 12px; }
  .history-feedback th, .history-feedback td { padding: 6px 8px; border-bottom: 1px solid var(--color-rule); }
  .history-feedback th:not(:first-child), .history-feedback td:not(:first-child) { width: 90px; text-align: right; font-variant-numeric: tabular-nums; }
  .history-actions { display: flex; align-items: center; justify-content: flex-end; gap: 10px; margin-top: 24px; }
  .history-confirm { margin-right: auto; font-size: 13px; }
  .history-danger { min-height: 36px; padding: 0 16px; border-radius: 6px; background: var(--color-warning-ink, #b42318); color: white; }
  @media (max-width: 680px) { .history-body { grid-template-columns: 1fr; grid-template-rows: auto 1fr; } .history-courses { flex-direction: row; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--color-rule); } .history-label { display: none; } }
</style>
