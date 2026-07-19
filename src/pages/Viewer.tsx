import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { CATEGORY_LABELS } from '../types'
import type { Doc } from '../types'

export default function Viewer() {
  const { id } = useParams()
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [doc, setDoc] = useState<Doc | null>(null)
  const [html, setHtml] = useState('')
  const [blobUrl, setBlobUrl] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState<'' | 'copy' | 'download' | 'update' | 'delete'>('')

  const loadDoc = useCallback(async () => {
    const { data, error: rowErr } = await supabase
      .from('documents')
      .select('*')
      .eq('id', id)
      .single()
    if (rowErr || !data) {
      setError('Documento no encontrado.')
      return
    }
    const d = data as Doc
    setDoc(d)
    const { data: urlData, error: urlErr } = await supabase.storage
      .from('htmls')
      .createSignedUrl(d.storage_path, 3600)
    if (urlErr || !urlData) {
      setError('No se pudo generar la URL del archivo.')
      return
    }
    // Supabase sirve los HTML como text/plain en su dominio (anti-phishing),
    // así que el iframe no puede apuntar a la signed URL: se baja el texto
    // y se renderiza localmente vía Blob URL.
    const res = await fetch(urlData.signedUrl)
    if (!res.ok) {
      setError(`No se pudo descargar el contenido (HTTP ${res.status}).`)
      return
    }
    setHtml(await res.text())
  }, [id])

  useEffect(() => {
    loadDoc()
  }, [loadDoc])

  useEffect(() => {
    if (!html) return
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
    setBlobUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [html])

  async function copyCode() {
    if (!html || busy) return
    setBusy('copy')
    setError('')
    try {
      await navigator.clipboard.writeText(html)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (e) {
      setError(`No se pudo copiar: ${e instanceof Error ? e.message : String(e)}`)
    }
    setBusy('')
  }

  async function download() {
    if (!doc || busy) return
    setBusy('download')
    setError('')
    const { data, error: err } = await supabase.storage.from('htmls').download(doc.storage_path)
    if (err || !data) {
      setError(`No se pudo descargar: ${err?.message ?? 'error desconocido'}`)
    } else {
      const url = URL.createObjectURL(data)
      const a = document.createElement('a')
      a.href = url
      a.download = `${doc.title}.html`
      a.click()
      URL.revokeObjectURL(url)
    }
    setBusy('')
  }

  async function handleReupload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !doc || busy) return
    if (!/\.html?$/i.test(file.name)) {
      setError('Solo se aceptan archivos .html')
      return
    }
    setBusy('update')
    setError('')
    const { error: upErr } = await supabase.storage
      .from('htmls')
      .upload(doc.storage_path, file, { upsert: true, contentType: 'text/html', cacheControl: '0' })
    if (upErr) {
      setError(`Error al actualizar: ${upErr.message}`)
      setBusy('')
      return
    }
    await supabase
      .from('documents')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', doc.id)
    await loadDoc()
    setBusy('')
  }

  async function handleDelete() {
    if (!doc || busy) return
    if (!confirm(`¿Borrar "${doc.title}"? Esta acción no se puede deshacer.`)) return
    setBusy('delete')
    setError('')
    // Fila primero: si luego falla el storage queda un huérfano invisible,
    // nunca una tarjeta rota apuntando a un archivo inexistente.
    const { error: rowErr } = await supabase.from('documents').delete().eq('id', doc.id)
    if (rowErr) {
      setError(`Error al borrar: ${rowErr.message}`)
      setBusy('')
      return
    }
    await supabase.storage.from('htmls').remove([doc.storage_path])
    navigate('/')
  }

  return (
    <div className="viewer-page">
      <header className="viewer-header">
        <div className="viewer-title-row">
          <Link to="/" className="back-link">
            ← Volver
          </Link>
          <h1 title={doc?.title}>{doc?.title ?? '…'}</h1>
          {doc && <span className="badge">{CATEGORY_LABELS[doc.category]}</span>}
        </div>
        <div className="viewer-actions">
          <button type="button" className="btn" onClick={copyCode} disabled={!html || busy !== ''}>
            {copied ? '¡Copiado!' : busy === 'copy' ? 'Copiando…' : 'Copiar código'}
          </button>
          <button type="button" className="btn" onClick={download} disabled={!doc || busy !== ''}>
            {busy === 'download' ? 'Descargando…' : 'Descargar'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={!doc || busy !== ''}
          >
            {busy === 'update' ? 'Actualizando…' : 'Actualizar'}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleDelete}
            disabled={!doc || busy !== ''}
          >
            {busy === 'delete' ? 'Borrando…' : 'Borrar'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".html,.htm,text/html"
            hidden
            onChange={handleReupload}
          />
        </div>
        {error && <p className="form-error">{error}</p>}
      </header>
      {blobUrl ? (
        <iframe
          src={blobUrl}
          title={doc?.title ?? 'Documento'}
          className="viewer-frame"
          sandbox="allow-scripts allow-same-origin allow-popups"
        />
      ) : (
        !error && <div className="page-loading">Cargando documento…</div>
      )}
    </div>
  )
}
