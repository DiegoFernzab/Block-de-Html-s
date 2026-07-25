// Script que se inyecta dentro del HTML antes de mandárselo al shell (ver
// viewer-shell/). Corre en el origen separado del visor y le habla a la app
// por postMessage con targetOrigin explícito (nunca '*'): reporta scroll
// (dirección + ratio 0-1) y toques para los controles flotantes/progreso/
// posición guardada, avisa cuando está listo ('viewer:contentReady') y
// escucha 'viewer:scrollTo' (restaurar posición, instantáneo) y
// 'viewer:scrollToId' (navegación del índice, con scroll suave).
function buildBridgeScript(appOrigin: string): string {
  return `
(function () {
  var APP_ORIGIN = ${JSON.stringify(appOrigin)};
  var lastY = window.scrollY;
  var ticking = false;
  function scrollRatio() {
    var max = document.documentElement.scrollHeight - window.innerHeight;
    return max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
  }
  function report() {
    var y = window.scrollY;
    var dir = y > lastY ? 'down' : y < lastY ? 'up' : null;
    lastY = y;
    ticking = false;
    window.parent.postMessage({ type: 'viewer:scroll', direction: dir, ratio: scrollRatio() }, APP_ORIGIN);
  }
  window.addEventListener('scroll', function () {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(report);
    }
  }, { passive: true });
  window.addEventListener('pointerdown', function () {
    window.parent.postMessage({ type: 'viewer:tap' }, APP_ORIGIN);
  }, { passive: true });
  window.addEventListener('message', function (e) {
    if (e.origin !== APP_ORIGIN || !e.data) return;
    if (e.data.type === 'viewer:scrollTo') {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, Math.max(0, max * e.data.ratio));
    } else if (e.data.type === 'viewer:scrollToId') {
      var el = document.getElementById(e.data.id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
  window.parent.postMessage({ type: 'viewer:contentReady' }, APP_ORIGIN);
})();
`
}

export function injectBridgeScript(html: string, appOrigin: string): string {
  const tag = `<script>${buildBridgeScript(appOrigin)}</script>`
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${tag}</body>`) : html + tag
}
