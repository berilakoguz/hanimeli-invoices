import { useState, useEffect, useRef, useId } from 'react'
import { ArrowDownRight, ArrowUpRight, ChevronRight, Info, Download } from 'lucide-react'
import {
  type Entry,
  type Range,
  tl,
  num,
  summary,
  days,
  day,
  labelDate,
  shift,
  between,
  types,
} from './model.ts'
import { Blank, Pair } from './ui'
import { csv } from './storage'

type Totals = ReturnType<typeof summary>
export function Hero({
  totals,
  previous,
  info,
}: {
  totals: Totals
  previous: Totals
  info: () => void
}) {
  const delta = previous.sales ? Math.round(1000 * (totals.sales / previous.sales - 1)) / 10 : null
  const wide =
    tl(totals.sales, true).length > 11 ||
    Math.max(tl(totals.spend).length, tl(totals.balance).length) > 10
  return (
    <section className={'hero' + (wide ? ' wide' : '')}>
      <div className="pizza" />
      <div className="heroText">
        <button className="heroHeading" onClick={info}>
          Toplam gelir <Info size={15} />
        </button>
        <strong className={wide ? 'big' : ''}>{tl(totals.sales, true)}</strong>
        {delta !== null && (
          <button onClick={info} className="change">
            <em className={delta < 0 ? 'down' : ''}>
              {delta >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}%{num(Math.abs(delta))}
            </em>{' '}
            önceki döneme göre
          </button>
        )}
      </div>
      <div
        className={
          'heroBottom' +
          (Math.max(tl(totals.spend).length, tl(totals.balance).length) > 9 ? ' long' : '')
        }
      >
        <div>
          <span>
            <i className="point orange" />
            Toplam gider
          </span>
          <b>{tl(totals.spend)}</b>
        </div>
        <div>
          <span>
            <i className="point green" />
            Gelir − gider
          </span>
          <b>{tl(totals.balance)}</b>
        </div>
      </div>
    </section>
  )
}
function curve(points: number[][]) {
  let d = 'M' + points[0].join(' ')
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1],
      [a, b] = points[i]
    const mid = (a + x) / 2
    d += ' C' + mid + ' ' + y + ' ' + mid + ' ' + b + ' ' + a + ' ' + b
  }
  return d
}
function axis(v: number) {
  const l = v / 100
  return l >= 1000000 ? num(l / 1000000) + ' mn' : l >= 1000 ? num(l / 1000) + ' bin' : num(l)
}
export function Chart({ rows, range, open }: { rows: Entry[]; range: Range; open?: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState(300)
  const [cursor, setCursor] = useState(-1)
  const id = useId().replace(/[^a-z0-9]/gi, '')
  useEffect(() => {
    const ro = new ResizeObserver((info) => setSize(Math.round(info[0].contentRect.width)))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])
  useEffect(() => setCursor(-1), [range.from, range.to])
  const count = days(range),
    chunks = Math.ceil(count / 31)
  const bins = Array.from({ length: Math.ceil(count / chunks) }, (_, i) => {
    const from = shift(range.from, i * chunks),
      to = shift(range.from, Math.min(count - 1, (i + 1) * chunks - 1))
    const label =
      count <= 7
        ? day(from).toLocaleDateString('tr', { weekday: 'short' })
        : day(from).toLocaleDateString('tr', { day: '2-digit', month: '2-digit' })
    return { ...summary(between(rows, { from, to })), label, from, to }
  })
  const max = Math.max(100, ...bins.map((b) => Math.max(b.sales, b.spend)))
  const power = 10 ** Math.floor(Math.log10(max / 4))
  const step = Math.ceil(max / (power * 4)) * power
  const top = 4 * step
  const left = Math.max(35, axis(top).length * 6 + 10),
    right = size - 17,
    bottom = 164
  const x = (i: number) => left + ((right - left) * i) / (bins.length - 1)
  const y = (v: number) => bottom - ((bottom - 14) * v) / top
  const selected = bins[cursor]
  const skip = Math.ceil(
    (bins.length - 1) / Math.max(2, Math.floor((right - left) / (count <= 7 ? 30 : 47))),
  )
  const keys = ['sales', 'spend'] as const
  const colors = ['#139575', '#fb7846']
  return (
    <section className="card chart">
      <div className="sectionTitle">
        <h2>Gelir ve gider</h2>
        {open && (
          <button className="link" onClick={open}>
            Raporlar <ChevronRight />
          </button>
        )}
      </div>
      <div className="legend">
        <span>
          <i className="point green" />
          Gelir
        </span>
        <span>
          <i className="point orange" />
          Gider
        </span>
        <small>₺</small>
      </div>
      <div className="plot" ref={box} onPointerLeave={() => setCursor(-1)}>
        {!rows.some((e) => e.amount) ? (
          <Blank>Bu dönemde gelir veya gider kaydı yok.</Blank>
        ) : count === 1 ? (
          <div className="dayplot">
            {keys.map((k, i) => (
              <div key={k}>
                <b>{tl(bins[0][k])}</b>
                <div style={{ width: (bins[0][k] / max) * 100 + '%', background: colors[i] }} />
              </div>
            ))}
          </div>
        ) : (
          <svg
            width="100%"
            height="196"
            role="img"
            aria-label="Dönem içindeki gelir ve giderlerin TL cinsinden değişimi"
            onPointerMove={(e) =>
              setCursor(
                Math.max(
                  0,
                  Math.min(
                    bins.length - 1,
                    Math.round(
                      ((e.clientX - e.currentTarget.getBoundingClientRect().left - left) /
                        (right - left)) *
                        (bins.length - 1),
                    ),
                  ),
                ),
              )
            }
            onPointerDown={(e) =>
              setCursor(
                Math.max(
                  0,
                  Math.min(
                    bins.length - 1,
                    Math.round(
                      ((e.clientX - e.currentTarget.getBoundingClientRect().left - left) /
                        (right - left)) *
                        (bins.length - 1),
                    ),
                  ),
                ),
              )
            }
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i}>
                <text x={0} y={y(i * step) + 4}>
                  {axis(i * step)}
                </text>
                <line
                  x1={left}
                  x2={right}
                  y1={y(i * step)}
                  y2={y(i * step)}
                  stroke="#e5ebe7"
                  strokeDasharray="4 4"
                />
              </g>
            ))}
            {bins.map(
              (b, i) =>
                (i === bins.length - 1 || (i % skip === 0 && bins.length - 1 - i >= skip)) && (
                  <text key={i} x={x(i)} y={189} textAnchor="middle">
                    {b.label}
                  </text>
                ),
            )}
            {keys.map((k, j) => {
              const d = curve(bins.map((b, i) => [x(i), y(b[k])]))
              return (
                <g key={k}>
                  <defs>
                    <linearGradient id={id + k} x2="0" y2="1">
                      <stop stopColor={colors[j]} stopOpacity=".19" />
                      <stop offset="1" stopColor={colors[j]} stopOpacity=".01" />
                    </linearGradient>
                  </defs>
                  <path
                    d={d + ' L' + right + ' ' + bottom + ' L' + left + ' ' + bottom + ' Z'}
                    fill={'url(#' + id + k + ')'}
                  />
                  <path d={d} fill="none" strokeWidth="2.8" stroke={colors[j]} strokeLinecap="round" />
                  {bins.map(
                    (b, i) =>
                      (i === cursor || i === bins.length - 1 || bins.length < 9) && (
                        <circle
                          key={i}
                          cx={x(i)}
                          cy={y(b[k])}
                          r={cursor === i ? 5 : 3.6}
                          stroke="white"
                          strokeWidth="1.8"
                          fill={colors[j]}
                        />
                      ),
                  )}
                </g>
              )
            })}
          </svg>
        )}
        {selected && count > 1 && (
          <div className="tooltip" style={{ left: Math.max(0, Math.min(size - 155, x(cursor) - 75)) }}>
            {labelDate(selected.from)}
            {chunks > 1 && ' – ' + labelDate(selected.to)}
            <div>Gelir {tl(selected.sales)}</div>
            <div>Gider {tl(selected.spend)}</div>
          </div>
        )}
      </div>
    </section>
  )
}
function Breakdown({ title, values }: { title: string; values: Map<string, number> }) {
  const sorted = Array.from(values).sort((a, b) => b[1] - a[1])
  const total = sorted.reduce((n, [, v]) => n + v, 0)
  return (
    <section className="card">
      <h2>{title}</h2>
      {!total ? (
        <Blank>Kayıt yok.</Blank>
      ) : (
        sorted.map(([name, value]) => (
          <div key={name} className="bar">
            <Pair title={name}>{tl(value)}</Pair>
            <div>
              <i style={{ width: (value / total) * 100 + '%' }} />
            </div>
          </div>
        ))
      )}
    </section>
  )
}
export function Reports({ rows, range, info }: { rows: Entry[]; range: Range; info: () => void }) {
  const total = summary(rows)
  const groups = new Map<string, number>(),
    suppliers = new Map<string, number>(),
    revenue = new Map<string, number>()
  function add(m: Map<string, number>, key: string, value: number) {
    m.set(key, (m.get(key) || 0) + value)
  }
  for (const e of rows) {
    if (e.kind === 'invoice') {
      add(suppliers, e.name, e.amount)
      if (e.unitemized) add(groups, 'Kalemsiz alışlar', e.amount)
      for (const i of e.items) add(groups, i.category, i.total)
    }
    if (e.kind === 'cost') add(groups, e.method, e.amount)
    if (e.kind === 'z' || e.kind === 'sale') add(revenue, e.method || types[e.kind], e.amount)
  }
  return (
    <div className="grid reports">
      <section className="card">
        <div className="sectionTitle">
          <h2>Dönem özeti</h2>
          <button onClick={info} className="round">
            <Info size={18} />
          </button>
        </div>
        <Pair title="Satış geliri">{tl(total.sales)}</Pair>
        <Pair title="Ürün alışları">{tl(total.purchases)}</Pair>
        <Pair title="Diğer giderler">{tl(total.other)}</Pair>
        <Pair title="Gelir − gider">{tl(total.balance)}</Pair>
        <button disabled={!rows.length} className="secondary full" onClick={() => csv(rows)}>
          <Download />
          CSV indir · {rows.length} işlem
        </button>
      </section>
      <Chart rows={rows} range={range} />
      <Breakdown title="Gider dağılımı" values={groups} />
      <Breakdown title="Gelir kaynakları" values={revenue} />
      <Breakdown title="Tedarikçi bazında alışlar" values={suppliers} />
    </div>
  )
}
