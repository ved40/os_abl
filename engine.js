/* Scheduling engine. No DOM code here, so it can be tested with Node. */
const ALGOS = {
  FCFS: 'First Come First Served', SJF: 'Shortest Job First', SRTF: 'Shortest Remaining Time First',
  PRIO: 'Priority (non-preemptive)', PPRIO: 'Priority (preemptive)', AGING: 'Priority with aging',
  RR: 'Round Robin', HRRN: 'Highest Response Ratio Next', MLFQ: 'Multilevel Feedback Queue'
};
const AGE_STEP = 5; // AGING: priority improves by one level for every 5 units since arrival

function simulate(list, algo, quantum, cs) {
  const p = list.map((x, i) => ({ ...x, i, rem: x.burst, first: null, end: null, level: 0, used: 0, seq: 0 }));
  const order = [...p].sort((a, b) => a.arrival - b.arrival || a.i - b.i);
  const tl = [], queue = [];
  let t = 0, next = 0, done = 0, last = null, switches = 0, seq = 0;
  const admit = () => { while (next < order.length && order[next].arrival <= t) { order[next].seq = seq++; queue.push(order[next++]); } };
  const push = (id, len) => { const l = tl[tl.length - 1]; if (l && l.id === id) l.end += len; else tl.push({ id, start: t, end: t + len }); t += len; };
  // Lower key wins.
  const key = {
    FCFS: x => x.arrival, SJF: x => x.burst, SRTF: x => x.rem, PRIO: x => x.priority, PPRIO: x => x.priority,
    AGING: x => x.priority - Math.floor((t - x.arrival) / AGE_STEP),
    HRRN: x => -(t - x.arrival + x.burst) / x.burst, MLFQ: x => x.level
  };
  const tie = (a, b) => algo === 'MLFQ' ? a.seq - b.seq
    : a === last ? -1 : b === last ? 1 : a.arrival - b.arrival || a.i - b.i;
  const pick = () => {
    if (algo === 'RR') return 0;
    let best = 0;
    for (let k = 1; k < queue.length; k++) {
      const d = key[algo](queue[k]) - key[algo](queue[best]);
      if (d < 0 || (d === 0 && tie(queue[k], queue[best]) < 0)) best = k;
    }
    return best;
  };
  const preemptive = algo === 'SRTF' || algo === 'PPRIO';

  while (done < p.length) {
    admit();
    if (!queue.length) { push('idle', order[next].arrival - t); last = null; continue; }
    const cur = queue.splice(pick(), 1)[0];
    if (last && last !== cur) { switches++; if (cs) { push('switch', cs); admit(); } }
    if (cur.first === null) cur.first = t;
    const run = algo === 'RR' ? Math.min(quantum, cur.rem) : preemptive || algo === 'MLFQ' ? 1 : cur.rem;
    push(cur.id, run);
    cur.rem -= run;
    last = cur;
    admit();
    if (cur.rem === 0) { cur.end = t; done++; continue; }
    // MLFQ: queue 0 has quantum q, queue 1 has 2q, queue 2 runs first come first served.
    if (algo === 'MLFQ' && cur.level < 2 && ++cur.used === quantum * (cur.level + 1)) { cur.level++; cur.used = 0; cur.seq = seq++; }
    queue.push(cur);
  }

  const rows = p.map(x => {
    const tat = x.end - x.arrival;
    return { id: x.id, arrival: x.arrival, burst: x.burst, priority: x.priority, completion: x.end, tat, wt: tat - x.burst, rt: x.first - x.arrival };
  });
  const avg = k => rows.reduce((s, r) => s + r[k], 0) / rows.length;
  const span = t - order[0].arrival, busy = p.reduce((s, x) => s + x.burst, 0);
  return { algo, tl, rows, switches, quantum, wt: avg('wt'), tat: avg('tat'), rt: avg('rt'),
    maxwt: Math.max(...rows.map(r => r.wt)), tp: rows.length / span, util: 100 * busy / span };
}

const GOALS = {
  wt: ['Lowest average waiting time', 'wt', 1], tat: ['Lowest average turnaround time', 'tat', 1],
  rt: ['Lowest average response time', 'rt', 1], maxwt: ['Fairness (lowest worst-case wait)', 'maxwt', 1],
  tp: ['Highest throughput', 'tp', -1], util: ['Highest CPU utilization', 'util', -1]
};

/* Best first. Ties: fewer context switches, then lower waiting time. */
function rank(results, goal) {
  const [, k, sign] = GOALS[goal];
  return [...results].sort((a, b) => Math.abs(a[k] - b[k]) > 1e-9 ? sign * (a[k] - b[k]) : a.switches - b.switches || a.wt - b.wt);
}

/* Adaptive quantum: try every value and keep the best one for the goal. */
function sweepQuantum(list, cs) {
  const max = Math.min(Math.max(...list.map(p => p.burst)), 50);
  return Array.from({ length: max }, (_, i) => simulate(list, 'RR', i + 1, cs));
}

function analyse(list) {
  const b = list.map(p => p.burst), mean = b.reduce((a, c) => a + c, 0) / b.length;
  const cv = Math.sqrt(b.reduce((a, c) => a + (c - mean) ** 2, 0) / b.length) / mean;
  const arr = list.map(p => p.arrival);
  return { n: list.length, mean, cv, spread: Math.max(...arr) - Math.min(...arr),
    levels: new Set(list.map(p => p.priority)).size, short: b.filter(x => x < mean).length };
}

/* Rule-based prediction from workload traits, made before looking at simulation results. */
function predict(a, goal) {
  const varied = a.cv > 0.5, together = a.spread === 0;
  if (goal === 'rt') return ['RR', 'Response time depends on how soon each process first gets the CPU, and short time slices give that.'];
  if (goal === 'maxwt') return ['FCFS', 'Serving in arrival order stops any process from being overtaken.'];
  if (goal === 'tp' || goal === 'util') return ['FCFS', 'All algorithms do the same CPU work, so the one with least switching overhead is preferred.'];
  if (!varied && together) return ['SJF', 'Jobs arrive together and have similar lengths, so preemption adds little.'];
  if (!varied) return ['SJF', 'Job lengths are similar, so ordering by length without preemption is enough.'];
  return together ? ['SJF', 'Job lengths vary and all jobs are present at the start, so running the shortest first is best.']
    : ['SRTF', 'Job lengths vary and jobs arrive over time, so a new short job should preempt a long one.'];
}

if (typeof module !== 'undefined') module.exports = { ALGOS, GOALS, simulate, rank, sweepQuantum, analyse, predict };
