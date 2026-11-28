import { invoke } from '@tauri-apps/api/core'
import { desktop } from './files'
import { escapeAttribute } from './render'

export type ImageLayout = 'inline' | 'left' | 'right' | 'background'
export interface MediaOptions { layout: ImageLayout; width: number; alt: string }
export const defaultMediaOptions: MediaOptions = { layout: 'inline', width: 0, alt: '' }
export const mediaTypes = 'image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm'
export function isMedia(file: File): boolean { return mediaTypes.split(',').includes(file.type) }
export function dataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(file) })
}
export async function importMedia(file: File, path: string | null): Promise<string> {
  if (!isMedia(file)) throw new Error('MAR_PORA:unsupportedMedia')
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('MAR_PORA:mediaTooLarge')
  const data = await dataUrl(file)
  if (!desktop) return data
  if (!path) throw new Error('MAR_PORA:saveBeforeMedia')
  return invoke('save_asset', { documentPath: path, data: data.slice(data.indexOf(',') + 1), kind: file.type })
}
export function mediaMarkdown(url: string, kind: string, options: MediaOptions, slides: boolean): string {
  const alt = options.alt.replace(/[\[\]\\\r\n]/g, ' ').trim()
  const width = Math.max(0, Math.min(4096, Math.round(options.width) || 0))
  if (kind.startsWith('video/')) return `<video controls preload="metadata" playsinline${width ? ` width="${width}"` : ''} src="${escapeAttribute(url)}"${alt ? ` aria-label="${escapeAttribute(alt)}"` : ''}></video>`
  const layout = slides && options.layout !== 'inline' ? options.layout === 'background' ? 'bg' : `bg ${options.layout}:50%` : ''
  return `![${[layout, width ? `width:${width}px` : '', alt].filter(Boolean).join(' ')}](${url})`
}
