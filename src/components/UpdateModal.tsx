import { useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { supabase } from '../lib/supabase'
import type { Doc } from '../types'
import { validateHtmlContent, validateHtmlSize } from '../lib/validateHtml'

interface Props {
  doc: Doc
  onClose: () => void
  onUpdated: () => void
}

function isHtmlFile(file: File) {
  return /\.html?$/i.test(file.name)
}

export default function UpdateModal({ doc, onClose, onUpdated }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<'file' | 'paste'>('file')
  const [file, setFile] = useState<File | null>(null)
  const [pasted, setPasted] = useState('')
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

  async function handleReplace() {
    if (busy) return
    let content: string
    if (mode === 'file') {
      if (!file) return
      content = await file.text()
    } else {
      const sizeErr = validateHtmlSize(new Blob([pasted]).size)
      const contentErr = sizeErr ?? validateHtmlContent(pasted)
      if (contentErr) {
        setError(contentErr)
        return
      }
      content = pasted
    }
    if (!confirm(`¿Reemplazar el contenido de "${doc.title}"? El contenido anterior se pierde.`)) return
    setBusy(true)
    setError('')
    const { error: upErr } = await supabase.storage
      .from('htmls')
      .upload(doc.storage_path, new Blob([content], { type: 'text/html' }), {
        upsert: true,
        contentType: 'text/html',
        cacheControl: '0',
      })
    if (upErr) {
      setError(`Error al actualizar: ${upErr.message}`)
      setBusy(false)
      return
    }
    // El contenido cambió de forma: la posición de lectura guardada ya no
    // tiene sentido en el documento nuevo.
    await supabase
      .from('documents')
      .update({ updated_at: new Date().toISOString(), scroll_position: null })
      .eq('id', doc.id)
    localStorage.removeItem(`scrollpos:${doc.id}`)
    onUpdated()
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Actualizar "{doc.title}"</h2>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="login-tabs">
          <button
            type="button"
            className={mode === 'file' ? 'active' : ''}
            onClick={() => setMode('file')}
          >
            Subir archivo
          </button>
          <button
            type="button"
            className={mode === 'paste' ? 'active' : ''}
            onClick={() => setMode('paste')}
          >
            Pegar código
          </button>
        </div>

        {mode === 'file' ? (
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
        ) : (
          <textarea
            className="paste-textarea"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder="Pega acá el código HTML completo"
            rows={10}
          />
        )}

        {error && <p className="form-error">{error}</p>}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleReplace}
            disabled={busy || (mode === 'file' ? !file : !pasted.trim())}
          >
            {busy ? 'Actualizando…' : 'Reemplazar'}
          </button>
        </div>
      </div>
    </div>
  )
}
