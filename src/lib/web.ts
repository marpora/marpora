import { desktop } from './files'
import { serializeDrafts, type WorkspaceTab, type DraftSession } from './workspace'
import type { Language } from './i18n'

export const online = !desktop && import.meta.env.VITE_MARPORA_WEB === 'true'
export function onlineLanguage(saved: Language): Language {
  const query = new URLSearchParams(location.search).get('lang')
  return query === 'zh' || query === 'en' ? query : saved
}
export function browserSession(tabs: readonly WorkspaceTab[], activeId: string): DraftSession {
  // Downloads are copies, so keep the browser workspace after downloading too.
  return serializeDrafts(tabs.map(tab => ({ ...tab, savedText: null })), activeId)
}
let ownsWorkspace = false
export function claimBrowserWorkspace(): Promise<(() => void) | null> {
  return new Promise((resolve, reject) => {
    if (!navigator.locks) { reject(new Error('Browser workspace locking is unavailable.')); return }
    void navigator.locks.request('marpora.web.workspace', { ifAvailable: true }, lock => {
      if (!lock) { resolve(null); return }
      ownsWorkspace = true
      return new Promise<void>(release => resolve(() => { ownsWorkspace = false; release() }))
    }).catch(reject)
  })
}
let database: Promise<IDBDatabase> | undefined
function openDatabase(): Promise<IDBDatabase> {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('marpora.web.v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('workspace')
    request.onerror = () => { database = undefined; reject(request.error) }
    request.onblocked = () => { database = undefined; reject(new Error('Browser storage is blocked.')) }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); database = undefined }
      resolve(db)
    }
  })
}
export async function loadBrowserSession(): Promise<unknown> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = db.transaction('workspace').objectStore('workspace').get('session')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
export async function saveBrowserSession(session: DraftSession): Promise<void> {
  if (!ownsWorkspace) throw new Error('This tab does not own the browser workspace.')
  const db = await openDatabase()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('workspace', 'readwrite')
    transaction.objectStore('workspace').put(session, 'session')
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error || new Error('Browser storage write was canceled.'))
  })
}
export const onlineStarter = (language: Language) => language === 'zh' ? `---
marp: true
paginate: true
---

# 从一个想法开始

直接编辑，幻灯片即时呈现。

---

## 每页，只讲清一个观点

- 用 Markdown 写下你的思路
- 用三个连字符分隔幻灯片
- 粘贴图片，或从「模板」开始

<!-- 这里是只有你能看到的演讲者备注。 -->

---

## 准备好了，就开始讲

点击「演示」打开观众窗口。

下载 Markdown 或导出 HTML，保留你的作品。
` : `---
marp: true
paginate: true
---

# Start with an idea.

Edit here. See your slides take shape.

---

## One idea per slide.

- Write your thoughts in Markdown
- Separate slides with three dashes
- Paste an image, or start with Templates

<!-- Private speaker notes go here. -->

---

## Ready? Give it a stage.

Choose Present to open your audience window.

Download Markdown or export HTML to keep a copy.
`
