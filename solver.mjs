/** Exact checks for small booking transfers. All identifiers are local to one snapshot. */
const check = (ok, message) => { if (!ok) throw new TypeError(message) }
function list(a, name) {
  check(Array.isArray(a), 'Expected a list for ' + name)
  check(new Set(a).size === a.length, 'Duplicate in ' + name)
  return a
}
export function validate(job) {
  check(job && typeof job === 'object', 'Missing job')
  const sections = list(job.sections, 'sections')
  const seats = list(sections.flat(), 'seats')
  check(seats.length > 0 && seats.length <= 48, 'Use 1 to 48 seats')
  for (const section of sections) {
    check(Array.isArray(section) && section.length, 'Empty section')
    for (const [i, label] of section.entries()) {
      check(typeof label === 'string' && /^[A-Z][1-9]\d{0,3}$/.test(label), 'Invalid seat label')
      if (i > 0) check(label[0] === section[0][0] && Number(label.slice(1)) === Number(section[i - 1].slice(1)) + 1, 'Break a discontinuous row into sections')
    }
  }
  const byName = new Set(seats)
  const rows = new Set(seats.map(s => s[0]))
  for (const key of ['aisle','held']) {
    for (const seat of list(job[key], key)) check(byName.has(seat), 'Unknown '+ key +' seat')
  }
  check(Array.isArray(job.parties) && job.parties.length <= 10, 'Use up to 10 bookings per transfer')
  list(job.parties.map(p => p.id), 'party IDs')
  for (const group of job.parties) {
    check(typeof group.id === 'string' && /^[a-zA-Z0-9]{1,32}$/.test(group.id), 'Bad party ID')
    check(Number.isSafeInteger(group.size) && group.size > 0, 'Bad party size')
    check(typeof group.aisle === 'boolean', 'Specify aisle requirement')
    check(list(group.rows, 'rows').length > 0 && group.rows.every(row => rows.has(row)), 'Unknown or empty row selection')
  }
  return seats
}

function compile(job) {
  const seats = validate(job)
  const bit = new Map(seats.map((label, i) => [label, 1n << BigInt(i)]))
  const options = new Map()
  for (const p of job.parties) {
    const blocks = []
    for (const section of job.sections) {
      if (!p.rows.includes(section[0][0])) continue
      for (let i = 0; i + p.size <= section.length; i++) {
        const span = section.slice(i, i + p.size)
        if (span.some(label => job.held.includes(label))) continue
        if (p.aisle && !span.some(label => job.aisle.includes(label))) continue
        const mask = span.reduce((m, label) => m | bit.get(label), 0n)
        blocks.push({span, mask})
      }
    }
    options.set(p.id, blocks)
  }
  return options
}

function *subsets(items, count, i = 0, prefix = []) {
  if (!count) { yield prefix; return }
  for (let j = i; j <= items.length - count; j++) {
    yield* subsets(items, count - 1, j + 1, [...prefix, items[j]])
  }
}

function find(options, ids) {
  const impossible = new Set()
  function visit(todo, used) {
    if (!todo.length) return []
    const key = todo.join(',') + '/' + used.toString(36)
    if (impossible.has(key)) return null
    let next, choices
    let union = 0n, demand = 0
    for (const id of todo) {
      const fit = options.get(id).filter(b => !(b.mask & used))
      if (!fit.length) return null
      if (!choices || fit.length < choices.length) { choices = fit; next = id }
      for (const block of fit) union |= block.mask
      demand += fit[0].span.length
    }
    if (demand > union.toString(2).replaceAll('0','').length) return null
    const rest = todo.filter(id => id !== next)
    for (const {span,mask} of choices) {
      const result = visit(rest, used | mask)
      if (result) return [[next,span], ...result]
    }
    impossible.add(key)
    return null
  }
  const pairs = visit(ids, 0n)
  return pairs ? Object.fromEntries(pairs) : null
}

export function solve(job) {
  const options = compile(job)
  const ids = [...options.keys()]
  const assignment = find(options, ids)
  const allowed = Object.fromEntries(ids.map(id => [id, options.get(id).map(b => b.span)]))
  if (assignment) return {ok:true, assignment, conflict:[], allowed}
  for (let k = 1; k <= ids.length; k++) {
    for (const group of subsets(ids, k)) {
      if (!find(options, group)) {
        const witnesses = Object.fromEntries(group.map(id => [id,find(options,group.filter(name => name !== id))]))
        return {ok:false,assignment:null,conflict:group,allowed,witnesses}
      }
    }
  }
  throw new Error('Inconsistent search')
}

// Separate, direct witness check. There is no reliance on the search path.
export function checkAssignment(job, plan) {
  validate(job)
  if (!plan || typeof plan !== 'object' || Array.isArray(plan) || Object.keys(plan).length !== job.parties.length) return false
  const used = new Set(job.held)
  for (const p of job.parties) {
    if (!Object.hasOwn(plan, p.id)) return false
    const seats = plan[p.id]
    if (!Array.isArray(seats) || seats.length !== p.size) return false
    const section = job.sections.find(s => s.includes(seats[0]))
    if (!section || !p.rows.includes(section[0][0])) return false
    const start = section.indexOf(seats[0])
    for (let i = 0; i < seats.length; i++) {
      if (used.has(seats[i]) || section[start + i] !== seats[i]) return false
      used.add(seats[i])
    }
    if (p.aisle && !job.aisle.some(s => seats.includes(s))) return false
  }
  return true
}

export function exchanges(job) {
  const seats = validate(job)
  const result = []
  if (find(compile(job), job.parties.map(p => p.id))) return result
  for (const release of job.held) {
    for (const hold of seats.filter(s => !job.held.includes(s))) {
      const held = job.held.map(s => s === release ? hold : s)
      const proposal = {...job,held}
      const plan = find(compile(proposal),job.parties.map(p => p.id))
      if (plan && checkAssignment(proposal,plan)) result.push({release,hold,plan})
    }
  }
  return result
}
