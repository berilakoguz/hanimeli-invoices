import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import readerUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { parseQr, pdfLink } from './invoiceQr.ts'

prepareZXingModule({ overrides: { locateFile: () => readerUrl } })

export async function detectInvoiceCode(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const results = await readBarcodes(pixels, {
    formats: ['QRCode'],
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
  })
  const links = new Set<string>()
  for (const result of results) {
    const data = parseQr(result.text)
    const link = pdfLink(result.text)
    if (link) links.add(link)
    if (data) {
      const { topLeft, topRight, bottomLeft, bottomRight } = result.position
      const dx = topRight.x - topLeft.x + bottomRight.x - bottomLeft.x
      const dy = topRight.y - topLeft.y + bottomRight.y - bottomLeft.y
      return { data, link, angle: Math.atan2(dy, dx) }
    }
  }
  if (links.size === 1) return { data: undefined, link: [...links][0], angle: 0 }
}

export async function findInvoiceCode(canvas: HTMLCanvasElement) {
  return (await detectInvoiceCode(canvas))?.data
}

// Use the QR edges to level a tilted sheet when grid lines weren't detected.
export function levelInvoice(canvas: HTMLCanvasElement, angle: number) {
  const correction = angle - Math.round(angle / (Math.PI / 2)) * (Math.PI / 2)
  if (Math.abs(correction) < 0.005 || Math.abs(correction) > 0.36) return
  const out = document.createElement('canvas')
  const { width, height } = canvas
  out.width = width
  out.height = height
  const ctx = out.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.translate(width / 2, height / 2)
  ctx.rotate(-correction)
  ctx.drawImage(canvas, -width / 2, -height / 2)
  return out
}

// Thin cell borders in screenshots often join the first and last letters.
// Rebuild ruled rows with whitespace before handing the table to OCR.
export function productTable(canvas: HTMLCanvasElement) {
  const { width, height } = canvas
  const data = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
  const dark = (x: number, y: number) => data[4 * (y * width + x) + 1] < 140
  const rules: { start: number; end: number }[] = []
  for (let y = 0; y < height; y++) {
    let ink = 0
    for (let x = 0; x < width; x += 2) if (dark(x, y)) ink++
    if (ink < width * 0.32) continue
    const prev = rules.at(-1)
    if (prev && prev.end === y - 1) prev.end = y
    else rules.push({ start: y, end: y })
  }
  const rows: { y: number; h: number; cuts: number[] }[] = []
  for (let i = 1; i < rules.length; i++) {
    const y = rules[i - 1].end + 1,
      h = rules[i].start - y
    if (h < 8 || h > width * 0.085) continue
    const cuts: number[] = []
    for (let x = 0; x < width; x++) {
      let ink = 0
      for (let j = 0; j < h; j++) if (dark(x, j + y)) ink++
      if (ink > h * 0.88 && (cuts.length === 0 || x - cuts.at(-1)! > width * 0.012)) cuts.push(x)
    }
    if (cuts.length >= 5 && cuts.length <= 20 && cuts.at(-1)! - cuts[0] > width * 0.57)
      rows.push({ y, h, cuts })
  }
  if (!rows.length) return
  const out = document.createElement('canvas')
  const scale = Math.min(4, 2800 / width)
  const gap = Math.round(width * scale * 0.009)
  out.width = Math.ceil(width * scale) + gap * 20
  out.height = Math.ceil(rows.reduce((n, r) => n + r.h * scale + gap, gap))
  if (out.height > 5000) return
  const ctx = out.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, out.width, out.height)
  let top = gap
  for (const { y, h, cuts } of rows) {
    const margin = Math.max(2, Math.round(width * 0.002))
    for (let i = 1; i < cuts.length; i++) {
      const x = cuts[i - 1] + margin,
        w = cuts[i] - x - 1
      ctx.drawImage(canvas, x, y + 1, w, h - 2, x * scale + i * gap, top, w * scale, (h - 2) * scale)
    }
    top += h * scale + gap
  }
  return out
}

// Estimate the paper edges independently by row so a dark desk, fingers and
// keyboard do not become phantom product names in the receipt text.
export function receiptArea(img: HTMLImageElement) {
  const probe = document.createElement('canvas')
  probe.width = 320
  probe.height = Math.round((img.height * 320) / img.width)
  if (probe.height > 1600 || probe.height < 200) return
  const ctx = probe.getContext('2d')!
  ctx.drawImage(img, 0, 0, 320, probe.height)
  const rgba = ctx.getImageData(0, 0, 320, probe.height).data
  const bands: { y: number; left: number; right: number }[] = []
  for (let y = 0; y < probe.height; y++) {
    let start = -1,
      last = -1,
      longest = 0,
      left = 0,
      right = 0
    for (let x = 0; x < 320; x++) {
      const p = (y * 320 + x) * 4
      const r = rgba[p],
        g = rgba[p + 1],
        b = rgba[p + 2]
      if (Math.min(r, g, b) < 150 || Math.max(r, g, b) - Math.min(r, g, b) > 34) continue
      if (start < 0 || x - last > 9) start = x
      last = x
      if (last - start > longest) {
        left = start
        right = last
        longest = last - start
      }
    }
    if (longest > 83 && longest < 297 && left < 192 && right > 128) bands.push({ y, left, right })
  }
  if (bands.length < probe.height * 0.26) return
  const median = (a: number[]) => a.sort((a, b) => a - b)[Math.floor(a.length / 2)]
  const left = median(bands.map((b) => b.left)),
    right = median(bands.map((b) => b.right))
  const reliable = bands.filter((b) => Math.abs(b.left - left) < 21 && Math.abs(b.right - right) < 21)
  if (reliable.length < bands.length * 0.55) return
  const top = Math.max(0, reliable[0].y - 10),
    bottom = Math.min(probe.height, reliable.at(-1)!.y + 10)
  if (bottom - top < (right - left) * 1.12) return
  const ratio = img.width / 320
  const paper = document.createElement('canvas')
  const scale = Math.min(960 / (right - left), 2600 / (bottom - top))
  paper.width = Math.round((right - left) * scale)
  paper.height = Math.round((bottom - top) * scale)
  const dest = paper.getContext('2d')!
  dest.fillStyle = 'white'
  dest.fillRect(0, 0, paper.width, paper.height)
  const section = Math.max(5, Math.floor(reliable.length / 8))
  const start = median(reliable.slice(0, section).map((b) => b.right))
  const end = median(reliable.slice(-section).map((b) => b.right))
  const slope = (end - start) / (bottom - top)
  dest.setTransform(1, slope, -slope, 1, (slope * paper.height) / 2, (-slope * paper.width) / 2)
  dest.drawImage(
    img,
    (left + 2) * ratio,
    top * ratio,
    (right - left - 4) * ratio,
    (bottom - top) * ratio,
    0,
    0,
    paper.width,
    paper.height,
  )
  dest.resetTransform()
  return paper
}
