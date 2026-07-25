import { useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { CATEGORIES, CATEGORY_LABELS } from '../types'
import type { Category } from '../types'
import { validateHtmlContent, validateHtmlSize } from '../lib/validateHtml'

interface Props {
  userId: string
  onClose: () => void
  onUploaded: () => void
}

function isHtmlFile(file: File) {
  return /\.html?$/i.test(file.name)
}

export default function UploadModal({ userId, onClose, onUploaded }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category>('general')
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function acceptFile(f: File) {
    if (!isHtmlFile(f)) {
      setError('Solo se aceptan archivos .html')
      return
    }
    const sizeErr = validateHtmlSize(f.size)
    if (sizeErr) {
      setError(sizeErr)
      return
    }
    const contentErr = validateHtmlContent(await f.text())
    if (contentErr) {
      setError(contentErr)
      return
    }
    setError('')
    setFile(f)
    if (!title.trim()) setTitle(f.name.replace(/\.html?$/i, ''))
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault()
    setDragOver(false)
    const f = e.dataTransfer.files[0]
    if (f) acceptFile(f)
  }

  function handlePick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) acceptFile(f)
    e.target.value = ''
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!file || busy) return
    setBusy(true)
    setError('')
    const path = `${userId}/${crypto.randomUUID()}.html`
    const { error: upError } = await supabase.storage
      .from('htmls')
      .upload(path, file, { upsert: true, contentType: 'text/html', cacheControl: '0' })
    if (upError) {
      setError(`Error al subir: ${upError.message}`)
      setBusy(false)
      return
    }
    const { error: insError } = await supabase
      .from('documents')
      .insert({ title: title.trim() || file.name, category, storage_path: path })
    if (insError) {
      // sin fila de metadatos el archivo sería invisible: limpiarlo
      await supabase.storage.from('htmls').remove([path])
      setError(`Error al guardar: ${insError.message}`)
      setBusy(false)
      return
    }
    onUploaded()
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Subir HTML</h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div
            className={`dropzone ${dragOver ? 'drag-over' : ''} ${file ? 'has-file' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click()
            }}
          >
            {file ? (
              <span className="dropzone-file">📄 {file.name}</span>
            ) : (
              <span>Arrastra un .html aquí o toca para elegir</span>
            )}
            <input
              ref={inputRef}
              type="file"
              accept=".html,.htm,text/html"
              hidden
              onChange={handlePick}
            />
          </div>
          <label>
            Título
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Nombre legible del documento"
              required
            />
          </label>
          <label>
            Categoría
            <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={!file || busy}>
              {busy ? 'Subiendo…' : 'Subir'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
