<script lang="ts">
  import { onMount } from 'svelte'
  import { invoke } from '@tauri-apps/api/core'
  import { desktop } from '../lib/files'
  import { translator, errorMessage, htmlLang } from '../lib/i18n'
  import { keyAction, type AudienceSnapshot, type SlidePosition, type PresentationAction } from '../lib/presentation'
  import SlideSurface from './SlideSurface.svelte'
  import InkLayer from './InkLayer.svelte'
  import LiveOverlay from './LiveOverlay.svelte'
  import type { AudienceOverlay } from '../lib/live'
  import { mergeInk, type InkPages, type InkPage } from '../lib/ink'
  let { id }: { id: string } = $props()
  let snapshot = $state<AudienceSnapshot | null>(null), error = $state(''), ended = $state(false)
  let fullscreenError = $state('')
  let overlay = $state<AudienceOverlay | null>(null)
  let channel: BroadcastChannel | undefined
  let pending: SlidePosition | undefined
  let pendingInk: InkPages = {}
  let markReady = () => {}
  const t = $derived(translator(snapshot?.language || 'en'))
  function position(next: SlidePosition) {
    const current = snapshot?.position || pending
    if (current && next.revision <= current.revision) return
    if (snapshot) snapshot = { ...snapshot, position: next }; else pending = next
  }
  function receive(next: AudienceSnapshot) {
    if (next.id !== id) return
    const current = snapshot?.position || pending
    snapshot = { ...next, position: current && current.revision > next.position.revision ? current : next.position, ink: mergeInk(mergeInk(next.ink, pendingInk), snapshot?.ink) }
    document.title = `${next.title} — ${translator(next.language)('audience')}`
    document.documentElement.lang = htmlLang(next.language)
  }
  function action(command: PresentationAction) {
    if (desktop) void invoke('presentation_action', { id, action: command }).catch(cause => error = errorMessage(cause, snapshot?.language || 'en'))
    else channel?.postMessage({ kind: 'action', id, action: command })
  }
  function keyboard(event: KeyboardEvent) { const command = keyAction(event); if (command) { event.preventDefault(); action(command) } }
  function receiveInk(slide: number, page: InkPage) {
    if (snapshot) snapshot = { ...snapshot, ink: mergeInk(snapshot.ink, { [slide]: page }) }
    else pendingInk = mergeInk(pendingInk, { [slide]: page })
  }
  async function fullscreen() {
    try {
      fullscreenError = ''
      if (desktop) await invoke('presentation_fullscreen', { id })
      else if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch (cause) { fullscreenError = errorMessage(cause, snapshot?.language || 'en') }
  }
  onMount(() => {
    let disposed = false
    const cleanups: Array<() => void> = []
    document.documentElement.dataset.theme = 'dark'
    if (!desktop) {
      channel = new BroadcastChannel(`marpora.presentation.${id}`)
      channel.onmessage = ({ data }) => {
        if (data?.id !== id) return
        if (data.kind === 'snapshot') receive(data.snapshot)
        if (data.kind === 'position') position(data.position)
        if (data.kind === 'ink') receiveInk(data.slide, data.page)
        if (data.kind === 'overlay') overlay = data.overlay ?? null
        if (data.kind === 'ended') ended = true
      }
      markReady = () => channel?.postMessage({ kind: 'ready', id })
      const hello = () => { if (!snapshot) channel?.postMessage({ kind: 'hello', id }) }
      hello(); const retry = setInterval(hello, 500)
      cleanups.push(() => clearInterval(retry), () => channel?.close())
    } else void (async () => {
      const { listen } = await import('@tauri-apps/api/event')
      const stop = await listen<{ id: string; position: SlidePosition }>('presentation-position', ({ payload }) => { if (payload.id === id) position(payload.position) })
      if (disposed) { stop(); return }
      cleanups.push(stop)
      const stopInk = await listen<{ id: string; slide: number; page: InkPage }>('presentation-ink', ({ payload }) => { if (payload.id === id) receiveInk(payload.slide, payload.page) })
      if (disposed) { stopInk(); return }
      cleanups.push(stopInk)
      const stopOverlay = await listen<{ id: string; overlay: AudienceOverlay | null }>('presentation-overlay', ({ payload }) => { if (payload.id === id) overlay = payload.overlay })
      if (disposed) { stopOverlay(); return }
      cleanups.push(stopOverlay)
      const data = await invoke<AudienceSnapshot>('presentation_snapshot', { id })
      if (disposed) return
      markReady = () => { void invoke('presentation_ready', { id }).catch(cause => { error = errorMessage(cause, data.language) }) }
      receive(data)
    })().catch(cause => { if (!disposed) error = errorMessage(cause, 'en') })
    return () => { disposed = true; cleanups.forEach(cleanup => cleanup()) }
  })
</script>
<svelte:window onkeydown={keyboard}/>
<div class="audience-shell" data-testid="audience" data-slide={snapshot?.position.slide} data-step={snapshot?.position.step} data-revision={snapshot?.position.revision}>
  {#if fullscreenError}<div class="fullscreen-error" role="status">{fullscreenError}</div>{/if}
  {#if error}<div class="audience-message" role="alert">{error}</div>
  {:else if ended}<div class="audience-message">{t('presentationEnded')}</div>
  {:else if snapshot}<div class="audience-slide" style:--deck-ratio={snapshot.deck.aspectRatio}><SlideSurface deck={snapshot.deck} slide={snapshot.position.slide} step={snapshot.position.step} title={t('audienceSlide')} interactive={true} onkey={keyboard} onready={() => markReady()}/><InkLayer slide={snapshot.position.slide} aspectRatio={snapshot.deck.aspectRatio} strokes={snapshot.ink?.[snapshot.position.slide]?.strokes} language={snapshot.language} onchange={(slide, change) => action({ kind: 'ink', slide, change })} onfullscreen={() => { void fullscreen() }} onnavigate={snapshot.deck.html.includes('<video') ? undefined : kind => action({ kind })}/>{#if overlay}<LiveOverlay {overlay} language={snapshot.language}/>{/if}</div>
  {:else}<div class="audience-message" role="status">{t('preparingPresentation')}</div>{/if}
</div>
<style>.fullscreen-error { position: absolute; top: 12px; left: 12px; z-index: 4; max-width: 80%; padding: 8px 12px; border-radius: 6px; background: #151b27; color: #fff; font-size: 14px; }</style>
