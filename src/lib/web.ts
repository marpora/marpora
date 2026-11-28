import { desktop } from './files'
import { serializeDrafts, type WorkspaceTab, type DraftSession } from './workspace'
import { normalizeLanguage, type Language } from './i18n'

export const online = !desktop && import.meta.env.VITE_MARPORA_WEB === 'true'
export function onlineLanguage(saved: Language): Language {
  return normalizeLanguage(new URLSearchParams(location.search).get('lang')) ?? saved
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
const onlineStarters: Record<Language, string> = {
  en: `---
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
`,
  zh: `---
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
`,
  'zh-TW': `---
marp: true
paginate: true
---

# 從一個想法開始

直接編輯，投影片即時呈現。

---

## 每頁，只講清一個觀點

- 用 Markdown 寫下你的思路
- 用三個連字號分隔投影片
- 貼上圖片，或從「範本」開始

<!-- 這裡是只有你能看到的演講者備忘錄。 -->

---

## 準備好了，就開始講

點擊「簡報」開啟觀眾視窗。

下載 Markdown 或匯出 HTML，保留你的作品。
`,
  ja: `---
marp: true
paginate: true
---

# ひとつのアイデアから始めよう。

ここで編集すると、スライドがリアルタイムに形になります。

---

## 1 枚のスライドに、ひとつのアイデア。

- Markdown で考えを書き出す
- 3 つのハイフンでスライドを区切る
- 画像を貼り付けるか、「テンプレート」から始める

<!-- 発表者専用のノートはここに書きます。 -->

---

## 準備はいいですか？舞台に上げましょう。

「プレゼン」を押して聴衆ウィンドウを開きます。

Markdown をダウンロードするか HTML として書き出して保存できます。
`,
  de: `---
marp: true
paginate: true
---

# Beginnen Sie mit einer Idee.

Hier bearbeiten. Sehen Sie, wie Ihre Folien Form annehmen.

---

## Eine Idee pro Folie.

- Schreiben Sie Ihre Gedanken in Markdown
- Trennen Sie Folien mit drei Bindestrichen
- Fügen Sie ein Bild ein oder starten Sie mit Vorlagen

<!-- Private Sprechernotizen gehören hierher. -->

---

## Bereit? Geben Sie ihr eine Bühne.

Wählen Sie Präsentieren, um das Publikumsfenster zu öffnen.

Laden Sie Markdown herunter oder exportieren Sie HTML als Kopie.
`,
  ko: `---
marp: true
paginate: true
---

# 하나의 아이디어로 시작하세요.

여기서 편집하면 슬라이드가 바로 완성됩니다.

---

## 슬라이드당 하나의 아이디어.

- Markdown으로 생각을 적어보세요
- 세 개의 하이픈으로 슬라이드를 구분하세요
- 이미지를 붙여넣거나 템플릿으로 시작하세요

<!-- 비공개 발표자 노트는 여기에 작성합니다. -->

---

## 준비되셨나요? 무대에 올려보세요.

발표를 눌러 청중 창을 엽니다.

Markdown을 다운로드하거나 HTML로 내보내 사본을 보관하세요.
`,
  fr: `---
marp: true
paginate: true
---

# Commencez avec une idée.

Éditez ici. Voyez vos diapositives prendre forme.

---

## Une idée par diapositive.

- Écrivez vos pensées en Markdown
- Séparez les diapositives par trois tirets
- Collez une image ou partez d’un modèle

<!-- Les notes privées du présentateur vont ici. -->

---

## Prêt ? Montez sur scène.

Choisissez Présenter pour ouvrir la fenêtre du public.

Téléchargez le Markdown ou exportez en HTML pour garder une copie.
`,
  es: `---
marp: true
paginate: true
---

# Empieza con una idea.

Edita aquí. Mira cómo tus diapositivas toman forma.

---

## Una idea por diapositiva.

- Escribe tus ideas en Markdown
- Separa las diapositivas con tres guiones
- Pega una imagen o empieza con Plantillas

<!-- Las notas privadas del orador van aquí. -->

---

## ¿Listo? Dale un escenario.

Elige Presentar para abrir la ventana de audiencia.

Descarga Markdown o exporta HTML para guardar una copia.
`,
  pt: `---
marp: true
paginate: true
---

# Comece com uma ideia.

Edite aqui. Veja seus slides ganharem forma.

---

## Uma ideia por slide.

- Escreva seus pensamentos em Markdown
- Separe os slides com três hífens
- Cole uma imagem ou comece com Modelos

<!-- Notas privadas do orador ficam aqui. -->

---

## Pronto? Dê um palco à ideia.

Escolha Apresentar para abrir a janela do público.

Baixe o Markdown ou exporte em HTML para guardar uma cópia.
`,
}
export const onlineStarter = (language: Language) => onlineStarters[language] ?? onlineStarters.en
