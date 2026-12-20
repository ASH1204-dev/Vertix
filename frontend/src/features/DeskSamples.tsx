import type { ReactNode } from 'react'
import { fieldLabels, sampleDocuments } from '../fixtures/samples'
import type { FieldName } from '../services/contracts'

const dollars = new Intl.NumberFormat('en-US', { style:'currency', currency:'USD' })
const money = (n:number) => dollars.format(n)
export const invoiceKeys = Object.keys(fieldLabels) as FieldName[]
export const invoiceValue = (key:FieldName, raw:string) =>
  key === 'invoiceId' || key === 'vendor' ? raw : money(Number(raw))

type Field = { id:string; label:string; value:string }
type LinkValue = (field:Field, text?:ReactNode, description?:string) => ReactNode
type Example = {
  name:string
  summary:string
  rows:Field[]
  data:object
  page:(link:LinkValue) => ReactNode
}
const field = (id:string,label:string,value:string):Field => ({id,label,value})
const original = sampleDocuments[0].original!
const invoice:Example = {
  name:sampleDocuments[0].name,
  summary:'Northline Materials · Purchase invoice',
  data:original,
  rows:invoiceKeys.map(key => field(key,fieldLabels[key],invoiceValue(key,original[key]))),
  page(link) {
    const [id,vendor,...amounts] = this.rows
    return <div className="sample-sheet">
      <div><strong>INVOICE</strong>{link(id)}</div>
      <p>{link(vendor)}</p><small>SYNTHETIC SAMPLE</small>
      <hr />
      {amounts.map(row => <p key={row.id}><span>{row.label}</span><b>{link(row)}</b></p>)}
    </div>
  },
}

const items = [
  { name:'Oat latte', price:5.5 },
  { name:'Almond croissant', price:4.25 },
  { name:'Cold brew', price:4 },
]
const subtotal = items.reduce((sum,item) => sum + item.price,0)
const tax = Math.round(subtotal * 8) / 100
const payment = 'Visa · 0248'
const receipt:Example = {
  name:'cedar-rye-083.pdf',
  summary:'Cedar & Rye · Café receipt',
  data:{ merchant:'Cedar & Rye', currency:'USD', items, subtotal, tax, payment, total:subtotal+tax },
  rows:[
    ...items.map((item,i) => field('item'+i,item.name,money(item.price))),
    field('subtotal','Subtotal',money(subtotal)), field('tax','Tax · 8%',money(tax)),
    field('payment','Payment',payment), field('total','Total',money(subtotal+tax)),
  ],
  page(link) {
    return <article className="desk-paper cafe-slip">
      <header><span>COFFEE &amp; BAKERY</span><strong>Cedar &amp; Rye</strong>18 Linden St · Portland, ME</header>
      <p>Order 083 <span>12 Jun 2026 · 09:42</span></p>
      {this.rows.map((row,i) => <div key={row.id}>
        {link(row,<><span>{i < items.length && '1 × '}{row.label}</span><span>{row.value}</span></>)}
      </div>)}
      <div className="paper-foot">Thank you for stopping by!</div>
    </article>
  },
}

const terms = [
  field('client','Client','Rowan Press'),
  field('designer','Designer','Kite Studio'),
  field('scope','Scope','Cover and print files'),
  field('fee','Project fee','$2,400.00'),
  field('terms','Payment','50% upfront, 50% on delivery'),
  field('deadline','Deadline','30 Jun 2026'),
]
const values = (rows:Field[]) => Object.fromEntries(rows.map(row => [row.id,row.value]))
const contract:Example = {
  name:'rowan-design.pdf',
  summary:'Rowan Press · Unsigned services agreement',
  data:{...values(terms), status:'Unsigned draft'},
  rows:terms,
  page(link) {
    const [client,designer,scope,fee,payment,due] = terms
    return <article className="desk-paper agreement">
      <header><span>AGREEMENT / 06</span><b>UNSIGNED DRAFT</b></header>
      <strong>Design services</strong>
      <p>Effective 1 June 2026 between {link(client)} (client) and {link(designer)} (designer).</p>
      <section><b>01 &nbsp; Scope</b><p>{link(scope)} for the June issue.</p></section>
      <section><b>02 &nbsp; Compensation</b><p>{link(fee)} in two parts.<br/>{link(payment)}.</p></section>
      <section><b>03 &nbsp; Delivery</b><p>Final artwork is due by {link(due)}.</p></section>
      <div className="paper-foot"><span>Client signature</span><span>Designer signature</span></div>
    </article>
  },
}

const opening = 1250
const transactions = [
  { date:'03 Jun', name:'Payroll', amount:2200 },
  { date:'07 Jun', name:'Rent', amount:-1200 },
  { date:'12 Jun', name:'City transit', amount:-65 },
  { date:'18 Jun', name:'Refund', amount:45 },
].map((item,index,entries) => ({
  ...item, balance:entries.slice(0,index+1).reduce((sum,entry) => sum+entry.amount,opening),
}))
const balance = transactions[transactions.length-1].balance
const statement:Example = {
  name:'harbor-june-2026.pdf',
  summary:'Harbor Bank · June checking statement',
  data:{ bank:'Harbor Bank', period:'2026-06', currency:'USD', opening, transactions, closing:balance },
  rows:[field('opening','Opening balance',money(opening)),
    ...transactions.map((t,i) => field('entry'+i,t.name,(t.amount > 0 ? '+' : '')+money(t.amount))),
    field('closing','Closing balance',money(balance))],
  page(link) {
    return <article className="desk-paper ledger">
      <header><strong>Harbor Bank</strong><span>CHECKING<br/>•••• 4816</span></header>
      <h4>Account statement</h4><p>01 – 30 June 2026 &nbsp; / &nbsp; USD</p>
      {link(this.rows[0],<>Opening balance <b>{money(opening)}</b></>)}
      <div className="ledger-line"><span>Date</span><span>Activity</span><span>Amount</span><span>Balance</span></div>
      {transactions.map((t,i) => {
        const row = this.rows[i+1]
        return <div key={row.id}>{link(row,<span className="ledger-line"><span>{t.date}</span>
          <span>{t.name}</span><b>{row.value}</b><span>{money(t.balance)}</span></span>,
          t.date + ', ' + row.value + ', balance ' + money(t.balance))}</div>
      })}
      {link(this.rows[5],<>Closing balance <b>{money(balance)}</b></>)}
      <div className="paper-foot">+ Credit &nbsp;&nbsp; − Debit</div>
    </article>
  },
}

const weeks = [3200,4100,3700,5000]
const revenue = weeks.reduce((sum,v) => sum+v,0)
const orders = 250
const metrics = [
  field('revenue','Revenue',money(revenue)),
  field('orders','Orders',String(orders)),
  field('average','Avg. order',money(revenue/orders)),
  field('peak','Finding 1','Week 4 led with $5,000'),
  field('dip','Finding 2','Week 3 fell $400 vs. week 2'),
  field('action','Next step','Repeat the week 4 offer'),
]
const report:Example = {
  name:'folio-june-brief.pdf',
  summary:'Folio Goods · June business report',
  rows:metrics,
  data:{ company:'Folio Goods', period:'2026-06', currency:'USD', weeklyRevenue:weeks, ...values(metrics) },
  page(link) {
    return <article className="desk-paper brief">
      <header>FOLIO GOODS <span>JUNE 2026</span></header>
      <strong>Monthly brief</strong>
      <section>{metrics.slice(0,3).map(m => <div key={m.id}>{link(m,<>{m.label}<b>{m.value}</b></>)}</div>)}</section>
      <div className="weekly">
        {weeks.map((v,i) => <div key={i}>{link(metrics[i===3 ? 3 : i===2 ? 4 : 0],<>
          <span>{'$'+v.toLocaleString('en-US')}</span><i style={{height:v/250+'cqw'}}/>W{i+1}
        </>,'Week ' + (i+1) + ', ' + money(v))}</div>)}
      </div>
      <h4>Findings</h4>
      <p>01 &nbsp;{link(metrics[3])}</p><p>02 &nbsp;{link(metrics[4])}</p>
      <h4>Recommendation</h4>{link(metrics[5])}
    </article>
  },
}

export const examples = [invoice,receipt,contract,statement,report]

export function SamplePage({ example, active, reveal }: {
  example:Example; active?:string; reveal:(id:string) => void
}) {
  return example.page((row,text,description) => <button type="button" data-evidence={row.id}
    className={active === row.id ? 'marked' : undefined}
    aria-label={'Show extracted ' + row.label + ' · ' + (description ?? row.value)}
    onClick={() => reveal(row.id)}>{text ?? row.value}</button>)
}
