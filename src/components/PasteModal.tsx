import { useState } from 'react'
import type { ChangeEvent, ClipboardEvent, FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { CATEGORIES, CATEGORY_LABELS } from '../types'
import type { Category } from '../types'
import { validateHtmlContent, validateHtmlSize } from '../lib/validateHtml'
import { extractHtmlTitle } from '../lib/extractHtmlTitle'

interface Props {
  userId: string
  onClose: () => void
}

export default function PasteModal({ userId, onClose }: Props) {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category>('general')
  const [pasted, setPasted] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // El auto-relleno es una sugerencia: si el usuario ya escribió un título
  // propio, no se lo pisamos al traer o pegar contenido nuevo.
  function maybeFillTitle(html: string) {
    if (title.trim()) return
    const found = extractHtmlTitle(html)
    if (found) setTitle(found)
  }

  async function handleClipboard() {
    setNotice('')
    setError('')
    if (!navigator.clipboard?.readText) {
      setNotice('No se pudo leer el portapapeles, pegá el código manualmente abajo.')
      return
    }
    try {
      const text = await navigator.clipboard.readText()
      if (!text.trim()) {
        setNotice('El portapapeles está vacío, pegá el código manualmente abajo.')
        return
      }
      setPasted(text)
      maybeFillTitle(text)
    } catch {
      setNotice('No se pudo leer el portapapeles, pegá el código manualmente abajo.')
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const text = e.clipboardData.getData('text')
    if (text) maybeFillTitle(text)
  }

  function handleCategoryChange(e: ChangeEvent<HTMLSelectElement>) {
    setCategory(e.target.value as Category)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const sizeErr = validateHtmlSize(new Blob([pasted]).size)
    const contentErr = sizeErr ?? validateHtmlContent(pasted)
    if (contentErr) {
      setError(contentErr)
      return
    }
    setBusy(true)
    setError('')
    const path = `${userId}/${crypto.randomUUID()}.html`
    const { error: upError } = await supabase.storage
      .from('htmls')
      .upload(path, new Blob([pasted], { type: 'text/html' }), {
        upsert: true,
        contentType: 'text/html',
        cacheControl: '0',
      })
    if (upError) {
      setError(`Error al subir: ${upError.message}`)
      setBusy(false)
      return
    }
    const { data, error: insError } = await supabase
      .from('documents')
      .insert({ title: title.trim(), category, storage_path: path, scroll_position: 0 })
      .select()
      .single()
    if (insError || !data) {
      // sin fila de metadatos el archivo sería invisible: limpiarlo
      await supabase.storage.from('htmls').remove([path])
      setError(`Error al guardar: ${insError?.message ?? 'error desconocido'}`)
      setBusy(false)
      return
    }
    navigate(`/doc/${data.id}`)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-paste" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Pegar código HTML</h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <button type="button" className="btn btn-clipboard" onClick={handleClipboard}>
              📋 Traer del portapapeles
            </button>

            {notice && <p className="form-notice">{notice}</p>}

            <textarea
              className="paste-textarea"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              onPaste={handlePaste}
              placeholder="Pega acá el código HTML completo"
              rows={10}
            />

            <label>
              Título
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="¿De qué es este documento?"
                required
              />
            </label>

            <label>
              Categoría
              <select value={category} onChange={handleCategoryChange} required>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </label>

            {error && <p className="form-error">{error}</p>}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy || !title.trim() || !pasted.trim()}
            >
              {busy ? 'Creando…' : 'Crear'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
