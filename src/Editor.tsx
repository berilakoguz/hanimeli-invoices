import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  Camera,
  ImagePlus,
  RotateCw,
  Trash2,
  Plus,
  Check,
  Paperclip,
  FileText,
  QrCode,
  ScanLine,
  ListPlus,
} from 'lucide-react'
import {
  type Entry,
  type Item,
  type Product,
  type Kind,
  iso,
  validDate,
  isStock,
  outgoing,
  incoming,
  units,
  categories,
  methods,
  costs,
  fold,
  tl,
  decimal,
  cents,
  editAmount,
  keyFor,
} from './model.ts'
import { type Space, picture } from './storage'
import { Field, Choice, Pair } from './ui'
import { parseDocument, guess } from './parser'
import { photo, readPhoto } from './scan'
import type { InvoiceQr } from './invoiceQr'
import { archivePdf, resolveInvoice } from './lookup'
import { pdfIdentity } from './documentMatch'

function draft(i?: Item, min?: number) {
  return {
    name: i?.name || '',
    qty: i ? String(i.qty).replace('.', ',') : '',
    unit: i?.unit || 'adet',
    total: editAmount(i?.total || 0),
    category: i?.category || 'Diğer',
    min: min === undefined ? '' : String(min).replace('.', ','),
  }
}
type Line = ReturnType<typeof draft>
function allocate(lines: Line[], total: number, sum: number) {
  let cumulative = 0,
    assigned = 0
  return lines.map((l) => {
    cumulative += cents(l.total) || 0
    const allocated = Math.round((total * cumulative) / sum)
    const changed = { ...l, total: editAmount(allocated - assigned) || '0' }
    assigned = allocated
    return changed
  })
}
type Props = {
  shared?: File
  kind: Kind
  entry?: Entry
  product?: Product
  products: Product[]
  entries: Entry[]
  space: Space
  save: (entry: Entry, limits: Record<string, number>) => Promise<void>
  dirty: (v: boolean) => void
}
export function Editor({ kind, entry, product, products, entries, space, save, dirty, shared }: Props) {
  const [date, setDate] = useState(entry?.date || iso())
  const [name, setName] = useState(entry?.name || '')
  const [note, setNote] = useState(entry?.note || '')
  const [ref, setRef] = useState(entry?.ref || '')
  const [amount, setAmount] = useState(editAmount(entry?.amount || 0))
  const [method, setMethod] = useState(entry?.method || (kind === 'cost' ? costs[0] : methods[0]))
  const [purchase, setPurchase] = useState(false)
  const [summaryOnly, setSummaryOnly] = useState(!!entry?.unitemized)
  const [qr, setQr] = useState<InvoiceQr>()
  const [tax, setTax] = useState(editAmount(entry?.tax ?? 0))
  const [ettn, setEttn] = useState(entry?.ettn)
  const [status, setStatus] = useState('')
  const [pages, setPages] = useState(0)
  const [archiveSource, setArchiveSource] = useState<Blob>()
  const [archiveStatus, setArchiveStatus] = useState('')
  const pdfFile = useRef<HTMLInputElement>(null)
  const qrCamera = useRef<HTMLInputElement>(null)
  const detailCamera = useRef<HTMLInputElement>(null)
  const find = (i: { name: string; unit: string }) => products.find((p) => p.key === keyFor(i))
  const [lines, setLines] = useState<Line[]>(() =>
    entry?.items.length
      ? entry.items.map((i) => draft(i, find(i)?.min))
      : product
        ? [{ ...draft(product, product.min), qty: '', total: '' }]
        : [draft()],
  )
  const [image, setImage] = useState<string>()
  const [fingerprint, setFingerprint] = useState(entry?.fingerprint)
  const [busy, setBusy] = useState<number | null>(null)
  const [raw, setRaw] = useState('')
  const [detailText, setDetailText] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [zoom, setZoom] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const file = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null)
  const mode = purchase ? 'invoice' : kind
  const deduct = outgoing(mode),
    stock = isStock(mode) && !summaryOnly,
    scan = kind === 'invoice' || kind === 'z'
  const sum = lines.reduce((v, l) => v + (cents(l.total) || 0), 0)
  const total = mode === 'invoice' && !amount && stock ? sum : cents(amount)
  const difference = mode === 'invoice' && stock && isFinite(total) ? total - sum : 0
  const sameDay = entries.filter((e) => e.id !== entry?.id && e.date === date && incoming(e.kind))
  const overlap = incoming(mode) && sameDay.some((e) => e.kind === 'z' || mode === 'z')
  const match = !entry && ettn ? entries.find((e) => e.kind === 'invoice' && e.ettn === ettn) : undefined
  const complete =
    match?.unitemized &&
    stock &&
    match.ref === ref.trim() &&
    match.date === date &&
    match.amount === total
      ? match
      : undefined
  useEffect(() => {
    let mounted = true
    const start = shared ? window.setTimeout(() => void process(shared), 0) : undefined
    if (entry?.fingerprint)
      picture(space, entry).then((img) => {
        if (mounted && !abort.current) setImage(img)
      })
    return () => {
      mounted = false
      window.clearTimeout(start)
      abort.current?.abort()
    }
  }, [])
  function applyText(text: string, code?: InvoiceQr, prefix = '', detail = false) {
    const parsed = parseDocument(text, mode === 'z')
    const amountRead = detail && amount ? cents(amount) : (code?.total ?? parsed.total)
    const vat = detail && tax ? cents(tax) : (code?.tax ?? parsed.tax)
    if (!detail) {
      setDate(code?.date || parsed.date || iso())
      setRef(code?.ref || parsed.ref)
      const id = mode === 'invoice' && !code?.ettn ? pdfIdentity(text, code)?.ettn : undefined
      setEttn(
        code?.ettn || id?.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') || undefined,
      )
      setQr(code)
    }
    if (!detail || !amount) setAmount(editAmount(amountRead))
    if (!detail || !tax)
      setTax(mode === 'invoice' && vat !== undefined && vat <= amountRead ? editAmount(vat) : '')
    let explanation = ''
    if (mode === 'invoice') {
      if (!detail) setName(parsed.supplier)
      const drafts = parsed.items.map((i) => {
        const known = find(i)
        return draft(known ? { ...i, category: known.category, name: known.name } : i, known?.min)
      })
      const net = parsed.items.reduce((n, item) => n + item.total, 0)
      const addTax = !!code && !code.multipleRates && !!vat && net > 0 && net + vat === amountRead
      setLines(!drafts.length ? [draft()] : addTax ? allocate(drafts, amountRead, net) : drafts)
      const generic =
        parsed.items.length === 1 &&
        /^(yiyecek|gida|yemek|hizmet|icecek)$/.test(fold(parsed.items[0].name).replace('ç', 'c'))
      setSummaryOnly(!!amountRead && (!drafts.length || generic))
      if (addTax) explanation = tl(net) + ' mal bedeline ' + tl(vat) + ' KDV eklendi. '
      if (generic)
        explanation = 'Fişte genel bir ürün adı var. Stok takibi için ürünleri ayrıca ekleyebilirsin. '
      if (!drafts.length && amountRead)
        explanation = 'Ürünleri elle ekleyebilir veya sadece alış tutarını kaydedebilirsin. '
      if (code?.multipleRates && drafts.length && net !== amountRead)
        explanation = 'Birden fazla KDV oranı var. Her satırın vergi dahil tutarını kontrol et. '
    }
    setMessage(
      prefix +
        (mode === 'invoice' ? parsed.items.length + ' ürün satırı bulundu. ' : '') +
        explanation +
        (!amountRead ? 'Toplam okunamadı. ' : '') +
        (!detail && !parsed.date && !code ? 'Tarih için bugün seçildi. ' : '') +
        (code && parsed.total && parsed.total !== amountRead
          ? 'Metinle QR tutarı farklı. QR tutarı seçildi. '
          : '') +
        'Kaydetmeden önce belgeyle karşılaştırın.',
    )
  }
  async function process(source: File | string, scanMode: 'full' | 'qr' | 'items' = 'full') {
    if (busy !== null) return
    const onlyQr = scanMode === 'qr',
      detail = scanMode === 'items'
    if (
      detail &&
      lines.some((l) => l.name) &&
      !summaryOnly &&
      !confirm('Yeni çekimde okunan ürünler mevcut ürün satırlarının yerini alsın mı?')
    )
      return
    if (
      !detail &&
      (image || amount || lines.some((l) => l.name)) &&
      typeof source !== 'string' &&
      !confirm('Yeni belge mevcut form alanlarının üzerine yazılsın mı?')
    )
      return
    dirty(true)
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    setError('')
    setBusy(0)
    const isPdf =
      typeof source !== 'string' && (source.type === 'application/pdf' || /\.pdf$/i.test(source.name))
    setStatus(
      isPdf
        ? 'PDF açılıyor…'
        : detail
          ? 'Ürünler okunuyor…'
          : mode === 'invoice'
            ? 'QR aranıyor…'
            : 'Belge hazırlanıyor…',
    )
    try {
      let result
      let origin = ''
      let candidate: Blob | undefined
      if (isPdf) {
        candidate = source
        const { readPdf } = await import('./pdf')
        result = await readPdf(source, ctrl.signal, (s) => {
          if (!ctrl.signal.aborted) setStatus(s)
        })
      } else {
        const pic = await photo(source, typeof source === 'string', mode === 'invoice')
        if (ctrl.signal.aborted) return
        if (onlyQr && !pic.qr && !pic.link) {
          setMessage('Fatura QR kodu okunamadı. Kodu dört köşesiyle yakından çek veya PDF seç.')
          return
        }
        if (
          !detail &&
          space === 'shop' &&
          (pic.qr || (onlyQr && pic.link)) &&
          (!pic.qr || ['TRY', 'TL'].includes(pic.qr.currency))
        ) {
          const lookup = await resolveInvoice(
            pic.qr,
            onlyQr ? pic.link : undefined,
            ctrl.signal,
            (s) => {
              if (!ctrl.signal.aborted) setStatus(s)
            },
          )
          if (ctrl.signal.aborted) return
          if (lookup.doc) {
            result = lookup.doc
            candidate = lookup.downloaded
            origin = lookup.message
          } else if (onlyQr) {
            if (!pic.qr) {
              setMessage(lookup.message)
              return
            }
            origin = lookup.message + 'Kâğıttaki ürünleri yakından çekebilirsin. '
          }
        } else if (onlyQr && space === 'demo') {
          if (!pic.qr) {
            setMessage('PDF indirmek için işletme defterine geç.')
            return
          }
          origin = 'PDF araması için işletme defterine geç. '
        }
        let text = ''
        if (!result && !onlyQr) {
          setStatus(pic.qr ? 'QR okundu · Ürünler aranıyor…' : 'Metin okunuyor…')
          const recognize = (canvas: HTMLCanvasElement) =>
            readPhoto(
              canvas,
              (n) => {
                if (!ctrl.signal.aborted) setBusy(n)
              },
              ctrl.signal,
            )
          try {
            if (pic.table) {
              const cells = await recognize(pic.table)
              if (parseDocument(cells, false).items.length) text = cells
            }
            if (!ctrl.signal.aborted && (!text || (!pic.qr && !detail))) {
              const raw = await recognize(pic.paper || pic.canvas)
              if (text) {
                const header = raw
                  .split('\n')
                  .filter((l) => /fatura no|tarih|ödenecek|toplam|dahil/i.test(l))
                text += '\n' + header.join('\n')
              } else text = raw
            }
          } catch {
            if (!pic.qr) throw Error('OCR')
          }
        }
        result ??= { image: pic.image, fingerprint: pic.fingerprint, text, qr: pic.qr, pages: 0 }
      }
      if (ctrl.signal.aborted) return
      if (result.qr && !['TRY', 'TL'].includes(result.qr.currency)) {
        setMessage('Belge farklı bir para biriminde. Tutarları TL olarak elle girin.')
        return
      }
      if (detail) {
        const parsed = parseDocument(result.text, false)
        if (
          (result.qr?.ettn && ettn && result.qr.ettn !== ettn) ||
          (ref && parsed.ref && fold(parsed.ref) !== fold(ref)) ||
          (ref && result.qr && fold(result.qr.ref) !== fold(ref)) ||
          (amount && result.qr && result.qr.total !== cents(amount))
        ) {
          setMessage(
            'Yeni fotoğraf başka bir belgeye ait görünüyor. Ürünleri aynı faturadan tekrar çek.',
          )
          return
        }
        if (!parsed.items.length) {
          setMessage('Ürünler okunamadı. Ürün adı, miktar ve satır tutarını birlikte çek.')
          return
        }
        setRaw(result.text)
        setDetailText(true)
        applyText(result.text, qr, 'Yakın çekimden ', true)
        return
      }
      setImage(result.image)
      setArchiveStatus('')
      setArchiveSource(
        space === 'shop' && mode === 'invoice' && candidate && pdfIdentity(result.text, result.qr)
          ? candidate
          : undefined,
      )
      setDetailText(false)
      setFingerprint(result.fingerprint)
      setRaw(result.text)
      setPages(result.pages)
      applyText(
        result.text,
        result.qr,
        origin + (result.pages > 1 ? result.pages + ' sayfa tarandı. İlk sayfa görseli saklanır. ' : ''),
      )
    } catch {
      if (!ctrl.signal.aborted)
        setMessage(
          isPdf
            ? 'PDF açılamadı. Şifresiz bir PDF veya belge fotoğrafı seçin.'
            : 'Fotoğraf okunamadı. Daha net bir fotoğraf deneyin veya bilgileri elle girin.',
        )
    } finally {
      if (!ctrl.signal.aborted) setBusy(null)
    }
  }
  async function keepPdf() {
    if (!archiveSource || busy !== null) return
    const ctrl = new AbortController()
    abort.current = ctrl
    setBusy(0)
    setStatus('Arşive ekleniyor…')
    try {
      await archivePdf(archiveSource, ctrl.signal, (s) => {
        if (!ctrl.signal.aborted) setStatus(s)
      })
      if (ctrl.signal.aborted) return
      setArchiveStatus('PDF arşive eklendi. Alış kaydı için formu ayrıca kaydet.')
      setArchiveSource(undefined)
    } catch {
      if (!ctrl.signal.aborted)
        setArchiveStatus('PDF arşive eklenemedi. Dosya boyutunu ve boş alanı kontrol et.')
    } finally {
      if (!ctrl.signal.aborted) setBusy(null)
    }
  }
  function stop() {
    abort.current?.abort()
    setBusy(null)
    setMessage('Tarama durdu. Alanları elle doldurabilirsiniz.')
  }
  function patch(index: number, data: Partial<Line>) {
    setLines((old) => old.map((l, i) => (i === index ? { ...l, ...data } : l)))
  }
  function select(index: number, p: Product) {
    patch(index, { ...draft(p, p.min), qty: lines[index].qty, total: lines[index].total })
  }
  function distribute() {
    setLines(allocate(lines, total, sum))
  }
  async function submit(ev: FormEvent) {
    ev.preventDefault()
    if (saving || busy !== null) return
    setError('')
    try {
      if (!validDate(date) || date > iso()) throw Error('Bugün veya daha önceki bir tarihi seçin.')
      const limits: Record<string, number> = {}
      const items: Item[] = stock
        ? lines.map((l, index) => {
            const qty = decimal(l.qty, 3)
            if (!l.name.trim() || !(qty > 0))
              throw Error(index + 1 + '. ürünün adını ve miktarını kontrol edin.')
            const value = deduct || (!l.total && mode === 'stock') ? 0 : cents(l.total)
            if (!isFinite(value)) throw Error(index + 1 + '. ürün için toplam maliyeti girin.')
            const known = find(l)
            if (deduct && !known) throw Error('Çıkış için mevcut bir ürün seçin.')
            if (!deduct && l.min !== '') limits[keyFor(l)] = decimal(l.min, 3)
            return {
              name: known?.name || l.name.trim(),
              unit: l.unit,
              category: l.category,
              qty,
              total: value,
            }
          })
        : []
      const value = deduct || mode === 'stock' ? 0 : total
      if ((!stock || mode === 'invoice') && !(value > 0)) throw Error('Geçerli bir toplam tutar girin.')
      if (difference) throw Error('Ürün tutarları ile fatura toplamını eşitleyin.')
      if (tax && (!Number.isFinite(cents(tax)) || cents(tax) > value))
        throw Error('KDV tutarını kontrol edin.')
      const title =
        mode === 'z'
          ? 'Gün sonu Z raporu'
          : mode === 'stock' || deduct
            ? items[0].name
            : name.trim() ||
              (mode === 'invoice' ? 'Ürün alışı' : mode === 'sale' ? 'Manuel gelir' : method)
      const record: Entry = {
        id:
          entry?.id || complete?.id || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
        created: entry?.created || complete?.created || Date.now(),
        date,
        kind: mode,
        amount: value,
        name: complete && !name.trim() ? complete.name : title,
        items,
        ref: ref.trim(),
        note: [complete?.note, note.trim()].filter(Boolean).join(' · '),
        method: mode === 'sale' || mode === 'cost' ? method : '',
        image,
        fingerprint,
        unitemized: summaryOnly || undefined,
        ettn,
        tax: tax ? cents(tax) : complete?.tax,
      }
      const others = entries.filter((e) => e.id !== record.id)
      if (ettn && others.some((e) => e.ettn === ettn))
        throw Error('Bu e-fatura zaten kayıtlı. İşlemler ekranından düzenleyebilirsin.')
      if (fingerprint && others.some((e) => e.fingerprint === fingerprint))
        throw Error('Bu fotoğraf zaten kayıtlı. İşlemler ekranından kontrol edin.')
      if (
        record.ref &&
        others.some(
          (e) =>
            e.kind === mode &&
            fold(e.ref) === fold(record.ref) &&
            (mode === 'z' ? e.date === date : fold(e.name) === fold(title)),
        )
      )
        throw Error('Bu belge numarası zaten kayıtlı.')
      if (
        overlap &&
        !confirm(
          'Bu tarihte ' +
            tl(sameDay.reduce((n, e) => n + e.amount, 0)) +
            ' gelir kaydı var. Aynı satışları iki kez saymamak için yalnızca ayrı bir gelir ise onaylayın. Gelir eklensin mi?',
        )
      )
        return
      if (
        mode === 'invoice' &&
        !record.ref &&
        others.some((e) => e.kind === mode && e.date === date && e.amount === value) &&
        !confirm('Aynı gün aynı tutarda alış var. Ayrı bir fatura olarak kaydedilsin mi?')
      )
        return
      if (
        complete &&
        !confirm(
          'Bu faturanın ' +
            tl(complete.amount) +
            ' tutarındaki mevcut alış kaydına ürünler eklensin mi? Gider bir kez sayılacak.',
        )
      )
        return
      setSaving(true)
      await save(record, limits)
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }
  function choose(f: File | undefined) {
    if (f) void process(f)
  }
  return (
    <form className="form" onSubmit={submit} onChange={() => dirty(true)}>
      {scan && (
        <>
          {shared && !image && busy !== null && (
            <p className="notice">
              Paylaşılan {shared.type === 'application/pdf' ? 'PDF' : 'fotoğraf'} içe aktarılıyor.
            </p>
          )}
          <input
            type="file"
            hidden
            accept="image/*"
            capture="environment"
            ref={camera}
            aria-label="Belge kamerası"
            onChange={(e) => {
              choose(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <input
            type="file"
            hidden
            accept="image/*"
            ref={file}
            aria-label="Belge fotoğrafı"
            onChange={(e) => {
              choose(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          {mode === 'invoice' && (
            <>
              <input
                type="file"
                hidden
                accept="application/pdf"
                ref={pdfFile}
                aria-label="PDF fatura"
                onChange={(e) => {
                  choose(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              <input
                type="file"
                hidden
                accept="image/*"
                capture="environment"
                ref={qrCamera}
                aria-label="Fatura QR kamerası"
                onChange={(e) => {
                  const selected = e.target.files?.[0]
                  if (selected) void process(selected, 'qr')
                  e.target.value = ''
                }}
              />
              <input
                type="file"
                hidden
                accept="image/*"
                capture="environment"
                ref={detailCamera}
                aria-label="Ürün tablosu kamerası"
                onChange={(e) => {
                  const selected = e.target.files?.[0]
                  if (selected) void process(selected, 'items')
                  e.target.value = ''
                }}
              />
            </>
          )}
          {image && (
            <div className="preview">
              <button type="button" onClick={() => setZoom(!zoom)}>
                <img className={zoom ? 'zoom' : ''} src={image} alt="Belgeyi büyüt veya küçült" />
              </button>
              {busy === null && (
                <div className="two">
                  <button
                    type="button"
                    disabled={pages > 1}
                    className="link"
                    onClick={() => process(image)}
                  >
                    <RotateCw />
                    Döndür ve tara
                  </button>
                  <button
                    type="button"
                    className="link danger"
                    onClick={() => {
                      setImage(undefined)
                      setFingerprint(undefined)
                      setRaw('')
                      setPages(0)
                      setArchiveSource(undefined)
                      setArchiveStatus('')
                      setQr(undefined)
                      setEttn(undefined)
                      setMessage('')
                      dirty(true)
                    }}
                  >
                    Fotoğrafı kaldır
                  </button>
                </div>
              )}
            </div>
          )}
          {busy !== null ? (
            <div className="notice" role="status">
              {busy < 0 ? 'Tarama başarısız' : busy ? 'Metin okunuyor · %' + busy : status}{' '}
              <button type="button" className="link" onClick={stop}>
                Durdur
              </button>
            </div>
          ) : (
            <div className={mode === 'invoice' ? 'scanChoices' : 'two'}>
              <button className="primary" type="button" onClick={() => camera.current?.click()}>
                <Camera />
                {mode === 'invoice' ? 'Fatura veya fiş çek' : 'Fotoğraf çek'}
              </button>
              <button className="secondary" type="button" onClick={() => file.current?.click()}>
                <ImagePlus />
                {mode === 'invoice' ? 'Galeri' : 'Galeriden seç'}
              </button>
              {mode === 'invoice' && (
                <>
                  <button className="secondary" type="button" onClick={() => pdfFile.current?.click()}>
                    <FileText />
                    PDF seç
                  </button>
                  <button className="secondary" type="button" onClick={() => qrCamera.current?.click()}>
                    <QrCode />
                    QR çek
                  </button>
                </>
              )}
            </div>
          )}
          {qr && (
            <div className="notice">
              <b>
                <QrCode size={17} /> Fatura QR kodu okundu
              </b>
              <Pair title="Ödenecek tutar">{tl(qr.total, true)}</Pair>
              {qr.tax !== undefined && <Pair title="Dahil KDV">{tl(qr.tax, true)}</Pair>}
            </div>
          )}
          {message ? (
            <p className="notice">{message}</p>
          ) : (
            !image && (
              <p className="hint">
                {mode === 'invoice'
                  ? space === 'shop'
                    ? 'QR çek ile arşivdeki veya bağlantıdaki PDF’yi aç. PDF yoksa ürünlerle toplamı aynı kareye sığdır.'
                    : 'Kâğıdı düz bir zemine koy. Ürünler, toplam ve varsa QR aynı karede görünsün.'
                  : 'Belgenin tamamını iyi ışıkta çekin veya aşağıdaki alanları elle doldurun.'}
              </p>
            )
          )}
          {archiveSource && busy === null && (
            <button type="button" className="secondary full" onClick={keepPdf}>
              <FileText />
              PDF’yi arşive ekle
            </button>
          )}
          {archiveStatus && <p className="notice">{archiveStatus}</p>}
          {mode === 'invoice' && busy === null && (image || entry?.unitemized) && (
            <button
              type="button"
              className="secondary full"
              onClick={() => detailCamera.current?.click()}
            >
              <ScanLine />
              Ürünleri yakından çek
            </button>
          )}
          {match && (
            <div className="notice">
              {complete ? (
                <>
                  <ListPlus size={17} /> Bu faturanın tutarı kayıtlı. Onayladığında ürünler aynı kayda
                  eklenecek.
                </>
              ) : match.unitemized ? (
                'Bu belgenin tutarı zaten kayıtlı. Ürünleri eklemek için tutarı ve tarihi mevcut kayıtla eşleştir.'
              ) : (
                'Bu fatura zaten kayıtlı. İşlemler ekranından açabilirsin.'
              )}
            </div>
          )}
          {raw && (
            <details>
              <summary>
                <Paperclip size={15} />
                Okunan metin
              </summary>
              <textarea rows={7} value={raw} onChange={(e) => setRaw(e.target.value)} />
              <button className="link" type="button" onClick={() => applyText(raw, qr, '', detailText)}>
                Alanları metinden doldur
              </button>
            </details>
          )}
        </>
      )}
      <fieldset disabled={busy !== null || saving}>
        {kind === 'stock' && (
          <label className="check">
            <input type="checkbox" checked={purchase} onChange={(e) => setPurchase(e.target.checked)} />
            Alış tutarını giderlere ekle
          </label>
        )}
        {kind === 'stock' && !purchase && (
          <p className="hint">Açılış stoğu veya sayım girişi. Maliyet yalnız stok değerine eklenir.</p>
        )}
        <div className={scan || purchase ? 'two' : ''}>
          <Field label="Tarih" value={date} on={setDate} date required />
          {(scan || purchase) && (
            <Field label="Belge no" value={ref} on={setRef} placeholder="İsteğe bağlı" />
          )}
        </div>
        {mode === 'invoice' && (
          <>
            <Field label="Tedarikçi" value={name} on={setName} placeholder="Firma adı" />
            <div className="two">
              <Field
                label="Fatura toplamı (₺)"
                value={amount}
                on={setAmount}
                numeric
                placeholder={stock && sum ? editAmount(sum) : '0,00'}
                required={!stock}
              />
              <Field label="Dahil KDV (₺)" value={tax} on={setTax} numeric placeholder="İsteğe bağlı" />
            </div>
            {kind === 'invoice' && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={summaryOnly}
                  onChange={(e) => setSummaryOnly(e.target.checked)}
                />
                Yalnızca alış tutarını kaydet
              </label>
            )}
            {summaryOnly && (
              <p className="hint">
                Bu alış giderlere eklenir. Stoğa işlemek için kutunun işaretini kaldırıp ürünleri gir.
              </p>
            )}
          </>
        )}
        {mode === 'sale' && (
          <Choice label="Ödeme yöntemi" value={method} options={methods} on={setMethod} />
        )}
        {mode === 'cost' && <Choice label="Gider türü" value={method} options={costs} on={setMethod} />}
        {(mode === 'sale' || mode === 'cost') && (
          <Field
            label="Başlık"
            value={name}
            on={setName}
            placeholder={mode === 'sale' ? 'Örn. Paket satışları' : 'Örn. Elektrik faturası'}
          />
        )}
        {!stock && mode !== 'invoice' && (
          <Field
            label={mode === 'z' ? 'Günlük satış toplamı (₺)' : 'Tutar (₺)'}
            value={amount}
            on={setAmount}
            numeric
            placeholder="0,00"
            required
          />
        )}
        {overlap && (
          <p className="notice warning">
            Bu günde başka gelir kaydı var. Z raporuna dahil satışları bir kez girin.
          </p>
        )}
        {stock && (
          <>
            <datalist id="product-list">
              {products.map((p) => (
                <option value={p.name} key={p.key}>
                  {p.unit}
                </option>
              ))}
            </datalist>
            {lines.map((l, i) => {
              const matched = find(l)
              const price = cents(l.total) / decimal(l.qty, 3)
              return (
                <div key={i} className="lineitem">
                  <div className="sectionTitle">
                    <h3>{deduct ? 'Ürün seç' : i + 1 + '. Ürün'}</h3>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        className="round danger"
                        aria-label="Satırı sil"
                        onClick={() => {
                          dirty(true)
                          setLines(lines.filter((_, j) => i !== j))
                        }}
                      >
                        <Trash2 size={17} />
                      </button>
                    )}
                  </div>
                  {deduct ? (
                    <select
                      aria-label="Ürün"
                      value={matched?.key || ''}
                      onChange={(e) => {
                        const p = products.find((p) => p.key === e.target.value)
                        if (p) select(i, p)
                      }}
                    >
                      <option value="" disabled>
                        Ürün seçin
                      </option>
                      {products.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.name} · {numQty(p)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <label>
                      Ürün adı
                      <input
                        placeholder="Ürün yaz veya seç"
                        list="product-list"
                        value={l.name}
                        onChange={(e) => {
                          const name = e.target.value,
                            known = products.find((p) => fold(p.name) === fold(name))
                          if (known) select(i, known)
                          else patch(i, { name, category: guess(name), min: '' })
                        }}
                      />
                    </label>
                  )}
                  <div className="two">
                    <Field
                      label={'Miktar' + (deduct ? ' (' + l.unit + ')' : '')}
                      value={l.qty}
                      on={(qty) => patch(i, { qty })}
                      numeric
                      placeholder="0"
                      required
                    />
                    {!deduct && (
                      <Choice
                        label="Birim"
                        value={l.unit}
                        options={units}
                        on={(unit) => patch(i, { unit, min: '' })}
                      />
                    )}
                  </div>
                  {!deduct && (
                    <>
                      <div className="two">
                        <Field
                          label="Satır toplamı (₺)"
                          value={l.total}
                          on={(total) => patch(i, { total })}
                          numeric
                          placeholder={mode === 'stock' ? 'İsteğe bağlı' : '0,00'}
                        />
                        <Field
                          label="Kritik stok sınırı"
                          value={l.min}
                          on={(min) => patch(i, { min })}
                          numeric
                          placeholder={String(matched?.min || 0)}
                        />
                      </div>
                      <Choice
                        label="Kategori"
                        value={l.category}
                        options={categories}
                        on={(category) => patch(i, { category })}
                      />
                      <small>
                        {matched ? 'Stokta ' + numQty(matched) : 'Yeni ürün'}
                        {isFinite(price) && ' · ' + tl(Math.round(price), true) + ' / ' + l.unit}
                      </small>
                    </>
                  )}
                </div>
              )
            })}
            {!deduct && (
              <button type="button" className="secondary" onClick={() => setLines([...lines, draft()])}>
                <Plus />
                Ürün satırı ekle
              </button>
            )}
            {mode === 'invoice' && (
              <>
                <Pair title={lines.length + ' satırın toplamı'}>{tl(sum, true)}</Pair>
                {difference !== 0 && (
                  <div className="notice warning">
                    Fark {tl(difference, true)}. Miktar ve maliyetleri kontrol edin.
                    {sum > 0 && total > 0 && !qr?.multipleRates && (
                      <button type="button" className="link" onClick={distribute}>
                        KDV veya indirimi satırlara orantılı dağıt
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
        <Field label="Not" value={note} on={setNote} placeholder="İsteğe bağlı" />
        {error && (
          <p className="notice warning" role="alert">
            {error}
          </p>
        )}
        <button className="primary full" type="submit">
          <Check />
          {saving
            ? 'Kaydediliyor…'
            : entry
              ? 'Değişiklikleri kaydet'
              : complete
                ? 'Mevcut alışa ürünleri ekle'
                : mode === 'invoice'
                  ? summaryOnly
                    ? 'Alış tutarını kaydet'
                    : 'Alışı ve stoğu kaydet'
                  : 'Kaydet'}
        </button>
      </fieldset>
    </form>
  )
}
function numQty(p: Product) {
  return p.qty.toLocaleString('tr') + ' ' + p.unit
}
