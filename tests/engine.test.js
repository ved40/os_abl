const test = require('node:test');
const assert = require('node:assert');
const { ALGOS, simulate, rank, predict, analyse, sweepQuantum } = require('../engine.js');

const make = rows => rows.map(([arrival, burst, priority = 1], i) => ({ id: 'P' + (i + 1), arrival, burst, priority }));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

// Expected values are standard textbook examples, worked by hand.
test('FCFS', () => close(simulate(make([[0,24],[0,3],[0,3]]), 'FCFS', 1, 0).wt, 17));
test('SJF', () => close(simulate(make([[0,6],[0,8],[0,7],[0,3]]), 'SJF', 1, 0).wt, 7));
test('SRTF', () => close(simulate(make([[0,8],[1,4],[2,9],[3,5]]), 'SRTF', 1, 0).wt, 6.5));
test('Priority', () => close(simulate(make([[0,10,3],[0,1,1],[0,2,4],[0,1,5],[0,5,2]]), 'PRIO', 1, 0).wt, 8.2));
test('Round Robin', () => close(simulate(make([[0,24],[0,3],[0,3]]), 'RR', 4, 0).wt, 17 / 3));
test('MLFQ demotes long jobs', () => {
  const r = simulate(make([[0,10],[0,2]]), 'MLFQ', 2, 0);
  assert.deepStrictEqual(r.tl.map(s => [s.id, s.end]), [['P1',2],['P2',4],['P1',12]]);
});
test('context switch time lowers utilization', () => {
  const r = simulate(make([[0,2],[0,2]]), 'FCFS', 1, 1);
  close(r.util, 80);
});
test('idle CPU is recorded', () => assert.strictEqual(simulate(make([[3,1]]), 'FCFS', 1, 0).tl[0].id, 'idle'));
test('every algorithm runs each process for exactly its burst (random workloads)', () => {
  const R = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  for (let n = 0; n < 2000; n++) {
    const list = make(Array.from({ length: R(1, 8) }, () => [R(0, 15), R(1, 9), R(1, 4)]));
    for (const a of Object.keys(ALGOS)) {
      const r = simulate(list, a, R(1, 4), R(0, 2));
      for (const x of r.rows) {
        assert.strictEqual(r.tl.filter(s => s.id === x.id).reduce((q, s) => q + s.end - s.start, 0), x.burst, a);
        assert.ok(x.wt >= 0 && x.rt >= 0 && x.rt <= x.wt, a);
      }
    }
  }
});
test('ranking and prediction', () => {
  const list = make([[0,7],[2,4],[4,1],[5,4]]);
  const all = Object.keys(ALGOS).map(a => simulate(list, a, 2, 0));
  assert.strictEqual(rank(all, 'wt')[0].algo, 'SRTF');
  assert.strictEqual(predict(analyse(list), 'wt')[0], 'SRTF');
  assert.strictEqual(sweepQuantum(list, 0).length, 7);
});
