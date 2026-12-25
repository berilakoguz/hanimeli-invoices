import { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  LayoutDashboard,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  Upload,
  PackagePlus,
  PackageMinus,
  MapPin,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import './style.css'
import { actions, ActionList, Sheet, Blank, ProductRow, EntryRow, Pair, Field } from './ui'
import {
  type Book,
  type Kind,
  type Product,
  type Entry,
  type Range,
  iso,
  validDate,
  days,
  shift,
  num,
  labelDate,
  tl,
  types,
  fold,
  between,
  summary,
  recent,
  inventory,
  ratio,
  critical,
  keyFor,
  decimal,
  incoming,
} from './model.ts'
import { load, commit, backup, restore, picture, type Space } from './storage'
import { Hero, Chart, Reports } from './Charts'
import { Editor } from './Editor'
import { pdfData } from './documentMatch'
import { InvoiceArchive } from './InvoiceArchive'

const nav = [
  { title: 'Genel bakış', label: 'Özet', icon: LayoutDashboard },
  { title: 'Stok yönetimi', label: 'Stok', icon: Boxes },
  { title: 'İşlemler', label: 'İşlemler', icon: ArrowLeftRight },
  { title: 'Raporlar', label: 'Raporlar', icon: BarChart3 },
]
type Panel = 'settings' | 'entry' | 'editor' | 'product' | 'range' | 'add' | 'alerts' | 'info' | null
function App() {
  const [book, setBook] = useState<Book>()
  const [space, setSpace] = useState<Space>(localStorage.getItem('space') === 'shop' ? 'shop' : 'demo')
  const [page, setPage] = useState(0)
  const [panel, setPanel] = useState<Panel>(null)
  const [kind, setKind] = useState<Kind>('invoice')
  const [entry, setEntry] = useState<Entry>()
  const [product, setProduct] = useState<Product>()
  const [shared, setShared] = useState<File>()
  const [inbox, setInbox] = useState<File[]>([])
  const [minimum, setMinimum] = useState('')
  const [preview, setPreview] = useState<string>()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [stockFilter, setStockFilter] = useState('')
  const [limit, setLimit] = useState(30)
  const [today, setToday] = useState(iso())
  const [period, setPeriod] = useState(7)
  const [range, setRange] = useState<Range>({ from: shift(today, -6), to: today })
  const [draft, setDraft] = useState(range)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')
  const [startup, setStartup] = useState('')
  const dirty = useRef(false),
    upload = useRef<HTMLInputElement>(null)
  const demo = space === 'demo'
  useEffect(() => {
    const bridge = window.Hanimeli
    if (!bridge?.pendingDocument) return
    let current = ''
    async function receive() {
      const token = bridge?.pendingDocument?.()
      if (!token || token === current || !/^[0-9a-f-]{36}$/.test(token)) return
      current = token
      try {
        const response = await fetch('/incoming/' + token, { cache: 'no-store' })
        if (!response.ok) throw Error()
        const content = await response.blob()
        if (!content.size) throw Error()
        const pdf = await pdfData(content)
        const file = new File([pdf || content], pdf ? 'paylasim.pdf' : 'paylasim.jpg', {
          type: pdf ? 'application/pdf' : 'image/jpeg',
        })
        setInbox((files) => [...files, file])
      } catch {
        setMessage('Belge açılamadı. Dosyayı telefona indirip seç.')
      } finally {
        bridge?.finishDocument?.(token)
      }
    }
    window.addEventListener('hanimeli-share', receive)
    void receive()
    return () => window.removeEventListener('hanimeli-share', receive)
  }, [])
  useEffect(() => {
    if (!book || !inbox.length || panel) return
    setShared(inbox[0])
    setInbox((files) => files.slice(1))
    setEntry(undefined)
    setProduct(undefined)
    setKind('invoice')
    setPanel('editor')
  }, [book, panel, inbox])
  useEffect(() => {
    if (panel !== 'editor' && !inbox.length) setShared(undefined)
  }, [panel, inbox])
  useEffect(() => {
    let live = true
    load(space)
      .then((b) => {
        if (live) setBook(b)
      })
      .catch(() =>
        setStartup('Cihaz depolaması açılamadı. Depolama izinlerini ve boş alanı kontrol edin.'),
      )
    return () => {
      live = false
    }
  }, [space])
  useEffect(() => {
    const timer = setInterval(() => setToday(iso()), 15000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (period) setRange({ from: shift(today, 1 - period), to: today })
  }, [period, today])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 3200)
    return () => clearTimeout(timer)
  }, [message])
  useEffect(() => {
    setFailure('')
    dirty.current = false
  }, [panel])
  useEffect(() => {
    let live = true
    setPreview(undefined)
    if (panel === 'entry' && entry?.fingerprint)
      picture(space, entry).then((img) => {
        if (live) setPreview(img)
      })
    return () => {
      live = false
    }
  }, [panel, entry, space])
  useEffect(() => {
    window.backInApp = () => {
      if (panel) {
        close()
        return true
      }
      if (page) {
        navigate(0)
        return true
      }
      return false
    }
  })
  if (!book) return <div className="loading">{startup || 'Hanımeli Pizza…'}</div>
  const entries = book.entries
  const products = inventory(book)
  const low = products.filter(critical).sort((a, b) => ratio(a) - ratio(b))
  const rows = between(entries, range)
  const totals = summary(rows)
  const previous = summary(
    between(entries, { from: shift(range.from, -days(range)), to: shift(range.from, -1) }),
  )
  const stockValue = products.reduce((n, p) => n + p.total, 0)
  const options = [...new Set(products.map((p) => p.category))]
  const filteredProducts = products.filter(
    (p) =>
      (stockFilter === 'low' ? critical(p) : !stockFilter || stockFilter === p.category) &&
      fold(p.name).includes(fold(query)),
  )
  const filteredRows = rows.filter(
    (e) =>
      (!filter || e.kind === filter) &&
      fold([e.name, e.note, e.ref, e.method, ...e.items.map((i) => i.name)].join(' ')).includes(
        fold(query),
      ),
  )
  function navigate(i: number) {
    setPanel(null)
    setPage(i)
    setQuery('')
    setFilter('')
    setStockFilter('')
    setLimit(30)
    window.scrollTo(0, 0)
  }
  function close() {
    if (
      panel === 'editor' &&
      dirty.current &&
      !confirm('Kaydedilmemiş bilgileri bırakıp çıkmak istiyor musun?')
    )
      return
    setPanel(null)
  }
  function openEditor(k: Kind, e?: Entry, p?: Product) {
    setEntry(e)
    setKind(k)
    setProduct(p)
    setPanel('editor')
  }
  function viewProduct(p: Product) {
    setMinimum(String(p.min).replace('.', ','))
    setProduct(p)
    setPanel('product')
  }
  function viewEntry(e: Entry) {
    setEntry(e)
    setPanel('entry')
  }
  function switchSpace() {
    if (dirty.current && !confirm('Formu kapatıp diğer deftere geçilsin mi?')) return
    const next = demo ? 'shop' : 'demo'
    if (shared) setInbox((files) => [shared, ...files])
    localStorage.setItem('space', next)
    setBook(undefined)
    setSpace(next)
    setPeriod(7)
    navigate(0)
  }
  async function save(next: Book, text: string) {
    const result = await commit(space, next, book!)
    setBook(result)
    setPanel(null)
    setMessage(text)
    setQuery('')
    setFilter('')
    setStockFilter('')
  }
  async function attempt(action: () => Promise<void>) {
    try {
      await action()
    } catch (err) {
      setFailure((err as Error).message || 'Kayıt tamamlanamadı.')
    }
  }
  function showRows(list: Entry[]) {
    return list.length ? (
      list.map((e) => <EntryRow key={e.id} e={e} click={() => viewEntry(e)} />)
    ) : (
      <Blank>Bu seçimde işlem yok.</Blank>
    )
  }
  function showProducts(list: Product[]) {
    return list.length ? (
      list.map((p) => <ProductRow key={p.key} p={p} click={() => viewProduct(p)} />)
    ) : (
      <Blank>
        {!products.length ? 'İlk ürünü stok girişi veya faturayla ekleyin.' : 'Bu seçimde ürün yok.'}
      </Blank>
    )
  }
  const titles: Record<NonNullable<Panel>, string> = {
    settings: 'Ayarlar ve yedekleme',
    entry: entry ? types[entry.kind] : 'İşlem',
    editor: entry ? 'İşlemi düzenle' : actions[kind].label,
    product: product?.name || 'Ürün',
    range: 'Tarih aralığı',
    add: 'Yeni işlem',
    alerts: 'Stok uyarıları',
    info: 'Tutarlar nasıl hesaplanıyor?',
  }
  const dates =
    range.from === range.to
      ? labelDate(range.from, true)
      : labelDate(range.from, range.from.slice(0, 4) !== range.to.slice(0, 4)) +
        ' – ' +
        labelDate(range.to, true)
  const logo = (
    <button className="brand" onClick={() => navigate(0)}>
      <img src="/small.png" alt="" />
      <span>
        Hanımeli Pizza
        <small>
          <MapPin />
          Elmalı, Antalya
        </small>
      </span>
    </button>
  )
  const demoButton = demo && (
    <button className="demo" onClick={() => setPanel('settings')}>
      Örnek veriler <ChevronDown />
    </button>
  )
  return (
    <>
      <aside>
        {logo}
        <nav>
          {nav.map((n, i) => (
            <button key={i} aria-current={page === i ? 'page' : undefined} onClick={() => navigate(i)}>
              <n.icon />
              {n.title}
            </button>
          ))}
        </nav>
        <div className="sideBottom">
          {demo && (
            <div className="sampleBox">
              <h3>Örnek veriler</h3>
              <button onClick={switchSpace}>
                İşletmeme geç <ArrowRight size={15} />
              </button>
            </div>
          )}
          <button className="settings" onClick={() => setPanel('settings')}>
            <Settings />
            Ayarlar
          </button>
        </div>
      </aside>
      <main>
        <div className="inner">
          <header>
            <div className="mobile">{logo}</div>
            <div className="desktop">
              <h1>{nav[page].title}</h1>
              <small>{page === 1 ? 'Güncel stok' : dates}</small>
            </div>
            <div className="headButtons">
              {demoButton}
              <button
                aria-label="Stok uyarıları"
                className="round bell"
                onClick={() => setPanel('alerts')}
              >
                <Bell />
                {!!low.length && <i />}
              </button>
              <button aria-label="Ayarlar" className="round mobile" onClick={() => setPanel('settings')}>
                <Settings />
              </button>
              <button className="primary desktop" onClick={() => setPanel('add')}>
                <Plus />
                İşlem ekle
              </button>
            </div>
          </header>
          {page !== 0 && <h1 className="mobile">{nav[page].title}</h1>}
          {page !== 1 && (
            <div className="range">
              {[1, 7, 30].map((n) => (
                <button className={period === n ? 'chosen' : ''} key={n} onClick={() => setPeriod(n)}>
                  {n === 1 ? 'Bugün' : 'Son ' + n + ' gün'}
                </button>
              ))}
              <button
                aria-label="Tarih aralığı"
                className={!period ? 'chosen custom' : 'custom'}
                onClick={() => {
                  setDraft(range)
                  setPanel('range')
                }}
              >
                <CalendarDays />
                <span>Özel tarih</span>
              </button>
            </div>
          )}
          {!period && page !== 1 && <p className="mobile hint">{dates}</p>}
          {page === 0 && (
            <div className="grid home">
              <Hero totals={totals} previous={previous} info={() => setPanel('info')} />
              <section className="card quickCard">
                <div className="sectionTitle desktop">
                  <h2>Hızlı işlemler</h2>
                </div>
                <ActionList open={openEditor} />
              </section>
              <Chart rows={rows} range={range} open={() => navigate(3)} />
              <section className="card stockcard">
                <div className="sectionTitle">
                  <h2>
                    Kritik stoklar <em>{low.length}</em>
                  </h2>
                  <button
                    className="link"
                    onClick={() => {
                      navigate(1)
                      setStockFilter('low')
                    }}
                  >
                    Tümü <ChevronRight />
                  </button>
                </div>
                {low.length ? (
                  showProducts(low.slice(0, 3))
                ) : (
                  <Blank>
                    {products.length ? 'Tüm ürünler stok sınırının üzerinde.' : 'Henüz stok kaydı yok.'}
                  </Blank>
                )}
              </section>
              <section className="card recent">
                <div className="sectionTitle">
                  <h2>Son işlemler</h2>
                  <button className="link" onClick={() => navigate(2)}>
                    Tümü <ChevronRight />
                  </button>
                </div>
                {showRows(rows.slice(0, 5))}
              </section>
            </div>
          )}
          {page === 1 && (
            <>
              <div className="stats">
                <div>
                  <small>Stok değeri</small>
                  <b>{tl(stockValue)}</b>
                </div>
                <div>
                  <small>Ürün</small>
                  <b>{products.length}</b>
                </div>
                <div>
                  <small>Kritik</small>
                  <b className="warn">{low.length}</b>
                </div>
              </div>
              <div className="tools">
                <button className="primary" onClick={() => openEditor('stock')}>
                  <PackagePlus />
                  Stok ekle
                </button>
                <button
                  className="secondary"
                  disabled={!products.length}
                  onClick={() => openEditor('use')}
                >
                  <PackageMinus />
                  Stok çıkışı
                </button>
              </div>
            </>
          )}
          {(page === 1 || page === 2) && (
            <section className="card records">
              <div className="tools">
                <label className="search">
                  <Search />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={page === 1 ? 'Ürün ara' : 'İşlem veya ürün ara'}
                  />
                </label>
                {page === 1 ? (
                  <select
                    aria-label="Ürün filtrele"
                    value={stockFilter}
                    onChange={(e) => setStockFilter(e.target.value)}
                  >
                    <option value="">Tüm ürünler</option>
                    <option value="low">Kritik stok</option>
                    {options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : (
                  <select
                    aria-label="İşlem filtrele"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option value="">Tüm işlemler</option>
                    {Object.entries(types).map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {page === 1 ? showProducts(filteredProducts) : showRows(filteredRows.slice(0, limit))}
              {page === 2 && filteredRows.length > limit && (
                <button className="secondary full" onClick={() => setLimit(limit + 30)}>
                  Daha fazla göster
                </button>
              )}
            </section>
          )}
          {page === 3 && <Reports rows={rows} range={range} info={() => setPanel('info')} />}
        </div>
      </main>
      <nav className="mobile bottom">
        {nav.map((n, i) => (
          <button key={i} aria-current={page === i ? 'page' : undefined} onClick={() => navigate(i)}>
            <n.icon />
            {n.label}
          </button>
        ))}
        <button aria-label="Yeni işlem" className="fab" onClick={() => setPanel('add')}>
          <Plus />
        </button>
      </nav>
      {panel && (
        <Sheet key={panel} title={titles[panel]} close={close}>
          {panel === 'add' && <ActionList open={openEditor} all />}
          {panel === 'editor' && (
            <>
              {!!inbox.length && (
                <p className="notice">Paylaşılan yeni belge bu ekran kapandığında açılacak.</p>
              )}
              {demo && (
                <div className="demoNote">
                  Örnek deftere kayıt{' '}
                  <button className="link" onClick={switchSpace}>
                    İşletmeme geç <ArrowRight />
                  </button>
                </div>
              )}
              <Editor
                shared={shared}
                kind={kind}
                entry={entry}
                product={product}
                entries={entries}
                products={products}
                space={space}
                dirty={(v) => (dirty.current = v)}
                save={async (record, limits) => {
                  await save(
                    {
                      ...book,
                      entries: [record, ...entries.filter((e) => e.id !== record.id)].sort(recent),
                      limits: { ...book.limits, ...limits },
                    },
                    'İşlem kaydedildi.',
                  )
                  if (record.date < range.from || record.date > range.to) {
                    setPeriod(0)
                    setRange({ from: record.date, to: record.date })
                  }
                }}
              />
            </>
          )}
          {panel === 'alerts' && (
            <div>{low.length ? showProducts(low) : <Blank>Aktif stok uyarısı yok.</Blank>}</div>
          )}
          {panel === 'range' && (
            <div className="form">
              <Field
                date
                label="Başlangıç"
                value={draft.from}
                on={(from) => setDraft({ ...draft, from })}
              />
              <Field date label="Bitiş" value={draft.to} on={(to) => setDraft({ ...draft, to })} />
              <button
                className="primary"
                onClick={() => {
                  if (
                    !validDate(draft.from) ||
                    !validDate(draft.to) ||
                    draft.from > draft.to ||
                    draft.to > today
                  )
                    return setFailure('Bugün veya öncesinde biten geçerli bir aralık seçin.')
                  setRange(draft)
                  setPeriod(0)
                  close()
                }}
              >
                Uygula
              </button>
            </div>
          )}
          {panel === 'product' && product && (
            <div className="form">
              <Pair title="Mevcut miktar">
                {num(product.qty)} {product.unit}
              </Pair>
              <Pair title="Stok değeri">{tl(product.total, true)}</Pair>
              <Pair title="Ortalama birim maliyet">
                {product.qty ? tl(Math.round(product.total / product.qty), true) : '—'}
              </Pair>
              <div className="two">
                <button className="primary" onClick={() => openEditor('stock', undefined, product)}>
                  Stok ekle
                </button>
                <button
                  className="secondary"
                  disabled={!product.qty}
                  onClick={() => openEditor('use', undefined, product)}
                >
                  Çıkış yap
                </button>
              </div>
              <button
                className="link danger"
                disabled={!product.qty}
                onClick={() => openEditor('waste', undefined, product)}
              >
                Fire kaydı oluştur
              </button>
              <div className="tools min">
                <Field
                  label={'Kritik sınır (' + product.unit + ')'}
                  value={minimum}
                  on={setMinimum}
                  numeric
                />
                <button
                  className="secondary"
                  onClick={() =>
                    attempt(() =>
                      save(
                        { ...book, limits: { ...book.limits, [product.key]: decimal(minimum, 3) } },
                        'Stok sınırı güncellendi.',
                      ),
                    )
                  }
                >
                  <Check />
                  Güncelle
                </button>
              </div>
              <h3>Ürün geçmişi</h3>
              <div>
                {showRows(entries.filter((e) => e.items.some((i) => keyFor(i) === product.key)))}
              </div>
            </div>
          )}
          {panel === 'entry' && entry && (
            <div className="form detail">
              <h2>{entry.name}</h2>
              <Pair title="Tarih">{labelDate(entry.date, true)}</Pair>
              {entry.ref && <Pair title="Belge no">{entry.ref}</Pair>}
              {entry.tax !== undefined && <Pair title="Dahil KDV">{tl(entry.tax, true)}</Pair>}
              {entry.unitemized && (
                <p className="notice">
                  Yalnızca alış tutarı kaydedildi. Stok için Düzenle ile ürünleri ekleyebilirsin.
                </p>
              )}
              {entry.method && (
                <Pair title={incoming(entry.kind) ? 'Ödeme' : 'Kategori'}>{entry.method}</Pair>
              )}
              {entry.items.map((i, j) => (
                <Pair title={i.name} key={j}>
                  {num(i.qty)} {i.unit}
                  {i.total > 0 ? ' · ' + tl(i.total) : ''}
                </Pair>
              ))}
              {entry.amount > 0 && <Pair title="Toplam">{tl(entry.amount, true)}</Pair>}
              {entry.note && <p>{entry.note}</p>}
              {preview && <img src={preview} alt="Arşivlenen belge" />}
              <div className="two">
                <button className="secondary" onClick={() => openEditor(entry.kind, entry)}>
                  <Pencil />
                  Düzenle
                </button>
                <button
                  className="secondary danger"
                  onClick={() => {
                    if (confirm('İşlem, belgesi ve stok etkisi silinsin mi?'))
                      void attempt(() =>
                        save(
                          { ...book, entries: entries.filter((e) => e.id !== entry.id) },
                          'İşlem silindi.',
                        ),
                      )
                  }}
                >
                  <Trash2 />
                  Sil
                </button>
              </div>
            </div>
          )}
          {panel === 'info' && (
            <div className="form">
              <Pair title="Dönem">{dates}</Pair>
              <Pair title="Önceki dönem geliri">{tl(previous.sales)}</Pair>
              <p>
                Gelir, Z raporları ve elle eklenen satışların toplamıdır. Yüzde değişim, hemen önceki
                eşit uzunluktaki dönemle hesaplanır.
              </p>
              <p>
                Gider, ürün alışları ve elle girilen giderlerden oluşur. Açılış stoğu, tüketim ve fire
                ayrıca gider yazılmaz.
              </p>
              <p>
                Gelirden dönem giderleri çıkarılır. Stokta kalan malzemelerin tüm alış bedeli dahil
                olduğu için bu fark net kârı göstermez.
              </p>
              <p>
                Stok miktarları faturalarla ve manuel hareketlerle değişir. Z raporu yalnızca geliri
                günceller. Kullanım ve fire, hareketli ortalama maliyetle stoktan düşer.
              </p>
            </div>
          )}
          {panel === 'settings' && (
            <div className="form">
              <h3>{demo ? 'Örnek defter' : 'Hanımeli Pizza · İşletme defteri'}</h3>
              <p>
                {demo
                  ? 'Deneme kayıtları ayrı tutulur. Kendi faturaların ve stokların için işletme defterine geç.'
                  : 'İşletme kayıtları ve fotoğrafları bu cihazda saklanır. Uygulamayı veya tarayıcı verilerini silmeden önce yedek al.'}
              </p>
              <button className="primary" onClick={switchSpace}>
                {demo ? 'İşletmeme geç' : 'Örnek verileri aç'}
                <ArrowRight />
              </button>
              {!demo && <InvoiceArchive />}
              <h3>Veri yönetimi</h3>
              <p className="hint">
                {entries.length} işlem · {products.length} ürün. Yedek dosyası bu defterdeki belge
                fotoğraflarını da içerir.
              </p>
              <button className="secondary" onClick={() => attempt(() => backup(space, book))}>
                <Download />
                Yedek al
              </button>
              <button className="secondary" onClick={() => upload.current?.click()}>
                <Upload />
                Yedekten geri yükle
              </button>
              <input
                type="file"
                accept=".json,application/json"
                hidden
                ref={upload}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f)
                    void attempt(async () => {
                      const next = await restore(f, space)
                      if (
                        confirm(
                          'Mevcut defter, yedekteki ' +
                            next.entries.length +
                            ' işlemle değiştirilsin mi? Bu işlem geri alınamaz.',
                        )
                      )
                        await save(
                          { ...next, entries: next.entries.sort(recent) },
                          'Yedek geri yüklendi.',
                        )
                    })
                }}
              />
              <button className="link" onClick={() => setPanel('info')}>
                Hesaplama yöntemi <ChevronRight />
              </button>
            </div>
          )}
          {failure && (
            <p className="notice warning" role="alert">
              {failure}
            </p>
          )}
        </Sheet>
      )}
      {message && (
        <div className="toast" role="status">
          <Check />
          {message}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && !window.Hanimeli && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('/sw.js').catch(() => console.warn('Çevrimdışı önbellek kurulamadı.'))
