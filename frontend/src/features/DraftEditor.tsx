import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import type { DraftTable, DraftValue, FieldDefinition, TransformationDraft } from '../services/contracts'

const blank: DraftValue = { value:null, origin:'missing', evidence:null }
const originLabels = { extracted:'Source', manual:'Edited', calculated:'Calculated', missing:'Missing' }

function manual(value: string): DraftValue {
  // Field edits merge into the extracted value. Only the original should keep its evidence.
  return value.trim() ? { value, origin:'manual', evidence:null } : blank
}

function custom(label: string): FieldDefinition {
  return { key:'custom_' + crypto.randomUUID().replaceAll('-',''), label, type:'text', required:false, locked:false, calculated:false }
}

function move<T>(items: T[], index: number, offset: number) {
  const next = [...items]
  const [item] = next.splice(index,1)
  next.splice(index + offset, 0, item)
  return next
}

function Order({ label, index, length, shift }: { label: string; index: number; length: number; shift: (offset: number) => void }) {
  return <>
    <button className="icon-button" type="button" aria-label={'Move ' + label + ' earlier'} disabled={index === 0} onClick={() => shift(-1)}><ArrowUp size={14} /></button>
    <button className="icon-button" type="button" aria-label={'Move ' + label + ' later'} disabled={index + 1 >= length} onClick={() => shift(1)}><ArrowDown size={14} /></button>
  </>
}

function ValueEditor({ definition, value, name, onChange }: {
  definition: FieldDefinition
  value: DraftValue
  name: string
  onChange: (value: DraftValue) => void
}) {
  const current = value.value ?? ''
  return <div className="draft-value">
    <label className="stack-field">
      <span>{definition.label}{definition.required && <small className="muted"> · Required</small>}</span>
      {definition.calculated ? <output aria-label={name}>{current || 'Incomplete'}</output>
        : definition.type === 'payment' ? <select aria-label={name} value={current} onChange={event => onChange(manual(event.target.value))}>
          <option value="">Unconfirmed</option><option value="Paid">Paid</option><option value="Unpaid">Unpaid</option><option value="Pending">Pending</option>
        </select> : definition.type === 'long' ? <textarea aria-label={name} value={current} rows={3}
          maxLength={2000} onChange={event => onChange(manual(event.target.value))} />
          : <input aria-label={name} value={current} maxLength={2000} inputMode={definition.type === 'decimal' ? 'decimal' : undefined}
            placeholder={definition.type === 'date' ? 'YYYY-MM-DD' : undefined} onChange={event => onChange(manual(event.target.value))} />}
    </label>
    {value.evidence ? <details className="muted small"><summary>{originLabels[value.origin]} · Page {value.evidence.page}</summary>
      <p>{value.evidence.quote}</p></details>
      : <small className="muted">{definition.calculated ? 'Calculated' : originLabels[value.origin]}</small>}
  </div>
}

function AddName({ label, action, add }: { label: string; action: string; add: (name: string) => void }) {
  const [name,setName] = useState('')
  return <form className="draft-add" onSubmit={event => {
    event.preventDefault()
    if (!name.trim()) return
    add(name.trim())
    setName('')
  }}>
    <label className="stack-field">{label}<input maxLength={72} required value={name} onChange={event => setName(event.target.value)} /></label>
    <button className="button" type="submit" disabled={!name.trim()}><Plus size={14} /> {action}</button>
  </form>
}

function EditableLabel({ label, name, update }: { label: string; name: string; update: (text: string) => void }) {
  const [value,setValue] = useState(label)
  return <label className="stack-field">{name}
    <input value={value} maxLength={72} onChange={event => {
      setValue(event.target.value)
      if (event.target.value.trim()) update(event.target.value.trim())
    }} onBlur={() => setValue(label)} />
  </label>
}

function TableEditor({ table, computed, update, remove }: {
  table: DraftTable
  computed?: DraftTable
  update: (table: DraftTable) => void
  remove?: () => void
}) {
  function columns(values: FieldDefinition[]) {
    const keys = new Set(values.map(value => value.key))
    update({ ...table, columns:values, rows:table.rows.map(row => Object.fromEntries(Object.entries(row).filter(([key]) => keys.has(key)))) })
  }
  return <section className="draft-table-editor">
    <div className="draft-editor-heading"><h3>{table.label}</h3>{remove && <button type="button" className="text-link danger" onClick={remove}>Remove table</button>}</div>
    {remove && <EditableLabel label={table.label} name="Table name" update={label => update({ ...table, label })} />}
    <details>
      <summary>Manage columns</summary>
      <div className="draft-stack">
        <p className="small muted">Calculation inputs and calculated columns stay in the template.</p>
        {table.columns.map((column, index) => <div className="draft-editable" key={column.key}>
          {column.locked ? <span>{column.label}</span> : <EditableLabel name="Column name" label={column.label}
            update={label => columns(table.columns.map(entry => entry.key === column.key ? { ...entry,label } : entry))} />}
          <div className="draft-order">
            <Order label={column.label + ' column'} index={index} length={table.columns.length} shift={offset => columns(move(table.columns,index,offset))} />
            {!column.locked && table.columns.length > 1 && <button className="icon-button" aria-label={'Remove ' + column.label + ' column'} type="button"
              onClick={() => columns(table.columns.filter(entry => entry.key !== column.key))}><Trash2 size={14} /></button>}
          </div>
        </div>)}
        {table.columns.length < 10 && <AddName label="New column name" action="Add column" add={name => columns([...table.columns, custom(name)])} />}
      </div>
    </details>
    {table.rows.map((row,index) => <fieldset className="draft-row" key={index}>
      <legend>Row {index + 1}</legend>
      <div className="draft-cell-grid">
        {table.columns.map(column => <ValueEditor key={column.key} definition={column}
          name={column.label + ' row ' + (index + 1)}
          value={column.calculated ? computed?.rows[index]?.[column.key] ?? blank : row[column.key] ?? blank}
          onChange={value => update({ ...table, rows:table.rows.map((item,current) => current === index ? { ...item,[column.key]:value } : item) })} />)}
      </div>
      <div className="actions">
        <Order label={'row ' + (index + 1)} index={index} length={table.rows.length}
          shift={offset => update({ ...table,rows:move(table.rows,index,offset) })} />
        <button type="button" className="text-link danger" aria-label={'Delete row ' + (index + 1)} onClick={() => update({ ...table,
          rows:table.rows.filter((_,position) => index !== position) })}><Trash2 size={14} /> Delete row</button>
      </div>
    </fieldset>)}
    <button type="button" className="button" disabled={table.rows.length >= 100}
      onClick={() => update({ ...table, rows:[...table.rows, {}] })}><Plus size={14} /> Add row</button>
  </section>
}

export function DraftEditor({ draft, computed, update }: {
  draft: TransformationDraft
  computed: TransformationDraft
  update: (draft: TransformationDraft) => void
}) {
  return <div className="draft-stack">
    {draft.target === 'contract' && <p className="notice small">Draft agreement for review. Signature lines are left blank.</p>}
    {draft.target === 'receipt' && <p className="muted small">Choose Paid only when the source confirms payment or you have verified it.</p>}
    {draft.target === 'invoice' && <p className="muted small">Tax applies after discount. Add a fixed amount or a rate for each, using zero when none applies.</p>}
    <details open>
      <summary>Document fields</summary>
      <div className="draft-stack">
        {draft.fields.map((field,index) => <div className="draft-editable" key={field.key}>
          <ValueEditor definition={field} value={field.calculated ? computed.fields.find(value => value.key === field.key) ?? blank : field}
            name={field.label} onChange={value => update({ ...draft,fields:draft.fields.map(entry => entry.key === field.key ? { ...entry,...value } : entry) })} />
          <div className="draft-order">
            <Order label={field.label + ' field'} index={index} length={draft.fields.length}
              shift={offset => update({ ...draft, fields:move(draft.fields,index,offset) })} />
            {!field.locked && <button className="icon-button" type="button" aria-label={'Remove ' + field.label + ' field'}
              onClick={() => update({ ...draft, fields:draft.fields.filter(item => item.key !== field.key) })}><Trash2 size={14} /></button>}
          </div>
        </div>)}
        {draft.fields.length < 40 && <AddName label="New field name" action="Add field"
          add={name => update({ ...draft, fields:[...draft.fields,{ ...custom(name),...blank }] })} />}
      </div>
    </details>
    {draft.tables.map(table => <TableEditor key={table.key} table={table} computed={computed.tables.find(item => item.key === table.key)}
      remove={table.key.startsWith('custom_') ? () => update({ ...draft, tables:draft.tables.filter(item => item.key !== table.key) }) : undefined}
      update={value => update({ ...draft,tables:draft.tables.map(entry => entry.key === table.key ? value : entry) })} />)}
    {draft.target === 'report' && draft.tables.length < 4 && <AddName label="New table name" action="Add table" add={name => {
      const newTable = custom(name)
      update({ ...draft,tables:[...draft.tables,{ key:newTable.key,label:name,columns:[custom('Description'),custom('Value')],rows:[] }] })
    }} />}
  </div>
}
