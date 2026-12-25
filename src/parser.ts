import { cents, decimal, validDate, units, categories, type Item } from './model.ts'
function plain(text: string) {
  return text
    .toLocaleUpperCase('tr')
    .replaceAll('İ', 'I')
    .replaceAll('Ş', 'S')
    .replaceAll('Ü', 'U')
    .replaceAll('Ğ', 'G')
    .replaceAll('Ö', 'O')
    .replaceAll('Ç', 'C')
}
export function guess(name: string) {
  const n = plain(name)
  if (/SUT|MOZ+ARE|PEYNIR|KASAR|TEREYAG|YOGURT|KREMA/.test(n)) return categories[0]
  if (/SUCUK|SALAM|SOSIS|TAVUK|DANA|KIYMA/.test(n)) return categories[1]
  if (/DOMATES|BIBER|MANTAR|MARUL|PATATES|LIMON|SOGAN|ROKA/.test(n)) return categories[2]
  if (/\bUN\b|BUGDAY|TUZ|SEKER|MISIR|BAHARAT|ZEYTIN/.test(n)) return categories[3]
  if (/AYRAN|KOLA|COLA|\bSU\b|GAZOZ|SODA|ICECEK/.test(n)) return categories[4]
  if (/KUTU|POSET|KARTON|PECETE|AMBALAJ|KOPUK TABAK|PIZZA KABI/.test(n)) return categories[5]
  return categories[6]
}
const amountPattern = /\d+(?:\.\d{3})*(?:,\d{1,4})?/g
function numbers(line: string) {
  const normalized = line.replace(/(\d)\.(\d\d)(?!\d)/g, '$1,$2')
  return Array.from(normalized.matchAll(amountPattern))
}
const qtyFormat =
  /(\d+(?:[,.]\d{1,3})?)\s*(ADET|AD|KG|KILO|KGM|GR|G|LT|LTR|LITRE|L|ML|PAKET|PKT|KOLI|KUTU|SISE|CUVAL|BAG|X|×)(?![A-Z])/g
const alias: Record<string, string> = {
  AD: 'adet',
  KG: 'kg',
  KILO: 'kg',
  KGM: 'kg',
  GR: 'g',
  L: 'L',
  LT: 'L',
  LTR: 'L',
  LITRE: 'L',
  PKT: 'paket',
  X: 'adet',
  '×': 'adet',
}
function unitFor(s: string) {
  return alias[s] || units.find((u) => plain(u) === s) || 'adet'
}
function totalRank(s: string, z: boolean) {
  if (
    /KUMUL|MALI HAFIZA|GENEL SAYAC|DEVIR|KDV TOP|TOPLAM\s*KDV|TOPKDV|ARA\s*TOP|MATRAH|IADE|IPTAL|INDIRIM|ISKONTO|ADET|FIS SAY|MIKTAR|KREDI|NAKIT|KART|TAHSILAT|VERGI HARIC|GENEL SATIS SAY/.test(
      s,
    )
  )
    return 0
  if (!z && /ODENECEK/.test(s)) return 9
  if (!z && /VERGILER DAHIL|KDV DAHIL|VERGI DAHIL/.test(s)) return 7
  if (/KDV|MAL HIZMET|ISKONTO|INDIRIM|TOPLAM VERGI/.test(s)) return 0
  if (z && /NET SATIS|GUNLUK CIRO|GUNLUK TOPLAM|GUNLUK SATIS/.test(s)) return 7
  if (/GENEL TOPLAM|TOPLAM SATIS|SATIS(LAR)? TOPLAMI?|CIRO|GUN SONU TOPLAM/.test(s)) return 6
  if (/TOPLAM|T0PLAM|TUTAR TOP/.test(s)) return 4
  if (z && /^SATIS(LAR)?\b/.test(s)) return 2
  return 0
}
// A blurred thermal receipt can turn TOPKDV into TOPKOV, TOPKOY or TOPK0V.
function vatSummary(s: string) {
  const compact = s.replace(/[\s.:_-]/g, '').replace(/0/g, 'O')
  if (/KDVDAHIL|VERGILERDAHIL|ODENECEK/.test(compact)) return false
  return (
    /^(?:TOP(?:LAM)?|HESAPLANAN|TOPLAMI)?K[D0O][VYU]|^TOP(?:LAM)?K[DOV]|^KDV|^VERGITUTARI/.test(
      compact,
    ) || /(?:TOPLAM|HESAPLANAN|TOP)KDV|KDVTOPLAM/.test(compact)
  )
}
export function parseDocument(text: string, z: boolean) {
  const rows = text
    .split(/\r?\n/)
    .map((s) =>
      s
        .replace(/(\d+)\*(\d+)\*(\d+)/g, '$1×$2×$3')
        .replace(/[*₺]\s*(\d+)\s+(\d\d)(?=\s*(?:TL)?\s*$)/gi, ' $1,$2')
        .replace(/[|*₺]/g, ' ')
        .replace(/(\d)\s*([,.])\s*(\d\d)\b/g, '$1$2$3')
        .replace(/\s+[xX]\s*(0?1|08|10|18|20)\s+(?=[\d.]+[,.]\d\d\s*(?:TL)?\s*$)/g, ' %$1 ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
  const dated =
    plain(text)
      .match(/FATURA\s*TARIHI\s*:?\s*(\d{1,4}\s*[.\/-]\s*\d{1,2}\s*[.\/-]\s*\d{2,4})\b/)?.[1]
      ?.replace(/\s/g, '') || text
  const md = dated.match(/\b(\d\d?)[.\/-](\d\d?)[.\/-](20\d\d|\d\d)\b/)
  const date = md
    ? [md[3].padStart(4, '20'), md[2].padStart(2, '0'), md[1].padStart(2, '0')].join('-')
    : dated.match(/\b20\d\d-\d\d-\d\d\b/)?.[0] || ''
  const ref =
    plain(text).match(
      z
        ? /\bZ\s*(?:RAPORU?\s*)?(?:NO(?:SU)?|NUMARASI|#)[. :\-]*([A-Z0-9/-]*\d[A-Z0-9/-]*)/
        : /\b(?:FATURA|FIS|BELGE)\s*(?:NO(?:SU)?|NUMARASI|#)[. :\-]*([A-Z0-9/-]*\d[A-Z0-9/-]*)/,
    )?.[1] || ''
  const items: Item[] = []
  let tax: number | undefined
  let summaryStarted = false
  let rank = 0,
    total = 0,
    supplier = '',
    pending = '',
    previousName = '',
    cumulative = false
  for (let i = 0; i < rows.length; i++) {
    let line = rows[i],
      s = plain(line)
    if (z && !/\d/.test(s) && /^(KUMULATIF|MALI HAFIZA|DEVIR)($| BILGI| SATIS| TOPLAM)/.test(s))
      cumulative = true
    if (z && /^(GUNLUK|GUN SONU)/.test(s)) cumulative = false
    if (cumulative) continue
    if (/^(?:ARA\s*(?:TUTAR|TOPLAM)|MAL HIZMET TOPLAM TUTARI)\b/.test(s)) continue
    if (vatSummary(s)) {
      const match = numbers(s).at(-1)
      if (match && /,\d\d$/.test(match[0]) && Number.isFinite(cents(match[0]))) tax = cents(match[0])
      continue
    }
    if (
      !z &&
      /BANKA\s*\/\s*KREDI|ISLEM TUTARI|KART HAM|ONAY KODU|BANKA REFERANS|BANKA HESAP|MUSTERI NUSHASI/.test(
        s,
      )
    ) {
      summaryStarted = true
      continue
    }
    if (/MAL HIZMET.*MIKTAR|SIRA NO.*BIRIM FIYAT/.test(s)) summaryStarted = false
    const score = totalRank(s, z)
    if (score) {
      const match =
        numbers(s).at(-1) ||
        (/^[\d.,\s]+( TL)?$/.test(rows[i + 1]) ? numbers(rows[i + 1]).at(-1) : undefined)
      if (score >= rank && match && cents(match[0]) > 0) {
        rank = score
        total = cents(match[0])
        if (!z) summaryStarted = true
      }
      continue
    }
    if (
      z ||
      summaryStarted ||
      /FATURA|SENARYO|OZELLESTIRME|TARIH|VKN|TCKN|VERGI|SAAT|TELEFON|\bTEL\b|ADRES|FIS NO|BELGE NO|ETTN|IS[K]ONTO|INDIRIM|TOPLAM|MATRAH|IBAN|KREDI KART|NAKIT|ODEME|PARA USTU|KUMUL|SIRA NO|MIKTAR|MAL HIZMET|BIRIM FIYAT|^KDV|^%|^\d\d?[./-]\d\d?[./-]\d{2,4}/.test(
        s,
      )
    )
      continue
    if (/^(?:\d+[,.]?\d*\s*(?:KG|AD|ADET|G|LT|L)?\s*)[X×]\s*[\d., ]+(?:TL)?$/.test(s)) {
      pending = s.replace(/\s*[X×].*/, '').trim()
      if (/\d$/.test(pending)) pending += ' ADET'
      continue
    }
    const multiplier = !!pending
    if (pending) {
      line = pending + ' ' + line
      s = plain(line)
      pending = ''
    }
    const values = numbers(s)
    const last = values.at(-1)
    const quantities = Array.from(s.matchAll(qtyFormat)).filter(
      (m) => m[2] !== '×' || !/\d/.test(s[m.index! + m[0].length] || ''),
    )
    const count = multiplier ? quantities[0] : quantities.at(-1)
    if (!last) {
      if (!supplier && i <= 3 && /[A-Z]{2,}/.test(s))
        supplier = line.replace(/^(?:tedarikçi|satıcı)\s*[:\-]?\s*/i, '')
      else previousName = line
      continue
    }
    if (!count && (!/[,.]\d{2}\b/.test(last[0]) || /NO[: ]|MAH\.|CAD\.|SOK\.|WWW\.|@/.test(s))) continue
    if (count && last.index! <= count.index!) continue
    let qty = 1,
      unit = 'adet'
    let name = line.slice(0, last.index)
    if (count) {
      qty = decimal(count[1], 3)
      unit = unitFor(count[2])
      const before = line.slice(0, count.index).trim()
      if (/[A-Z]{2}/.test(plain(before))) name = before
      else
        name = line
          .slice(count.index! + count[0].length, last.index)
          .trim()
          .replace(/^\d+[.,]\d{2}\s+/, '')
          .split(/\s+(?:%|\d+[,.]\d{2}(?=\s|$))/)[0]
    } else if (values.length >= 3) {
      const possible = values.at(-3)!
      if (possible.index! > 0 && /\d[,.]\d{2}/.test(values.at(-2)![0]) && !s.includes('%')) {
        qty = decimal(possible[0], 3)
        name = line.slice(0, possible.index)
      }
    } else if (
      values.length === 2 &&
      !s.includes('%') &&
      /^\D+\s+\d+(?:[,.]\d+)?\s+[\d.,]+(?:\s*TL)?$/.test(s)
    ) {
      qty = decimal(values[0][0], 3)
      name = line.slice(0, values[0].index)
    }
    name = name
      .replace(/^\d+[\s.)-]+/, '')
      .replace(/\s*%+\s*\d+.*$/, '')
      .replace(/\s*[-:×*]+\s*$/, '')
      .trim()
    if (!name && count) name = previousName
    previousName = ''
    if (
      !/[A-Z]{2}/.test(plain(name)) ||
      !qty ||
      /^(?:TOP[K0]|KDV|HESAPLANAN|BANKA|KREDI KART|FIS NO|EKU NO|Z NO|MERSIS)/.test(plain(name))
    )
      continue
    let value = cents(last[0])
    if (count && values.length === 2 && count.index! > 0 && /[X×]\s*\d/.test(s.slice(count.index)))
      value = Math.round(qty * value)
    if (value > 0) items.push({ name, qty, unit, total: value, category: guess(name) })
  }
  return { date: validDate(date) ? date : '', ref, items, total, supplier, tax }
}
