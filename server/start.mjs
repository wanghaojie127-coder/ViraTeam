import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { join, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApi } from './api.mjs'
if (existsSync('.env')) process.loadEnvFile('.env')
const dir = fileURLToPath(new URL('../dist/client/', import.meta.url))
const index = join(dir, 'index.html')
if (!existsSync(index)) throw Error('请先执行 npm run build')
const api = createApi()
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.csv': 'text/csv',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
const server = createServer((req, res) => {
  res.setHeader('Referrer-Policy', 'same-origin')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'"
  )
  api.handle(req, res, () => {
    let path
    try {
      path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    } catch {
      res.writeHead(400).end()
      return
    }
    if (!['GET', 'HEAD'].includes(req.method) || path.includes('\0')) {
      res.writeHead(404).end()
      return
    }
    let file = resolve(dir, '.' + path)
    if (!file.startsWith(dir) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
      if (!req.headers.accept?.includes('text/html') && path !== '/') {
        res.writeHead(404).end()
        return
      }
      file = index
    }
    res.setHeader(
      'Content-Type',
      (types[extname(file)] || 'application/octet-stream') + '; charset=utf-8'
    )
    res.setHeader(
      'Cache-Control',
      file.startsWith(join(dir, 'assets') + sep) ? 'public, max-age=31536000, immutable' : 'no-cache'
    )
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res)
  })
})
const host = process.env.VIRA_HOST || '127.0.0.1',
  port = Number(process.env.PORT || 4188)
server.listen(port, host, () => console.log('ViraTeam · http://' + host + ':' + server.address().port))
server.on('close', api.close)
