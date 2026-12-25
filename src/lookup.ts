import { openDB } from 'idb'
import { matches, pdfIdentity, type DocumentId } from './documentMatch.ts'
import { type InvoiceQr, pdfLink } from './invoiceQr.ts'
import { parseDocument } from './parser.ts'
import type { readPdf } from './pdf'

type Pdf = Awaited<ReturnType<typeof readPdf>>
type Found = { doc?: Pdf; message: string; downloaded?: Blob }
type Source = { name: string; token: string; size: number; modified: number }
type Progress = (s: string) => void
const limit = 20 * 1024 * 1024
const uuid = /^[0-9a-f-]{36}$/
const known = new Map<string, string>()
const store = () =>
  openDB('hanimeli-fatura-arsivi', 1, {
    upgrade(db) {
      db.createObjectStore('invoices')
    },
  })
const storageKey = (id: DocumentId) => [id.ref, id.date, id.total, id.ettn].join(':')
export async function archived() {
  const db = await store()
  try {
    return await db.count('invoices')
  } finally {
    db.close()
  }
}
export async function clearArchive() {
  const db = await store()
  try {
    await db.clear('invoices')
  } finally {
    db.close()
  }
}
export function forgetFolder() {
  known.clear()
}

export async function archivePdf(file: Blob, signal: AbortSignal, progress: Progress) {
  if (file.size > limit) throw Error('Çok büyük')
  const { readPdf } = await import('./pdf')
  const doc = await readPdf(file, signal, progress, true)
  const id = pdfIdentity(doc.text, doc.qr)
  if (!id) throw Error('Belge kimliği eksik')
  const data = new Blob([await file.arrayBuffer()], { type: 'application/pdf' })
  const db = await store()
  try {
    signal.throwIfAborted()
    await db.put('invoices', data, storageKey(id))
  } finally {
    db.close()
  }
}

async function fromArchive(code: InvoiceQr) {
  const db = await store()
  try {
    const key = storageKey({ ...code, ettn: code.ettn.replaceAll('-', '') })
    if (code.ettn) return (await db.get('invoices', key)) as Blob | undefined
    const keys = await db.getAllKeys('invoices', IDBKeyRange.bound(key, key + '\uffff'), 2)
    if (keys.length === 1) return (await db.get('invoices', keys[0])) as Blob | undefined
  } finally {
    db.close()
  }
}
async function fetchDocument(path: string, signal: AbortSignal) {
  const res = await fetch(path, { signal, cache: 'no-store', redirect: 'error', credentials: 'omit' })
  if (!res.ok || Number(res.headers.get('Content-Length')) > limit) throw Error('PDF yok')
  const file = await res.blob()
  if (!file.size || file.size > limit) throw Error('Geçersiz dosya')
  return file
}

async function verify(file: Blob, code: InvoiceQr | undefined, signal: AbortSignal, progress: Progress) {
  const { readPdf } = await import('./pdf')
  const doc = await readPdf(file, signal, progress, true)
  signal.throwIfAborted()
  const id = pdfIdentity(doc.text, doc.qr)
  if (!id || (code && !matches(code, id))) return
  if (code?.tax !== undefined && doc.qr?.tax !== undefined && code.tax !== doc.qr.tax) return
  if (!parseDocument(doc.text, false).items.length) return
  return {
    ...doc,
    qr: code ? { ...code, ettn: code.ettn || doc.qr?.ettn || '', tax: code.tax ?? doc.qr?.tax } : doc.qr,
  }
}

async function folderSearch(code: InvoiceQr, signal: AbortSignal, progress: Progress): Promise<Found> {
  const res = await fetch('/invoice-folder/list', { cache: 'no-store', signal })
  if (!res.ok) throw Error()
  const files: Source[] = await res.json()
  const priority = (f: Source) =>
    known.get(f.token) === code.ref
      ? 2
      : f.name.toUpperCase().includes(code.ref) ||
          (code.ettn && f.name.toLowerCase().includes(code.ettn))
        ? 1
        : 0
  files.sort((a, b) => priority(b) - priority(a) || b.modified - a.modified)
  let skipped = 0,
    conflict = false
  const { inspectPdf } = await import('./pdf')
  for (const [index, file] of files.entries()) {
    signal.throwIfAborted()
    const cached = known.get(file.token)
    if (cached && cached !== code.ref) continue
    if (!uuid.test(file.token) || file.size > limit) {
      skipped++
      continue
    }
    progress('Klasörde aranıyor · ' + (index + 1) + ' / ' + files.length)
    try {
      const pdf = await fetchDocument('/invoice-folder/' + file.token, signal)
      const ref = cached || (await inspectPdf(pdf, signal))
      if (ref && file.modified && file.size) known.set(file.token, ref)
      if (ref && ref !== code.ref) continue
      if (!ref && !priority(file)) {
        skipped++
        continue
      }
      const doc = await verify(pdf, code, signal, progress)
      if (doc) return { doc, message: 'Bağlı klasörde eşleşen PDF bulundu. ' }
      conflict = true
    } catch {
      signal.throwIfAborted()
      skipped++
    }
  }
  return {
    message:
      (conflict
        ? 'PDF ile QR eşleşmedi veya ürünler okunamadı. '
        : 'Klasörde eşleşen PDF bulunamadı. ') +
      (skipped ? skipped + ' PDF otomatik kontrol edilemedi. ' : ''),
  }
}

export async function resolveInvoice(
  code: InvoiceQr | undefined,
  link: string | undefined,
  signal: AbortSignal,
  progress: Progress,
): Promise<Found> {
  let reason = 'QR’da PDF adresi yok. Ayarlar’dan bir fatura klasörü bağla veya PDF ekle. '
  if (code) {
    progress('PDF arşivinde aranıyor…')
    try {
      const cached = await fromArchive(code)
      if (cached) {
        const doc = await verify(cached, code, signal, progress)
        if (doc) return { doc, message: 'Arşivde eşleşen PDF bulundu. ' }
        reason = 'Arşivdeki PDF ile QR eşleşmedi veya ürünler okunamadı. '
      }
    } catch {
      signal.throwIfAborted()
      reason = 'PDF arşivi okunamadı. '
    }
    signal.throwIfAborted()
    if (window.Hanimeli?.pdfFolder?.()) {
      try {
        const result = await folderSearch(code, signal, progress)
        if (result.doc) return result
        reason = result.message
      } catch {
        signal.throwIfAborted()
        reason = 'Klasör açılamadı. Ayarlar’dan yeniden bağla. '
      }
    }
  }
  signal.throwIfAborted()
  const url = link && pdfLink(link)
  if (!url) return { message: reason }
  if (!window.Hanimeli?.prepareInvoiceDownload)
    return { message: 'Bağlantıdan indirmek için Android uygulamasında QR çek. ' }
  if (
    !window.confirm(
      'QR kodundaki ' +
        new URL(url).hostname +
        ' adresinden PDF indirilsin mi?\nYalnızca tanıdığın bir siteyse onayla.',
    )
  )
    return { message: 'PDF indirme iptal edildi. ' }
  progress('Fatura PDF’si indiriliyor…')
  try {
    const token = window.Hanimeli.prepareInvoiceDownload(url)
    if (!uuid.test(token)) throw Error()
    const file = await fetchDocument('/invoice-download/' + token, signal)
    const doc = await verify(file, code, signal, progress)
    return doc
      ? { doc, downloaded: file, message: 'QR bağlantısından PDF indirildi. ' }
      : { message: 'İndirilen PDF doğrulanamadı veya ürünler okunamadı. PDF’yi seçerek kontrol et. ' }
  } catch {
    signal.throwIfAborted()
    return {
      message:
        'Bağlantıdan PDF alınamadı. İnterneti kontrol et. Giriş veya doğrulama isteyen sitelerde PDF’yi indirip seç. ',
    }
  }
}
