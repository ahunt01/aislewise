import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { solve, checkAssignment, exchanges } from '../solver.mjs';

// Independent exhaustive oracle. Every legal placement is enumerated, then
// recursively combined without sharing seats.
function placements(job, party) {
  const allowed = new Set(party.rows);
  const held = new Set(job.held);
  const aisle = new Set(job.aisle);
  const out = [];
  for (const section of job.sections) {
    const row = /^([A-Z])/.exec(section[0])[1];
    if (!allowed.has(row) || section.length < party.size) continue;
    for (let i = 0; i <= section.length - party.size; i++) {
      const block = section.slice(i, i + party.size);
      if (block.some(s => held.has(s))) continue;
      if (party.aisle && !block.some(s => aisle.has(s))) continue;
      out.push(block);
    }
  }
  return out;
}
function feasible(job, parties) {
  const options = parties.map(p => placements(job, p));
  const order = options.map((v, i) => i).sort((a, b) => options[a].length - options[b].length);
  const used = new Set();
  function visit(k) {
    if (k === order.length) return true;
    for (const block of options[order[k]]) {
      if (block.some(s => used.has(s))) continue;
      block.forEach(s => used.add(s));
      if (visit(k + 1)) return true;
      block.forEach(s => used.delete(s));
    }
    return false;
  }
  return visit(0);
}
function oracle(job) {
  if (feasible(job, job.parties)) return { ok: true };
  for (let n = 1; n <= job.parties.length; n++) {
    for (let mask = 1; mask < 2 ** job.parties.length; mask++) {
      if (popcount(mask) !== n) continue;
      const subset = job.parties.filter((_, i) => mask & (1 << i));
      if (!feasible(job, subset)) return { ok: false, conflict: subset.map(p => p.id) };
    }
  }
  throw new Error('infeasible set lacked a conflict');
}
function popcount(n) { let c = 0; for (; n; n &= n - 1) c++; return c; }
function deepFreeze(x) { if (x && typeof x === 'object') { Object.freeze(x); Object.values(x).forEach(deepFreeze); } return x; }
function validateWitness(job, result) {
  assert.equal(result.ok, true);
  assert.deepEqual(result.conflict, []);
  assert.ok(result.assignment && typeof result.assignment === 'object');
  assert.deepEqual(Object.keys(result.assignment).sort(), job.parties.map(p => p.id).sort());
  const used = new Set();
  for (const p of job.parties) {
    const block = result.assignment[p.id];
    assert.ok(Array.isArray(block)); assert.equal(block.length, p.size);
    assert.ok(placements(job, p).some(x => JSON.stringify(x) === JSON.stringify(block)));
    for (const s of block) { assert.ok(!used.has(s)); used.add(s); }
  }
}

function scenario(mask, variant = 0) {
  const sections = [['A1','A2','A3'],['A4','A5','A6'],['B1','B2','B3']];
  const aisle = ['A3','A4','B3'];
  const held = ['A1','A2','A3','A4','A5','A6','B1','B2','B3'].filter((_, i) => mask & (1 << i));
  const rowSets = [['A','B'],['A'],['B']];
  const parties = Array.from({ length: 3 }, (_, i) => ({
    id: `G${i + 1}`, size: 1 + ((variant >> (i+3)) & 1),
    rows: rowSets[((variant >> 6) + i) % rowSets.length], aisle: ((variant >> i) & 1) === 1
  }));
  return { sections, aisle, held, parties };
}

test('compares every hold mask across 192 size, row and aisle variants', () => {
  let cases = 0;
  for (let variant = 0; variant < 192; variant++) for (let mask = 0; mask < 512; mask++) {
    const job = scenario(mask, variant);
    const expected = oracle(job);
    const result = solve(job);
    assert.equal(result.ok, expected.ok, `mask=${mask} variant=${variant}`);
    if (expected.ok) validateWitness(job, result);
    else {
      assert.equal(result.assignment, null);
      assert.ok(Array.isArray(result.conflict));
      assert.equal(result.conflict.length, expected.conflict.length, 'minimum conflict cardinality');
      const ids = new Set(job.parties.map(p => p.id));
      assert.ok(result.conflict.every(id => ids.has(id)));
      const conflictParties = job.parties.filter(p => result.conflict.includes(p.id));
      assert.equal(conflictParties.length, result.conflict.length);
      assert.equal(feasible(job, conflictParties), false);
      for (let n = 1; n < result.conflict.length; n++) for (let m = 1; m < 2 ** result.conflict.length; m++) {
        if (popcount(m) !== n) continue;
        assert.equal(feasible(job, conflictParties.filter((_, i) => m & (1 << i))), true, 'conflict is cardinality-minimal');
      }
    }
    cases++;
  }
  assert.equal(cases, 98304);
});

const cinema = JSON.parse(readFileSync(new URL('../example.json', import.meta.url),'utf8'));
test('check all 153 hold pairs in Lark against an independent search',()=>{
  const all=cinema.sections.flat();
  let count=0;
  for (let a=0;a<all.length;a++) for (const b of all.slice(a+1)) {
    const job={...cinema,held:[all[a],b]};
    const gold=oracle(job), result=solve(job);
    assert.equal(gold.ok,result.ok);
    if(result.ok) validateWitness(job,result);
    else {
      assert.equal(result.conflict.length,gold.conflict.length);
      const parties=job.parties.filter(p=>result.conflict.includes(p.id));
      assert.ok(!feasible(job,parties));
      for (const id of result.conflict) {
        const subset={...job,parties:parties.filter(p=>p.id!==id)};
        assert.ok(checkAssignment(subset,result.witnesses[id]));
        validateWitness(subset,{ok:true,assignment:result.witnesses[id],conflict:[]});
      }
    }
    count++;
  }
  assert.equal(count,153);
});

test('exactly six of the 32 single hold exchanges work',()=>{
  const proposals=exchanges(cinema);
  assert.equal(proposals.length,6);
  let count=0,found=0;
  for(const release of cinema.held) for(const hold of cinema.sections.flat().filter(x=>!cinema.held.includes(x))){
    const job={...cinema,held:cinema.held.map(x=>x===release?hold:x)};
    const move=proposals.find(p=>p.release===release&&p.hold===hold);
    assert.equal(!!move,feasible(job,job.parties));
    count++;
    if(move){
      assert.ok(checkAssignment(job,move.plan));
      validateWitness(job,{ok:true,assignment:move.plan,conflict:[]});
      found++;
    }
  }
  assert.equal(count,32);
  assert.equal(found,6);
});

test('reject held, reused, cross-aisle and missing seats',()=>{
  const job={...cinema,held:['A1','B4']};
  const plan=solve(job).assignment;
  assert.ok(checkAssignment(job,plan));
  for(const patch of [{Fox:['A1','A2']},{Fox:['A3','A4']},{Bee:plan.Fox},{Hare:[]},{Owl:['B5','B6']}]){
    assert.ok(!checkAssignment(job,{...plan,...patch}));
  }
});

test('does not mutate inputs and returns deterministic results', () => {
  const job = deepFreeze(scenario(0, 7));
  assert.deepEqual(solve(job), solve(job));
});

test('empty parties succeed', () => {
  const result = solve({ sections: [['A1']], aisle: [], held: [], parties: [] });
  assert.deepEqual(result, { ok: true, assignment: {}, conflict: [], allowed: {} });
});

test('rejects malformed jobs', () => {
  const base = { sections: [['A1','A2']], aisle: [], held: [], parties: [] };
  const bad = [
    { ...base, sections: [['A1'], ['A1']] },
    { ...base, aisle: ['Z9'] }, { ...base, held: ['Z9'] },
    { ...base, parties: [{ id: 'X', size: 1, rows: ['Z'], aisle: false }] },
    { ...base, parties: [{ id: 'X', size: 0, rows: ['A'], aisle: false }] },
    { ...base, parties: [{ id: 'X', size: 1.5, rows: ['A'], aisle: false }] },
    { ...base, parties: [{ id: 'X', size: 1, rows: ['A'], aisle: false }, { id: 'X', size: 1, rows: ['A'], aisle: false }] },
    { ...base, sections: [['a1']] }, { ...base, sections: [['A0']] },
    { ...base, parties: [{ id: '', size: 1, rows: ['A'], aisle: false }] },
    { ...base, parties: [{ id: 'X', size: 1, rows: ['A'], aisle: 'yes' }] },
    { ...base, parties: [{ id: 'X', size: 1, rows: [], aisle: false }] },
  ];
  for (const job of bad) assert.throws(() => solve(job));
});
