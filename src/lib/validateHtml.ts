export const MAX_HTML_BYTES = 25 * 1024 * 1024

export function validateHtmlSize(bytes: number): string | null {
  if (bytes === 0) return 'El contenido está vacío.'
  if (bytes > MAX_HTML_BYTES) {
    return `El contenido supera el límite de ${MAX_HTML_BYTES / (1024 * 1024)}MB.`
  }
  return null
}

export function validateHtmlContent(text: string): string | null {
  if (!text.trim()) return 'El contenido está vacío.'
  if (!/<[a-z][\s\S]*>/i.test(text)) {
    return 'El contenido no parece HTML (no se encontró ninguna etiqueta).'
  }
  return null
}
