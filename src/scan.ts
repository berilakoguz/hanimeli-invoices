import { createWorker, PSM, OEM } from 'tesseract.js'

export async function photo(file: File | string, rotate = false, invoice = false) {
  const img = new Image()
  const url = typeof file === 'string' ? file : URL.createObjectURL(file)
  try {
    img.src = url
    await img.decode()
    let qr
    let link
    let table
    let paper
    if (invoice) {
      const raw = document.createElement('canvas')
      const ratio = Math.min(1, 3200 / Math.max(img.width, img.height))
      raw.width = Math.round((rotate ? img.height : img.width) * ratio)
      raw.height = Math.round((rotate ? img.width : img.height) * ratio)
      const context = raw.getContext('2d')!
      if (rotate) {
        context.translate(raw.width, 0)
        context.rotate(Math.PI / 2)
      }
      context.drawImage(img, 0, 0, img.width * ratio, img.height * ratio)
      const reader = await import('./reader')
      const detected = await reader.detectInvoiceCode(raw).catch(() => undefined)
      qr = detected?.data
      link = detected?.link
      table = reader.productTable(raw)
      if (detected && !table) {
        const leveled = reader.levelInvoice(raw, detected.angle)
        if (leveled) {
          table = reader.productTable(leveled)
          if (!table) paper = leveled
        }
      }
      if (!qr && !table && !rotate) paper = reader.receiptArea(img)
      raw.height = raw.width = 1
    }
    const scale = Math.min(2300 / Math.max(img.width, img.height), Math.max(1, 1300 / img.width))
    const canvas = document.createElement('canvas')
    const w = Math.round(img.width * scale),
      h = Math.round(img.height * scale)
    canvas.width = rotate ? h : w
    canvas.height = rotate ? w : h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    if (rotate) {
      ctx.translate(h, 0)
      ctx.rotate(Math.PI / 2)
    }
    ctx.drawImage(img, 0, 0, w, h)
    const pic = preparePhoto(canvas)
    if (paper) {
      const paperCtx = paper.getContext('2d')!
      const pixels = paperCtx.getImageData(0, 0, paper.width, paper.height)
      const data = pixels.data
      for (let i = 0; i < data.length; i += 4)
        data[i] = data[i + 1] = data[i + 2] = (data[i + 1] - 145) * 1.8 + 160
      paperCtx.putImageData(pixels, 0, 0)
    }
    return { ...pic, qr, link, table, paper }
  } finally {
    if (typeof file !== 'string') URL.revokeObjectURL(url)
  }
}

export function preparePhoto(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const image = canvas.toDataURL('image/jpeg', 0.86)
  const bytes = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const data = bytes.data
  let hash = 2166136261
  for (let i = 0; i < data.length; i += 4) {
    const luma = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
    hash = Math.imul(hash ^ Math.round(luma), 16777619)
    data[i] = data[i + 1] = data[i + 2] = (luma - 130) * 1.38 + 136
  }
  ctx.putImageData(bytes, 0, 0)
  return { image, fingerprint: String(hash), canvas }
}
export async function readPhoto(
  canvas: HTMLCanvasElement,
  progress: (n: number) => void,
  signal: AbortSignal,
) {
  const base = location.origin + '/ocr'
  const worker = await createWorker('tur', OEM.LSTM_ONLY, {
    workerPath: base + '/worker.min.js',
    workerBlobURL: false,
    corePath: base,
    langPath: base,
    cacheMethod: 'none',
    logger: (m) => {
      if (m.status === 'recognizing text') progress(Math.round(m.progress * 100))
    },
    errorHandler: () => progress(-1),
  })
  const cancel = () => {
    void worker.terminate()
  }
  signal.addEventListener('abort', cancel)
  try {
    if (signal.aborted) return ''
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
      preserve_interword_spaces: '1',
    })
    const result = await worker.recognize(canvas)
    return result.data.text.trim()
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
  }
}
