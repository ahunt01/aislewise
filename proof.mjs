import assert from 'node:assert/strict'
import { readFileSync, copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { root, sha, read, write, scratch, build, mount, checkBundle } from './protocol.mjs'
import { solve, checkAssignment, exchanges } from './solver.mjs'

const queries={snapshot:'screenchange', rule:'blockpolicy uninterrupted'}
const expectedNote = (n,part) => join(root,'notes',part==='rule'?'common/seating':'r'+n+'/transfer','SKILL.md')

// A CLI-valid receipt can still answer the wrong question. Bind it to the requested
// pin, the exact query and the object returned by the fresh read-only mount.
export function bind(record,pin,part,id) {
  assert.ok(Object.hasOwn(queries,part),'Unexpected role')
  const proof=record.bundle
  assert.equal(proof.pack.byteSha256,pin.sha256,'Different image bytes')
  assert.equal(proof.pack.stateRoot,pin.stateRoot,'Different image root')
  const r=proof.receipt
  assert.equal(r.query,queries[part],'Wrong query for that role')
  assert.equal(r.stateRoot,pin.stateRoot)
  assert.equal(r.byteSha256,pin.sha256)
  assert.equal(r.authorization.decision,'allow')
  assert.deepEqual(r.authorization.allowedHits,r.queryResult.hits)
  assert.deepEqual(r.authorization.deniedHits,[])
  assert.equal(r.hitCount,1)
  assert.equal(r.match,'all')
  assert.equal(r.imageId,'skills')
  assert.equal(r.queryResult.stateRoot,pin.stateRoot)
  assert.equal(r.queryResult.plan.textQuery.mode,'all')
  assert.deepEqual(r.queryResult.plan.textQuery.terms,queries[part].split(' ').map(text=>({text,phrase:false})), 'Wrong query for that role')
  assert.deepEqual(r.queryResult.hits,[{objectId:id,kind:'chunk'}])
  assert.deepEqual(r.returned.map(hit=>hit.objectId),[id])
}

export function decide(snapshot,request) {
  assert.equal(snapshot.version,1)
  assert.equal(snapshot.screen,request.screen,'Wrong screen')
  assert.equal(snapshot.revision,request.revision,'Wrong revision')
  const job=snapshot.job
  const result=solve(job)
  const check=(assignment,subset)=>assert.ok(checkAssignment({...job,parties:job.parties.filter(p=>subset.includes(p.id))},assignment))
  if (result.ok) check(result.assignment,job.parties.map(p=>p.id))
  if (!result.ok) for(const dropped of result.conflict) {
    check(result.witnesses[dropped],result.conflict.filter(id=>id!==dropped))
  }
  return {screen:snapshot.screen,revision:snapshot.revision,
    available:job.sections.flat().length-job.held.length,visitors:job.parties.reduce((n,p)=>n+p.size,0),
    held:job.held,verdict:result.ok?'FITS':'CONFLICT',assignment:result.assignment,
    conflict:result.conflict,spans:Object.fromEntries(result.conflict.map(id=>[id,result.allowed[id]])),
    withoutEach:result.witnesses||{},proposals:exchanges(job)}
}

export async function review(n,dir,save=false) {
  const pin=read(join(dir,'pin.json'))
  const source=join(dir,'skills.v5')
  return scratch(home=>mount(home,dir,async search=>{
    const ids={}
    const citations={}
    const notes={}
    for (const [key,query] of Object.entries(queries)) {
      const fresh=await search(query)
      ids[key]=fresh.objectId
      bind(fresh,pin,key,fresh.objectId)
      assert.equal(fresh.content.split('\n\n').slice(1).join('\n\n').trim(),
        readFileSync(expectedNote(n,key),'utf8').replaceAll('\r\n','\n').trim(),'Mounted text differs from the published note')
      notes[key]=fresh.content
      const file=join(dir,key+'.receipt.json')
      if(save)copyFileSync(fresh.file,file)
      const saved=checkBundle(home,file,source)
      assert.deepEqual(saved.bundle.policy,read(join(dir,'policy.json')))
      assert.deepEqual(fresh.bundle.policy,saved.bundle.policy)
      bind(saved,pin,key,fresh.objectId)
      const verification=join(dir,key+'.verify.json'),citation=join(dir,key+'.cite.json')
      if(save){
        writeFileSync(verification,saved.verify+'\n')
        writeFileSync(citation,saved.cite+'\n')
      }
      assert.deepEqual(JSON.parse(saved.verify),read(verification))
      assert.deepEqual(saved.answer,read(citation))
      assert.ok(read(verification).ok)
      citations[key]=saved.answer.bundleSha256
    }
    assert.notEqual(ids.rule,ids.snapshot)
    const records=notes.snapshot.split('\n').filter(line=>line.startsWith('AISLEWISE_DATA '))
    assert.equal(records.length,1)
    const snapshot=JSON.parse(records[0].slice('AISLEWISE_DATA '.length))
    const decision=decide(snapshot,{screen:'Lark',revision:n})
    const output={...decision,pin,ids,citations}
    const resultPath=join(dir,'decision.json')
    if(save)write(resultPath,output)
    assert.deepEqual(read(resultPath),output)
    return {snapshot,output}
  }))
}

export async function audit(n,save=false) {
  const id='r'+n
  const dir=join(root,'proof',id)
  const stored=join(dir,'skills.v5')
  await scratch(async base=>{
    const temp=join(base,'new')
    const rebuilt=build(base,id,temp)
    if(save){
      const {mkdirSync}=await import('node:fs')
      mkdirSync(dir,{recursive:true})
      for(const file of ['skills.v5','policy.json','pin.json'])copyFileSync(join(temp,file),join(dir,file))
    }
    const pin=read(join(dir,'pin.json'))
    assert.equal(rebuilt.stateRoot,pin.stateRoot)
    assert.equal(sha(readFileSync(stored)),pin.sha256)
    assert.deepEqual(read(join(dir,'policy.json')),read(join(temp,'policy.json')))
    assert.equal(rebuilt.sha256,pin.sha256,'Built image differs from shipped image')
  })
  return review(n,dir,save)
}
