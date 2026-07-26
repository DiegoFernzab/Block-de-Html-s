import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import UploadModal from '../components/UploadModal'
import PasteModal from '../components/PasteModal'
import { CATEGORIES, CATEGORY_LABELS } from '../types'
import type { Category, Doc } from '../types'

export default function Home() {
  const { session } = useAuth()
  const [docs, setDocs] = useState<Doc[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showUpload, setShowUpload] = useState(false)
  const [showPaste, setShowPaste] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const loadDocs = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('documents')
      .select('*')
      .order('updated_at', { ascending: false })
    if (err) setError(`Error al cargar: ${err.message}`)
    else setDocs((data as Doc[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    loadDocs()
  }, [loadDocs])

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus()
  }, [searchOpen])

  useEffect(() => {
    if (!searchOpen) return
    function onPointerDown(e: PointerEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [searchOpen])

  const userId = session?.user.id ?? ''
  const q = query.trim().toLowerCase()

  function docsForCategory(cat: Category) {
    const catDocs = docs.filter((d) => d.category === cat)
    if (!q) return catDocs
    if (CATEGORY_LABELS[cat].toLowerCase().includes(q)) return catDocs
    return catDocs.filter((d) => d.title.toLowerCase().includes(q))
  }

  return (
    <div className="home-page">
      <header className="app-header">
        {!searchOpen && <h1>Notebook HTML</h1>}
        <div className={`home-search${searchOpen ? ' open' : ''}`} ref={searchRef}>
          {searchOpen && (
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre o carpeta…"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearchOpen(false)
                  setQuery('')
                }
              }}
            />
          )}
          <button
            type="button"
            className="btn-icon"
            onClick={() => {
              if (searchOpen) setQuery('')
              setSearchOpen(!searchOpen)
            }}
            aria-label="Buscar"
          >
            🔍
          </button>
        </div>
        {!searchOpen && (
          <div className="header-actions">
            <span className="user-email">{session?.user.email}</span>
            <button type="button" className="btn" onClick={() => supabase.auth.signOut()}>
              Salir
            </button>
          </div>
        )}
      </header>

      <main className="home-main">
        <div className="home-actions">
          <button type="button" className="btn btn-primary btn-upload" onClick={() => setShowUpload(true)}>
            + Subir HTML
          </button>
          <button type="button" className="btn btn-paste" onClick={() => setShowPaste(true)}>
            📋 Pegar código
          </button>
        </div>

        {loading && <p className="muted">Cargando documentos…</p>}
        {error && <p className="form-error">{error}</p>}
        {!loading && !error && docs.length === 0 && (
          <p className="muted">Todavía no tienes documentos. Sube tu primer HTML.</p>
        )}

        {q && docs.length > 0 && CATEGORIES.every((cat) => docsForCategory(cat).length === 0) && (
          <p className="muted">Sin resultados para "{query.trim()}".</p>
        )}

        {CATEGORIES.map((cat) => {
          const catDocs = docsForCategory(cat)
          if (catDocs.length === 0) return null
          return (
            <details key={cat} className="category-group" open>
              <summary>
                {CATEGORY_LABELS[cat]} <span className="count">({catDocs.length})</span>
              </summary>
              <ul className="doc-list">
                {catDocs.map((doc) => (
                  <li key={doc.id}>
                    <Link to={`/doc/${doc.id}`} className="doc-card">
                      <span className="doc-title">📄 {doc.title}</span>
                      <span className="doc-date">
                        {new Date(doc.updated_at).toLocaleDateString('es', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )
        })}
      </main>

      {showUpload && (
        <UploadModal userId={userId} onClose={() => setShowUpload(false)} onUploaded={loadDocs} />
      )}
      {showPaste && <PasteModal userId={userId} onClose={() => setShowPaste(false)} />}
    </div>
  )
}
