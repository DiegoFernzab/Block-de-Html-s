// Server HTTP mínimo (sin dependencias) para levantar shell.html en otro
// puerto durante desarrollo. Otro puerto = otro origen: así la separación
// cross-origin se prueba de verdad en local, no solo en producción.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = process.env.PORT || 5174

http
  .createServer((_req, res) => {
    const html = fs.readFileSync(path.join(__dirname, 'shell.html'))
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(html)
  })
  .listen(PORT, () => {
    console.log(`viewer shell (dev) en http://localhost:${PORT}`)
  })
