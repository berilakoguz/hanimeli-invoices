export const types = {
  invoice: 'Alış faturası',
  z: 'Z raporu',
  sale: 'Gelir',
  cost: 'Gider',
  stock: 'Stok girişi',
  use: 'Stok çıkışı',
  waste: 'Fire',
}
export type Kind = keyof typeof types
export const units = ['adet', 'kg', 'g', 'L', 'ml', 'paket', 'koli', 'kutu', 'şişe', 'çuval', 'bağ']
export const categories = [
  'Süt ürünleri',
  'Et ürünleri',
  'Sebze & meyve',
  'Kuru gıda',
  'İçecek',
  'Ambalaj',
  'Diğer',
]
export const methods = ['Nakit', 'Kart', 'Online', 'Diğer']
export const costs = ['Kira', 'Personel', 'Enerji', 'Nakliye', 'Bakım', 'Diğer']
export type Item = { name: string; qty: number; unit: string; total: number; category: string }
export type Entry = {
  id: string
  created: number
  date: string
  kind: Kind
  name: string
  ref: string
  note: string
  amount: number
  items: Item[]
  method: string
  image?: string
  fingerprint?: string
  ettn?: string
  tax?: number
  unitemized?: boolean
}
export type Book = { entries: Entry[]; limits: Record<string, number>; revision: number }
export type Product = Item & { key: string; min: number; last: string }
export type Range = { from: string; to: string }
export const empty = (): Book => ({ entries: [], limits: {}, revision: 0 })
export const keyFor = (i: Pick<Item, 'name' | 'unit'>) => fold(i.name) + '|' + i.unit
export const fold = (s: string) =>
  s.toLocaleLowerCase('tr').replaceAll('ı', 'i').trim().replace(/\s+/g, ' ')
const money = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const number = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 })
export const tl = (v: number, exact = false) =>
  (v < 0 ? '−' : '') + '₺' + (exact || v % 100 ? money : number).format(Math.abs(v) / 100)
export const num = (v: number) => number.format(v)
export const editAmount = (v: number) => (v ? String(v / 100).replace('.', ',') : '')
export function decimal(s: string, places = 2) {
  let text = s.trim().replace(/\s/g, '')
  if (text.includes(',')) {
    if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d*$/.test(text)) return NaN
    text = text.replaceAll('.', '').replace(',', '.')
  } else if (places === 2 && /^\d{1,3}(?:\.\d{3})+$/.test(text)) text = text.replaceAll('.', '')
  if (!/^\d+(?:\.\d*)?$/.test(text) || (text.split('.')[1]?.length || 0) > places) return NaN
  return Number(text)
}
export const cents = (s: string) => Math.round(decimal(s) * 100)
export function iso(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export const day = (s: string) => new Date(s + 'T12:00:00')
export function shift(s: string, n: number) {
  const d = day(s)
  d.setDate(d.getDate() + n)
  return iso(d)
}
export const days = (r: Range) => Math.round((+day(r.to) - +day(r.from)) / 86400000) + 1
export const labelDate = (s: string, full = false) =>
  day(s).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: full ? 'long' : 'short',
    year: full ? 'numeric' : undefined,
  })
export const validDate = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && iso(day(s)) === s
export const recent = (a: Entry, b: Entry) => b.date.localeCompare(a.date) || b.created - a.created
export const incoming = (k: Kind) => k === 'sale' || k === 'z'
export const outgoing = (k: Kind) => k === 'waste' || k === 'use'
export const isStock = (k: Kind) => k === 'invoice' || k === 'stock' || outgoing(k)
export const between = (rows: Entry[], r: Range) =>
  rows.filter((e) => e.date >= r.from && e.date <= r.to)
export function summary(rows: Entry[]) {
  let sales = 0,
    purchases = 0,
    other = 0
  for (const e of rows) {
    if (incoming(e.kind)) sales += e.amount
    if (e.kind === 'invoice') purchases += e.amount
    if (e.kind === 'cost') other += e.amount
  }
  return { sales, purchases, other, spend: purchases + other, balance: sales - purchases - other }
}
export function inventory(book: Book) {
  const products = new Map<string, Product>()
  for (const e of [...book.entries].sort((a, b) => recent(b, a))) {
    for (const item of e.items) {
      const key = keyFor(item)
      const p = products.get(key) || {
        ...item,
        key,
        qty: 0,
        total: 0,
        min: book.limits[key] ?? 0,
        last: e.date,
      }
      const out = outgoing(e.kind)
      const qty = Math.round((p.qty + (out ? -item.qty : item.qty)) * 1000) / 1000
      if (qty < 0)
        throw Error(
          item.name +
            ' stoğu ' +
            labelDate(e.date, true) +
            ' tarihinde yetersiz. Önce miktarı veya tarihi düzeltin.',
        )
      p.total = out ? Math.round((p.total * qty) / p.qty) : p.total + item.total
      p.qty = qty
      p.category = item.category
      p.last = e.date
      products.set(key, p)
    }
  }
  return Array.from(products.values()).sort((a, b) => a.name.localeCompare(b.name, 'tr'))
}
export const critical = (p: Product) => p.qty <= p.min
export const ratio = (p: Product) => (p.min ? p.qty / p.min : p.qty ? Infinity : 0)
export function validate(book: Book) {
  const ids = new Set<string>()
  const positive = (v: number) => Number.isFinite(v) && v > 0 && v <= 1e12
  const price = (v: number) => Number.isSafeInteger(v) && (v === 0 || positive(v))
  const text = (s: unknown) => typeof s === 'string' && s.length <= 10000
  if (
    !Array.isArray(book.entries) ||
    !book.limits ||
    Array.isArray(book.limits) ||
    typeof book.limits !== 'object' ||
    Object.values(book.limits).some((n) => n !== 0 && !positive(n))
  )
    throw Error('Stok sınırlarını kontrol edin.')
  for (const e of book.entries) {
    if (
      !Object.hasOwn(types, e.kind) ||
      !validDate(e.date) ||
      !Number.isFinite(e.created) ||
      !price(e.amount) ||
      ![e.id, e.name, e.ref, e.note, e.method].every(text) ||
      !e.name.trim() ||
      !e.id ||
      ids.has(e.id) ||
      !Array.isArray(e.items) ||
      (e.tax !== undefined && !price(e.tax)) ||
      (e.ettn !== undefined && !text(e.ettn)) ||
      (e.unitemized !== undefined && (e.unitemized !== true || e.kind !== 'invoice')) ||
      (e.image !== undefined && !/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(e.image)) ||
      (e.fingerprint !== undefined && !text(e.fingerprint))
    )
      throw Error('Kayıt bilgilerini kontrol edin.')
    ids.add(e.id)
    if ((isStock(e.kind) && !e.unitemized) !== !!e.items.length)
      throw Error('Ürün satırlarını kontrol edin.')
    for (const item of e.items) {
      if (
        !text(item.name) ||
        !item.name.trim() ||
        !units.includes(item.unit) ||
        !categories.includes(item.category) ||
        !positive(item.qty) ||
        Math.round(item.qty * 1000) / 1000 !== item.qty ||
        !price(item.total)
      )
        throw Error('Ürün adı, birim, miktar ve tutarları kontrol edin.')
    }
    if ((incoming(e.kind) || e.kind === 'cost' || e.kind === 'invoice') && e.amount <= 0)
      throw Error('Sıfırdan büyük bir tutar girin.')
    if (
      e.kind === 'invoice' &&
      !e.unitemized &&
      e.items.reduce((acc, i) => acc + i.total, 0) !== e.amount
    )
      throw Error('Ürün tutarları fatura toplamıyla uyuşmuyor.')
    if (!incoming(e.kind) && e.kind !== 'cost' && e.kind !== 'invoice' && e.amount !== 0)
      throw Error('Stok kaydında gider var.')
  }
  inventory(book)
}
export function sample(today: string): Book {
  const book = empty()
  let index = 0
  function add(
    offset: number,
    kind: Kind,
    name: string,
    amount: number,
    items: Item[] = [],
    method = '',
  ) {
    const date = shift(today, -offset)
    const id = String(++index)
    book.entries.push({
      id,
      date,
      kind,
      created: +day(date) + index * 1000,
      ref: kind === 'z' ? 'Z-' + (560 - offset) : kind === 'invoice' ? 'F-' + id : '',
      name,
      items,
      method,
      amount: amount * 100,
      note: '',
    })
  }
  const products: [string, string, number, number, number, number][] = [
    ['Mozzarella', 'kg', 2.5, 5, 0, 280],
    ['Sucuk', 'kg', 1.2, 3, 1, 485],
    ['Pizza kutusu', 'adet', 28, 50, 5, 7],
    ['Domates', 'kg', 12, 4, 2, 45],
    ['Un', 'kg', 38, 15, 3, 32],
    ['Yeşil biber', 'kg', 6, 2, 2, 75],
    ['Ayran', 'adet', 64, 20, 4, 15],
    ['Zeytin', 'kg', 8, 3, 3, 210],
    ['Mantar', 'kg', 4, 2, 2, 92],
    ['Kola', 'adet', 48, 20, 4, 36],
  ]
  function line(i: number, qty: number) {
    const [name, unit, , min, cat, cost] = products[i]
    const item = { name, unit, qty, total: Math.round(cost * qty * 100), category: categories[cat] }
    book.limits[keyFor(item)] = min
    return item
  }
  add(
    42,
    'stock',
    'Açılış stoğu',
    0,
    products.map((p, i) => line(i, p[2])),
  )
  const sales = [12850, 9200, 11340, 7680, 9650, 6250, 8550]
  for (let n = 36; n >= 0; n--) {
    const i = n % products.length
    const qty = [10, 6, 160, 22, 50, 12, 60, 5, 8, 40][i]
    const item = line(i, qty)
    add(
      n,
      'invoice',
      [
        'Akdeniz Süt',
        'Elmalı Et',
        'Ege Ambalaj',
        'Çınar Manav',
        'Başak Gıda',
        'Çınar Manav',
        'Akdeniz Süt',
        'Başak Gıda',
        'Çınar Manav',
        'Toros İçecek',
      ][i],
      item.total / 100,
      [item],
    )
    add(n, 'use', item.name, 0, [{ ...item, total: 0 }])
    if (n % 3 === 1) add(n, 'cost', 'Kurye gideri', 925, [], 'Nakliye')
    if (n === 4) add(n, 'cost', 'Elektrik', 2270, [], 'Enerji')
    if (n % 5 === 2) add(n, 'sale', 'Paket satışları', sales[n % 7], [], 'Online')
    else
      add(
        n,
        'z',
        'Gün sonu Z raporu',
        n < 7 ? sales[n] : Math.round(sales[n % 7] * (0.7 + (n % 4) / 10)),
      )
  }
  book.entries.sort(recent)
  return book
}
