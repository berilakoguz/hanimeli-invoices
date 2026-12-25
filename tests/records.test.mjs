import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDocument } from '../src/parser.ts'
import { cents, decimal, inventory, summary, validate, sample, empty } from '../src/model.ts'

test('Türkçe tutarlar ve kesirli stok', () => {
  assert.equal(cents('1.234,56'), 123456)
  assert.equal(cents('1250.75'), 125075)
  assert.equal(decimal('0,125', 3), 0.125)
  assert.ok(Number.isNaN(cents('1,1,1')))
})
test('Z raporunda tahsilat ve kümülatif KDV satırlarını atlar', () => {
  const report = parseDocument(
    'Z NO: 0241\n25/12/2026\nNAKİT 123,00\nSATIŞ TOPLAMI *2.370,75\nTOPLAM KDV 31,00\nKÜMÜLATİF\nSATIŞ TOPLAMI 876.543,77',
    true,
  )
  assert.equal(report.total, 237075)
  assert.equal(report.date, '2026-12-25')
  assert.equal(report.ref, '0241')
  assert.equal(report.items.length, 0)
})
test('Fatura ürün satırları, belge numarası ve vergili toplam', () => {
  const invoice = parseDocument(
    'MERT GIDA\nFATURA NO: E202601\n1 KAŞAR 2,5 KG 200,00 TL %1 5,00 500,00 TL\nAYRAN 10 ADET 200,00\nARA TOPLAM 700,00\nÖDENECEK TUTAR 707,00',
    false,
  )
  assert.equal(invoice.supplier, 'MERT GIDA')
  assert.equal(invoice.ref, 'E202601')
  assert.equal(invoice.total, 70700)
  assert.deepEqual(
    invoice.items.map((p) => [p.name, p.qty, p.unit, p.total]),
    [
      ['KAŞAR', 2.5, 'kg', 50000],
      ['AYRAN', 10, 'adet', 20000],
    ],
  )
})
test('Fişlerde ayrı miktar satırı ve çarpan', () => {
  const doc = parseDocument(
    'Market\n2 X 10,00\nSÜT %1 *20,00\nPEYNİR 3 x 60,00\nAYRAN 5 125,00\nTOPLAM *325,00',
    false,
  )
  assert.deepEqual(
    doc.items.map((p) => [p.name, p.qty, p.total]),
    [
      ['SÜT', 2, 2000],
      ['PEYNİR', 3, 18000],
      ['AYRAN', 5, 12500],
    ],
  )
})
test('Örnek defterde stok ve tutar bütünlüğü', () => {
  const book = sample('2026-12-25')
  validate(book)
  assert.equal(inventory(book).length, 10)
  assert.equal(inventory(book).filter((p) => p.qty <= p.min).length, 3)
})
test('Stok hareketleri iki kere gider yazılmaz ve eksik stok engellenir', () => {
  const book = empty()
  function add(kind, qty, total) {
    const name = 'Un'
    const id = String(book.entries.length)
    book.entries.push({
      name,
      id,
      kind,
      created: book.entries.length,
      date: '2026-12-25',
      ref: '',
      method: '',
      note: '',
      amount: kind === 'invoice' ? total : 0,
      items: [{ name, qty, unit: 'kg', total, category: 'Kuru gıda' }],
    })
  }
  add('stock', 2, 2000)
  add('invoice', 3, 6000)
  add('waste', 1, 0)
  validate(book)
  assert.equal(inventory(book)[0].qty, 4)
  assert.equal(inventory(book)[0].total, 6400)
  assert.equal(summary(book.entries).spend, 6000)
  add('use', 4.5, 0)
  assert.throws(() => validate(book), /yetersiz/)
})
