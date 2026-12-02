<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import WebHelp from './components/WebHelp.svelte'
  import { online, onlineLanguage, onlineStarter, browserSession, claimBrowserWorkspace, loadBrowserSession, saveBrowserSession } from './lib/web'
  import UpdateCenter from './components/UpdateCenter.svelte'
  import MediaPanel from './components/MediaPanel.svelte'
  import WorkspaceCreate from './components/WorkspaceCreate.svelte'
  import AiHelp from './components/AiHelp.svelte'
  import { importMedia, mediaMarkdown, defaultMediaOptions, type MediaOptions } from './lib/media'
  import TemplateLibrary from './components/TemplateLibrary.svelte'
  import { builtins, importPack, loadLibrary } from './lib/template-library'
  import { applyTheme, type ThemePack } from './lib/theme-pack'
  import Presenter from './components/Presenter.svelte'
  import PresentationSetup from './components/PresentationSetup.svelte'
  import InkSaveDialog from './components/InkSaveDialog.svelte'
  import AccountDialog from './components/AccountDialog.svelte'
  import CourseDialog from './components/CourseDialog.svelte'
  import { assignCourse, enqueue, folderName, folderOf, loadQueue, parseRecord, recordId, uploadPending, type PendingRecord } from './lib/record-sync'
  import { cloudAvailable, fetchAccount, forgetToken, rememberedEmail, rememberEmail, storedToken, CloudError } from './lib/cloud'
  import LivePanel from './components/LivePanel.svelte'
  import CloudMenu from './components/CloudMenu.svelte'
  import SessionHistory from './components/SessionHistory.svelte'
  import { LiveHost, liveServiceConfigured, quizzesFromHtml, resultsOverlay, segmentBefore, sessionFile, sha256, slideIdUpgrade, type LiveRecord, type LiveState, type Quiz } from './lib/live'
  import { hasInk, type InkPages } from './lib/ink'
  import { PresentationHost } from './lib/presentation-host'
  import { keyAction, type PresenterSession } from './lib/presentation'
  import Logo from './components/Logo.svelte'
  import Editor from './components/Editor.svelte'
  import Preview from './components/Preview.svelte'
  import PdfPreview from './components/PdfPreview.svelte'
  import FolderTree from './components/FolderTree.svelte'
  import Tabs from './components/Tabs.svelte'
  import PreferencesPanel from './components/Preferences.svelte'
  import { translator, errorMessage, htmlLang } from './lib/i18n'
  import { loadPreferences, preferencesKey, resolveAppearance } from './lib/preferences'
  import { characterCount, effectiveMode, fileName, slideStarts } from './lib/document'
  import { desktop, loadTheme, openDocument, saveDocument, type OpenDocument } from './lib/files'
  import { openFolder, openFolderFile, recentFolders, reopenFolder, createWorkspaceDocument } from './lib/folders'
  import { newTab, tabForDocument, isDirty, EditorSessions, serializeDrafts, restoreDrafts, draftKey, type WorkspaceTab, type Folder } from './lib/workspace'
  import { renderPreview, importHtml, type RenderedPreview } from './lib/render'
  import { standaloneHtml, writeExport } from './lib/export'
  import { welcomeFor } from './lib/samples'

  const initialPreferences = loadPreferences()
  if (online) initialPreferences.language = onlineLanguage(initialPreferences.language)
  let webHelp = $state(false), webHint = $state(true), browserSaving = $state(false), browserStorageError = $state(false), browserOtherTab = $state(false)
  let preferences = $state(initialPreferences)
  let templatesOpen = $state(false), templateInitial = $state(builtins[0].id), themeRevision = $state(0)
  let templatePacks = $state<ThemePack[]>([...builtins])
  let templatesButton = $state<HTMLButtonElement>()
  let preferencesOpen = $state(false)
  // Optional Marpora Cloud account (desktop). The token itself stays in the OS keychain.
  let cloudUser = $state<{ email: string; token: string } | null>(null), accountOpen = $state(false)
  let history = $state<{ course: string | null } | null>(null)
  async function restoreAccount() {
    // Touch the keychain only if this installation has signed in before.
    const email = rememberedEmail()
    if (!cloudAvailable || !email) return
    const token = await storedToken().catch(() => null)
    if (!token) { rememberEmail(null); return }
    cloudUser = { email, token }
    try { const account = await fetchAccount(token); if (cloudUser?.token === token) { cloudUser = { email: account.email, token }; rememberEmail(account.email) } }
    catch (cause) { if (cause instanceof CloudError && cause.code === 'unauthorized' && cloudUser?.token === token) { await signedOutByService(); return } }
    void syncRecords()
  }
  async function signedOutByService() {
    cloudUser = null; rememberEmail(null)
    await forgetToken().catch(() => {})
  }

  // Session records reach the cloud through a queue; the file beside the deck
  // is the original. A folder's course is asked once and kept in .marpora/course.json.
  let cloudNotice = $state<'liveUploaded' | 'liveUploadQueued' | 'liveNoRecords' | null>(null)
  let coursePrompt = $state<{ documentPath: string; current: string | null; earlier: PendingRecord[] } | null>(null)
  const laterFolders = new Set<string>()
  let pendingCount = $state(desktop ? loadQueue().length : 0)
  let syncing = false
  async function native<T>(command: string, args: Record<string, unknown>) {
    const { invoke } = await import('@tauri-apps/api/core')
    return invoke<T>(command, args)
  }
  async function courseLinkFor(documentPath: string) {
    return (await native<{ course: string; name: string } | null>('read_course_link', { documentPath }))?.course ?? null
  }
  async function earlierRecords(documentPath: string): Promise<PendingRecord[]> {
    const files = await native<{ name: string; content: string }[]>('list_session_records', { documentPath }).catch(() => [])
    return files.flatMap(file => { const record = parseRecord(file.content), id = record && recordId(record); return record && id ? [{ id, documentPath, record }] : [] })
  }
  async function syncRecords() {
    const user = cloudUser
    pendingCount = loadQueue().length
    if (!desktop || !user || syncing || !pendingCount) return
    syncing = true
    try {
      const result = await uploadPending(user.token, courseLinkFor)
      if (result.stopped?.code === 'unauthorized') { await signedOutByService(); return }
      if (result.uploaded) cloudNotice = 'liveUploaded'
      if (result.stopped) cloudNotice = 'liveUploadQueued'
      // Never interrupt a presentation; ask once the editor is back.
      const ask = result.needsCourse.find(path => !laterFolders.has(folderOf(path)))
      if (ask && !presenterSession && !coursePrompt && !accountOpen) await promptCourse(ask)
    } finally { syncing = false; pendingCount = loadQueue().length }
  }
  async function promptCourse(documentPath: string, current: string | null = null) {
    const queued = new Set(loadQueue().map(entry => entry.id))
    coursePrompt = { documentPath, current, earlier: (await earlierRecords(documentPath)).filter(entry => !queued.has(entry.id)) }
  }
  /** Link the active deck's folder to a course, or move it to another one. */
  async function changeFolderCourse() {
    const documentPath = path
    if (!documentPath || !cloudUser) return
    laterFolders.delete(folderOf(documentPath))
    await promptCourse(documentPath, await courseLinkFor(documentPath).catch(() => null))
  }
  function retryUploads() { laterFolders.clear(); void syncRecords() }
  async function openHistory() {
    const course = path && active.kind === 'markdown' ? await courseLinkFor(path).catch(() => null) : null
    history = { course }
  }
  async function exportRecord(suggestedName: string, content: string) {
    return (await native<string | null>('export_session_record', { suggestedName, content })) !== null
  }
  async function chooseCourse(course: { id: string; name: string }, includeEarlier: boolean) {
    const prompt = coursePrompt
    coursePrompt = null
    if (!prompt) return
    // The link is a convenience; upload even if the folder is read-only.
    await native('write_course_link', { documentPath: prompt.documentPath, course: course.id, name: course.name }).catch(() => {})
    assignCourse(prompt.documentPath, course.id)
    if (includeEarlier) enqueue(...prompt.earlier.map(entry => ({ ...entry, course: course.id })))
    await syncRecords()
  }
  /** Upload every record beside the active deck (asks for the course if the folder has none). */
  async function uploadFolderRecords() {
    const documentPath = path
    if (!documentPath || !cloudUser) return
    const course = await courseLinkFor(documentPath).catch(() => null)
    if (!course) { laterFolders.delete(folderOf(documentPath)); await promptCourse(documentPath); return }
    const earlier = await earlierRecords(documentPath)
    if (!earlier.length) { cloudNotice = 'liveNoRecords'; return }
    enqueue(...earlier.map(entry => ({ ...entry, course })))
    await syncRecords()
  }
  $effect(() => { if (!presenterSession && cloudUser) untrack(() => { void syncRecords() }) })
  let updates = $state<UpdateCenter>(), updatesOpen = $state(false), updateInstalling = $state(false)
  let exportOpen = $state(false)
  let systemDark = $state(window.matchMedia('(prefers-color-scheme: dark)').matches)
  const t = $derived(translator(preferences.language))
  const scheme = $derived(resolveAppearance(preferences.appearance, systemDark))
  const initialTab = newTab(online ? onlineStarter(initialPreferences.language) : welcomeFor(initialPreferences.language), online ? 'My slides.md' : translator(initialPreferences.language)('welcomeName'))
  if (online && innerWidth < 700) initialTab.layout = 'editor'
  let tabs = $state<WorkspaceTab[]>([initialTab])
  let activeId = $state(initialTab.id)
  const active = $derived(tabs.find(tab => tab.id === activeId) || tabs[0])
  const text = $derived(active.text), path = $derived(active.path), label = $derived(active.label)
  const layout = $derived(active.layout), editing = $derived(active.editing), mode = $derived(active.mode)
  const slide = $derived(active.slide), lineEnding = $derived(active.lineEnding), bom = $derived(active.bom)
  const sessions = new EditorSessions()
  let folder = $state<Folder | null>(null)
  let sidebar = $state(false)
  let recent = $state<Folder[]>([]), creatingFile = $state(false), aiOpen = $state(false), mediaOpen = $state(false), focused = $state(false)
  let mediaOptions = $state<MediaOptions>({ ...defaultMediaOptions })
  let external = $state<{ id: string; document: OpenDocument } | null>(null), diskNotice = $state(false)
  const ignoredDisk = new Map<string, string>()
  let checkingDisk = false
  const diskStamps = new Map<string, string>()
  let folderRevision = $state(0)
  let line = $state(1), column = $state(1), offset = $state(0), progress = $state(0)
  let sync = $state(true), wrap = $state(true), step = $state(0), showNotes = $state(false)
  let busy = $state(false), fileBusy = $state(false), exporting = $state(false), error = $state(''), recovered = $state(false)
  let exported = $state<string | null>(null)
  let result = $state<RenderedPreview>({ html: '', css: '', titles: [], notes: [], theme: 'Markdown' })
  let editor = $state<Editor>(), preview = $state<Preview>()
  let renderedMode = $state<'document' | 'slides'>('document')
  let split = $state(48), dragging = $state(false), initialized = $state(false)
  let workspace = $state<HTMLDivElement>()
  let renderGeneration = 0
  let renderedId = ''
  let presenterSetup = $state(false), presenterStarting = $state(false)
  let inkSave = $state<{ result: RenderedPreview; path: string | null; label: string; ink: InkPages } | null>(null), inkSaveError = $state('')
  let presenterSession = $state<PresenterSession | null>(null)
  let presenterHost: PresentationHost | null = null
  // Live classroom: optional, started from the presenter console.
  let presented: { result: RenderedPreview; path: string | null; label: string; source: string } | null = null
  let live = $state<LiveState | null>(null), liveStarting = $state(false), liveIdOffer = $state<{ text: string; ids: string[]; count: number } | null>(null), liveOverlay = $state<'join' | 'results' | null>(null)
  let liveDeck = $state.raw<{ quizzes: (Quiz | null)[]; slideIds: (string | null)[]; titles: string[]; path: string | null; sha256: string } | null>(null)
  let liveError = $state(''), liveSaved = $state<string | null>(null)
  let liveHost: LiveHost | null = null
  let liveSlide = -1
  let presentButton = $state<HTMLButtonElement>()
  let closing = false
  const dirty = $derived(isDirty(active))
  const currentMode = $derived(active.kind === 'html' ? renderedMode : effectiveMode(text, mode))
  const characters = $derived(characterCount(text))
  const starts = $derived(slideStarts(text))
  const slideCount = $derived(result.titles.length)
  const notes = $derived(result.notes[slide]?.join('\n\n') || '')

  $effect(() => {
    const id = active.id, source = active.text, kind = active.kind, target = effectiveMode(source, active.mode), css = active.themeCss, language = preferences.language
    void themeRevision
    const generation = ++renderGeneration
    untrack(() => { if (renderedId !== id) { result = { html: '', css: '', titles: [], notes: [], theme: kind === 'html' ? 'HTML' : 'Markdown' }; renderedId = id } })
    if (kind === 'pdf') { busy = false; return }
    busy = true
    const timer = setTimeout(async () => {
      try {
        const rendered = kind === 'html' ? importHtml(source, language) : { result: await renderPreview(source, { mode: target, themeCss: css, language }), mode: target }
        if (generation !== renderGeneration || id !== activeId) return
        result = rendered.result; renderedMode = rendered.mode
        active.slide = Math.min(active.slide, Math.max(0, result.titles.length - 1)); step = 0
      } catch (cause) { if (generation === renderGeneration) error = t('previewFailed', { error: errorMessage(cause, language) }) }
      finally { if (generation === renderGeneration) busy = false }
    }, 180)
    return () => clearTimeout(timer)
  })
  $effect(() => {
    document.documentElement.lang = htmlLang(preferences.language)
    document.documentElement.dataset.theme = scheme; document.documentElement.dataset.accent = preferences.accent
    try { localStorage.setItem(preferencesKey, JSON.stringify(preferences)) } catch { /* Optional storage. */ }
  })
  $effect(() => {
    const language = preferences.language, appearance = preferences.appearance
    if (desktop) {
      void import('@tauri-apps/api/core').then(({ invoke }) => invoke('set_language', { language }))
      void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().setTheme(appearance === 'system' ? null : appearance))
    }
  })
  $effect(() => {
    const title = `${dirty ? '• ' : ''}${label} — Marpora`
    document.title = title
    if (desktop) void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().setTitle(title))
  })
  $effect(() => {
    if (!initialized || (online && browserOtherTab)) return
    if (online) {
      const snapshot = browserSession(tabs, activeId)
      let disposed = false
      browserSaving = true
      const timer = setTimeout(() => { void saveBrowserSession(snapshot).then(() => { if (!disposed) { browserSaving = false; browserStorageError = false } }).catch(() => { if (!disposed) { browserSaving = false; browserStorageError = true } }) }, 500)
      return () => { disposed = true; clearTimeout(timer) }
    }
    const snapshot = serializeDrafts(tabs, activeId)
    const timer = setTimeout(() => { try { if (snapshot.tabs.length) localStorage.setItem(draftKey, JSON.stringify(snapshot)); else localStorage.removeItem(draftKey); localStorage.removeItem('marpora.draft.v1') } catch { /* Disk saving remains available. */ } }, 500)
    return () => clearTimeout(timer)
  })
  $effect(() => { sessions.retain(tabs.map(tab => tab.id)) })

  async function confirmDiscard(all = false): Promise<boolean> {
    if (!(all ? tabs.some(isDirty) : dirty)) return true
    const question = t(all ? 'discardAll' : 'discardQuestion')
    if (desktop) { const { ask } = await import('@tauri-apps/plugin-dialog'); return ask(question, { title: 'Marpora', kind: 'warning', okLabel: t('discard'), cancelLabel: t('keepEditing') }) }
    return window.confirm(question)
  }
  function activate(id: string) { activeId = id; step = 0; line = 1; column = 1; progress = 0; error = ''; exported = null; external = null; diskNotice = false }
  function add(opened: OpenDocument) {
    const existing = tabs.find(tab => tab.path === opened.path)
    if (existing) { activate(existing.id); return }
    const tab = tabForDocument(opened); tabs.push(tab); activate(tab.id)
  }
  function sample(_kind: 'empty') {
    if (fileBusy) return
    const tab = newTab('', t('untitled')); tabs.push(tab); activate(tab.id)
  }
  async function closeTab(id: string) {
    if (fileBusy) return
    const tab = tabs.find(tab => tab.id === id)
    if (!tab) return
    if (isDirty(tab)) {
      const question = t('discardQuestion')
      const discard = desktop ? await (await import('@tauri-apps/plugin-dialog')).ask(question, { title: tab.label, kind: 'warning', okLabel: t('discard'), cancelLabel: t('keepEditing') }) : window.confirm(question)
      if (!discard) return
    }
    const index = tabs.indexOf(tab)
    tabs = tabs.filter(tab => tab.id !== id)
    if (!tabs.length) tabs = [newTab('', t('untitled'))]
    if (activeId === id) activate(tabs[Math.min(index, tabs.length - 1)].id)
  }
  async function open() {
    if (fileBusy) return
    fileBusy = true
    try { const opened = await openDocument(preferences.language); if (opened) add(opened) }
    catch (cause) { error = t('openFailed', { error: errorMessage(cause, preferences.language) }) }
    finally { fileBusy = false }
  }
  async function chooseFolder() {
    if (fileBusy) return
    fileBusy = true
    try { const opened = await openFolder(); if (opened) { setFolder(opened); recent = await recentFolders() } }
    catch (cause) { error = t('openFailed', { error: errorMessage(cause, preferences.language) }) }
    finally { fileBusy = false }
  }
  function setFolder(opened: Folder) { folder = opened; sidebar = true; folderRevision++; external = null }
  async function reopen(path: string) {
    if (fileBusy) return
    fileBusy = true
    try { setFolder(await reopenFolder(path)); recent = await recentFolders() }
    catch (cause) { error = errorMessage(cause, preferences.language) }
    finally { fileBusy = false }
  }
  async function createFile(name: string, slides: boolean) {
    if (!folder) return
    try { add(await createWorkspaceDocument(folder.path, name, slides)); folderRevision++ }
    catch (cause) { throw new Error(errorMessage(cause, preferences.language)) }
  }
  async function addMedia(files: File[]): Promise<string> {
    if (active.kind !== 'markdown' || fileBusy) return ''
    if (desktop && !active.path && !await save()) return ''
    const tab = active, options = { ...mediaOptions }, slides = currentMode === 'slides'
    fileBusy = true
    try {
      const inserted: string[] = []
      for (const file of files) inserted.push(mediaMarkdown(await importMedia(file, tab.path), file.type, options, slides))
      folderRevision++; mediaOpen = false
      return inserted.join('\n\n')
    } finally { fileBusy = false }
  }
  function loadDisk(opened: OpenDocument, id: string) {
    const tab = tabs.find(tab => tab.id === id)
    if (!tab) return
    tab.text = opened.text; tab.savedText = opened.text; tab.bom = opened.bom; tab.lineEnding = opened.lineEnding; tab.revision++
    ignoredDisk.delete(id); external = null; diskNotice = true
  }
  async function checkDisk() {
    if (!desktop || checkingDisk || fileBusy || presenterSession || presenterSetup || templatesOpen) return
    const tab = active
    if (!tab.path || tab.kind !== 'markdown') return
    checkingDisk = true
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const snapshot = tab.savedText
      const stamp = await invoke<string>('document_stamp', { path: tab.path })
      if (diskStamps.get(tab.id) === stamp) return
      const opened = await invoke<OpenDocument>('read_document', { path: tab.path })
      if (activeId !== tab.id || fileBusy || snapshot !== tab.savedText) return
      diskStamps.set(tab.id, stamp)
      if (opened.text === tab.savedText) { if (external?.id === tab.id) external = null; return }
      if (opened.text === tab.text) { tab.savedText = opened.text; external = null; return }
      if (!isDirty(tab)) loadDisk(opened, tab.id)
      else if (ignoredDisk.get(tab.id) !== opened.text) external = { id: tab.id, document: opened }
    } catch { /* Missing files keep the buffer. Save still reports conflicts. */ }
    finally { checkingDisk = false }
  }
  async function openEntry(path: string) {
    if (!folder || fileBusy) return
    const existing = tabs.find(tab => tab.path === path)
    if (existing) { activate(existing.id); return }
    fileBusy = true
    try { add(await openFolderFile(folder.path, path)) }
    catch (cause) { error = t('openFailed', { error: errorMessage(cause, preferences.language) }) }
    finally { fileBusy = false }
  }
  async function save(as = false): Promise<boolean> {
    if (fileBusy || active.kind !== 'markdown') return false
    fileBusy = true
    const tab = active, snapshot = tab.text
    try {
      const nextPath = await saveDocument(as ? null : tab.path, snapshot, as || !tab.path ? null : tab.savedText, { lineEnding: tab.lineEnding, bom: tab.bom, suggestedName: tab.label })
      if (!nextPath) return false
      // A Save as must not create two independent editable buffers for one file.
      const duplicate = tabs.find(other => other.id !== tab.id && other.path === nextPath)
      if (duplicate) duplicate.path = null
      tab.path = nextPath; tab.label = fileName(nextPath); tab.savedText = snapshot
      recovered = false; error = ''; folderRevision++; return true
    } catch (cause) { error = t('saveFailed', { error: errorMessage(cause, preferences.language) }); return false }
    finally { fileBusy = false }
  }
  async function saveAllForUpdate(): Promise<boolean> {
    if (fileBusy || exporting || presenterSession || presenterSetup) return false
    const previousId = activeId
    try {
      for (const tab of tabs.filter(isDirty)) { activate(tab.id); await new Promise<void>(resolve => requestAnimationFrame(() => resolve())); if (!await save()) return false }
      if (tabs.some(isDirty)) return false
      // Restart may happen before the debounced draft-storage effect runs.
      try { localStorage.removeItem(draftKey); localStorage.removeItem('marpora.draft.v1') } catch { /* Optional recovery storage. */ }
      return true
    } finally { activate(previousId) }
  }
  function showTemplates() { templateInitial = builtins[0].id; templatesOpen = true; preferencesOpen = false; exportOpen = false }
  function closeTemplates() { templatesOpen = false; requestAnimationFrame(() => templatesButton?.focus({ preventScroll: true })) }
  async function importTemplate(): Promise<ThemePack | null> {
    const source = await loadTheme(preferences.language)
    if (!source) return null
    const pack = await importPack(source)
    templatePacks = [...await loadLibrary()]; themeRevision++
    return pack
  }
  function createTemplate(pack: ThemePack) {
    const tab = newTab(pack.starter.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'), `${pack.name.en}.md`)
    tab.lineEnding = pack.starter.includes('\r\n') ? 'crlf' : 'lf'; tab.bom = pack.starter.startsWith('\uFEFF')
    tab.savedText = null; tabs.push(tab); activate(tab.id); templatesOpen = false
    requestAnimationFrame(() => editor?.focus())
  }
  function applyTemplate(pack: ThemePack) {
    try {
      const next = applyTheme(active.text, pack.theme)
      if (!editor?.replaceSource(next)) return
      active.mode = 'slides'; active.themeCss = ''; templatesOpen = false; error = ''
    } catch (cause) { error = errorMessage(cause, preferences.language); templatesOpen = false }
  }
  async function theme() {
    try { const pack = await importTemplate(); if (pack) { templateInitial = pack.id; templatesOpen = true } }
    catch (cause) { error = t('themeFailed', { error: errorMessage(cause, preferences.language) }) }
  }
  /** Returns an error message, or '' once the file was written (or a desktop save was cancelled: null). */
  async function exportDocument(format: 'html' | 'pdf', name: string, build: () => Promise<Awaited<ReturnType<typeof standaloneHtml>>>): Promise<string | null> {
    exporting = true; error = ''; exported = null
    let printWindow: Window | null | undefined
    try {
      // The browser print window must open synchronously inside the click.
      if (!desktop && format === 'pdf') printWindow = window.open('', '_blank')
      if (printWindow === null) throw new Error(t('popupBlocked'))
      exported = await writeExport(await build(), format, name, printWindow)
      return desktop && exported === null ? null : ''
    } catch (cause) { printWindow?.close(); return t('exportFailed', { error: errorMessage(cause, preferences.language) }) }
    finally { exporting = false }
  }
  async function exportFile(format: 'html' | 'pdf') {
    if (exporting || active.kind === 'pdf') return
    exportOpen = false
    const tab = active, language = preferences.language
    const failure = await exportDocument(format, tab.label, async () => {
      const mode = effectiveMode(tab.text, tab.mode)
      const rendered = tab.kind === 'html' ? importHtml(tab.text, language) : { result: await renderPreview(tab.text, { mode, themeCss: tab.themeCss, language }), mode }
      if (rendered.result.warning) throw new Error(rendered.result.warning)
      return standaloneHtml(rendered.result, rendered.mode, tab.path, tab.label, language)
    })
    if (failure) error = failure
  }
  async function saveInk(format: 'html' | 'pdf') {
    const pending = inkSave
    if (!pending || exporting) return
    inkSaveError = ''
    const base = pending.label.replace(/\.[^.]+$/, '')
    const failure = await exportDocument(format, `${base}-annotated.${format}`, () => standaloneHtml(pending.result, 'slides', pending.path, base, preferences.language, pending.ink))
    if (failure === '') closeInkSave()
    else if (failure) inkSaveError = failure
  }
  function closeInkSave() { inkSave = null; inkSaveError = ''; requestAnimationFrame(() => presentButton?.focus({ preventScroll: true })) }
  async function previewExport() {
    if (!exported || !desktop) return
    try { const { invoke } = await import('@tauri-apps/api/core'); add(await invoke<OpenDocument>('read_document', { path: exported })) }
    catch (cause) { error = errorMessage(cause, preferences.language) }
  }
  function cursor(nextLine: number, nextColumn: number, nextOffset: number) {
    line = nextLine; column = nextColumn; offset = nextOffset
    if (currentMode === 'slides' && sync && active.kind === 'markdown') {
      const positions = result.positions?.length ? result.positions : starts
      const index = Math.max(0, positions.reduce((last, position, index) => position <= offset ? index : last, 0))
      const next = Math.min(index, Math.max(0, slideCount - 1))
      if (next !== slide) { active.slide = next; step = 0 }
    }
  }
  function go(index: number) { active.slide = Math.max(0, Math.min(index, slideCount - 1)); step = 0 }
  function next() { go(slide + 1) }
  function previous() { go(slide - 1) }
  async function startPresentation(monitorId: string | null) {
    if (presenterHost || presenterStarting || inkSave || busy || fileBusy || exporting || !slideCount) return
    presenterStarting = true; error = ''
    const tabId = activeId, deck = { result, path, label }
    presented = { ...deck, source: active.text }
    const host = new PresentationHost({ result, path, title: label, language: preferences.language, slide, monitorId }, session => {
      presenterSession = session; presenterSetup = false
    }, (reason, lastSlide, ink) => {
      if (presenterHost !== host) return
      if (liveHost) void endLive()
      presenterSession = null; presenterSetup = false; presenterStarting = false; presenterHost = null
      const tab = tabs.find(tab => tab.id === tabId)
      if (tab) tab.slide = lastSlide
      if (reason === 'display-disconnected') error = t('displayDisconnected')
      if (hasInk(ink)) { inkSave = { ...deck, ink }; inkSaveError = ''; return }
      requestAnimationFrame(() => presentButton?.focus({ preventScroll: true }))
    }, cause => { error = t('presenterFailed', { error: errorMessage(cause, preferences.language) }); if (presenterHost === host) void host.stop('failed') })
    presenterHost = host
    try { await host.start() }
    catch (cause) { if (presenterHost === host) { await host.stop(); }; error = t('presenterFailed', { error: errorMessage(cause, preferences.language) }) }
    finally { presenterStarting = false }
  }
  function setLiveOverlay(kind: 'join' | 'results' | null) {
    liveOverlay = kind
    if (kind === 'join' && live) presenterHost?.overlay({ kind: 'join', code: live.code, url: live.joinUrl })
    else if (kind === 'results' && live?.poll) presenterHost?.overlay(resultsOverlay(live.poll))
    else presenterHost?.overlay(null)
  }
  function syncLiveSlide() {
    if (!liveHost || !liveDeck || !presenterSession) return
    const index = presenterSession.position.slide
    liveHost.showSlide({ index, id: liveDeck.slideIds[index] ?? null, title: liveDeck.titles[index] || '' })
    if (index !== liveSlide && liveOverlay === 'results') setLiveOverlay(null)
    liveSlide = index
  }
  $effect(() => { if (presenterSession?.position.slide !== undefined && live) untrack(syncLiveSlide) })
  // The deck's saved tab, when it still matches what is being presented.
  function presentedTab() {
    const deck = presented
    return deck?.path ? tabs.find(tab => tab.kind === 'markdown' && tab.path === deck.path && tab.text === deck.source && tab.savedText === tab.text) : undefined
  }
  function requestLive() {
    if (liveHost || liveStarting || liveIdOffer || !presenterSession || !presented) return
    if (desktop && !presented.path) { liveError = t('liveNeedsSaved'); return }
    // Feedback is keyed by slide ID; without IDs it drifts to the wrong slide after edits.
    const upgrade = desktop && presentedTab() ? slideIdUpgrade(presented.source, presented.result.slideRecords) : null
    if (upgrade) { liveError = ''; liveIdOffer = upgrade; return }
    void startLive()
  }
  async function addSlideIdsAndStartLive() {
    const upgrade = liveIdOffer, deck = presented, tab = presentedTab()
    liveIdOffer = null
    if (!upgrade || !deck || !tab?.path) return
    liveStarting = true
    try {
      await saveDocument(tab.path, upgrade.text, tab.savedText, { lineEnding: tab.lineEnding, bom: tab.bom, suggestedName: tab.label })
      tab.text = upgrade.text; tab.savedText = upgrade.text; tab.revision++
      presented = { ...deck, source: upgrade.text, result: { ...deck.result, slideIds: upgrade.ids } }
    } catch (cause) {
      liveError = t('liveIdsFailed', { error: errorMessage(cause, preferences.language) }); return
    } finally { liveStarting = false }
    await startLive()
  }
  async function startLive() {
    if (liveHost || liveStarting || !presenterSession || !presented) return
    if (desktop && !presented.path) { liveError = t('liveNeedsSaved'); return }
    liveStarting = true; liveError = ''
    try {
      const deck = presented, titles = presenterSession.deck.titles
      liveDeck = { quizzes: quizzesFromHtml(deck.result.html, deck.result.answers), slideIds: deck.result.slideIds || [], titles, path: deck.path, sha256: await sha256(deck.source) }
      const host = await LiveHost.start(deck.label.replace(/\.(?:md|markdown|mdown|txt)$/i, ''), titles.length, state => {
        if (liveHost !== host) return
        live = state
        if (liveOverlay === 'results' && state.poll) presenterHost?.overlay(resultsOverlay(state.poll))
      })
      if (!presenterSession) { host.dispose(); return }
      liveHost = host; live = host.state; liveSlide = -1
      syncLiveSlide()
      setLiveOverlay('join')
    } catch (cause) {
      liveDeck = null
      liveError = cause instanceof Error && cause.message.startsWith('MAR_PORA:') ? errorMessage(cause, preferences.language) : t('liveUnavailable')
    } finally { liveStarting = false }
  }
  function openLivePoll() {
    const index = presenterSession?.position.slide ?? -1, quiz = liveDeck?.quizzes[index]
    if (!liveHost || !liveDeck || !quiz) return
    if (liveOverlay === 'results') setLiveOverlay(null)
    liveHost.openPoll({ index, id: liveDeck.slideIds[index] ?? null, title: liveDeck.titles[index] || '' }, quiz)
  }
  function revealLivePoll() {
    const poll = live?.poll, deck = liveDeck
    liveHost?.reveal(poll && deck ? segmentBefore(poll.slide, deck.quizzes, deck.titles, deck.slideIds) : [])
    setLiveOverlay('results')
  }
  async function endLive() {
    const host = liveHost, deck = liveDeck
    if (!host || !deck) return
    setLiveOverlay(null)
    liveHost = null
    try { await saveLiveRecord(await host.finish(), deck) }
    catch (cause) { error = errorMessage(cause, preferences.language); liveError = error }
    finally { live = null; liveDeck = null; liveOverlay = null }
  }
  async function saveLiveRecord(record: LiveRecord, deck: NonNullable<typeof liveDeck>) {
    const file = sessionFile(record, deck)
    // Keep a copy until it is safely on disk; the service deletes its own.
    try { localStorage.setItem('marpora.live.unsaved', file.content) } catch { /* Optional backup. */ }
    if (desktop && deck.path) {
      const { invoke } = await import('@tauri-apps/api/core')
      liveSaved = await invoke<string>('save_session_record', { documentPath: deck.path, stamp: file.stamp, content: file.content })
      const saved = parseRecord(file.content), id = saved && recordId(saved)
      if (cloudUser && saved && id) { enqueue({ id, documentPath: deck.path, record: saved }); void syncRecords() }
    } else {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([file.content], { type: 'application/json' }))
      link.download = file.name
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      liveSaved = file.name
    }
    try { localStorage.removeItem('marpora.live.unsaved') } catch { /* Optional backup. */ }
  }
  function cancelPresentation() {
    presenterSetup = false
    if (presenterStarting) void presenterHost?.stop()
    presentButton?.focus({ preventScroll: true })
  }
  function keyboard(event: KeyboardEvent, fromPreview = false) {
    if (event.isComposing || ((event.target as Element)?.nodeType === 1 && (event.target as Element).closest('video,audio'))) return
    if (aiOpen || webHelp || creatingFile || updatesOpen || updateInstalling || inkSave || accountOpen || coursePrompt || history) return
    if (templatesOpen) { if (event.key === 'Escape') { event.preventDefault(); closeTemplates() }; return }
    if (presenterSession) { const action = keyAction(event); if (action) { event.preventDefault(); presenterHost?.action(action) }; return }
    if (presenterSetup) { if (event.key === 'Escape') { event.preventDefault(); cancelPresentation() }; return }
    if (event.key === 'Escape') { preferencesOpen = false; exportOpen = false; mediaOpen = false; if (focused) focused = false }
    if (fileBusy) return
    const mod = event.metaKey || event.ctrlKey
    if (mod && event.key === '/' && active.kind === 'markdown') { event.preventDefault(); active.editing = editing === 'live' ? 'source' : 'live'; if (layout === 'preview') active.layout = 'editor' }
    else if (mod && event.key.toLowerCase() === 'o') { event.preventDefault(); void (event.shiftKey ? chooseFolder() : open()) }
    else if (mod && event.key.toLowerCase() === 's') { event.preventDefault(); void save(event.shiftKey) }
    else if (mod && event.key.toLowerCase() === 'n') { event.preventDefault(); sample('empty') }
    else if (mod && event.key.toLowerCase() === 'w') { event.preventDefault(); void closeTab(activeId) }
    else if (event.ctrlKey && event.key === 'Tab') { event.preventDefault(); const index = tabs.findIndex(tab => tab.id === activeId); activate(tabs[(index + (event.shiftKey ? tabs.length - 1 : 1)) % tabs.length].id) }
    else if ((currentMode === 'slides' && (fromPreview || (event.target instanceof Element && !!event.target.closest('.preview-pane')))) && !mod && !event.altKey && !event.shiftKey) {
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(event.key)) { event.preventDefault(); next() }
      if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)) { event.preventDefault(); previous() }
      if (event.key === 'Home') { event.preventDefault(); go(0) }
      if (event.key === 'End') { event.preventDefault(); go(slideCount - 1) }
    }
  }
  function beforeUnload(event: BeforeUnloadEvent) { if (tabs.some(isDirty)) { event.preventDefault(); event.returnValue = '' } }
  function resize(event: PointerEvent) { if (!dragging) return; const rect = workspace!.getBoundingClientRect(); split = Math.max(25, Math.min(75, (event.clientX - rect.left) / rect.width * 100)) }
  onMount(() => {
    void restoreAccount()
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const updateSystemTheme = () => { systemDark = media.matches }
    media.addEventListener('change', updateSystemTheme)
    let releaseBrowserWorkspace: (() => void) | null = null, browserDisposed = false
    if (online) {
      void (async () => {
        try {
          const release = await claimBrowserWorkspace()
          if (browserDisposed) { release?.(); return }
          releaseBrowserWorkspace = release; browserOtherTab = release === null
        } catch { browserStorageError = true }
        return loadBrowserSession()
      })().then(stored => {
        const drafts = restoreDrafts(stored)
        if (drafts.length) { tabs = drafts; activeId = drafts.find(tab => tab.id === (stored as { activeId?: string })?.activeId)?.id || drafts[0].id; recovered = true }
      }).catch(() => browserStorageError = true).finally(() => {
        initialized = true
        const template = new URLSearchParams(location.search).get('template')
        const pack = builtins.find(item => item.id === `marpora/${template}`)
        if (pack) { templateInitial = pack.id; templatesOpen = true }
      })
    } else {
      try {
        const stored = JSON.parse(localStorage.getItem(draftKey) || 'null')
        let drafts = restoreDrafts(stored)
        if (!drafts.length) { const old = JSON.parse(localStorage.getItem('marpora.draft.v1') || 'null'); if (old?.dirty && typeof old.text === 'string') drafts = restoreDrafts({ tabs: [old] }) }
        if (drafts.length) { tabs = drafts; activeId = drafts.find(tab => tab.id === stored?.activeId)?.id || drafts[0].id; recovered = true }
      } catch { /* Ignore damaged optional drafts. */ }
      initialized = true
    }
    void loadLibrary().then(packs => { templatePacks = [...packs]; themeRevision++ })
    void recentFolders().then(items => recent = items).catch(() => {})
    const diskTimer = desktop ? setInterval(() => { void checkDisk(); if (folder && !fileBusy && !presenterSession && !creatingFile) folderRevision++ }, 3000) : undefined
    const diskFocus = () => { void checkDisk() }
    window.addEventListener('focus', diskFocus)
    if (!desktop) return () => { browserDisposed = true; releaseBrowserWorkspace?.(); clearInterval(diskTimer); window.removeEventListener('focus', diskFocus); void presenterHost?.stop(); media.removeEventListener('change', updateSystemTheme) }
    const cleanups: Array<() => void> = []; let disposed = false
    void (async () => {
      const { getCurrentWindow } = await import('@tauri-apps/api/window')
      const { listen } = await import('@tauri-apps/api/event')
      const close = await getCurrentWindow().onCloseRequested(async event => {
        if (!tabs.some(isDirty) || closing) return
        event.preventDefault()
        if (await confirmDiscard(true)) { closing = true; tabs.forEach(tab => tab.savedText = tab.text); try { localStorage.removeItem(draftKey) } catch { /* Optional storage. */ }; await getCurrentWindow().destroy() }
      })
      const menu = await listen<string>('menu-action', ({ payload }) => {
        if ((presenterSession || presenterSetup || templatesOpen || updatesOpen || updateInstalling) && payload !== 'quit') return
        if (payload === 'open') void open()
        if (payload === 'open-folder') void chooseFolder()
        if (payload === 'save') void save()
        if (payload === 'save-as') void save(true)
        if (payload === 'new') sample('empty')
        if (payload === 'close-tab') void closeTab(activeId)
        if (payload === 'export-html') void exportFile('html')
        if (payload === 'export-pdf') void exportFile('pdf')
        if (payload === 'quit') void getCurrentWindow().close()
      })
      const drop = await listen<OpenDocument>('document-dropped', ({ payload }) => { if (!presenterSession && !presenterSetup && !templatesOpen && !updatesOpen && !updateInstalling) add(payload) })
      const folderDrop = await listen<Folder>('folder-dropped', ({ payload }) => { if (!presenterSession && !presenterSetup && !templatesOpen && !updatesOpen && !updateInstalling) { setFolder(payload); void recentFolders().then(items => recent = items) } })
      const mediaDrop = await listen<[string, string]>('media-dropped', ({ payload: [kind, data] }) => {
        if (presenterSession || presenterSetup || templatesOpen || updatesOpen || updateInstalling || fileBusy || active.kind !== 'markdown') return
        const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0))
        void editor?.insertMedia([new File([bytes], 'dropped-media', { type: kind })])
      })
      const failure = await listen<string>('document-error', ({ payload }) => { error = errorMessage(payload, preferences.language) })
      if (disposed) [close, menu, drop, folderDrop, mediaDrop, failure].forEach(fn => fn()); else cleanups.push(close, menu, drop, folderDrop, mediaDrop, failure)
    })()
    return () => { clearInterval(diskTimer); window.removeEventListener('focus', diskFocus); disposed = true; void presenterHost?.stop(); cleanups.forEach(fn => fn()); media.removeEventListener('change', updateSystemTheme) }
  })
</script>

<svelte:window ononline={() => { void syncRecords() }} onpointerdown={(event) => { if (!(event.target as Element).closest('.media-anchor')) mediaOpen = false; if (!(event.target as Element).closest('.preferences-anchor')) preferencesOpen = false; if (!(event.target as Element).closest('.export-anchor')) exportOpen = false }} onkeydown={keyboard} onbeforeunload={beforeUnload} onpagehide={() => { void presenterHost?.stop() }} onpointermove={resize} onpointerup={() => dragging = false} />

<div class="app-shell" class:web-shell={online} class:focus-mode={focused} class:presenter-active={!!presenterSession} class:resizing={dragging} inert={(online && !initialized) || presenterSetup || !!presenterSession || templatesOpen || updateInstalling}>
  <header class="toolbar">
    {#if online}<a class="brand web-brand" href={preferences.language === 'zh' ? '/zh/' : '/'} aria-label={t('onlineHome')}><Logo/><span>Marpora</span><small>{t('onlineBadge')}</small></a>{:else}<div class="brand" aria-label="Marpora"><Logo/><span>Marpora</span></div>{/if}
    <div class="toolbar-divider"></div>
    <div class="file-actions">
      <button class="icon-button" aria-label={t('toggleSidebar')} title={t('toggleSidebar')} aria-pressed={sidebar} onclick={() => sidebar = !sidebar}><svg viewBox="0 0 20 20"><rect x="3" y="4" width="14" height="12" rx="1"/><path d="M8 4v12"/></svg></button>

      <button class="icon-button" title={`${t('new')} (⌘ / Ctrl + N)`} aria-label={t('newDocument')} disabled={fileBusy} onclick={() => sample('empty')}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg></button>
      <button class="icon-button" aria-label={t('openFolder')} title={`${t('openFolder')} (⌘ / Ctrl + Shift + O)`} disabled={fileBusy} onclick={chooseFolder}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 6.5V4h5l2 2h8v10h-15V6.5Z M10 9v5m-2-3 2-2 2 2"/></svg></button>
      <button class="quiet-button" disabled={fileBusy} onclick={open} title="⌘ / Ctrl + O"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 6.5V4h5l2 2h8v10h-15V6.5Z"/></svg>{t('open')}</button>
      <button class="quiet-button" disabled={fileBusy || active.kind !== 'markdown'} onclick={() => save()} title="⌘ / Ctrl + S"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 3h10l3 3v11H3V3h1ZM6 3v5h7V3M6 17v-6h8v6"/></svg>{fileBusy ? t('processing') : online ? t('downloadMarkdown') : t('save')}</button>
      <button class="icon-button save-as" title={`${t('saveAs')} (⌘ / Ctrl + Shift + S)`} aria-label={t('saveAs')} disabled={fileBusy || active.kind !== 'markdown'} onclick={() => save(true)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v9m-3-3 3 3 3-3M4 12v5h12v-5"/></svg></button>
    </div>
    <div class="toolbar-spacer"></div>
    <div class="toolbar-end">
      {#if online}<button class="quiet-button web-about" onclick={() => webHelp = true}>{t('onlineAbout')}</button>{:else}<button class="quiet-button ai-button" onclick={() => aiOpen = true}>{t('workWithAI')}</button>{/if}
      <button type="button" class="quiet-button" bind:this={templatesButton} onclick={showTemplates} disabled={fileBusy || exporting}>{t('templates')}</button>
      {#if cloudAvailable}<CloudMenu language={preferences.language} user={cloudUser} folder={path && active.kind === 'markdown' ? folderName(path) : null} pending={pendingCount} readCourse={() => native<{ course: string; name: string } | null>('read_course_link', { documentPath: path })} onsignin={() => { preferencesOpen = false; accountOpen = true }} onaccount={() => accountOpen = true} onhistory={() => { void openHistory() }} onupload={() => { void uploadFolderRecords() }} oncourse={() => { void changeFolderCourse() }} onretry={retryUploads}/>{/if}
      <div class="preferences-anchor">
        <button class="icon-button" aria-label={t('preferences')} title={t('preferences')} aria-expanded={preferencesOpen} onclick={() => preferencesOpen = !preferencesOpen}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 5h12M4 10h12M4 15h12"/><circle cx="7" cy="5" r="2"/><circle cx="13" cy="10" r="2"/><circle cx="8" cy="15" r="2"/></svg></button>
        {#if preferencesOpen}<PreferencesPanel value={preferences} onchange={(value) => preferences = value} onclose={() => preferencesOpen = false} onupdates={() => { preferencesOpen = false; void updates?.open() }}/>{/if}
      </div>
      <div class="export-anchor"><button class="quiet-button" disabled={exporting || active.kind === 'pdf'} aria-expanded={exportOpen} onclick={() => exportOpen = !exportOpen}>{exporting ? t('exporting') : t('export')}</button>{#if exportOpen}<div class="export-menu"><button onclick={() => exportFile('html')}>{t('exportHtml')}</button><button onclick={() => exportFile('pdf')}>{t('exportPdf')}</button></div>{/if}</div>
      <div class="layout-controls" class:read-only={active.kind !== 'markdown'} aria-label={t('layout')}>
        <button class:active={layout === 'editor'} title={t('editorOnly')} aria-label={t('editorOnly')} aria-pressed={layout === 'editor'} onclick={() => active.layout = 'editor'}><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4" width="14" height="12" rx="1"/><path d="M6 7h8M6 10h5"/></svg></button>
        <button class:active={layout === 'split'} title={t('splitView')} aria-label={t('splitView')} aria-pressed={layout === 'split'} onclick={() => active.layout = 'split'}><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4" width="14" height="12" rx="1"/><path d="M10 4v12"/></svg></button>
        <button class:active={layout === 'preview'} title={t('previewOnly')} aria-label={t('previewOnly')} aria-pressed={layout === 'preview'} onclick={() => active.layout = 'preview'}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z"/><circle cx="10" cy="10" r="2"/></svg></button>
      </div>
    </div>
  </header>

  {#if online && webHint}<div class="notice web-hint"><span>{t('onlineHint')}</span><button onclick={() => webHelp = true}>{t('onlineAbout')}</button><button onclick={() => webHint = false} aria-label={t('close')}>×</button></div>{/if}
  {#if online && browserOtherTab}<div class="notice" role="status">{t('browserOtherTab')}</div>{/if}
  {#if online && browserStorageError}<div class="notice error" role="alert">{t('browserStorageFailed')}</div>{/if}
  {#if recovered}
    <div class="notice" role="status">{online ? t('onlineRestored') : t('restored')}<button onclick={() => recovered = false} aria-label={t('closeDraft')}>{t('close')}</button></div>
  {/if}
  {#if error}
    <div class="notice error" role="alert"><span>{error}</span><button onclick={() => error = ''} aria-label={t('closeError')}>{t('close')}</button></div>
  {:else if result.warning}
    <div class="notice" role="status">{result.warning}</div>
  {/if}

  {#if liveSaved}<div class="notice" role="status" data-testid="live-saved"><span>{t('liveSaved', { path: liveSaved })}</span><button onclick={() => liveSaved = null}>{t('close')}</button></div>{/if}
  {#if cloudNotice}<div class="notice" role="status" data-testid="cloud-notice"><span>{t(cloudNotice)}</span><button onclick={() => cloudNotice = null}>{t('close')}</button></div>{/if}
  {#if exported}<div class="notice" role="status"><span>{t('exported', { name: fileName(exported) })}</span>{#if desktop}<button onclick={previewExport}>{t('openExport')}</button>{/if}<button onclick={() => exported = null}>{t('close')}</button></div>{/if}
  <div class="content-shell">
    {#if sidebar}<aside class="folder-sidebar" aria-label={t('folder')}>
      <div class="pane-heading"><button class="quiet-button" disabled={fileBusy} onclick={chooseFolder}>{t('openFolder')}</button>{#if folder}<button class="icon-button" aria-label={t('refreshFolder')} onclick={() => folderRevision++}>↻</button>{/if}</div>
      {#if folder}<div class="workspace-root"><span class="folder-root" title={folder.path}>{folder.name}</span><button class="icon-button" aria-label={t('newWorkspaceFile')} title={t('newWorkspaceFile')} disabled={!desktop || fileBusy} onclick={() => creatingFile = true}>+</button></div><div class="folder-scroll"><FolderTree root={folder.path} path={folder.path} revision={folderRevision} activePath={path} language={preferences.language} onopen={openEntry}/></div>
      {:else}<p class="folder-empty">{online ? t('onlineFolder') : t('workspaceHint')}</p>{/if}
      {#if recent.length}<div class="recent-workspaces"><h2>{t('recentWorkspaces')}</h2>{#each recent as item}<button class="quiet-button" title={item.path} disabled={fileBusy} onclick={() => reopen(item.path)}>{item.name}</button>{/each}</div>{/if}
    </aside>{/if}
    <div class="document-area">
      <Tabs {tabs} {activeId} language={preferences.language} disabled={fileBusy} onactivate={activate} onclose={closeTab}/>
      {#if external && external.id === activeId}<div class="notice" role="status"><span>{t('externalChanged')}</span><button onclick={() => external && loadDisk(external.document, external.id)}>{t('useDisk')}</button><button onclick={() => save(true)}>{t('savedCopy')}</button><button onclick={() => { if (external) ignoredDisk.set(external.id, external.document.text); external = null }}>{t('keepEditing')}</button></div>{/if}
      <div id="document-panel" class="document-panel" role="tabpanel" aria-label={label}>
      {#if active.kind === 'pdf' && active.data}<PdfPreview data={active.data} page={active.pdfPage} onpage={page => active.pdfPage = page} language={preferences.language}/>{:else}
  <div class="workspace" bind:this={workspace} class:editor-only={layout === 'editor'} class:preview-only={layout === 'preview' || active.kind !== 'markdown'} style:--split={`${split}%`}>
    <section class="editor-pane" aria-label={t('source')}>
      <div class="pane-heading">
        <div class="mode-switch editing-switch" aria-label={t('editor')}>
          <button class:active={editing === 'live'} aria-pressed={editing === 'live'} onclick={() => active.editing = 'live'}>{t('live')}</button>
          <button class:active={editing === 'source'} aria-pressed={editing === 'source'} title="⌘ / Ctrl + /" onclick={() => active.editing = 'source'}>{t('source')}</button>
        </div>
        <div class="pane-tools"><div class="media-anchor"><button aria-expanded={mediaOpen} onclick={() => mediaOpen = !mediaOpen}>{t('insertMedia')}</button>{#if mediaOpen}<MediaPanel language={preferences.language} bind:options={mediaOptions} slides={currentMode === 'slides'} disabled={fileBusy} oninsert={files => { void editor?.insertMedia(files) }} onapply={() => { if (editor?.formatImage(mediaOptions, currentMode === 'slides')) mediaOpen = false; else error = t('selectImage') }}/>{/if}</div><button class:enabled={wrap} aria-pressed={wrap} onclick={() => wrap = !wrap} title={t('toggleWrap')}>{t('wrap')}</button><span class="file-extension">.md</span></div>
      </div>
      <Editor bind:this={editor} documentId={active.id} {sessions} value={text} revision={active.revision} {wrap} language={preferences.language} {editing} {path} onmedia={addMedia} onerror={cause => error = errorMessage(cause, preferences.language)} onedit={(nextText) => active.text = nextText} oncursor={cursor} onscroll={(value) => progress = value}/>
    </section>

    <button class="splitter" aria-label={t('resize')} title={t('resizeHint')} onpointerdown={(event) => { dragging = true; event.currentTarget.setPointerCapture(event.pointerId) }} onkeydown={(event) => { if (event.key === 'ArrowLeft') split = Math.max(25, split - 2); if (event.key === 'ArrowRight') split = Math.min(75, split + 2) }}></button>

    <section class="preview-pane" aria-label={t('preview')} tabindex="-1" onpointerdown={event => {
      // Clicking the preview's non-interactive chrome must release editor focus.
      if (!(event.target as Element).closest('button,input,select,textarea,a')) event.currentTarget.focus({ preventScroll: true })
    }}>
      <div class="pane-heading preview-heading">
        {#if active.kind === 'markdown'}<div class="mode-switch" aria-label={t('previewMode')}>
          <button class:active={mode === 'auto'} aria-pressed={mode === 'auto'} onclick={() => active.mode = 'auto'}>{t('auto')}</button>
          <button class:active={mode === 'document'} aria-pressed={mode === 'document'} onclick={() => active.mode = 'document'}>{t('document')}</button>
          <button class:active={mode === 'slides'} aria-pressed={mode === 'slides'} onclick={() => active.mode = 'slides'}>{t('slides')}</button>
        </div>
        {:else}<span>{t('readOnly')} · HTML</span>{/if}
        <div class="pane-tools">
          {#if active.kind === 'markdown' && currentMode === 'slides'}<button onclick={theme} title={t('themeHint')}>{t('loadTheme')}</button>{/if}
          <span class="render-status" aria-live="polite">{busy ? t('rendering') : currentMode === 'slides' ? 'Marp' : t('realtime')}</span>
        </div>
      </div>

      <div class="preview-content">
        {#if currentMode === 'slides'}
          <div class="deck-heading"><span>{result.theme}</span><button class="quiet-button" bind:this={presentButton} onclick={() => { preferencesOpen = false; exportOpen = false; presenterSetup = true }} disabled={slideCount === 0 || busy || fileBusy || exporting || !!result.warning}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4 9 6-9 6V4Z"/></svg>{t('present')}</button></div>
        {/if}
        <Preview bind:this={preview} {result} mode={renderedMode} {slide} step={Number.MAX_SAFE_INTEGER} {path} {progress} {sync} onkey={event => keyboard(event, true)} language={preferences.language} {scheme} accent={preferences.accent}/>
        {#if currentMode === 'slides'}
          <div class="slide-navigation">
            <button class="icon-button" aria-label={t('previousSlide')} onclick={previous} disabled={slide === 0 && step === 0}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12 5-5 5 5 5"/></svg></button>
            <span data-testid="slide-counter">{slideCount ? slide + 1 : 0}<span class="counter-separator">/</span>{slideCount}</span>
            <button class="icon-button" aria-label={t('nextSlide')} onclick={next} disabled={slide >= slideCount - 1}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 5 5 5-5 5"/></svg></button>
            <button class="notes-toggle" class:enabled={showNotes} aria-pressed={showNotes} onclick={() => showNotes = !showNotes}>{t('notes')}</button>
          </div>
          {#if showNotes}<div class="speaker-notes"><span>{t('speakerNotes')}</span><p>{notes || t('noNotes')}</p></div>{/if}
          <nav class="slide-strip" aria-label={t('slideNavigation')}>
            {#each result.titles as title, index}<button class:current={slide === index} aria-current={slide === index ? 'page' : undefined} onclick={() => go(index)} title={title}><span class="slide-index">{String(index + 1).padStart(2, '0')}</span><span class="slide-title">{title}</span></button>{/each}
          </nav>
        {/if}
      </div>
    </section>
  </div>

      {/if}</div>
    </div>
  </div>
  <footer class="statusbar">
    <div><span>{active.kind === 'markdown' ? t('characters', { count: characters.toLocaleString(preferences.language) }) : t('readOnly')}</span><span class="cursor-position" class:read-only={active.kind !== 'markdown'}>{t('cursor', { line, column })}</span></div>
    <div class="statusbar-center">{online ? browserOtherTab ? t('browserAutosavePaused') : browserSaving ? t('browserSaving') : browserStorageError ? t('browserStorageFailed') : t('browserSaved') : diskNotice ? t('externalUpdated') : currentMode === 'slides' ? t('slideCount', { count: slideCount }) : t('localWriting')}</div>
    <div><button aria-pressed={focused} onclick={() => focused = !focused}>{focused ? t('exitFocus') : t('focusMode')}</button><button class:enabled={sync} aria-pressed={sync} onclick={() => sync = !sync} title={currentMode === 'slides' ? t('syncSlides') : t('syncScroll')}>{sync ? t('syncOn') : t('syncOff')}</button><span>UTF-8{bom ? ' BOM' : ''}</span><span>{lineEnding.toUpperCase()}</span></div>
  </footer>
</div>

{#if presenterSetup}<PresentationSetup language={preferences.language} starting={presenterStarting} onstart={startPresentation} onclose={cancelPresentation}/>{/if}
{#if accountOpen}<AccountDialog language={preferences.language} signedIn={cloudUser} onsignedin={(email, token) => { cloudUser = { email, token }; rememberEmail(email); void syncRecords() }} onsignedout={() => { cloudUser = null; rememberEmail(null) }} onclose={() => accountOpen = false}/>{/if}
{#if history && cloudUser}<SessionHistory language={preferences.language} token={cloudUser.token} initialCourse={history.course} onexport={exportRecord} onsignedout={() => { history = null; void signedOutByService() }} onclose={() => history = null}/>{/if}
{#if coursePrompt && cloudUser}<CourseDialog language={preferences.language} token={cloudUser.token} folder={folderName(coursePrompt.documentPath)} current={coursePrompt.current} earlier={coursePrompt.earlier.length} onchoose={(course, includeEarlier) => { void chooseCourse(course, includeEarlier) }} onlater={() => { if (coursePrompt) laterFolders.add(folderOf(coursePrompt.documentPath)); coursePrompt = null }}/>{/if}
{#if inkSave}<InkSaveDialog language={preferences.language} pages={Object.values(inkSave.ink).filter(page => page.strokes.length).length} busy={exporting} error={inkSaveError} onsave={format => { void saveInk(format) }} ondiscard={closeInkSave}/>{/if}
{#if presenterSession}<Presenter session={presenterSession} onshowaudience={() => presenterHost?.showAudience()} onaction={action => presenterHost?.action(action)} {liveStarting} onlivestart={desktop || liveServiceConfigured ? requestLive : undefined} offer={liveIdOffer ? { message: t('liveIdsOffer', { count: liveIdOffer.count }), actions: [{ label: t('liveIdsAdd'), primary: true, onclick: () => { void addSlideIdsAndStartLive() } }, { label: t('liveIdsSkip'), onclick: () => { liveIdOffer = null; void startLive() } }] } : undefined} liveBar={live ? liveBar : undefined} notice={liveError} ondismiss={() => liveError = ''}/>{/if}
{#snippet liveBar()}{#if live && presenterSession}<LivePanel {live} quiz={liveDeck?.quizzes[presenterSession.position.slide] ?? null} slide={presenterSession.position.slide} overlay={liveOverlay} language={preferences.language} onopen={openLivePoll} onclose={() => liveHost?.closePoll()} onreveal={revealLivePoll} ontogglejoin={() => setLiveOverlay(liveOverlay === 'join' ? null : 'join')} onhideresults={() => setLiveOverlay(null)} onend={() => { void endLive() }} onjump={slide => presenterHost?.action({ kind: 'goto', slide })}/>{/if}{/snippet}

{#if templatesOpen}<TemplateLibrary language={preferences.language} packs={templatePacks} initialId={templateInitial} canApply={active.kind === 'markdown' && !!editor} oncreate={createTemplate} onapply={applyTemplate} onimport={importTemplate} onclose={closeTemplates}/>{/if}

{#if creatingFile}<WorkspaceCreate language={preferences.language} oncreate={createFile} onclose={() => creatingFile = false}/>{/if}
{#if aiOpen}<AiHelp language={preferences.language} workspace={folder?.path || null} onclose={() => aiOpen = false}/>{/if}

{#if desktop}<UpdateCenter bind:this={updates} language={preferences.language} automatic={preferences.autoUpdates} blocked={fileBusy || exporting || !!presenterSession || presenterSetup || templatesOpen} prepare={saveAllForUpdate} onopen={value => updatesOpen = value} oninstalling={value => updateInstalling = value}/>{/if}
{#if online && webHelp}<WebHelp language={preferences.language} onclose={() => webHelp = false}/>{/if}
