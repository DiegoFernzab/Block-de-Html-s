export function extractHtmlTitle(html: string): string | null {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const title = doc.title.trim()
  return title || null
}
