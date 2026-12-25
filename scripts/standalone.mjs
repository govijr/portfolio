// Make an offline copy from the production build without changing the deployable files.
import { readFileSync, writeFileSync } from 'node:fs'

const read = path => readFileSync('node_modules/.offline' + path, 'utf8')
const mime = { svg: 'image/svg+xml', webp: 'image/webp', woff2: 'font/woff2' }
const inline = (path, extension) => {
  const data = readFileSync('node_modules/.offline' + path).toString('base64')
  return 'data:' + mime[extension] + ';base64,' + data
}
const html = read('/index.html')
  .replace(/<link rel="preload"[^>]+>/g, '')
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, (_, path) => '<style>' + read(path) + '</style>')
  .replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, (_, path) => '<script type="module">' + read(path) + '</script>')
  .replace(/\/(?:art\/|fonts\/)?[a-z0-9-]+\.(woff2|webp|svg)/g, inline)
writeFileSync('govi.html', html)
