<script lang="ts">
  import { translator, type Language } from '../lib/i18n'
  import type { AudienceOverlay } from '../lib/live'
  import { qrPath } from '../lib/qr'
  let { overlay, language }: { overlay: AudienceOverlay; language: Language } = $props()
  const t = $derived(translator(language))
  const qr = $derived(overlay.kind === 'join' ? qrPath(overlay.url) : null)
  const address = $derived(overlay.kind === 'join' ? overlay.url.replace(/^https?:\/\//, '').replace(/\/[A-Z0-9]{6}$/, '') : '')
</script>
{#if overlay.kind === 'join' && qr}
  <aside class="live-join" aria-label={t('liveCode')}>
    <svg viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} role="img" aria-label={overlay.url} shape-rendering="crispEdges"><rect x="-2" y="-2" width={qr.size + 4} height={qr.size + 4} fill="#fff"/><path d={qr.path} fill="#000"/></svg>
    <div><span>{t('liveJoinAt')}</span><strong class="live-join-url">{address}</strong><span>{t('liveCode')}</span><strong class="live-join-code" data-testid="live-join-code">{overlay.code}</strong></div>
  </aside>
{:else if overlay.kind === 'results'}
  {@const max = Math.max(1, overlay.dontKnow, ...overlay.options.map(option => option.count))}
  <section class="live-results" aria-live="polite" data-testid="live-results">
    <h2>{overlay.question}</h2>
    {#each overlay.options as option}
      <div class="live-result" class:correct={overlay.answer.includes(option.key)}>
        <b>{option.key}</b><span class="live-result-text">{option.text}</span>
        <span class="live-result-bar"><i style:width={`${option.count / max * 100}%`}></i></span>
        <span class="live-result-count">{option.count}{#if overlay.answer.includes(option.key)}{` · ${t('liveCorrect')}`}{/if}</span>
      </div>
    {/each}
    <div class="live-result dont-know">
      <b>?</b><span class="live-result-text">{t('liveDontKnow')}</span>
      <span class="live-result-bar"><i style:width={`${overlay.dontKnow / max * 100}%`}></i></span>
      <span class="live-result-count">{overlay.dontKnow}</span>
    </div>
    <p>{t('liveResponses', { count: overlay.total })}</p>
  </section>
{/if}
<style>
  .live-join { position: absolute; z-index: 20; right: 2.5%; bottom: 4%; display: flex; gap: 1.6vmin; align-items: center; padding: 1.6vmin; background: #fff; color: #111; border-radius: 1.2vmin; box-shadow: 0 1vmin 4vmin rgba(0, 0, 0, .35); font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  .live-join svg { width: 22vmin; height: 22vmin; display: block; }
  .live-join div { display: flex; flex-direction: column; gap: .4vmin; }
  .live-join span { font-size: 1.8vmin; color: #555; }
  .live-join-url { font-size: 2.6vmin; margin-bottom: 1vmin; }
  .live-join-code { font: 700 6vmin/1 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .12em; }
  .live-results { position: absolute; z-index: 20; inset: 8% 10%; display: flex; flex-direction: column; justify-content: center; gap: 2vmin; padding: 4vmin 5vmin; background: #fff; color: #111; border-radius: 1.2vmin; box-shadow: 0 1vmin 4vmin rgba(0, 0, 0, .35); font-family: system-ui, -apple-system, "Segoe UI", "PingFang SC", sans-serif; }
  .live-results h2 { max-width: none; margin: 0 0 1vmin; font: 700 4vmin/1.25 system-ui, -apple-system, "Segoe UI", "PingFang SC", sans-serif; letter-spacing: 0; text-wrap: balance; }
  .live-result { display: grid; grid-template-columns: 5vmin minmax(0, 1.2fr) minmax(0, 2fr) 14vmin; gap: 2vmin; align-items: center; font-size: 2.8vmin; }
  .live-result b { display: grid; place-items: center; width: 5vmin; height: 5vmin; border-radius: 50%; background: #e7ebf3; }
  .live-result-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .live-result-bar { height: 3.4vmin; background: #eef0f4; border-radius: .6vmin; overflow: hidden; }
  .live-result-bar i { display: block; height: 100%; background: #3a5fc8; }
  .live-result-count { font-variant-numeric: tabular-nums; }
  .live-result.correct b { background: #1f7a4d; color: #fff; }
  .live-result.correct .live-result-bar i { background: #1f7a4d; }
  .live-result.dont-know { color: #555; }
  .live-result.dont-know b { background: transparent; border: .3vmin dashed #9aa3b2; }
  .live-result.dont-know .live-result-bar i { background: #9aa3b2; }
  .live-results p { margin: 1vmin 0 0; color: #555; font-size: 2.4vmin; }
</style>
