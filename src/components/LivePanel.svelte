<script lang="ts">
  import { translator, type Language } from '../lib/i18n'
  import type { LiveState, Quiz } from '../lib/live'
  let { live, quiz, slide, overlay, language, onopen, onclose, onreveal, ontogglejoin, onhideresults, onend }: {
    live: LiveState; quiz: Quiz | null; slide: number; overlay: 'join' | 'results' | null; language: Language
    onopen: () => void; onclose: () => void; onreveal: () => void; ontogglejoin: () => void; onhideresults: () => void; onend: () => void
  } = $props()
  const t = $derived(translator(language))
  // Results belong to this slide only when its question was the last one asked.
  const poll = $derived(live.poll && live.poll.slide === slide ? live.poll : null)
  const max = $derived(Math.max(1, ...Object.values(poll?.counts || {})))
</script>
<section class="live-panel" aria-label={t('liveStart')} data-testid="live-panel">
  <div class="live-status">
    <span class="live-code"><small>{t('liveCode')}</small><strong data-testid="live-code">{live.code}</strong></span>
    <span class="live-dot" class:offline={!live.connected} aria-hidden="true"></span>
    <span data-testid="live-participants">{live.connected ? t('liveParticipants', { count: live.participants }) : t('liveOffline')}</span>
    <span class="live-signals" class:alert={live.signals.lost + live.signals.fast > 0} data-testid="live-signals">{t('liveSignals', { lost: live.signals.lost, fast: live.signals.fast })}</span>
  </div>
  <div class="live-quiz">
    {#if quiz}
      <span class="live-question" title={quiz.question}>{quiz.question}</span>
      <span class="live-bars">{#each quiz.options as option}<span class="live-bar" class:correct={poll?.revealed && poll.answer.includes(option.key)} title={option.text}><b>{option.key}</b><i style:height={`${poll ? (poll.counts[option.key] || 0) / max * 100 : 0}%`}></i><small>{poll?.counts[option.key] || 0}</small></span>{/each}</span>
      {#if poll}<span class="live-responses" data-testid="live-responses">{t('liveResponses', { count: poll.responses })}</span>{/if}
      {#if poll?.open}<button onclick={onclose}>{t('liveClosePoll')}</button><button class="primary" onclick={onreveal}>{t('liveReveal')}</button>
      {:else if poll && overlay === 'results'}<button onclick={onhideresults}>{t('liveHideResults')}</button>
      {:else if poll}<button onclick={onreveal}>{t('liveReveal')}</button><button onclick={onopen}>{t('liveOpenPoll')}</button>
      {:else}<button class="primary" onclick={onopen} disabled={!live.connected} data-testid="live-open">{t('liveOpenPoll')}</button>{/if}
    {:else}<span class="live-hint">{t('liveNoQuiz')}</span>{/if}
  </div>
  <div class="live-actions">
    <button onclick={ontogglejoin} aria-pressed={overlay === 'join'}>{overlay === 'join' ? t('liveHideJoin') : t('liveShowJoin')}</button>
    <button class="live-end" onclick={onend}>{t('liveEnd')}</button>
  </div>
</section>
<style>
  .live-panel { display: flex; align-items: center; gap: 20px; padding: 0 20px; border-bottom: 1px solid var(--color-rule); background: var(--color-paper-3); font-size: 12px; min-height: 64px; }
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
  .live-responses { color: var(--color-muted); white-space: nowrap; }
  .live-panel button { min-height: 30px; padding: 0 10px; font-size: 12px; white-space: nowrap; }
  .live-panel button.primary { background: var(--color-accent); color: var(--color-accent-ink); border-color: var(--color-accent); }
  .live-panel button[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--color-accent); }
  @media (max-width: 1100px) { .live-question { display: none; } .live-panel { gap: 12px; padding: 0 12px; } }
</style>
