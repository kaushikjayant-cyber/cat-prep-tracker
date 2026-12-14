// Generates simple PWA icons (indigo tile with a white ring and tick) without any image library.
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'

function crc32(buf) {
  let c, crc = 0xffffffff
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size, { maskable }) {
  const bg = [189, 68, 32], fg = [255, 248, 235]
  const raw = Buffer.alloc((size * 4 + 1) * size)
  const c = size / 2
  const scale = maskable ? 0.6 : 0.78 // maskable keeps content inside the safe zone
  const rOut = (size / 2) * scale, rIn = rOut * 0.82
  const dist = (x, y, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return Math.hypot(x - (ax + t * dx), y - (ay + t * dy))
  }
  const w = size * 0.045 * (maskable ? 0.8 : 1)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c)
      let col = bg
      const corner = !maskable && (() => { // rounded tile for non-maskable icons
        const r = size * 0.22, cx = Math.min(Math.max(x, r), size - r), cy = Math.min(Math.max(y, r), size - r)
        return Math.hypot(x - cx, y - cy) > r
      })()
      if (d <= rOut && d >= rIn) col = fg
      const s = rIn * 0.55
      const a = [c - s * 0.7, c + s * 0.05], b = [c - s * 0.15, c + s * 0.6], e = [c + s * 0.8, c - s * 0.55]
      if (dist(x + 0.5, y + 0.5, a[0], a[1], b[0], b[1]) < w || dist(x + 0.5, y + 0.5, b[0], b[1], e[0], e[1]) < w) col = fg
      const i = y * (size * 4 + 1) + 1 + x * 4
      raw[i] = col[0]; raw[i + 1] = col[1]; raw[i + 2] = col[2]; raw[i + 3] = corner ? 0 : 255
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
}
mkdirSync('public/icons', { recursive: true })
writeFileSync('public/icons/icon-192.png', png(192, { maskable: false }))
writeFileSync('public/icons/icon-512.png', png(512, { maskable: false }))
writeFileSync('public/icons/icon-512-maskable.png', png(512, { maskable: true }))
writeFileSync('public/icons/apple-touch-icon.png', png(180, { maskable: true }))
console.log('icons written')
