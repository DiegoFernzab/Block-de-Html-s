import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { Doc } from '../types'
import { injectBridgeScript } from '../lib/bridgeScript'
import { extractToc } from '../lib/extractToc'
import type { TocItem } from '../lib/extractToc'
import UpdateModal from '../components/UpdateModal'

type Layer = 'menu' | 'index'

const VIEWER_ORIGIN = import.meta.env.VITE_VIEWER_ORIGIN as string
const SHELL_SRC = `${VIEWER_ORIGIN}/shell.html?parent=${encodeURIComponent(window.location.origin)}`

export default function Viewer() {
  const { id } = useParams()
  const navigate = useNavigate()
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const layerStack = useRef<Layer[]>([])
  const pendingActionRef = useRef<(() => void) | null>(null)
  const restoreRatioRef = useRef<number | null>(null)
  const restoredRef = useRef(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Handshake con el shell: el iframe apunta siempre a la misma URL estática,
  // así que no hay un cambio de `src` que "avise" que hay contenido nuevo.
  // Se manda el HTML recién cuando el shell dice que está listo, y recién se
  // restaura la posición cuando el propio documento (bridge script) confirma
  // que ya cargó.
  const shellReadyRef = useRef(false)
  const preparedHtmlRef = useRef<string | null>(null)
  const contentSentRef = useRef(false)

  const [doc, setDoc] = useState<Doc | null>(null)
  const [html, setHtml] = useState('')
  const [loadNonce, setLoadNonce] = useState(0)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState<'' | 'copy' | 'download' | 'delete'>('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [progress, setProgress] = useState(0)
  const [restoreBanner, setRestoreBanner] = useState(false)
  const [showUpdateModal, setShowUpdateModal] = useState(false)
  const [indexOpen, setIndexOpen] = useState(false)
  const [tocItems, setTocItems] = useState<TocItem[]>([])

  const loadDoc = useCallback(async () => {
    // Nueva carga: el iframe (identificado por id+nonce) se remonta desde
    // cero, así que el handshake con el shell también arranca de cero.
    setLoadNonce((n) => n + 1)
    shellReadyRef.current = false
    preparedHtmlRef.current = null
    contentSentRef.current = false
    restoredRef.current = false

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
    // Preferimos el valor en localStorage (siempre igual o más reciente que
    // Supabase, ya que se escribe local antes de sincronizar) y caemos a la
    // columna de Supabase si no hay caché local todavía.
    const cachedRaw = localStorage.getItem(`scrollpos:${d.id}`)
    const cached = cachedRaw !== null ? Number(cachedRaw) : null
    const ratio = cached !== null && Number.isFinite(cached) ? cached : d.scroll_position
    restoreRatioRef.current = ratio && ratio > 0.02 ? ratio : null
    const { data: urlData, error: urlErr } = await supabase.storage
      .from('htmls')
      .createSignedUrl(d.storage_path, 3600)
    if (urlErr || !urlData) {
      setError('No se pudo generar la URL del archivo.')
      return
    }
    // Supabase sirve los HTML como text/plain en su dominio (anti-phishing),
    // así que no se puede usar la signed URL directo como src de nada: se
    // baja el texto acá y se lo mandamos al shell por postMessage.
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

  // Prepara el HTML (TOC + bridge script) apenas llega; se manda al shell
  // cuando este avise que está listo (puede llegar antes o después).
  useEffect(() => {
    if (!html) return
    const { html: withIds, items } = extractToc(html)
    setTocItems(items)
    preparedHtmlRef.current = injectBridgeScript(withIds, window.location.origin)
    trySendContent()
  }, [html])

  function trySendContent() {
    if (contentSentRef.current) return
    if (!shellReadyRef.current || !preparedHtmlRef.current) return
    contentSentRef.current = true
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'shell:load', html: preparedHtmlRef.current },
      VIEWER_ORIGIN,
    )
  }

  // ---------- Pila de capas flotantes (menú / índice) ----------
  // Cada capa que se abre empuja una entrada de history; el gesto de "atrás"
  // (o Escape) la consume vía popstate en vez de salir del documento.

  const openLayer = useCallback((layer: Layer) => {
    layerStack.current.push(layer)
    history.pushState({ viewerLayer: layer }, '')
    if (layer === 'menu') setMenuOpen(true)
    else setIndexOpen(true)
  }, [])

  const closeLayer = useCallback((layer: Layer) => {
    const top = layerStack.current[layerStack.current.length - 1]
    if (top === layer) {
      history.back()
    } else {
      // No es la capa superior: no hay entrada de history que consumir de
      // forma segura aquí, así que se cierra directo.
      layerStack.current = layerStack.current.filter((l) => l !== layer)
      if (layer === 'menu') setMenuOpen(false)
      else setIndexOpen(false)
    }
  }, [])

  useEffect(() => {
    function onPopState() {
      const layer = layerStack.current.pop()
      if (layer === 'menu') setMenuOpen(false)
      else if (layer === 'index') setIndexOpen(false)
      const pending = pendingActionRef.current
      pendingActionRef.current = null
      pending?.()
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      const top = layerStack.current[layerStack.current.length - 1]
      if (!top) return
      closeLayer(top)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeLayer])

  function toggleMenu() {
    if (menuOpen) closeLayer('menu')
    else openLayer('menu')
  }

  function toggleIndex() {
    if (indexOpen) closeLayer('index')
    else openLayer('index')
  }

  function goToSection(sectionId: string) {
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'viewer:scrollToId', id: sectionId },
      VIEWER_ORIGIN,
    )
    closeLayer('index')
  }

  function runMenuAction(action: () => void) {
    pendingActionRef.current = action
    closeLayer('menu')
  }

  // ---------- Handshake del shell, progreso y posición de lectura ----------

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin !== VIEWER_ORIGIN || e.source !== iframeRef.current?.contentWindow) return
      if (e.data?.type === 'shell:ready') {
        shellReadyRef.current = true
        trySendContent()
      } else if (e.data?.type === 'viewer:contentReady') {
        if (restoredRef.current) return
        restoredRef.current = true
        const ratio = restoreRatioRef.current
        if (ratio != null) {
          iframeRef.current?.contentWindow?.postMessage({ type: 'viewer:scrollTo', ratio }, VIEWER_ORIGIN)
          setRestoreBanner(true)
          setTimeout(() => setRestoreBanner(false), 4000)
        }
      } else if (e.data?.type === 'viewer:scroll') {
        setControlsVisible(e.data.direction !== 'down')
        if (typeof e.data.ratio === 'number') {
          setProgress(e.data.ratio)
          if (doc) {
            const docId = doc.id
            const ratio = e.data.ratio
            if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
            saveTimerRef.current = setTimeout(() => {
              localStorage.setItem(`scrollpos:${docId}`, String(ratio))
              supabase.from('documents').update({ scroll_position: ratio }).eq('id', docId)
            }, 500)
          }
        }
      } else if (e.data?.type === 'viewer:tap') {
        setControlsVisible(true)
      }
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
  }, [doc])

  function goToStart() {
    iframeRef.current?.contentWindow?.postMessage({ type: 'viewer:scrollTo', ratio: 0 }, VIEWER_ORIGIN)
    setRestoreBanner(false)
  }

  const showControls = controlsVisible || menuOpen

  // ---------- Acciones del documento ----------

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
    <div className="viewer-shell" onPointerDown={() => setControlsVisible(true)}>
      {doc && (
        <div className={`viewer-chip${showControls ? '' : ' is-hidden'}`} title={doc.title}>
          {doc.title}
        </div>
      )}

      {error && <p className="viewer-error-banner">{error}</p>}

      {html && <div className="viewer-progress-bar" style={{ width: `${progress * 100}%` }} />}

      {restoreBanner && (
        <div className="viewer-restore-banner">
          Continuando donde ibas
          <button type="button" onClick={goToStart}>
            Ir al inicio
          </button>
        </div>
      )}

      {html ? (
        <iframe
          key={`${id}:${loadNonce}`}
          ref={iframeRef}
          src={SHELL_SRC}
          title={doc?.title ?? 'Documento'}
          className="viewer-frame"
          sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
        />
      ) : (
        !error && <div className="page-loading">Cargando documento…</div>
      )}

      <Link
        to="/"
        className={`viewer-fab viewer-fab-back${showControls ? '' : ' is-hidden'}`}
        aria-label="Volver"
      >
        ←
      </Link>

      <button
        type="button"
        className={`viewer-fab viewer-fab-menu${showControls ? '' : ' is-hidden'}`}
        onClick={toggleMenu}
        aria-label="Más opciones"
        aria-expanded={menuOpen}
      >
        ⋯
      </button>

      {tocItems.length > 0 && (
        <button
          type="button"
          className={`viewer-fab viewer-fab-index${showControls ? '' : ' is-hidden'}`}
          onClick={toggleIndex}
          aria-label="Índice"
          aria-expanded={indexOpen}
        >
          ☰
        </button>
      )}

      {indexOpen && (
        <>
          <div className="viewer-menu-backdrop" onClick={() => closeLayer('index')} />
          <nav className="viewer-index-panel">
            <div className="viewer-index-title">Índice</div>
            {tocItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="viewer-index-item"
                style={{ paddingLeft: `${0.9 + (item.level - 1) * 0.75}rem` }}
                onClick={() => goToSection(item.id)}
              >
                {item.text}
              </button>
            ))}
          </nav>
        </>
      )}

      {menuOpen && (
        <>
          <div className="viewer-menu-backdrop" onClick={() => closeLayer('menu')} />
          <div className="viewer-menu-panel">
            <button
              type="button"
              onClick={() => runMenuAction(copyCode)}
              disabled={!html || busy !== ''}
            >
              {copied ? '¡Copiado!' : busy === 'copy' ? 'Copiando…' : 'Copiar código'}
            </button>
            <button
              type="button"
              onClick={() => runMenuAction(download)}
              disabled={!doc || busy !== ''}
            >
              {busy === 'download' ? 'Descargando…' : 'Descargar'}
            </button>
            <button
              type="button"
              onClick={() => runMenuAction(() => setShowUpdateModal(true))}
              disabled={!doc || busy !== ''}
            >
              Actualizar
            </button>
            <div className="viewer-menu-divider" />
            <button
              type="button"
              className="viewer-menu-danger"
              onClick={() => runMenuAction(handleDelete)}
              disabled={!doc || busy !== ''}
            >
              {busy === 'delete' ? 'Borrando…' : 'Borrar'}
            </button>
          </div>
        </>
      )}

      {showUpdateModal && doc && (
        <UpdateModal
          doc={doc}
          onClose={() => setShowUpdateModal(false)}
          onUpdated={loadDoc}
        />
      )}
    </div>
  )
}
