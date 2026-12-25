import test from 'node:test'
import assert from 'node:assert/strict'
import { parseQr, pdfLink } from '../src/invoiceQr.ts'
import { parseDocument } from '../src/parser.ts'
import { matches, pdfIdentity, pdfData } from '../src/documentMatch.ts'

const ettn = '01234567-8901-4321-8432-111122223333'
const values = {
  no: 'PDF2026000000007',
  senaryo: 'EARSIVFATURA',
  tarih: '2026-01-11',
  ettn,
  parabirimi: 'TRY',
  odenecek: '240.0',
  'hesaplanankdv(20)': '40.00',
}
const code = parseQr(JSON.stringify(values))
const text = [
  'Test işletmesi',
  'Sipariş Tarihi 09-01-2026',
  'FATURA TARİHİ: 11- 01- 2026',
  'FATURA NO: ' + values.no,
  'ETTN: ' + ettn.toUpperCase(),
  'SIRA AÇIKLAMA MİKTAR BİRİM FİYAT KDV ORANI KDV TUTARI TUTAR',
  '1 Kapaklı Kutu 50 Adet 123456, tek boy 2,0 Adet 100,00TL %20,00 40,00TL 240,00TL',
  'ARA TUTAR 200,00TL',
  'HESAPLANAN KDV(%20.0) 40,00TL',
  'TOPLAM TUTAR 240,00TL',
  'ÖDENECEK TUTAR 240,00TL',
].join('\n')
test('Paket içeriği ve ara tutar ayrı bir hareket oluşturmaz', () => {
  const doc = parseDocument(text, false)
  assert.equal(doc.date, values.tarih)
  assert.equal(doc.total, 24000)
  assert.equal(doc.tax, 4000)
  assert.deepEqual(
    doc.items.map((x) => [x.name, x.qty, x.total]),
    [['Kapaklı Kutu 50 Adet 123456, tek boy', 2, 24000]],
  )
})
test('Metin veya gömülü QR ile eşleşir, tutarsız belgeyi reddeder', () => {
  const id = pdfIdentity(text)
  assert.ok(matches(code, id))
  assert.ok(matches(code, pdfIdentity(text, code)))
  for (const change of [
    { date: '2026-01-12' },
    { ref: 'PDF2026000000008' },
    { total: 24001 },
    { ettn: '' },
    { ettn: 'c'.repeat(32) },
  ])
    assert.ok(!matches(code, { ...id, ...change }))
  assert.ok(!matches({ ...code, currency: 'USD' }, id))
  assert.ok(!pdfIdentity(text.replace('ÖDENECEK TUTAR 240', 'ÖDENECEK TUTAR 241'), code))
  assert.ok(!pdfIdentity(text.replace('11- 01-', '12- 01-'), code))
  assert.ok(!pdfIdentity(text.replace(values.no, 'PDF2026000000077'), code))
  assert.ok(!pdfIdentity(text + '\nETTN: ' + 'b'.repeat(32), code))
  assert.ok(!pdfIdentity(text + '\nFATURA NO: XYZ2026000000008'))
  assert.ok(!pdfIdentity('Rastgele bir PDF'))
})
test('Sadece açık HTTPS adresi veya fatura QR içindeki PDF bağlantısı seçilir', () => {
  const href = 'https://efatura.example.com/download?id=238'
  assert.equal(pdfLink(href + '#page=5'), href)
  assert.equal(pdfLink(JSON.stringify({ ...values, pdfUrl: href })), href)
  for (const untrusted of [
    JSON.stringify(values),
    JSON.stringify({ pdfUrl: href }),
    'file:///etc/abc',
    'http://example.com/a.pdf',
    'https://user:pass@example.com/a',
    'https://127.0.0.1/a',
    'https://[::1]/b',
    'https://printer.local/file',
    'https://host.example.com:8443/a',
    'https://host.example.com/a\\b',
  ])
    assert.equal(pdfLink(untrusted), undefined)
})
test('Paylaşımda MIME içine sarılan PDF aynen ayrılır, HTML reddedilir', async () => {
  const body = '%PDF-1.7\nsample\n%%EOF'
  const file = new Blob([
    '--abc\r\nContent-Disposition: form-data; name="file"\r\nContent-Type: application/pdf\r\n\r\n',
    body,
    '\r\n--abc--',
  ])
  assert.equal(await (await pdfData(file)).text(), body)
  assert.equal(await pdfData(new Blob(['<html>%PDF-</html>'])), undefined)
  assert.equal(
    await pdfData(new Blob(['--abc\r\nContent-Type: application/pdf\r\nnot a document'])),
    undefined,
  )
})
