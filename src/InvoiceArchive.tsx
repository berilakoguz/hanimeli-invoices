import { useEffect, useRef, useState } from 'react'
import { FolderOpen, Files, Link2Off, Trash2 } from 'lucide-react'
import { archived, archivePdf, clearArchive, forgetFolder } from './lookup'

export function InvoiceArchive() {
  const [folder, setFolder] = useState(window.Hanimeli?.pdfFolder?.() || '')
  const [count, setCount] = useState(0)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const scan = useRef<AbortController | null>(null)
  useEffect(() => {
    void archived()
      .then(setCount)
      .catch(() => setStatus('PDF arşivi açılamadı.'))
    function linked() {
      forgetFolder()
      const name = window.Hanimeli?.pdfFolder?.() || ''
      setFolder(name)
      setStatus(
        name
          ? 'Klasör bağlandı. Artık Fatura tara → QR çek ile arayabilirsin.'
          : 'Klasör bağlantısı kaldırıldı.',
      )
    }
    window.addEventListener('hanimeli-folder', linked)
    return () => {
      scan.current?.abort()
      window.removeEventListener('hanimeli-folder', linked)
    }
  }, [])
  async function add(files: File[]) {
    if (!files.length || busy) return
    const ctrl = new AbortController()
    scan.current = ctrl
    setBusy(true)
    let success = 0,
      failed = 0
    try {
      for (const [i, file] of files.entries()) {
        if (ctrl.signal.aborted) break
        const prefix = i + 1 + ' / ' + files.length + ' · '
        setStatus(prefix + 'Belge kontrol ediliyor…')
        try {
          await archivePdf(file, ctrl.signal, (s) => {
            if (!ctrl.signal.aborted) setStatus(prefix + s)
          })
          success++
        } catch {
          if (!ctrl.signal.aborted) failed++
        }
      }
      setCount(await archived())
      setStatus(
        (ctrl.signal.aborted ? 'Durduruldu. ' : '') +
          success +
          ' PDF işlendi. ' +
          (failed ? failed + ' PDF açılamadı veya fatura bilgileri eksik. ' : '') +
          'Aynı belge arşivde bir kez saklanır.',
      )
    } catch {
      setStatus('Arşiv açılamadı. Cihazda boş alan olduğunu kontrol et.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="lineitem">
      <h3>Fatura arşivi</h3>
      <p className="hint">
        QR çektiğinde ürünleri bulmak için bu PDF’ler aranır. Arşive eklemek stok ve gider kaydı
        oluşturmaz.
      </p>
      {window.Hanimeli?.choosePdfFolder && (
        <>
          <p>
            {folder ? (
              <>
                <b>Bağlı klasör</b> · {folder}
              </>
            ) : (
              'WhatsApp Documents veya faturalarını kaydettiğin klasörü seç. Yalnızca seçilen klasördeki PDF’ler okunur.'
            )}
          </p>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => window.Hanimeli?.choosePdfFolder?.()}
          >
            <FolderOpen />
            {folder ? 'Klasörü değiştir' : 'PDF klasörünü bağla'}
          </button>
          {folder && (
            <button
              className="link"
              disabled={busy}
              onClick={() => window.Hanimeli?.unlinkPdfFolder?.()}
            >
              <Link2Off size={16} /> Bağlantıyı kaldır
            </button>
          )}
        </>
      )}
      <p>
        <b>{count} PDF</b> · Elle eklenen kopyalar yedeğe dahil edilmez. Birden fazla dosya seçebilirsin.
      </p>
      <input
        hidden
        ref={input}
        type="file"
        multiple
        accept="application/pdf"
        aria-label="PDF arşivi"
        onChange={(e) => {
          void add(Array.from(e.target.files || []))
          e.target.value = ''
        }}
      />
      {!busy ? (
        <button className="secondary" onClick={() => input.current?.click()}>
          <Files />
          PDF’leri ekle
        </button>
      ) : (
        <button className="link" onClick={() => scan.current?.abort()}>
          Durdur
        </button>
      )}
      {!!count && !busy && (
        <button
          className="link danger"
          onClick={async () => {
            if (!confirm('Arşiv kopyaları silinsin mi? Orijinal dosyalar ve defter kayıtları korunur.'))
              return
            try {
              await clearArchive()
              setCount(0)
              setStatus('Arşiv boşaltıldı.')
            } catch {
              setStatus('Arşiv boşaltılamadı.')
            }
          }}
        >
          <Trash2 size={16} /> Arşivi boşalt
        </button>
      )}
      {status && (
        <p className="notice" role="status">
          {status}
        </p>
      )}
    </section>
  )
}
