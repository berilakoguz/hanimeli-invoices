import { openDB } from 'idb'
import { type Book, type Entry, empty, iso, sample, validate, types, editAmount } from './model.ts'
declare global {
  interface Window {
    Hanimeli?: {
      save: (name: string, text: string) => void
      pendingDocument?: () => string
      finishDocument?: (token: string) => void
      pdfFolder?: () => string
      choosePdfFolder?: () => void
      unlinkPdfFolder?: () => void
      prepareInvoiceDownload?: (url: string) => string
    }
    backInApp?: () => boolean
  }
}
const data = openDB('hanimeli-defter', 1, {
  upgrade(db) {
    db.createObjectStore('books')
    db.createObjectStore('images')
  },
})
export type Space = 'demo' | 'shop'
export async function load(space: Space): Promise<Book> {
  const db = await data
  const tx = db.transaction('books', 'readwrite')
  let book = await tx.store.get(space)
  if (!book) {
    book = space === 'demo' ? sample(iso()) : empty()
    await tx.store.put(book, space)
  }
  await tx.done
  return book
}
export async function picture(space: Space, e: Entry) {
  return e.fingerprint ? (await data).get('images', space + ':' + e.id) : undefined
}
export async function commit(space: Space, next: Book, old: Book) {
  validate(next)
  const book = { ...next, revision: old.revision + 1, entries: next.entries.map(({ image, ...e }) => e) }
  const db = await data
  const tx = db.transaction(['books', 'images'], 'readwrite')
  const books = tx.objectStore('books'),
    images = tx.objectStore('images')
  if ((await books.get(space))?.revision !== old.revision)
    throw Error('Kayıtlar başka bir sekmede değişti. Sayfayı yenileyin.')
  const attached = new Set(next.entries.filter((e) => e.fingerprint).map((e) => e.id))
  const writes = []
  for (const e of old.entries)
    if (e.fingerprint && !attached.has(e.id)) writes.push(images.delete(space + ':' + e.id))
  for (const e of next.entries) if (e.image) writes.push(images.put(e.image, space + ':' + e.id))
  await Promise.all([...writes, books.put(book, space), tx.done])
  return book
}
function download(name: string, text: string, type: string) {
  if (window.Hanimeli) return window.Hanimeli.save(name, text)
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(new Blob([text], { type }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
export async function backup(space: Space, book: Book) {
  const entries = await Promise.all(
    book.entries.map(async (e) => ({ ...e, image: await picture(space, e) })),
  )
  download(
    'Hanimeli-' + space + '-' + iso() + '.json',
    JSON.stringify({ version: 1, space, entries, limits: book.limits }),
    'application/json',
  )
}
export async function restore(f: File, space: Space): Promise<Book> {
  const copy = JSON.parse(await f.text())
  if (copy.version !== 1 || copy.space !== space) throw Error('Bu yedek seçili deftere ait değil.')
  const book: Book = { entries: copy.entries, limits: copy.limits, revision: 0 }
  validate(book)
  for (const e of book.entries)
    if (!!e.image !== !!e.fingerprint) throw Error('Yedekte eksik belge var.')
  return book
}
function cell(s: string) {
  return '"' + s.replace(/^[\s]*[=+@-]/, "'$&").replaceAll('"', '""') + '"'
}
export function csv(rows: Entry[]) {
  const table = [
    [
      'Tarih',
      'İşlem',
      'Başlık',
      'Belge no',
      'Ödeme / kategori',
      'Tutar (TL)',
      'Ürün',
      'Miktar',
      'Birim',
      'Satır (TL)',
      'Not',
    ],
  ]
  for (const e of rows)
    (e.items.length ? e.items : [null]).forEach((i, j) => {
      table.push([
        e.date,
        types[e.kind],
        e.name,
        e.ref,
        e.method,
        j ? '' : editAmount(e.amount) || '0',
        i?.name || '',
        i ? String(i.qty).replace('.', ',') : '',
        i?.unit || '',
        i ? editAmount(i.total) || '0' : '',
        e.note,
      ])
    })
  download(
    'Hanimeli-' + iso() + '.csv',
    '\ufeff' + table.map((row) => row.map(cell).join(';')).join('\r\n'),
    'text/csv;charset=utf-8',
  )
}
