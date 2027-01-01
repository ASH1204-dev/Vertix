import type { Brief, Layout, Section, Slide, Step } from './model'

const key = (value: string) =>
  value
    .trim()
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const numbers = (text: string): string[] => text.match(/[+-]?\d+(?:[.,]\d+)*%?/g) ?? []
const sentences = (text: string) =>
  text
    .split(/(?<=[.!?])\s+(?=[\p{Lu}\d])/u)
    .map((t) => t.trim())
    .filter((t) => t.length > 10)
const words = (s: string) =>
  new Set(
    key(s)
      .split(' ')
      .filter((w) => w.length > 3),
  )
const boilerplate =
  /^(question|concept|label|subject|topic|summary|format|language|objective|detail|example|point|value|introduction|conclusion|main takeaway|key point|definition|overview|explanation)(?: \d+)?$/i

// Respect explicit section boundaries in pasted notes. Keep the source verbatim,
// including tables. A paragraph without a heading remains with its parent.
export function headedNotes(text: string, count: number): Section[] | undefined {
  if (count < 2) return
  const sections: Section[] = []
  const raw = text.trim()
  const marked = raw.split(/(?=^#{1,5}[ \t]+)/m)
  const paragraphs = marked.length===count && marked.every(p=>/^#/.test(p))
    ? marked.map(p=>p.trim()) : raw.split(/\r?\n[ \t]*\r?\n/)
  for (const paragraph of paragraphs) {
    if (paragraph.length>2900) return
    const [title, ...body] = paragraph.split(/\r?\n/)
    const heading = title.replace(/^#{1,5}\s+/, '').trim()
    if (
      !heading ||
      heading.length > 80 ||
      /[.!?]$/.test(heading) ||
      !body.join('').trim() ||
      !/\p{L}/u.test(heading)
    )
      return
    const summary = sentences(body.join(' ')).find((s) => s.length <= 210) ?? heading
    sections.push({ page: 0, ocr: false, text: paragraph, heading, concept: heading, summary })
  }
  if (sections.length === count && new Set(sections.map((s) => key(s.heading))).size === count)
    return sections
}

// Strictly one numeric series. Treat years, signed amounts, mixed units,
// repeated categories and prose as non-chart material.
function series(text: string): Slide['rows'] {
  const lines = text.trim().split(/\r?\n/).slice(1).filter(line=>line.trim())
  if (lines.length < 2 || lines.length > 5) return []
  const rows: Slide['rows'] = []
  for (const line of lines) {
    const found = /^([^\d:|]{1,38}?)\s*[:|]?\s+(\d+(?:\.\d+)?)(%| [A-Za-z]{1,10})?$/.exec(line.trim())
    if (!found || found[2].length > 10 || !Number.isFinite(Number(found[2]))) return []
    rows.push([found[1].trim(), found[2], found[3] ?? ''])
  }
  return validSeries(rows) ? rows : []
}
export function validSeries(rows: Slide['rows']) {
  return (
    rows.length >= 2 &&
    rows.length <= 5 &&
    !rows.every(([, n, u]) => !u && /^(19|20)\d\d$/.test(n)) &&
    new Set(rows.map(([n]) => key(n))).size === rows.length &&
    rows.every(
      ([name, n, u]) => key(name) && u === rows[0][2] && /^\d+(?:\.\d+)?$/.test(n) && Number.isFinite(+n),
    ) &&
    rows.some(([, n]) => +n > 0)
  )
}

export function alignOutline(brief: Brief, steps: Step[], sections: Section[]) {
  return steps.map((step, i) => {
    const section = sections[i]
    const heading = section.heading
    const data = series(section.text)
    let layout: Layout = step.layout
    if (data.length) layout = brief.graphics ? 'Chart' : 'Table'
    else if (brief.output !== 'guide' && i === 0) layout = 'Opening'
    else if (brief.output !== 'guide' && i === steps.length - 1) layout = 'Summary'
    else if (brief.graphics && /\b(from .+ to|process|sequence|steps|conversion|cycle)\b/i.test(heading))
      layout = 'Process'
    else if (/\b(choosing|versus|compare|comparison|trade-offs?)\b/i.test(heading)) layout = 'Comparison'
    else if (['Opening', 'Chart', 'Table', 'Equation', 'Timeline', 'Resources'].includes(layout))
      layout = 'Concept'
    return {
      ...step,
      heading,
      layout,
      refs: [i],
      subject: sections[0].heading,
      objective:
        brief.language === 'English' ? 'Explain ' + heading + ' using this section only.' : step.objective,
    }
  })
}

export function instruction(step: Step, brief: Brief) {
  const purpose =
    brief.output === 'guide'
      ? 'Explain the mechanism with a concrete example and a retrieval question.'
      : step.layout === 'Summary'
        ? 'Conclude with a decision and its supporting reason.'
        : step.layout === 'Process'
          ? 'Follow the steps in order. Name each action and explain its effect.'
          : step.layout === 'Chart'
            ? 'Compare categories using only the supplied units and quantities.'
            : 'Explain the specific claim, its evidence and why it matters.'
  return purpose + ' Use distinct labels. No metadata. Add speaker insight.'
}

function related(text: string, source: string) {
  if (!text || !source) return false
  const terms = words(text),
    known = words(source)
  if (source.includes(text)) return true
  // Bind numerical claims to a single passage instead of accepting a value
  // merely because it appears elsewhere in the document.
  const values = numbers(text)
  const overlap = (set: Set<string>) => [...terms].filter((w) => set.has(w)).length
  if (values.length)
    return source
      .split(/\n|(?<=[.!?])\s+/)
      .some(
        (line) =>
          values.every((n) => numbers(line).includes(n)) &&
          overlap(words(line)) >= Math.max(1, terms.size * 0.65),
      )
  return overlap(known) >= Math.max(1, terms.size * 0.55)
}

function shortLabel(sentence: string) {
  const term = sentence.match(/\bis (?:called|known as) ([\p{L}-]+(?: [\p{L}-]+){0,2})[.!?]$/iu)
  if (term) return term[1].replace(/^\p{L}/u, (c) => c.toUpperCase())
  // Keep imperative captions complete rather than ending mid-phrase.
  const action = sentence.match(/^([\p{L}-]+ (?:the )?[\p{L}-]+) (?:across|before|after|using|during)\b/u)
  if (action) return action[1]
  const phrase = sentence
    .replace(/^(?:(?:at|after|for|on|when|as) )?(?:the |an? |some |these )?/i, '')
    .split(/\s+/)
  const end = phrase.findIndex(
    (word, i) =>
      i > 0 &&
      /^(?:can|could|will|is|are|to|from|and|in|on|with|into|becomes?|gain|turns?|move|leads?|carries|brings|deliver|provides?|affects?|need|make|flows?|form|rises?|warms?|fell|rose|remains?|grew|ranked|declined|through|increased|moved|weakens?|still|when|as|under|have|that|was|reported|sheds|combine|soaks|attributed|before)$/i.test(
        word,
      ),
  )
  const finish = end < 0 ? 3 : Math.min(end, 4)
  const label = phrase
    .slice(0, finish)
    .join(' ')
    .replace(/[,.:;].*$/, '')
    .replace(/\s+(?:of|to|the|a|for|and)$/i, '')
  return label.replace(/^\p{L}/u, (c) => c.toUpperCase())
}

// Repair individual weak fields from their own passage. Do not send corrections
// back through the model or replace the user's edited source or instructions.
export function refine(s: Slide, sections: Section[], brief: Brief, previous: string[]): Slide {
  const source = sections.map((v) => v.text).join('\n')
  const data = sections.length === 1 ? series(source) : []
  if (s.layout === 'Chart' || s.layout === 'Table') {
    // A table embedded in a longer passage can still be valid. Match each
    // label, amount and unit to the same line before drawing anything.
    const cells = source.split(/\r?\n/).map((line) => line.trim().replace(/\s*[:|]?\s+/g, ' '))
    if (
      !data.length &&
      s.rows.length &&
      (!validSeries(s.rows) || s.rows.some(([n, v, u]) => !cells.includes(n + ' ' + v + u)))
    ) {
      s.rows = []
      s.layout = 'Concept'
      s.warning = 'The figures could not be matched to a single source series. Review the source.'
    }
  }
  if (data.length && (s.layout === 'Chart' || s.layout === 'Table')) {
    s.rows = data
    const winner = data.reduce((a, b) => (+a[1] >= +b[1] ? a : b))
    const runner = data.filter((r) => r !== winner).sort((a, b) => +b[1] - +a[1])[0]
    if (brief.language === 'English' && +winner[1] > +runner[1]) {
      s.explanation =
        winner[0] +
        ' leads at ' +
        winner[1] +
        winner[2] +
        ', followed by ' +
        runner[0] +
        ' at ' +
        runner[1] +
        runner[2] +
        '.'
      s.provenance = 'Source summary'
      s.notes = 'Compare the two largest categories using the same unit. ' + s.explanation
    }
    return s
  }
  if (s.layout === 'Chart' && !validSeries(s.rows)) s.layout = 'Concept'
  if (!source || brief.language !== 'English' || !/[A-Za-z]{3}/.test(source)) return s
  const exact = sections
    .flatMap((section) =>
      sentences(
        section.text
          .split(/\r?\n/)
          .filter((l) => l.trim() !== section.heading)
          .join(' '),
      ),
    )
    .filter((v) => v.length <= 210 && !/^Source\b/i.test(v))
  const supply = exact.filter((v) => !previous.includes(v))
  const original = s.explanation
  const guided =
    sections.length === 1 &&
    s.heading === sections[0].heading &&
    sections[0].page === 0 &&
    source
      .split(/\r?\n/, 1)[0]
      .replace(/^#{1,5}\s+/, '')
      .trim() === sections[0].heading
  if (guided && supply.length && brief.output === 'guide' && supply[0].length <= 180) {
    s.explanation = supply[0]
    s.provenance = 'Source excerpt'
  }
  if (
    supply.length &&
    (previous.includes(original) ||
      original.length < 22 ||
      !related(original, source) ||
      key(original) === key(s.heading) ||
      original.length > 185 ||
      numbers(original).some((n) => !numbers(source).includes(n)))
  ) {
    s.explanation = supply[0]
    s.provenance = 'Source excerpt'
  }
  const parts: string[] = [],
    details: string[] = []
  const add = (name: string, detail: string) => {
    if (
      !detail ||
      detail.length > 155 ||
      details.some((d) => key(d) === key(detail)) ||
      previous.includes(detail) ||
      !related(detail, source)
    )
      return
    if (
      s.explanation.includes(detail) ||
      detail.includes(s.explanation) ||
      numbers(detail).some((n) => !numbers(source).includes(n))
    )
      return
    const label =
      !name || boilerplate.test(name) || name.length > 40 || !related(name, source)
        ? shortLabel(detail)
        : name
    if (!label || label.length > 40 || parts.some((p) => key(p) === key(label))) return
    parts.push(label)
    details.push(detail)
  }
  if (guided && supply.length >= 3) {
    if (s.layout === 'Process' && supply.length >= 4) s.explanation = supply.at(-1)!
    else if (supply.some((sentence) => sentence === s.explanation) || !related(s.explanation, source))
      s.explanation = supply[0]
    if (supply.includes(s.explanation)) s.provenance = 'Source excerpt'
    const facts = supply.filter((v) => v !== s.explanation)
    // A guide uses its example in the lower teaching band.
    for (const value of brief.output === 'guide' ? facts.slice(0, -1) : facts) add('', value)
  }
  if (!parts.length) s.parts.forEach((name, i) => add(name, s.details[i]))
  if ((parts.length < 2 && brief.output !== 'guide') || s.layout === 'Process') {
    if (s.layout === 'Process' && supply.length >= 3) {
      parts.length = 0
      details.length = 0
    }
    for (const fact of supply) {
      if (parts.length >= 3) break
      add('', fact)
    }
  }
  if (parts.length || guided) {
    s.parts = parts.slice(0, 3)
    s.details = details.slice(0, 3)
  }
  const next = supply.find((v) => !s.explanation.includes(v) && !s.details.includes(v))
  if (
    !related(s.notes, source) ||
    s.notes === s.explanation ||
    s.notes.length > 300 ||
    !/[.!?]$/.test(s.notes)
  ) {
    s.notes = next || s.details.at(-1) || s.explanation
  }
  if (guided && brief.output === 'guide' && supply.length > 1) s.notes = supply.at(-1)!
  if (
    brief.output === 'guide' &&
    (!s.question?.includes('?') ||
      !related(s.answer || '', source) ||
      !related(s.question, source) ||
      !/[.!?]$/.test(s.answer || ''))
  ) {
    s.question = 'What connects ' + s.heading.toLowerCase() + '? Explain the mechanism in your own words.'
    s.answer = supply.slice(0, 2).find((t) => t !== s.notes) ?? s.explanation
  }
  if (guided && brief.output === 'guide' && supply.length > 1) {
    const cue =
      supply.find((t) => /\bis (?:called|known as) /.test(t)) ??
      supply.find((t) => t !== s.notes && t !== s.explanation && t.length < 142)
    if (
      cue &&
      (!s.answer ||
        !s.question ||
        !/[.!?]$/.test(s.answer) ||
        s.question.startsWith('What connects') ||
        s.answer === s.explanation ||
        /\bis (called|known as)\b/.test(cue) ||
        (/\b(primarily|always|never)\b/i.test(s.question) && !source.includes(s.question)))
    ) {
      // Use a visible gap that survives the editor's Markdown cleanup.
      const gap = cue.match(/([\p{L}-]+)[.!?]$/u)
      if (gap) {
        s.question = 'Complete the sentence. ' + cue.replace(gap[0], '[…].')
        s.answer = cue
      }
    }
  }
  if (
    guided &&
    brief.output !== 'guide' &&
    supply.length > 1 &&
    (s.details.includes(s.notes) || s.notes === s.explanation)
  ) {
    s.notes =
      (s.layout === 'Summary'
        ? 'Close by connecting these points. '
        : s.layout === 'Process'
          ? 'Trace the sequence in order. '
          : '') +
      supply
        .filter((v) => v !== s.explanation)
        .slice(0, 2)
        .join(' ')
  }
  if (s.explanation !== original && !s.evidence.some((e) => e.quote === s.explanation)) {
    const ref = sections.find((section) => section.text.includes(s.explanation))
    if (ref) s.evidence.unshift({ quote: s.explanation, page: ref.page, ocr: ref.ocr })
  }
  return s
}
