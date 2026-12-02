<script lang="ts">
  import { translator, type Language } from '../lib/i18n'
  import { DONT_KNOW, type LiveState, type Quiz } from '../lib/live'
  let { live, quiz, slide, overlay, language, onopen, onclose, onreveal, ontogglejoin, onhideresults, onend, onjump }: {
    live: LiveState; quiz: Quiz | null; slide: number; overlay: 'join' | 'results' | null; language: Language
    onopen: () => void; onclose: () => void; onreveal: () => void; ontogglejoin: () => void; onhideresults: () => void; onend: () => void
    /** Go to a slide the audience found unclear. */
    onjump: (slide: number) => void
  } = $props()
  const t = $derived(translator(language))
  // Results belong to this slide only when its question was the last one asked.
  const poll = $derived(live.poll && live.poll.slide === slide ? live.poll : null)
  const max = $derived(Math.max(1, ...Object.values(poll?.counts || {})))
  // Stays visible on other slides so the presenter can go back and re-explain.
  const unclear = $derived(live.poll?.revealed && live.poll.unclear?.votes ? live.poll.unclear : null)
  const unclearSlides = $derived(unclear ? unclear.slides.filter(entry => entry.count > 0).slice(0, 3) : [])
</script>
<section class="live-panel" aria-label={t('liveStart')} data-testid="live-panel">
  <div class="live-status">
    <span class="live-code"><small>{t('liveCode')}</small><strong data-testid="live-code">{live.code}</strong></span>
    <span class="live-dot" class:offline={!live.connected} aria-hidden="true"></span>
    <span data-testid="live-participants">{live.connected ? t('liveParticipants', { count: live.participants }) : t('liveOffline')}</span>
    <span class="live-signals" class:alert={live.signals.lost > 0} data-testid="live-signals">{t('liveSignals', { lost: live.signals.lost })}</span>
  </div>
  <div class="live-quiz">
    {#if quiz}
      <span class="live-question" title={quiz.question}>{quiz.question}</span>
      <span class="live-bars">{#each quiz.options as option}<span class="live-bar" class:correct={poll?.revealed && poll.answer.includes(option.key)} title={option.text}><b>{option.key}</b><i style:height={`${poll ? (poll.counts[option.key] || 0) / max * 100 : 0}%`}></i><small>{poll?.counts[option.key] || 0}</small></span>{/each}<span class="live-bar dont-know" title={t('liveDontKnow')} data-testid="live-dont-know"><b>?</b><i style:height={`${poll ? (poll.counts[DONT_KNOW] || 0) / max * 100 : 0}%`}></i><small>{poll?.counts[DONT_KNOW] || 0}</small></span></span>
      {#if poll}<span class="live-responses" data-testid="live-responses">{t('liveResponses', { count: poll.responses })}</span>{/if}
      {#if poll?.open}<button onclick={onclose}>{t('liveClosePoll')}</button><button class="primary" onclick={onreveal}>{t('liveReveal')}</button>
      {:else if poll && overlay === 'results'}<button onclick={onhideresults}>{t('liveHideResults')}</button>
      {:else if poll}<button onclick={onreveal}>{t('liveReveal')}</button><button onclick={onopen}>{t('liveOpenPoll')}</button>
      {:else}<button class="primary" onclick={onopen} disabled={!live.connected} data-testid="live-open">{t('liveOpenPoll')}</button>{/if}
    {:else}<span class="live-hint">{t('liveNoQuiz')}</span>{/if}
  </div>
  {#if unclear}
    <div class="live-unclear" data-testid="live-unclear">
      <span>{t('liveUnclear', { count: unclear.votes })}</span>
      {#each unclearSlides as entry (entry.index)}<button onclick={() => onjump(entry.index)} aria-current={entry.index === slide ? 'true' : undefined} title={t('liveJumpTo', { slide: entry.index + 1 })}>{entry.index + 1}{entry.title ? ` · ${entry.title}` : ''}<b>{entry.count}</b></button>{/each}
      <span class="live-clear">{t('liveAllClear', { count: unclear.clear })}</span>
    </div>
  {/if}
  <div class="live-actions">
    <button onclick={ontogglejoin} aria-pressed={overlay === 'join'}>{overlay === 'join' ? t('liveHideJoin') : t('liveShowJoin')}</button>
    <button class="live-end" onclick={onend}>{t('liveEnd')}</button>
  </div>
</section>
<style>
  .live-panel { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; padding: 10px 20px; border-bottom: 1px solid var(--color-rule); background: var(--color-paper-3); font-size: 12px; min-height: 64px; }
  .live-status, .live-quiz, .live-actions { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .live-quiz { flex: 1; }
  .live-code { display: flex; flex-direction: column; line-height: 1.2; }
  .live-code small { color: var(--color-muted); font-size: 10px; }
  .live-code strong { font: 700 18px/1.1 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .08em; }
  .live-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--color-success); flex: none; }
  .live-dot.offline { background: var(--color-error); }
  .live-signals { padding: 3px 8px; border-radius: 999px; background: var(--color-paper-2); white-space: nowrap; }
  .live-signals.alert { background: oklch(90% 0.08 75); color: oklch(30% 0.06 60); }
  .live-question { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; max-width: 30%; }
  .live-hint { color: var(--color-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .live-bars { display: flex; align-items: flex-end; gap: 6px; height: 44px; }
  .live-bar { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; width: 26px; height: 100%; }
  .live-bar i { display: block; width: 14px; min-height: 2px; background: var(--color-accent); border-radius: 2px 2px 0 0; order: 1; }
  .live-bar b { order: 3; font-size: 10px; }
  .live-bar small { order: 2; font-size: 10px; font-variant-numeric: tabular-nums; }
  .live-bar.correct i { background: var(--color-success); }
  .live-bar.dont-know i { background: var(--color-muted); }
  .live-bar.dont-know b { color: var(--color-muted); }
  .live-unclear { order: 3; flex-basis: 100%; display: flex; align-items: center; gap: 8px; min-width: 0; overflow: hidden; }
  .live-unclear > span:first-child { font-weight: 600; white-space: nowrap; }
  .live-unclear button { display: inline-flex; align-items: center; gap: 8px; max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
  .live-unclear button b { padding: 0 6px; border-radius: 999px; background: oklch(90% 0.08 75); color: oklch(30% 0.06 60); font-size: 11px; }
  .live-unclear button[aria-current="true"] { box-shadow: inset 0 0 0 2px var(--color-accent); }
  .live-clear { color: var(--color-muted); white-space: nowrap; }
  .live-responses { color: var(--color-muted); white-space: nowrap; }
  .live-panel button { min-height: 30px; padding: 0 10px; font-size: 12px; white-space: nowrap; }
  .live-panel button.primary { background: var(--color-accent); color: var(--color-accent-ink); border-color: var(--color-accent); }
  .live-panel button[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--color-accent); }
  @media (max-width: 1100px) { .live-question { display: none; } .live-panel { gap: 12px; padding: 0 12px; } }
</style>
