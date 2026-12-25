import { cents, validDate } from './model.ts'

export type InvoiceQr = {
  ref: string
  date: string
  ettn: string
  total: number
  tax?: number
  multipleRates: boolean
  currency: string
}

function amount(value: unknown) {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined
  const text = String(value).trim()
  if (!/^(?:\d+([,.]\d{1,2})?|\d{1,3}(?:\.\d{3})+,\d{2})$/.test(text)) return undefined
  const n = cents(text)
  return Number.isSafeInteger(n) && n >= 0 && n <= 1e12 ? n : undefined
}

// Keep URLs out of invoice metadata and backups. A download requires a separate QR action.
export function pdfLink(text: string) {
  let link = text.trim()
  if (link.startsWith('{') && parseQr(link)) {
    const source = JSON.parse(link)
    link = source.pdfUrl ?? source.pdfurl ?? source.pdf_url ?? source.pdfLink ?? source.pdf
  }
  if (
    typeof link !== 'string' ||
    link.length > 4096 ||
    !/^https:\/\/[a-z0-9.-]+(?::443)?[/?]/i.test(link) ||
    /[\s\\\u0000-\u001f]/.test(link)
  )
    return
  try {
    const url = new URL(link)
    if (
      url.port ||
      url.username ||
      url.password ||
      !/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(url.hostname) ||
      /\.(?:local|internal|localhost|lan|home)$/.test(url.hostname)
    )
      return
    url.hash = ''
    return url.href
  } catch {
    return
  }
}

export function parseQr(text: string): InvoiceQr | undefined {
  if (text.length > 8000) return
  let payload
  try {
    payload = JSON.parse(text.trim().replace(/^\uFEFF/, ''))
  } catch {
    return
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return
  const fields = Object.fromEntries(
    Object.entries(payload).map(([key, value]) => [key.toLowerCase().replace(/[\s\u0307]/g, ''), value]),
  )
  const field = (key: string) => (typeof fields[key] === 'string' ? fields[key].trim() : '')
  const ref = field('no').toUpperCase(),
    date = field('tarih').slice(0, 10)
  const scenario = field('senaryo').toLocaleUpperCase('tr').replaceAll('İ', 'I')
  const ettn = field('ettn').toLowerCase()
  if (!/^[A-Z0-9]{3}\d{13}$/.test(ref) || !validDate(date)) return
  if (!/FATURA|EARSIV|IHRACAT|YOLCUBERABER/.test(scenario) && !(fields.vkntckn && ettn && !scenario))
    return
  const total = amount(fields.odenecek) ?? amount(fields.vergidahil)
  const taxKeys = Object.keys(fields).filter((k) => /^hesaplanankdv\([^)]*\)$/.test(k))
  const taxes = taxKeys.map((k) => amount(fields[k]))
  const tax =
    amount(fields.hesaplanankdv) ??
    (taxes.length && taxes.every((t) => t !== undefined)
      ? taxes.reduce((sum, n) => sum + n, 0)
      : undefined)
  if (total === undefined) return
  return {
    ref,
    date,
    ettn: /^[0-9a-f-]{32,36}$/.test(ettn) ? ettn : '',
    currency: field('parabirimi').toUpperCase() || 'TRY',
    total,
    tax,
    multipleRates: taxKeys.length > 1,
  }
}
