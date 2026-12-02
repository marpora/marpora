<script lang="ts">
  import { onMount } from 'svelte'
  import { inkColors, hitsStroke, type InkStroke, type InkPoint, type InkChange } from '../lib/ink'
  import { inkLabels } from '../lib/ink-labels'
  import type { Language } from '../lib/i18n'
  let { slide, aspectRatio, strokes = [], language, onchange, onfullscreen, onnavigate }: {
    slide: number; aspectRatio: number; strokes?: InkStroke[]; language: Language
    onchange: (slide: number, change: InkChange) => void; onfullscreen?: () => void
    onnavigate?: (direction: 'next' | 'previous') => void
  } = $props()
  let open = $state(false)
  let tool = $state<'pointer' | 'pen' | 'highlighter' | 'eraser'>('pointer')
  let color = $state<string>(inkColors[0]), width = $state(4)
  let draft = $state<InkStroke | null>(null), draftSlide = 0, pointer: number | null = null, lastSent = 0
  let layer = $state<HTMLDivElement>(), size = $state({ width: 0, height: 0 })
  const labels = $derived(inkLabels(language))
  const height = $derived(1000 / aspectRatio)
  const visible = $derived(draft && draftSlide === slide ? [...strokes.filter(s => s.id !== draft!.id), draft] : strokes)
  const colors = ['red', 'blue', 'yellow', 'white', 'black'] as const
  function choose(next: typeof tool) { if (draft) publish(); draft = null; pointer = null; tool = next; if (next !== 'pointer') open = true; if (next === 'highlighter') color = inkColors[2] }
  function point(event: PointerEvent): InkPoint {
    const rect = (event.currentTarget as SVGSVGElement).getBoundingClientRect()
    return [Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))]
  }
  function publish() {
    if (draft) onchange(draftSlide, { kind: 'stroke', stroke: { ...draft, points: draft.points.map(p => [p[0], p[1]]) } })
    lastSent = performance.now()
  }
  function erase(p: InkPoint) {
    const stroke = [...strokes].reverse().find(s => hitsStroke(s, p, aspectRatio))
    if (stroke) onchange(slide, { kind: 'remove', id: stroke.id })
  }
  function down(event: PointerEvent) {
    if (tool === 'pointer' || event.button !== 0 || pointer !== null) return
    event.preventDefault(); event.stopPropagation()
    ;(event.currentTarget as SVGSVGElement).setPointerCapture(event.pointerId)
    pointer = event.pointerId
    if (tool === 'eraser') { erase(point(event)); return }
    if (strokes.length >= 100) { pointer = null; return }
    draftSlide = slide
    draft = { id: crypto.randomUUID(), tool, color, width: tool === 'highlighter' ? width * 6 : width, points: [point(event)] }
    publish()
  }
  function move(event: PointerEvent) {
    if (event.pointerId !== pointer) return
    event.preventDefault()
    if (tool === 'eraser') { erase(point(event)); return }
    if (!draft || draftSlide !== slide) return
    const p = point(event), last = draft.points.at(-1)!
    if (Math.hypot((p[0] - last[0]) * 1000, (p[1] - last[1]) * height) < 1 || draft.points.length >= 4096) return
    draft = { ...draft, points: [...draft.points, p] }
    if (performance.now() - lastSent >= 32) publish()
  }
  function finish(event: PointerEvent, cancel = false) {
    if (pointer !== event.pointerId) return
    if (draft) {
      if (cancel) onchange(draftSlide, { kind: 'remove', id: draft.id })
      else { move(event); publish() }
    }
    draft = null; pointer = null
    const target = event.currentTarget as SVGSVGElement
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId)
  }
  function toggle() { if (open) choose('pointer'); open = !open }
  function navigate(event: MouseEvent, direction: 'next' | 'previous') {
    if (tool !== 'pointer' || !onnavigate) return
    if (direction === 'next' && event.button !== 0) return
    event.preventDefault(); onnavigate(direction)
  }
  function undo() { const last = strokes.at(-1); if (last) onchange(slide, { kind: 'remove', id: last.id }) }
  onMount(() => {
    const parent = layer!.parentElement!
    const resize = () => { const w = Math.min(parent.clientWidth, parent.clientHeight * aspectRatio); size = { width: w, height: w / aspectRatio } }
    const observer = new ResizeObserver(resize)
    observer.observe(parent); resize()
    const keyboard = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"]'))) return
      const key = event.key.toLowerCase()
      if ((event.ctrlKey || event.metaKey) && key === 'z' && !event.shiftKey && tool !== 'pointer') { event.preventDefault(); event.stopPropagation(); undo(); return }
      if (event.ctrlKey || event.metaKey || event.shiftKey) return
      const next = ({ v: 'pointer', p: 'pen', h: 'highlighter', e: 'eraser' } as const)[key as 'v' | 'p' | 'h' | 'e']
      if (next || (key === 'escape' && tool !== 'pointer')) { event.preventDefault(); event.stopPropagation(); choose(next ?? 'pointer') }
    }
    window.addEventListener('keydown', keyboard, true)
    return () => { window.removeEventListener('keydown', keyboard, true); observer.disconnect() }
  })
  $effect(() => { if (draft && slide !== draftSlide) { draft = null; pointer = null } })
  const path = (s: InkStroke) => s.points.map((p, i) => `${i ? 'L' : 'M'}${p[0] * 1000},${p[1] * height}`).join(' ') + (s.points.length === 1 ? 'l0.01,0' : '')
</script>

<div class="ink-layer" bind:this={layer} class:drawing={tool !== 'pointer'} style:width={`${size.width}px`} style:height={`${size.height}px`}>
  <!-- Arrow keys and PageUp/PageDown already navigate; clicks are a mouse shortcut. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <svg class="ink-surface" class:active={tool !== 'pointer'} class:navigable={tool === 'pointer' && !!onnavigate} class:erasing={tool === 'eraser'} viewBox={`0 0 1000 ${height}`} role="application" aria-label={labels.tools} tabindex="-1" data-testid="ink-surface" onpointerdown={down} onpointermove={move} onpointerup={event => finish(event)} onpointercancel={event => finish(event, true)} onclick={event => navigate(event, 'next')} oncontextmenu={event => navigate(event, 'previous')}>
    {#each visible as stroke (stroke.id)}<path data-ink-id={stroke.id} d={path(stroke)} fill="none" stroke={stroke.color} stroke-width={stroke.width} stroke-linecap="round" stroke-linejoin="round" opacity={stroke.tool === 'highlighter' ? 0.35 : 1}/>{/each}
  </svg>
  <div class="ink-corner" class:open>
    <button type="button" class="ink-toggle" title={labels.tools} aria-label={labels.tools} aria-expanded={open} onclick={toggle}>✎</button>
    {#if open}
      <div class="ink-toolbar" role="toolbar" aria-label={labels.tools}>
        {#each [['pointer', '↖'], ['pen', '✎'], ['highlighter', '▰'], ['eraser', '⌫']] as [value, icon]}<button type="button" title={labels[value as keyof typeof labels]} aria-label={labels[value as keyof typeof labels]} aria-pressed={tool === value} onclick={() => choose(value as typeof tool)}>{icon}</button>{/each}
        {#if tool === 'pen' || tool === 'highlighter'}
          <span class="ink-colors" role="group" aria-label={labels.color}>{#each inkColors as item, i}<button type="button" class="ink-color" style:--ink-color={item} title={labels[colors[i]]} aria-label={labels[colors[i]]} aria-pressed={color === item} onclick={() => color = item}></button>{/each}</span>
          <select aria-label={labels.width} title={labels.width} bind:value={width}><option value={2}>2</option><option value={4}>4</option><option value={7}>7</option></select>
        {/if}
        <button type="button" title={labels.undo} aria-label={labels.undo} disabled={!strokes.length} onclick={undo}>↶</button>
        <button type="button" title={labels.clear} aria-label={labels.clear} disabled={!strokes.length} onclick={() => onchange(slide, { kind: 'clear' })}>×</button>
      </div>
    {/if}
    {#if onfullscreen}<button type="button" class="ink-toggle" title={labels.fullscreen} aria-label={labels.fullscreen} onclick={onfullscreen}>⛶</button>{/if}
  </div>
</div>

<style>
  .ink-layer { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 2; pointer-events: none; }
  .ink-surface { display: block; width: 100%; height: 100%; pointer-events: none; }
  .ink-surface.active { pointer-events: auto; touch-action: none; cursor: crosshair; }
  .ink-surface.erasing { cursor: cell; }
  .ink-surface path { pointer-events: none; }
  .ink-surface.navigable { pointer-events: auto; cursor: default; }
  .ink-corner { position: absolute; left: 8px; bottom: 8px; max-width: calc(100% - 16px); display: flex; align-items: flex-end; gap: 4px; pointer-events: auto; opacity: .25; transition: opacity .15s; }
  .ink-corner:hover, .ink-corner:focus-within, .ink-corner.open, .drawing .ink-corner { opacity: 1; }
  .ink-corner > .ink-toggle { flex: none; width: 30px; height: 30px; border-radius: 8px; background: #151b27b0; }
  .ink-corner > .ink-toggle[aria-expanded='true'] { border-color: #93c5fd; background: #3b82f640; }
  .ink-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 3px; padding: 5px; border: 1px solid #ffffff30; border-radius: 12px; background: #151b27e8; box-shadow: 0 2px 12px #0003; color: #fff; }
  .ink-corner button { display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 1px solid transparent; border-radius: 6px; background: transparent; color: #fff; font: 20px/1 system-ui; cursor: pointer; }
  .ink-corner button:hover { background: #ffffff20; }
  .ink-toolbar button[aria-pressed='true'] { border-color: #93c5fd; background: #3b82f640; }
  .ink-toolbar button:disabled { opacity: .3; cursor: default; }
  .ink-corner button:focus-visible, .ink-toolbar select:focus-visible { outline: 2px solid #93c5fd; outline-offset: 1px; }
  .ink-colors { display: flex; gap: 2px; padding-inline: 4px; }
  .ink-toolbar .ink-color { width: 22px; height: 22px; border: 2px solid #687080; border-radius: 50%; background: var(--ink-color); }
  .ink-toolbar .ink-color[aria-pressed='true'] { border-color: #fff; outline: 1px solid #93c5fd; background: var(--ink-color); }
  .ink-toolbar select { width: 40px; height: 28px; border: 1px solid #ffffff40; border-radius: 4px; background: #151b27; color: #fff; }
  @media (prefers-reduced-motion: reduce) { .ink-corner { transition: none; } }
</style>
