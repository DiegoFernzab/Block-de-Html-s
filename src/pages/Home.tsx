import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import UploadModal from '../components/UploadModal'
import { CATEGORIES, CATEGORY_LABELS } from '../types'
import type { Doc } from '../types'

export default function Home() {
  const { session } = useAuth()
  const [docs, setDocs] = useState<Doc[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showUpload, setShowUpload] = useState(false)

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

  const userId = session?.user.id ?? ''

  return (
    <div className="home-page">
      <header className="app-header">
        <h1>Notebook HTML</h1>
        <div className="header-actions">
          <span className="user-email">{session?.user.email}</span>
          <button type="button" className="btn" onClick={() => supabase.auth.signOut()}>
            Salir
          </button>
        </div>
      </header>

      <main className="home-main">
        <button type="button" className="btn btn-primary btn-upload" onClick={() => setShowUpload(true)}>
          + Subir HTML
        </button>

        {loading && <p className="muted">Cargando documentos…</p>}
        {error && <p className="form-error">{error}</p>}
        {!loading && !error && docs.length === 0 && (
          <p className="muted">Todavía no tienes documentos. Sube tu primer HTML.</p>
        )}

        {CATEGORIES.map((cat) => {
          const catDocs = docs.filter((d) => d.category === cat)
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
    </div>
  )
}
