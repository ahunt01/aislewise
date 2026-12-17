/** Run the published Knolo tools in isolated temporary homes, on local files only. */
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, cpSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID, createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

export const root = fileURLToPath(new URL('.', import.meta.url))
const bin = (pkg, name) => join(root,'node_modules','@knolo',pkg,'bin',name+'.mjs')
const CLI = bin('cli','knolo'), MCP = bin('mcp','knolo-mcp'), BOX = bin('box','knolo-box')
export const sha = raw => createHash('sha256').update(raw).digest('hex')
export const read = path => JSON.parse(readFileSync(path,'utf8'))
export const write = (path,value) => writeFileSync(path,JSON.stringify(value,null,2)+'\n')
export async function scratch(fn) {
  const dir = mkdtempSync(join(tmpdir(),'aislewise-'))
  try { return await fn(dir) }
  finally { rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:120}) }
}

function options(home) {
  const env = {HOME:home, USERPROFILE:home, APPDATA:home, LOCALAPPDATA:home,
    XDG_CONFIG_HOME:home, GROK_HOME:join(home,'grok'), TMP:home, TEMP:home, TMPDIR:home,
    NO_COLOR:'1', LANG:'C.UTF-8'}
  for (const k of ['SystemRoot','WINDIR','PATH','PATHEXT','ComSpec']) if (process.env[k]) env[k]=process.env[k]
  return {cwd:home,env,windowsHide:true}
}

function run(home, script, ...args) {
  const result = spawnSync(process.execPath,[script,...args],
    {...options(home),encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024})
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error([args[0],args[1],result.status,result.stderr,result.stdout].join(' ').slice(0,1100))
  return result.stdout.replaceAll('\r\n','\n').trim()
}

export function cli(home,...args) { return run(home,CLI,...args) }

export function build(home, revision, out) {
  assert.ok(/^r\d+$/.test(revision))
  const config=join(home,'box.json')
  const skills=join(home,'skills')
  const managed=join(home,'managed')
  mkdirSync(managed)
  for (const name of ['common',revision]) cpSync(join(root,'notes',name),skills,{recursive:true})
  const box=(...args)=>run(home,BOX,...args)
  box('init','--config',config,'--skills',skills,'--managed-skills',managed,'--agent','publisher')
  box('build','--config',config)
  const base=join(home,'.knolo','box')
  const pin=read(join(base,'pins.json')).scopes.skills
  const dest=join(home,'export')
  mkdirSync(dest)
  box('export','--config',config,'--out',dest,'--license','Apache-2.0')
  const raw=readFileSync(join(dest,'skills.v5'))
  assert.equal(sha(raw),pin.sha256)
  mkdirSync(out,{recursive:true})
  writeFileSync(join(out,'skills.v5'),raw)
  cpSync(join(base,'policy.json'),join(out,'policy.json'))
  write(join(out,'pin.json'),{sha256:pin.sha256,stateRoot:pin.stateRoot})
  return pin
}

export async function mount(home, imageDir, action) {
  const pin=read(join(imageDir,'pin.json'))
  const source=join(imageDir,'skills.v5')
  assert.equal(sha(readFileSync(source)),pin.sha256)
  const config=join(home,'reader.json')
  const audit=join(home,'audit')
  mkdirSync(audit)
  cli(home,'verify',source)
  cli(home,'mount','add','sha256:'+pin.sha256,'--path',source,'--policy',join(imageDir,'policy.json'),
      '--config',config,'--id','skills','--agent','receiver','--audit-dir',audit)
  const proc=spawn(process.execPath,[MCP,'--config',config],options(home))
  let stderr=''
  proc.stderr.setEncoding('utf8')
  proc.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-900)})
  const lines=createInterface({input:proc.stdout,crlfDelay:Infinity})
  const closed=once(proc,'close')
  const iter=lines[Symbol.asyncIterator]()
  const timeout=setTimeout(()=>proc.kill(),30000)
  function send(obj){proc.stdin.write(JSON.stringify({jsonrpc:'2.0',...obj})+'\n')}
  let seq=0
  async function ask(method,params={}) {
    const id=++seq
    send({method,params,id})
    while (true) {
      const {value,done}=await iter.next()
      if(done)throw new Error('MCP server closed before reply. '+stderr)
      const message=JSON.parse(value)
      if (message.id!==id)continue
      if (message.error || message.result?.isError)throw new Error(JSON.stringify(message.error??message.result.content).slice(0,450))
      return message.result
    }
  }
  const tool=async(name,args)=> (await ask('tools/call',{name,arguments:args})).structuredContent
  try {
    const hello=await ask('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'aislewise',version:'1.0.0'}})
    assert.equal(hello.serverInfo.name,'knolo')
    send({method:'notifications/initialized'})
    const status=await tool('knolo_status',{})
    const proof=await tool('knolo_verify',{imageId:'skills'})
    assert.equal(proof.results[0].valid,true)
    assert.equal(proof.results[0].stateRoot,pin.stateRoot)
    const search=async(query)=>{
      const r=await tool('knolo_search',{query,imageIds:['skills']})
      assert.equal(r.hits.length,1,'Expected exactly one matching note for '+query)
      assert.equal(r.receipts.length,1)
      const {objectId,imageId,stateRoot}=r.hits[0]
      assert.equal(stateRoot,pin.stateRoot)
      const full=await tool('knolo_get',{objectId,imageId,stateRoot})
      assert.ok(typeof full.content==='string' && full.content.length)
      const receipt=r.receipts[0].receiptId
      assert.match(receipt,/^qr_[0-9a-f]+$/)
      const file=join(home,randomUUID()+'.json')
      cli(home,'receipt','export',receipt,'--config',config,'--redact','--out',file)
      const checked=checkBundle(home,file,source)
      return {objectId,content:full.content,file,...checked}
    }
    return await action(search,{status,pin})
  } finally {
    proc.stdin.end()
    const wait=setTimeout(()=>proc.kill(),1500)
    await closed
    clearTimeout(wait)
    clearTimeout(timeout)
  }
}
export function checkBundle(home,file,image) {
  const verify=cli(home,'receipt','verify',file,'--pack',image)
  const cite=cli(home,'receipt','cite',file,'--pack',image)
  const answer=JSON.parse(cite)
  const bundle=read(file)
  const checked=JSON.parse(verify)
  assert.ok(checked.ok && checked.redactedCaller)
  assert.equal(checked.decision,'allow')
  assert.equal(checked.integrity,'record-and-replay')
  assert.equal(checked.byteSha256,answer.pack.byteSha256)
  assert.equal(checked.stateRoot,answer.pack.stateRoot)
  assert.equal(answer.bundleSha256,'sha256-'+sha(readFileSync(file)))
  assert.equal(answer.pack.byteSha256,sha(readFileSync(image)))
  assert.equal(answer.pack.stateRoot,bundle.pack.stateRoot)
  assert.equal(bundle.redacted?.caller,true)
  return {verify,cite,answer,bundle}
}
