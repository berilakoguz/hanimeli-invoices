import type { InvoiceQr } from './invoiceQr.ts'
import { parseDocument } from './parser.ts'

const uuid = (s: string) => s.toLowerCase().replaceAll('-', '')
export type DocumentId = {
  ettn: string
  ref: string
  date: string
  total: number
}

export function pdfIdentity(text: string, qr?: InvoiceQr): DocumentId | undefined {
  const parsed = parseDocument(text, false)
  const ids = new Set(
    Array.from(
      text.matchAll(
        /\bETTN\s*[:#-]?\s*([a-f0-9]{8}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{12})\b/gi,
      ),
      (match) => uuid(match[1]),
    ),
  )
  const refs = new Set(
    Array.from(
      text.matchAll(/\bFATURA\s*(?:NO(?:SU)?|NUMARASI)[. :\-]*([A-Z0-9]{3}\d{13})\b/gi),
      (match) => match[1].toUpperCase(),
    ),
  )
  if (qr) {
    if (!['TRY', 'TL'].includes(qr.currency)) return
    if (qr.ettn) ids.add(uuid(qr.ettn))
    refs.add(qr.ref)
    if (
      (parsed.total && parsed.total !== qr.total) ||
      (parsed.date && parsed.date !== qr.date && /fatura\s+tar[iİIı]h/i.test(text))
    )
      return
  }
  if (ids.size > 1 || refs.size > 1) return
  const ref = [...refs][0] || parsed.ref
  const date = qr?.date || parsed.date
  const total = qr?.total ?? parsed.total
  if (!/^[A-Z0-9]{3}\d{13}$/.test(ref) || !date || !total) return
  if (!qr && /(?:USD|EUR|GBP|[$€£])\s*$|(?:ÖDENECEK|TOPLAM)\s+TUTAR.*\b(?:USD|EUR|GBP)\b/im.test(text))
    return
  return { ettn: [...ids][0] || '', ref, date, total }
}

export function matches(code: InvoiceQr, id?: DocumentId) {
  if (
    !id ||
    !['TL', 'TRY'].includes(code.currency) ||
    id.ref !== code.ref ||
    id.date !== code.date ||
    id.total !== code.total
  )
    return false
  // Never silently downgrade to a weaker match if the paper QR supplies an ETTN.
  return !code.ettn || uuid(code.ettn) === id.ettn
}

export async function pdfData(blob: Blob) {
  // Some invoices arrive inside a MIME form-data part. Only strip an actual PDF envelope.
  const head = await blob.slice(0, 2048).text()
  if (/^\s*%PDF-/.test(head)) return blob
  if (!/^--[^\r\n]+\r?\n/i.test(head) || !/Content-Type:\s*application\/pdf\b/i.test(head)) return
  const bytes = new Uint8Array(await blob.slice(0, 2048).arrayBuffer())
  const start = bytes.findIndex(
    (v, i) =>
      v === 37 &&
      bytes[i + 1] === 80 &&
      bytes[i + 2] === 68 &&
      bytes[i + 3] === 70 &&
      bytes[i + 4] === 45,
  )
  if (start < 0) return
  const tail = await blob.slice(-2048).arrayBuffer()
  const end = new TextDecoder('latin1').decode(tail).lastIndexOf('%%EOF')
  return blob.slice(
    start,
    end < 0 ? undefined : blob.size - tail.byteLength + end + 5,
    'application/pdf',
  )
}
