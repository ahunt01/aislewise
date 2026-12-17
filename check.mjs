import { readFileSync } from 'node:fs'
import { solve, checkAssignment, exchanges } from './solver.mjs'

if(process.argv.length!==3) {
  console.error('Usage: node check.mjs job.json')
  process.exitCode=2
} else {
  try {
    const job=JSON.parse(readFileSync(process.argv[2],'utf8'))
    const answer=solve(job)
    if (answer.ok && !checkAssignment(job,answer.assignment)) throw Error('Invalid assignment')
    const proposals=answer.ok?[]:exchanges(job)
    console.log(JSON.stringify({source:'local input without a receipt',...answer,proposals},null,2))
  } catch(e) {
    console.error('Unable to check input. '+e.message)
    process.exitCode=2
  }
}
