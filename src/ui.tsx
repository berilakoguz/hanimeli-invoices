import { useEffect, useRef, type ReactNode } from 'react'
import {
  Apple,
  ArrowDownLeft,
  ArrowUpRight,
  Beef,
  Box,
  Boxes,
  Camera,
  Carrot,
  ChevronRight,
  CircleDollarSign,
  CupSoda,
  Milk,
  PackageMinus,
  PackagePlus,
  ReceiptText,
  ScanLine,
  Trash2,
  Wheat,
  X,
  type LucideIcon,
} from 'lucide-react'
import {
  type Entry,
  type Kind,
  type Product,
  categories,
  num,
  tl,
  labelDate,
  types,
  incoming,
  critical,
  outgoing,
} from './model.ts'
export const actions: Record<Kind, { icon: LucideIcon; label: string; color: string }> = {
  invoice: { icon: ScanLine, label: 'Fatura tara', color: 'apricot' },
  z: { icon: ReceiptText, label: 'Z raporu', color: 'purple' },
  sale: { icon: ArrowDownLeft, label: 'Gelir ekle', color: 'mint' },
  stock: { icon: PackagePlus, label: 'Stok ekle', color: 'sky' },
  cost: { icon: ArrowUpRight, label: 'Gider ekle', color: 'pink' },
  use: { icon: PackageMinus, label: 'Stok çıkışı', color: 'wheat' },
  waste: { icon: Trash2, label: 'Fire kaydı', color: 'pink' },
}
export function Tile({ icon: Icon, color }: { icon: LucideIcon; color: string }) {
  return (
    <span className={'tile ' + color}>
      <Icon />
    </span>
  )
}
export function ActionList({ open, all = false }: { open: (k: Kind) => void; all?: boolean }) {
  return (
    <div className={all ? 'actionList' : 'quick'}>
      {(Object.keys(actions) as Kind[]).slice(0, all ? 7 : 4).map((k) => {
        const a = actions[k]
        return (
          <button key={k} onClick={() => open(k)}>
            <Tile icon={a.icon} color={a.color} />
            {a.label}
            {all && <ChevronRight />}
          </button>
        )
      })}
    </div>
  )
}
export function ProductRow({ p, click }: { p: Product; click: () => void }) {
  const index = categories.indexOf(p.category)
  return (
    <button className="row" onClick={click}>
      <Tile
        icon={[Milk, Beef, Carrot, Wheat, CupSoda, Box, Apple][index] || Boxes}
        color={['wheat', 'pink', 'mint', 'wheat', 'sky', 'purple', 'apricot'][index]}
      />
      <span className="grow">
        <b>{p.name}</b>
        <small>{critical(p) ? 'Alt sınır ' + num(p.min) + ' ' + p.unit : p.category}</small>
      </span>
      <span className={'number ' + (critical(p) ? 'warn' : '')}>
        {num(p.qty)} {p.unit}
      </span>
      <ChevronRight className="end" />
    </button>
  )
}
export function EntryRow({ e, click }: { e: Entry; click: () => void }) {
  const a = actions[e.kind],
    inc = incoming(e.kind),
    item = e.items[0]
  return (
    <button className="row" onClick={click}>
      <Tile
        icon={e.kind === 'invoice' ? ReceiptText : e.kind === 'z' ? CircleDollarSign : a.icon}
        color={inc ? 'mint' : e.amount ? 'apricot' : a.color}
      />
      <span className="grow">
        <b>{e.name}</b>
        <small>
          {labelDate(e.date)} · {types[e.kind]}
          {e.fingerprint && <Camera size={13} />}
        </small>
      </span>
      <span className={'number ' + (inc ? 'positive' : '')}>
        {e.amount
          ? (inc ? '+' : '−') + tl(e.amount)
          : item
            ? (outgoing(e.kind) ? '−' : '+') +
              (e.items.length === 1 ? num(item.qty) + ' ' + item.unit : e.items.length + ' kalem')
            : ''}
      </span>
      <ChevronRight className="end" />
    </button>
  )
}
export function Blank({ children }: { children: ReactNode }) {
  return <div className="blank">{children}</div>
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const panel = ref.current!
    panel.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
      panel.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <div className="sheet">
        <div className="sheetTop">
          <h2>{title}</h2>
          <button aria-label="Kapat" className="round" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Field({
  label,
  value,
  on,
  placeholder = '',
  numeric = false,
  date = false,
  required = false,
}: {
  label: string
  value: string
  on: (s: string) => void
  placeholder?: string
  numeric?: boolean
  date?: boolean
  required?: boolean
}) {
  return (
    <label>
      {label}
      <input
        required={required}
        value={value}
        type={date ? 'date' : 'text'}
        inputMode={numeric ? 'decimal' : undefined}
        placeholder={placeholder}
        onChange={(e) => on(e.target.value)}
      />
    </label>
  )
}
export function Choice({
  label,
  value,
  on,
  options,
}: {
  label: string
  value: string
  on: (s: string) => void
  options: string[]
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => on(e.target.value)}>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  )
}
export function Pair({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="pair">
      <span>{title}</span>
      <b>{children}</b>
    </div>
  )
}
