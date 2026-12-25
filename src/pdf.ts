import { getDocument, GlobalWorkerOptions, type PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { findInvoiceCode } from './reader'
import { readPhoto, preparePhoto } from './scan'
import type { InvoiceQr } from './invoiceQr'
import { pdfData } from './documentMatch'

GlobalWorkerOptions.workerSrc = workerUrl

// A PDF often stores the invoice table column by column, not in reading order.
async function pageText(page: PDFPageProxy) {
  const viewport = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  const parts = content.items
    .flatMap((item) => {
      if (!('str' in item) || !item.str.trim()) return []
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5])
      return [{ x, y, text: item.str.trim(), height: item.height || 9, width: item.width }]
    })
    .sort((a, b) => a.y - b.y)
  const lines: (typeof parts)[] = []
  for (const part of parts) {
    const line = lines.at(-1)
    if (
      !line ||
      Math.abs(line[0].y - part.y) > Math.max(2, Math.min(line[0].height, part.height) * 0.45)
    )
      lines.push([part])
    else line.push(part)
  }
  return lines
    .map((line) => {
      line.sort((a, b) => a.x - b.x)
      return line
        .map((part, i) => {
          const previous = line[i - 1]
          const gap = previous ? part.x - previous.x - previous.width : 0
          return (gap > part.height * 0.1 ? ' ' : '') + part.text
        })
        .join('')
    })
    .join('\n')
}

async function openFile(file: Blob, signal: AbortSignal) {
  const pdf = await pdfData(file)
  if (!pdf) throw Error('PDF verisi bulunamadı')
  const data = new Uint8Array(await pdf.arrayBuffer())
  signal.throwIfAborted()
  return getDocument({
    data,
    isEvalSupported: false,
    useWasm: false,
    useSystemFonts: true,
    maxImageSize: 24000000,
  })
}

async function renderPage(page: PDFPageProxy, signal: AbortSignal) {
  const raw = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(4, 2650 / Math.max(raw.width, raw.height)) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  await page.render({ canvas, viewport }).promise
  signal.throwIfAborted()
  return canvas
}

// Check first-page metadata before any OCR. A scanned PDF may only have a QR.
export async function inspectPdf(file: Blob, signal: AbortSignal) {
  const task = await openFile(file, signal)
  const stop = () => {
    void task.destroy()
  }
  signal.addEventListener('abort', stop)
  try {
    const doc = await task.promise
    if (doc.numPages > 30) return
    const page = await doc.getPage(1)
    const text = await pageText(page)
    const ref = text
      .match(/\bFATURA\s*(?:NO(?:SU)?|NUMARASI)[. :\-]*([A-Z0-9]{3}\d{13})\b/i)?.[1]
      ?.toUpperCase()
    if (ref) return ref
    if (text.trim().length > 150 && !/ETTN|FATURA/i.test(text)) return
    const canvas = await renderPage(page, signal)
    try {
      return (await findInvoiceCode(canvas))?.ref
    } finally {
      canvas.width = canvas.height = 1
    }
  } finally {
    signal.removeEventListener('abort', stop)
    await task.destroy()
  }
}

export async function readPdf(
  file: Blob,
  signal: AbortSignal,
  progress: (s: string) => void,
  lookup = false,
) {
  const task = await openFile(file, signal)
  const stop = () => {
    void task.destroy()
  }
  signal.addEventListener('abort', stop)
  try {
    const pdf = await task.promise
    if (lookup && pdf.numPages > 30) throw Error('PDF çok uzun')
    const texts: string[] = []
    let preview: ReturnType<typeof preparePhoto> | undefined
    let qr: InvoiceQr | undefined
    for (let i = 1; i <= pdf.numPages; i++) {
      signal.throwIfAborted()
      const status = 'PDF · ' + i + ' / ' + pdf.numPages
      progress(status)
      const page = await pdf.getPage(i)
      let text = await pageText(page)
      const ocr = text.replace(/\s/g, '').length < 30 || !/\d[,.]\d{2}\b/.test(text)
      if (i === 1 || ocr || !qr) {
        const canvas = await renderPage(page, signal)
        qr ??= await findInvoiceCode(canvas).catch(() => undefined)
        const photo = preparePhoto(canvas)
        if (i === 1) preview = photo
        if (ocr) {
          const recognized = await readPhoto(
            canvas,
            (n) => progress(status + ' · %' + Math.max(0, n)),
            signal,
          ).catch(() => '')
          if (recognized) text = recognized
        }
        canvas.width = canvas.height = 1
      }
      page.cleanup()
      texts.push(text)
    }
    if (!preview) throw Error('Boş PDF')
    return {
      image: preview.image,
      fingerprint: preview.fingerprint,
      qr,
      text: texts.join('\n'),
      pages: pdf.numPages,
    }
  } finally {
    signal.removeEventListener('abort', stop)
    await task.destroy()
  }
}
