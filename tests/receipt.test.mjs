import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { cli, root, scratch, read, write, checkBundle } from '../protocol.mjs'
import { bind, decide } from '../proof.mjs'

const path=(n,file)=>join(root,'proof','r'+n,file)
const snapshot=n=>JSON.parse(readFileSync(join(root,'notes','r'+n,'transfer','SKILL.md'),'utf8').split('AISLEWISE_DATA ')[1])
test('four redacted receipts pass the shipped CLI and bind to the expected role',()=>scratch(home=>{
  for(const n of [17,18]) {
    const {pin,ids,citations}=read(path(n,'decision.json'))
    for(const role of ['rule','snapshot']) {
      const proof=checkBundle(home,path(n,role+'.receipt.json'),path(n,'skills.v5'))
      assert.equal(proof.answer.bundleSha256,citations[role])
      assert.equal(JSON.parse(proof.verify).ok,true)
      assert.equal(JSON.parse(proof.verify).integrity,'record-and-replay')
      bind(proof,pin,role,ids[role])
      const other=role==='rule'?'snapshot':'rule'
      assert.throws(()=>bind(proof,pin,other,ids[role]),/Wrong query/)
      assert.throws(()=>bind(proof,pin,role,ids[other]),assert.AssertionError)
    }
  }
}))
test('verify and cite both reject a changed query result and the wrong image',()=>scratch(home=>{
  const file=path(17,'snapshot.receipt.json')
  const altered=read(file)
  altered.receipt.queryResult.hits[0].objectId='sha256-'+'0'.repeat(64)
  const bad=join(home,'altered.json')
  write(bad,altered)
  for(const verb of ['verify','cite']) {
    const run=(bundle,n)=>cli(home,'receipt',verb,bundle,'--pack',path(n,'skills.v5'))
    assert.throws(()=>run(bad,17),/query result mismatch/i)
    assert.throws(()=>run(file,18),/pack byte digest mismatch/i)
  }
}))
test('refuse a genuine snapshot for another screen or revision',()=>{
  assert.deepEqual(snapshot(17).job,read(join(root,'example.json')))
  for(const n of [17,18]) {
    const s=snapshot(n)
    assert.throws(()=>decide(s,{screen:'Lark',revision:35-n}),/Wrong revision/)
    assert.throws(()=>decide(s,{screen:'Swift',revision:n}),/Wrong screen/)
    assert.equal(decide(s,{screen:'Lark',revision:n}).verdict,n===17?'CONFLICT':'FITS')
  }
})
