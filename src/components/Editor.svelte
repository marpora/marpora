<script lang="ts">
  import { onMount } from 'svelte'
  import { EditorState, StateEffect, Transaction, Compartment, type Extension } from '@codemirror/state'
  import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection, placeholder } from '@codemirror/view'
  import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory } from '@codemirror/commands'
  import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
  import { HighlightStyle, syntaxHighlighting, indentOnInput, bracketMatching } from '@codemirror/language'
  import { tags } from '@lezer/highlight'
  import { searchKeymap, highlightSelectionMatches } from '@codemirror/search'
  import { translator, searchPhrases, type Language } from '../lib/i18n'
  import { EditorSessions } from '../lib/workspace'
  import { isMedia, mediaMarkdown, type MediaOptions } from '../lib/media'
  import { livePreview, liveFocus } from '../lib/live-preview'

  let { value, revision, documentId = 'default', sessions = new EditorSessions(), onedit, oncursor, onscroll, wrap = true, language = 'en', editing = 'live', path = null, onmedia, onerror }: {
    value: string; revision: number; documentId?: string; sessions?: EditorSessions; onedit: (text: string) => void;
    oncursor: (line: number, column: number, offset: number) => void;
    onscroll: (progress: number) => void; wrap?: boolean;
    language?: Language;
    editing?: 'live' | 'source'; path?: string | null;
    onmedia?: (files: File[]) => Promise<string>; onerror?: (cause: unknown) => void;
  } = $props()
  let host: HTMLDivElement
  let view: EditorView | undefined
  let editorExtensions: Extension[] = []
  let appliedRevision = -1
  let appliedId = ''
  const pending = new Set<{ id: string; from: number; to: number }>()
  const wrapping = new Compartment()
  const localization = new Compartment()
  const presentation = new Compartment()
  const highlights = HighlightStyle.define([
    { tag: tags.heading, fontWeight: '700', color: 'var(--color-ink)' },
    { tag: tags.strong, fontWeight: '700' }, { tag: tags.emphasis, fontStyle: 'italic' },
    { tag: tags.strikethrough, textDecoration: 'line-through' },
    { tag: tags.link, color: 'var(--color-accent)' }, { tag: tags.url, color: 'var(--color-muted)' },
    { tag: tags.comment, color: 'var(--syntax-comment)' }, { tag: tags.keyword, color: 'var(--syntax-keyword)' },
    { tag: tags.string, color: 'var(--syntax-string)' }, { tag: tags.number, color: 'var(--syntax-number)' },
    { tag: tags.meta, color: 'var(--syntax-comment)' },
  ])
  function localized() {
    const t = translator(language)
    return [placeholder(t('placeholder')), EditorState.phrases.of(language === 'zh' ? searchPhrases : {}), EditorView.contentAttributes.of({ 'aria-label': t('editor'), spellcheck: 'false', autocapitalize: 'off' })]
  }

  export function replaceSource(next: string, event = 'input.theme'): boolean {
    if (!view) return false
    const previous = view.state.doc.toString()
    if (previous === next) return true
    let from = 0, oldEnd = previous.length, newEnd = next.length
    while (from < oldEnd && from < newEnd && previous[from] === next[from]) from++
    while (oldEnd > from && newEnd > from && previous[oldEnd - 1] === next[newEnd - 1]) { oldEnd--; newEnd-- }
    view.dispatch({ changes: { from, to: oldEnd, insert: next.slice(from, newEnd) }, annotations: [Transaction.userEvent.of(event), isolateHistory.of('full')] })
    return true
  }
  export function focus() { view?.focus() }
  export function jumpTo(offset: number) {
    if (!view) return
    const pos = Math.min(offset, view.state.doc.length)
    view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) })
    view.focus()
  }

  export async function insertMedia(files: File[], position?: number) {
    if (!view || !onmedia || !files.length) return
    const range = view.state.selection.main
    const mark = { id: appliedId, from: position ?? range.from, to: position ?? range.to }
    pending.add(mark)
    try {
      const source = await onmedia(files)
      if (!source) return
      if (!view || appliedId !== mark.id) throw new Error('MAR_PORA:mediaTabChanged')
      const insert = `\n\n${source}\n\n`
      view.dispatch({ changes: { from: mark.from, to: mark.to, insert }, selection: { anchor: mark.from + insert.length }, annotations: [Transaction.userEvent.of('input.media'), isolateHistory.of('full')] })
      view.focus()
    } catch (cause) { onerror?.(cause) }
    finally { pending.delete(mark) }
  }
  export function formatImage(options: MediaOptions, slides: boolean): boolean {
    if (!view) return false
    const selection = view.state.selection.main
    const line = view.state.doc.lineAt(selection.head)
    const match = [...line.text.matchAll(/!\[([^\]]*)\]\(([^\s)]+)(?:\s+"[^"\n]*")?\)/g)].find(match => line.from + match.index! <= selection.to && line.from + match.index! + match[0].length >= selection.from)
    if (!match) return false
    const from = line.from + match.index!
    // Keep the original URL/title. Only the portable Marp alt directives change.
    const previousAlt = match[1].replace(/(?:^|\s)(?:bg|left(?::[^\s]+)?|right(?::[^\s]+)?|width:[^\s]+|height:[^\s]+|contain|cover)(?=\s|$)/g, '').trim()
    const formatted = mediaMarkdown(match[2], 'image/png', { ...options, alt: options.alt || previousAlt }, slides)
    const alt = formatted.slice(2, formatted.indexOf(']('))
    view.dispatch({ changes: { from: from + 2, to: from + 2 + match[1].length, insert: alt }, annotations: [Transaction.userEvent.of('input.media'), isolateHistory.of('full')] })
    view.focus(); return true
  }

  onMount(() => {
    editorExtensions = [
        history(), drawSelection(), highlightActiveLine(), indentOnInput(), bracketMatching(),
        markdown({ base: markdownLanguage }), syntaxHighlighting(highlights), highlightSelectionMatches(),
        presentation.of(editing === 'live' ? livePreview({ language, path }) : lineNumbers()),
        localization.of(localized()),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
        wrapping.of(wrap ? EditorView.lineWrapping : []),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            for (const mark of pending) if (mark.id === appliedId) { mark.from = update.changes.mapPos(mark.from, 1); mark.to = update.changes.mapPos(mark.to, 1) }
            onedit(update.state.doc.toString())
          }
          if (update.docChanged || update.selectionSet) {
            const offset = update.state.selection.main.head
            const line = update.state.doc.lineAt(offset)
            oncursor(line.number, offset - line.from + 1, offset)
          }
        }),
        EditorView.domEventHandlers({
          paste: (event) => {
            const files = Array.from(event.clipboardData?.files || []).filter(isMedia)
            if (!files.length || !onmedia) return false
            event.preventDefault(); void insertMedia(files); return true
          },
          dragover: (event) => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault() },
          drop: (event) => {
            const files = Array.from(event.dataTransfer?.files || []).filter(isMedia)
            if (!files.length || !onmedia) return false
            event.preventDefault(); void insertMedia(files, view?.posAtCoords({ x: event.clientX, y: event.clientY }) ?? undefined); return true
          },
          scroll: () => {
          const el = view!.scrollDOM
          onscroll(el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight))
        } }),
      ]
    view = new EditorView({
      parent: host,
      state: sessions.get(documentId)?.state.doc.toString() === value ? sessions.get(documentId)!.state.update({ effects: StateEffect.reconfigure.of(editorExtensions) }).state : EditorState.create({ doc: value, extensions: editorExtensions }),
    })
    appliedRevision = revision
    appliedId = documentId
    const restored = sessions.get(documentId)
    if (restored) requestAnimationFrame(() => { if (view) { view.scrollDOM.scrollTop = restored.top; view.scrollDOM.scrollLeft = restored.left } })
    return () => {
      if (view) sessions.set(appliedId, { state: view.state, top: view.scrollDOM.scrollTop, left: view.scrollDOM.scrollLeft })
      view?.destroy()
    }
  })

  $effect(() => {
    const next = revision
    const text = value
    const id = documentId
    if (view && id === appliedId && next !== appliedRevision) {
      replaceSource(text, 'input.external')
      appliedRevision = next
    } else if (view && (id !== appliedId || next !== appliedRevision)) {
      sessions.set(appliedId, { state: view.state, top: view.scrollDOM.scrollTop, left: view.scrollDOM.scrollLeft })
      const cached = sessions.get(id)
      view.setState(cached && cached.state.doc.toString() === text ? cached.state.update({ effects: StateEffect.reconfigure.of(editorExtensions) }).state : EditorState.create({ doc: text, extensions: editorExtensions }))
      appliedId = id
      appliedRevision = next
      view.dispatch({ effects: [wrapping.reconfigure(wrap ? EditorView.lineWrapping : []), localization.reconfigure(localized()), presentation.reconfigure(editing === 'live' ? livePreview({ language, path }) : lineNumbers())] })
      const currentView = view
      requestAnimationFrame(() => { if (appliedId === id) { currentView.scrollDOM.scrollTop = cached?.top || 0; currentView.scrollDOM.scrollLeft = cached?.left || 0 } })
      const position = view.state.selection.main.head
      const current = view.state.doc.lineAt(position)
      oncursor(current.number, position - current.from + 1, position)
    }
  })

  $effect(() => { view?.dispatch({ effects: wrapping.reconfigure(wrap ? EditorView.lineWrapping : []) }) })
  $effect(() => { void language; view?.dispatch({ effects: localization.reconfigure(localized()) }) })
  $effect(() => {
    const next = editing === 'live' ? livePreview({ language, path }) : lineNumbers()
    if (view) {
      view.dispatch({ effects: [presentation.reconfigure(next), view.scrollSnapshot()] })
      if (editing === 'live') view.dispatch({ effects: liveFocus.of(view.hasFocus) })
    }
  })
</script>

<div class="editor-host" bind:this={host}></div>
