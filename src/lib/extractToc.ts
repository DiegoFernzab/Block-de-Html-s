export interface TocItem {
  id: string
  text: string
  level: number
}

function uniqueSlug(text: string, used: Set<string>): string {
  const base =
    text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 60) || 'section'
  let slug = base
  let n = 2
  while (used.has(slug)) slug = `${base}-${n++}`
  return slug
}

// Parsea el HTML, le asigna id real a cada heading que no tenga uno (para
// poder scrollear a él desde el panel de índice vía postMessage) y devuelve
// tanto el HTML resultante como la lista de secciones encontradas.
export function extractToc(rawHtml: string): { html: string; items: TocItem[] } {
  const doctypeMatch = rawHtml.match(/^\s*<!doctype[^>]*>/i)
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html')
  const usedIds = new Set([...doc.querySelectorAll('[id]')].map((el) => el.id))
  const items: TocItem[] = []

  for (const h of doc.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const text = h.textContent?.trim() ?? ''
    if (!text) continue
    if (!h.id) {
      h.id = uniqueSlug(text, usedIds)
      usedIds.add(h.id)
    }
    items.push({ id: h.id, text, level: Number(h.tagName[1]) })
  }

  const serialized = (doctypeMatch ? doctypeMatch[0] + '\n' : '') + doc.documentElement.outerHTML
  return { html: serialized, items }
}
