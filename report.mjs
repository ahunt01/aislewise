import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { review } from './proof.mjs'
import { root } from './protocol.mjs'
import { checkAssignment } from './solver.mjs'

// Only render a walkthrough of the two checked fixtures. No user input or live calls.
const records=await Promise.all([17,18].map(n=>review(n,join(root,'proof','r'+n))))
const [initial, revised]=records
const job=initial.snapshot.job
const {proposals,spans}=initial.output
assert.equal(proposals.length,6)
assert.deepEqual(spans,{Fox:[['A4','A5']],Owl:[['B2','B3']],Bee:[['A4','A5'],['B2','B3']]})
assert.deepEqual({...job,held:['A1','B4']},revised.snapshot.job)
for(const p of proposals) {
  const held=job.held.map(x=>x===p.release?p.hold:x)
  assert.ok(checkAssignment({...job,held},p.plan))
}
const payload=JSON.stringify(records).replaceAll('<','\\u003c')
const page=readFileSync(join(root,'viewer.html'),'utf8').replaceAll('\r\n','\n')
assert.equal(page.split('/*ARCHIVE*/null').length,2)
writeFileSync(join(root,'Aislewise.html'),page.replace('/*ARCHIVE*/null',()=>payload))
console.log('Aislewise.html built from two mounted images and six checked simulations.')
