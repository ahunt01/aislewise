import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { audit, decide } from './proof.mjs'
import { root } from './protocol.mjs'

const save=process.argv[2]==='--create'
if(save && existsSync(join(root,'proof'))) throw Error('Create in a clean source copy. Existing evidence is preserved.')
const [early,late]=await Promise.all([17,18].map(n=>audit(n,save)))
const a=early.output, b=late.output
assert.equal(a.available,b.available)
assert.equal(a.visitors,b.visitors)
assert.deepEqual(a.conflict,['Fox','Owl','Bee'])
assert.equal(a.proposals.length,6)
assert.equal(b.verdict,'FITS')
assert.notEqual(a.pin.sha256,b.pin.sha256)
assert.throws(()=>decide(early.snapshot,{screen:'Lark',revision:18}),/Wrong revision/)
for(const r of [a,b])console.log('Lark r'+r.revision,r.verdict, 'for',r.visitors,'visitors,',r.available,'seats.',r.conflict.join(', ')||'All six bookings fit.')
console.log('Both rebuilt pins match. Four stored and four fresh receipts passed verification and citation. The older revision was refused for the later request.')
