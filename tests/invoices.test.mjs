import test from 'node:test'
import assert from 'node:assert/strict'
import { parseQr } from '../src/invoiceQr.ts'
import { parseDocument } from '../src/parser.ts'
import { empty, validate, inventory, summary } from '../src/model.ts'

test('Markette paket hacmi ile satın alınan adet ayrılır', () => {
  const doc = parseDocument(
    'MARKET\n3 x 45,00\nSÜT 1L %1 *135,00\n2 ADET X 35,00\nTEREYAĞ 250 G %1 *70,00\nTOPKDV 2,03\nTOPLAM 205,00',
    false,
  )
  assert.deepEqual(
    doc.items.map((i) => [i.name, i.qty, i.unit, i.total]),
    [
      ['SÜT 1L', 3, 'adet', 13500],
      ['TEREYAĞ 250 G', 2, 'adet', 7000],
    ],
  )
  assert.equal(doc.tax, 203)
  assert.equal(doc.total, 20500)
})

const fields = {
  senaryo: 'EARSIVFATURA',
  no: 'TST2026000000001',
  tarih: '2026-03-20',
  parabirimi: 'TRY',
  malhizmettoplam: '120.00',
  vergidahil: '132.00',
  odenecek: '132',
  'hesaplanankdv(10)': '12',
}

test('QR ödeme toplamını kullanır, matrahı ve KDV tutarlarını ayırır', () => {
  const invoice = parseQr(JSON.stringify(fields))
  assert.equal(invoice.total, 13200)
  assert.equal(invoice.tax, 1200)
  assert.equal(invoice.date, fields.tarih)
  assert.equal(invoice.ref, fields.no)
  const multiple = parseQr(
    JSON.stringify({ ...fields, 'hesaplanankdv(20)': '9.50', odenecek: '141.50' }),
  )
  assert.equal(multiple.tax, 2150)
  assert.equal(multiple.multipleRates, true)
  assert.equal(parseQr('https://example.org'), undefined)
  assert.equal(parseQr('{"odenecek":"12"}'), undefined)
})
test('KDV ve POS satırlarını ürün veya toplam olarak kaydetmez', () => {
  for (const heading of ['TOPKDV', 'TOPKOY', 'TOP. K.D.V.', 'TOPLAM KDV', 'HESAPLANAN KDV (%10)']) {
    const receipt = parseDocument(
      [
        'DÜKKAN',
        'PİDE X10 *110 00',
        heading + ' *10,00',
        'TOPLAM *110 ,00',
        'BANKA/KREDİ KARTI *110,00',
        'POS 110.00 TL',
        'EKÜ NO: 123 50,00',
      ].join('\n'),
      false,
    )
    assert.equal(receipt.total, 11000)
    assert.equal(receipt.tax, 1000)
    assert.deepEqual(
      receipt.items.map((i) => [i.name, i.total]),
      [['PİDE', 11000]],
    )
    assert.equal(parseDocument(heading + ' 10,00', false).total, 0)
  }
})
test('Ölçüler miktar olarak ayrıştırılmaz', () => {
  const doc = parseDocument('28*28*5 KUTU | 50Adet 8,00 TL 80,00 TL 400,00 TL', false)
  assert.equal(doc.items[0].name, '28×28×5 KUTU')
  assert.equal(doc.items[0].qty, 50)
  assert.equal(doc.items[0].total, 40000)
})
test('Ürün eklenince önceki alış tutarı bir kez sayılır', () => {
  const book = empty()
  const e = {
    id: 'a',
    kind: 'invoice',
    created: 1,
    name: 'Market',
    date: fields.tarih,
    ref: fields.no,
    note: '',
    method: '',
    amount: 13200,
    items: [],
    unitemized: true,
    tax: 1200,
  }
  book.entries.push(e)
  validate(book)
  assert.equal(inventory(book).length, 0)
  assert.equal(summary(book.entries).purchases, 13200)
  delete e.unitemized
  e.items = [{ name: 'Un', category: 'Kuru gıda', qty: 3, unit: 'kg', total: 13200 }]
  validate(book)
  assert.equal(summary(book.entries).purchases, 13200)
  assert.equal(inventory(book)[0].qty, 3)
})
