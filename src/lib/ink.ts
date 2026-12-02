export type InkPoint = [number, number]
export const inkColors = ['#ef4444', '#3b82f6', '#facc15', '#ffffff', '#171717'] as const
export interface InkStroke { id: string; tool: 'pen' | 'highlighter'; color: string; width: number; points: InkPoint[] }
export interface InkPage { revision: number; strokes: InkStroke[] }
export type InkPages = Record<number, InkPage>
export type InkChange = { kind: 'stroke'; stroke: InkStroke } | { kind: 'remove'; id: string } | { kind: 'clear' }
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value)

export function isInkChange(value: unknown): value is InkChange {
  if (!value || typeof value !== 'object' || !('kind' in value)) return false
  if (value.kind === 'clear') return true
  if (value.kind === 'remove') return 'id' in value && validId(value.id)
  if (value.kind !== 'stroke' || !('stroke' in value) || !value.stroke || typeof value.stroke !== 'object') return false
  const s = value.stroke as InkStroke
  return validId(s.id) && ['pen', 'highlighter'].includes(s.tool) && (inkColors as readonly string[]).includes(s.color)
    && Number.isFinite(s.width) && s.width >= 1 && s.width <= 48
    && Array.isArray(s.points) && s.points.length > 0 && s.points.length <= 4096
    && s.points.every(p => Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(n) && n >= 0 && n <= 1))
}

export function changeInk(page: InkPage | undefined, change: InkChange): InkPage {
  const previous = page ?? { revision: 0, strokes: [] }
  let strokes = previous.strokes
  if (change.kind === 'clear') strokes = []
  else if (change.kind === 'remove') strokes = strokes.filter(s => s.id !== change.id)
  else {
    const index = strokes.findIndex(s => s.id === change.stroke.id)
    if (index < 0 && strokes.length >= 100) return previous
    strokes = index < 0 ? [...strokes, change.stroke] : strokes.map((s, i) => i === index ? change.stroke : s)
  }
  return { revision: previous.revision + 1, strokes }
}

/** Distance in slide coordinates, including segments between sampled points. */
export function hitsStroke(stroke: InkStroke, point: InkPoint, ratio: number): boolean {
  const [x, y] = [point[0] * 1000, point[1] * 1000 / ratio]
  const radius = Math.max(10, stroke.width / 2 + 5)
  return stroke.points.some((p, index) => {
    const a = stroke.points[Math.max(0, index - 1)]
    const [ax, ay, bx, by] = [a[0] * 1000, a[1] * 1000 / ratio, p[0] * 1000, p[1] * 1000 / ratio]
    const dx = bx - ax, dy = by - ay
    const length = dx * dx + dy * dy
    const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0
    return Math.hypot(x - ax - t * dx, y - ay - t * dy) <= radius
  })
}

export function mergeInk(current: InkPages = {}, incoming: InkPages = {}): InkPages {
  const merged = { ...current }
  for (const [slide, page] of Object.entries(incoming)) if (page.revision > (merged[Number(slide)]?.revision ?? -1)) merged[Number(slide)] = page
  return merged
}

export const hasInk = (pages: InkPages = {}) => Object.values(pages).some(page => page.strokes.length > 0)

/** Draws a slide's strokes into an exported Marp slide SVG of the given viewBox size. */
export function appendInk(slide: Element, strokes: InkStroke[], width: number, height: number) {
  if (!strokes.length) return
  const ns = 'http://www.w3.org/2000/svg', scale = width / 1000, doc = slide.ownerDocument
  const group = doc.createElementNS(ns, 'g')
  group.setAttribute('data-marpora-ink', '')
  for (const s of strokes) {
    const path = doc.createElementNS(ns, 'path')
    path.setAttribute('d', s.points.map((p, i) => `${i ? 'L' : 'M'}${+(p[0] * width).toFixed(2)},${+(p[1] * height).toFixed(2)}`).join(' ') + (s.points.length === 1 ? 'l0.01,0' : ''))
    path.setAttribute('fill', 'none'); path.setAttribute('stroke', s.color); path.setAttribute('stroke-width', String(+(s.width * scale).toFixed(2)))
    path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round')
    if (s.tool === 'highlighter') path.setAttribute('opacity', '0.35')
    group.append(path)
  }
  slide.append(group)
}
