import uicExample from '../../examples/uic/example.md?raw'
import type { Language } from './i18n'

export const welcomeEnglish = `# Room to think.

Welcome to **Marpora**. A quiet place for Markdown, with your next presentation just a page away.

Write here. Headings, emphasis, code, tables, and images appear as you move between paragraphs. Click a rendered block to edit its original Markdown.

## Your words, your files

- **Live preview** keeps the page readable while you write.
- **Source mode** reveals every character with ⌘ / Ctrl + /.
- **Local files** stay on your computer, in plain Markdown.

> A little less friction. A little more room for the idea.

## Writing becomes a presentation

Open a **Marp Markdown file** to preview slides, speaker notes, and step-by-step reveals. Export a standalone HTML deck or a PDF when you’re ready.

\`\`\`typescript
const idea = 'A little less friction.'
const marpora = { markdown: true, slides: true }
\`\`\`

## A few useful shortcuts

| Action | Shortcut |
| --- | --- |
| Open a file | ⌘ / Ctrl + O |
| Save | ⌘ / Ctrl + S |
| Source mode | ⌘ / Ctrl + / |
| Find | ⌘ / Ctrl + F |

---

Start here. Write down the thought you want to keep.
`

export const welcome = `# 留一点空间，给思考。

欢迎来到 **Marpora**。一个安静的 Markdown 工作台，也是一张随时可以开始的幻灯片。

在左侧写下文字，右侧即刻呈现。文件保存在你自己的电脑上。

## 从一段文字开始

你可以用它整理想法、写技术笔记，或准备下一次分享。

- **专注写作**：Markdown 源码始终在你手中
- **即时预览**：标题、表格、代码与图片
- **切换演示**：同一个工作台，预览 Marp 幻灯片

> 好的工具，为想法让路。

## 写作，也可以是演示

打开 **Marp Markdown 文件**，预览幻灯片、演讲者备注和逐步显示效果。完成后可导出独立 HTML 或 PDF。

\`\`\`typescript
const idea = 'A little less friction.'
const marpora = { markdown: true, slides: true }
\`\`\`

## 一张小清单

| 操作 | 快捷键 |
| --- | --- |
| 打开文件 | ⌘ / Ctrl + O |
| 保存文件 | ⌘ / Ctrl + S |
| 另存为 | ⌘ / Ctrl + Shift + S |
| 查找 | ⌘ / Ctrl + F |

---

从这里开始，写下你的第一个想法。
`

export const uic = uicExample

export const starterDeck = `---
marp: true
theme: default
paginate: true
---

# 一个想法，一张幻灯片

用 Markdown 写下你的下一次分享。

---

## 从这里开始

- 写下核心观点
- 添加例子与代码
- 用三个短横线分页

---

## 谢谢

保持简单，让内容说话。
`

const welcomes: Record<Language, string> = {
  en: welcomeEnglish,
  zh: welcome,
  'zh-TW': `# 留一點空間，給思考。

歡迎來到 **Marpora**。一個安靜的 Markdown 工作台，也是一張隨時可以開始的簡報。

在左側寫下文字，右側即刻呈現。檔案儲存在你自己的電腦上。

## 從一段文字開始

你可以用它整理想法、寫技術筆記，或準備下一次分享。

- **專注寫作**：Markdown 原始碼始終在你手中
- **即時預覽**：標題、表格、程式碼與圖片
- **切換簡報**：同一個工作台，預覽 Marp 投影片

> 好的工具，為想法讓路。

## 寫作，也可以是簡報

開啟 **Marp Markdown 檔案**，預覽投影片、演講者備忘錄與逐步顯示效果。完成後可匯出獨立 HTML 或 PDF。

\`\`\`typescript
const idea = 'A little less friction.'
const marpora = { markdown: true, slides: true }
\`\`\`

## 一張小清單

| 操作 | 快速鍵 |
| --- | --- |
| 開啟檔案 | ⌘ / Ctrl + O |
| 儲存檔案 | ⌘ / Ctrl + S |
| 另存新檔 | ⌘ / Ctrl + Shift + S |
| 尋找 | ⌘ / Ctrl + F |

---

從這裡開始，寫下你的第一個想法。
`,
  ja: `# 思考のための余白を。

**Marpora** へようこそ。静かな Markdown ワークベンチであり、すぐに始められるスライドの舞台でもあります。

ここで書き始めると、見出し、強調、コード、表、画像が段落を移動するたびに現れます。レンダリングされたブロックをクリックすると元の Markdown を編集できます。

## あなたの言葉、あなたのファイル

- **ライブプレビュー**で、書きながら読みやすさを保てます。
- **ソースモード**（⌘ / Ctrl + /）ですべての文字を表示します。
- **ローカルファイル**として、純粋な Markdown のままコンピュータに保存されます。

> 摩擦を少し減らし、アイデアにもう少し余白を。

## 文章がそのままプレゼンになる

**Marp Markdown ファイル**を開くと、スライド、発表者ノート、段階表示をプレビューできます。準備ができたら単体 HTML や PDF に書き出せます。

\`\`\`typescript
const idea = 'A little less friction.'
const marpora = { markdown: true, slides: true }
\`\`\`

## 便利なショートカット

| 操作 | ショートカット |
| --- | --- |
| ファイルを開く | ⌘ / Ctrl + O |
| 保存 | ⌘ / Ctrl + S |
| ソースモード | ⌘ / Ctrl + / |
| 検索 | ⌘ / Ctrl + F |

---

ここから始めて、残しておきたいアイデアを書き留めましょう。
`,
  de: `# Raum zum Denken.

Willkommen bei **Marpora**. Ein ruhiger Ort für Markdown, mit Ihrer nächsten Präsentation nur eine Seite entfernt.

Schreiben Sie hier. Überschriften, Hervorhebungen, Code, Tabellen und Bilder erscheinen, während Sie sich zwischen Absätzen bewegen. Klicken Sie auf einen gerenderten Block, um das ursprüngliche Markdown zu bearbeiten.

## Ihre Worte, Ihre Dateien

- **Live-Vorschau** hält die Seite beim Schreiben gut lesbar.
- **Quelltextmodus** zeigt jedes Zeichen mit ⌘ / Strg + /.
- **Lokale Dateien** bleiben auf Ihrem Computer, in reinem Markdown.

> Etwas weniger Reibung. Etwas mehr Raum für die Idee.

## Aus Schreiben wird eine Präsentation

Öffnen Sie eine **Marp-Markdown-Datei**, um Folien, Sprechernotizen und schrittweises Aufdecken zu prüfen. Exportieren Sie ein eigenständiges HTML-Deck oder ein PDF, wenn Sie bereit sind.

\`\`\`typescript
const idea = 'A little less friction.'
const marpora = { markdown: true, slides: true }
\`\`\`

## Einige nützliche Tastenkürzel

| Aktion | Kürzel |
| --- | --- |
| Datei öffnen | ⌘ / Strg + O |
| Speichern | ⌘ / Strg + S |
| Quelltextmodus | ⌘ / Strg + / |
| Suchen | ⌘ / Strg + F |

---

Beginnen Sie hier. Schreiben Sie den Gedanken auf, den Sie festhalten möchten.
`,
  ko: `# 생각을 위한 여백.

**Marpora**에 오신 것을 환영합니다. Markdown을 위한 조용한 작업 공간이자, 다음 프레젠테이션을 바로 시작할 수 있는 무대입니다.

여기에 작성해 보세요. 문단을 이동할 때마다 제목, 강조, 코드, 표, 이미지가 나타납니다. 렌더링된 블록을 클릭하면 원본 Markdown을 편집할 수 있습니다.

## 당신의 글, 당신의 파일

- **실시간 미리보기**로 작성 중에도 읽기 편한 화면을 유지합니다.
- **소스 모드**(⌘ / Ctrl + /)로 모든 문자를 확인할 수 있습니다.
- **로컬 파일**은 순수 Markdown 형식으로 내 컴퓨터에 보관됩니다.

> 마찰은 줄이고, 아이디어의 여백은 넓힙니다.

## 글쓰기가 곧 프레젠테이션이 됩니다

**Marp Markdown 파일**을 열어 슬라이드, 발표자 노트, 단계별 표시를 미리 확인하세요. 준비가 되면 독립형 HTML 또는 PDF로 내보낼 수 있습니다.

\`\`\`typescript
const idea = 'A little less friction.'
const marpora = { markdown: true, slides: true }
\`\`\`

## 유용한 단축키

| 동작 | 단축키 |
| --- | --- |
| 파일 열기 | ⌘ / Ctrl + O |
| 저장 | ⌘ / Ctrl + S |
| 소스 모드 | ⌘ / Ctrl + / |
| 찾기 | ⌘ / Ctrl + F |

---

여기서 시작해 간직하고 싶은 생각을 적어보세요.
`,
  fr: `# Un espace pour penser.

Bienvenue dans **Marpora**. Un lieu calme pour écrire en Markdown, avec votre prochaine présentation à portée de page.

Écrivez ici. Titres, mises en forme, code, tableaux et images apparaissent au fil de vos paragraphes. Cliquez sur un bloc rendu pour modifier son Markdown d’origine.

## Vos mots, vos fichiers

- **L’aperçu en direct** garde la page lisible pendant l’écriture.
- **Le mode source** révèle chaque caractère avec ⌘ / Ctrl + /.
- **Les fichiers locaux** restent sur votre ordinateur, en simple Markdown.

> Un peu moins de friction. Un peu plus d’espace pour l’idée.

## L’écriture devient présentation

Ouvrez un **fichier Marp Markdown** pour prévisualiser diapositives, notes du présentateur et révélations progressives. Exportez un diaporama HTML autonome ou un PDF quand vous êtes prêt.

\`\`\`typescript
const idea = 'A little less friction.'
const marpora = { markdown: true, slides: true }
\`\`\`

## Quelques raccourcis utiles

| Action | Raccourci |
| --- | --- |
| Ouvrir un fichier | ⌘ / Ctrl + O |
| Enregistrer | ⌘ / Ctrl + S |
| Mode source | ⌘ / Ctrl + / |
| Rechercher | ⌘ / Ctrl + F |

---

Commencez ici. Notez l’idée que vous souhaitez garder.
`,
  es: `# Espacio para pensar.

Bienvenido a **Marpora**. Un lugar tranquilo para Markdown, con tu próxima presentación a solo una página de distancia.

Escribe aquí. Los encabezados, énfasis, código, tablas e imágenes aparecen mientras te mueves entre párrafos. Haz clic en un bloque renderizado para editar su Markdown original.

## Tus palabras, tus archivos

- **La vista en vivo** mantiene la página legible mientras escribes.
- **El modo fuente** muestra cada carácter con ⌘ / Ctrl + /.
- **Los archivos locales** permanecen en tu equipo, en Markdown plano.

> Un poco menos de fricción. Un poco más de espacio para la idea.

## Escribir se convierte en presentación

Abre un **archivo Marp Markdown** para previsualizar diapositivas, notas del orador y revelaciones paso a paso. Exporta una presentación HTML independiente o un PDF cuando estés listo.

\`\`\`typescript
const idea = 'A little less friction.'
const marpora = { markdown: true, slides: true }
\`\`\`

## Algunos atajos útiles

| Acción | Atajo |
| --- | --- |
| Abrir archivo | ⌘ / Ctrl + O |
| Guardar | ⌘ / Ctrl + S |
| Modo fuente | ⌘ / Ctrl + / |
| Buscar | ⌘ / Ctrl + F |

---

Empieza aquí. Anota la idea que quieres conservar.
`,
  pt: `# Espaço para pensar.

Bem-vindo ao **Marpora**. Um lugar tranquilo para Markdown, com sua próxima apresentação a apenas uma página de distância.

Escreva aqui. Títulos, destaques, código, tabelas e imagens aparecem conforme você navega pelos parágrafos. Clique em um bloco renderizado para editar o Markdown original.

## Suas palavras, seus arquivos

- **Prévia ao vivo** mantém a página legível enquanto você escreve.
- **Modo fonte** revela cada caractere com ⌘ / Ctrl + /.
- **Arquivos locais** ficam no seu computador, em Markdown puro.

> Um pouco menos de atrito. Um pouco mais de espaço para a ideia.

## Escrever vira apresentação

Abra um **arquivo Marp Markdown** para visualizar slides, notas do orador e revelações passo a passo. Exporte um deck HTML independente ou um PDF quando estiver pronto.

\`\`\`typescript
const idea = 'A little less friction.'
const marpora = { markdown: true, slides: true }
\`\`\`

## Alguns atalhos úteis

| Ação | Atalho |
| --- | --- |
| Abrir arquivo | ⌘ / Ctrl + O |
| Salvar | ⌘ / Ctrl + S |
| Modo fonte | ⌘ / Ctrl + / |
| Localizar | ⌘ / Ctrl + F |

---

Comece aqui. Anote a ideia que você quer guardar.
`,
}

export function welcomeFor(language: Language): string {
  return welcomes[language] ?? welcomeEnglish
}
