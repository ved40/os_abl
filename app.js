/* User interface. Uses the functions in engine.js. */
const $ = id => document.getElementById(id);
const rows = a => a.map(([arrival, burst, priority]) => ({ arrival, burst, priority }));
const PRESETS = {
  'Mixed workload': rows([[0,7,3],[2,4,1],[4,1,4],[5,4,2],[6,2,5]]),
  'Convoy effect': rows([[0,24,2],[1,3,1],[2,3,3]]),
  'Similar burst times': rows([[0,5,2],[1,6,3],[2,5,1],[3,6,4]]),
  'Starvation risk': rows([[0,10,5],[0,4,1],[3,4,1],[6,4,1],[9,4,1],[12,4,1]]),
  'Interactive (short bursts)': rows([[0,2,1],[0,3,2],[1,1,1],[2,2,3],[3,1,2],[4,2,1]]),
  'CPU idle gaps': rows([[0,3,2],[6,4,1],[15,2,3]])
};
const copy = list => list.map(p => ({ ...p }));
let procs = copy(PRESETS['Mixed workload']), results = [], picked = null, timer = null, winner = null, manualQ = null;

try {
  const saved = JSON.parse(localStorage.getItem('cpu-sched'));
  if (saved && Array.isArray(saved.procs)) { procs = saved.procs; $('q').value = saved.q; $('cs').value = saved.cs; }
} catch (e) { /* storage unavailable */ }

const color = id => `var(--c${(+id.slice(1) - 1) % 8})`;
const f = n => +n.toFixed(2);
const show2 = (k, v) => k === 'tp' ? v.toFixed(3) : f(v);
const options = o => Object.entries(o).map(([k, v]) => `<option value="${k}">${Array.isArray(v) ? v[0] : v}</option>`).join('');
$('goal').innerHTML = options(GOALS);
$('algo').innerHTML = options(ALGOS);
$('preset').innerHTML = '<option value="">Choose an example</option>' + Object.keys(PRESETS).map(k => `<option>${k}</option>`).join('');

function drawInputs() {
  $('procs').innerHTML = procs.map((p, i) => `<tr><td><b>P${i + 1}</b></td>${['arrival','burst','priority'].map(k =>
    `<td><input type="number" id="${k}${i}" data-i="${i}" data-k="${k}" min="${k === 'arrival' ? 0 : 1}" value="${p[k]}" aria-label="P${i + 1} ${k}"></td>`).join('')}<td><button data-del="${i}" aria-label="Remove P${i + 1}">Remove</button></td></tr>`).join('');
}
function stop() { clearInterval(timer); timer = null; $('play').textContent = 'Play'; }
const int = (v, min) => Number.isInteger(v) && v >= min && v <= 500;

function run() {
  stop();
  const auto = $('auto').checked, cs = +$('cs').value, goal = $('goal').value;
  $('q').disabled = auto;
  if (!auto && manualQ !== null) { $('q').value = manualQ; manualQ = null; }
  if (auto && manualQ === null) manualQ = $('q').value;
  let q = +$('q').value;
  const ok = procs.length && procs.length <= 20 && int(q, 1) && int(cs, 0) && procs.every(p => int(p.arrival, 0) && int(p.burst, 1) && int(p.priority, 1));
  $('err').textContent = ok ? '' : 'Use whole numbers up to 500 for 1 to 20 processes. Burst, priority and quantum start at 1; arrival and switch time start at 0.';
  $('out').style.display = ok ? 'contents' : 'none';
  if (!ok) return;
  const list = procs.map((p, i) => ({ ...p, id: 'P' + (i + 1) }));
  const sweep = sweepQuantum(list, cs);
  if (auto) { q = rank(sweep, goal)[0].quantum; $('q').value = q; }
  try { localStorage.setItem('cpu-sched', JSON.stringify({ procs, q, cs })); } catch (e) { /* storage unavailable */ }

  results = Object.keys(ALGOS).map(a => simulate(list, a, q, cs));
  const [label, k] = GOALS[goal], ranked = rank(results, goal), a = analyse(list);
  winner = ranked[0];
  const ties = ranked.filter(x => Math.abs(x[k] - winner[k]) < 1e-9);
  const unit = k === 'util' ? '%' : k === 'tp' ? ' processes per time unit' : ' time units';
  const [guess, reason] = predict(a, goal);
  const confirmed = ties.some(x => x.algo === guess);
  const fcfs = results[0], gain = fcfs[k] ? Math.abs(100 * (winner[k] - fcfs[k]) / fcfs[k]) : 0;
  $('rec').innerHTML = `<h2>Recommendation</h2><p><b class="name">${ALGOS[winner.algo]}</b></p>
    <p>${label}: <b>${show2(k, winner[k])}${unit}</b>${gain > 0.5 ? `, ${f(gain)}% better than First Come First Served` : ''}.</p>
    ${ties.length > 1 ? `<p>Tied on this goal: ${ties.map(x => ALGOS[x.algo]).join(', ')}. Chosen for fewer context switches, then lower waiting time.</p>` : ''}
    <p><b>Workload analysis</b></p><ul>
      <li>${a.n} processes, mean burst ${f(a.mean)}, ${a.short} shorter than the mean</li>
      <li>Burst variation ${f(a.cv)}: ${a.cv > 0.5 ? 'mixed short and long jobs' : 'similar job lengths'}</li>
      <li>Arrivals spread over ${a.spread} time units, ${a.levels} priority level${a.levels > 1 ? 's' : ''}</li></ul>
    <p>Rule-based prediction: <b>${ALGOS[guess]}</b>. ${reason}</p>
    <p class="mute">${confirmed ? 'The simulation agrees with the prediction.' : 'The simulation found a better choice than the prediction for this workload.'}</p>`;

  const top = Math.max(...results.map(r => r[k])) || 1;
  $('barTitle').textContent = label;
  $('bars').innerHTML = results.map(r => `<div class="bar ${r === winner ? 'best' : ''}"><span>${ALGOS[r.algo]}</span><span><div style="width:${100 * r[k] / top}%"></div></span><span>${show2(k, r[k])}</span></div>`).join('');

  const sk = k === 'tp' || k === 'util' ? 'wt' : k, stop_ = Math.max(...sweep.map(r => r[sk])) || 1;
  $('sweepTitle').textContent = `Round Robin: ${GOALS[sk][0].replace('Lowest ', '').replace('Fairness (lowest worst-case wait)', 'worst-case wait')} for each time quantum`;
  $('sweep').innerHTML = sweep.map(r => `<div class="bar ${r.quantum === q ? 'best' : ''}"><span>Quantum ${r.quantum}</span><span><div style="width:${100 * r[sk] / stop_}%"></div></span><span>${f(r[sk])}</span></div>`).join('');

  const cols = [['wt','Avg waiting'],['tat','Avg turnaround'],['rt','Avg response'],['maxwt','Worst wait'],['tp','Throughput'],['util','CPU util %'],['switches','Switches']];
  $('cmp').innerHTML = `<tr><th>Algorithm</th>${cols.map(c => `<th>${c[1]}</th>`).join('')}</tr>` +
    results.map(x => `<tr class="${x === winner ? 'best' : ''}"><td>${ALGOS[x.algo]}</td>${cols.map(c => `<td>${show2(c[0], x[c[0]])}</td>`).join('')}</tr>`).join('');
  $('algo').value = winner.algo;
  show();
}

function show() {
  stop();
  picked = results.find(x => x.algo === $('algo').value);
  const end = picked.tl[picked.tl.length - 1].end;
  $('time').max = end; $('time').value = end;
  $('detail').innerHTML = '<tr><th>Process</th><th>Arrival</th><th>Burst</th><th>Completion</th><th>Turnaround</th><th>Waiting</th><th>Response</th></tr>' +
    picked.rows.map(r => `<tr><td>${r.id}</td>${['arrival','burst','completion','tat','wt','rt'].map(k => `<td>${r[k]}</td>`).join('')}</tr>`).join('');
  frame();
}

function frame() {
  const t = +$('time').value, tl = picked.tl, end = tl[tl.length - 1].end, box = $('gantt').parentElement;
  const unit = Math.max(30, (box.clientWidth - 2) / end);
  $('gantt').innerHTML = tl.filter(s => s.start < t).map((s, i) => {
    const e = Math.min(s.end, t), other = s.id === 'idle' || s.id === 'switch';
    return `<div class="blk ${other ? 'idle' : ''}" style="width:${(e - s.start) * unit}px;${other ? '' : 'background:' + color(s.id)}" title="${s.id}: ${s.start} to ${e}">${s.id === 'switch' ? 'CS' : s.id}${i ? '' : `<i>${s.start}</i>`}<span>${e}</span></div>`;
  }).join('');
  const now = tl.find(s => s.start <= t && t < s.end);
  const ran = id => tl.filter(s => s.id === id).reduce((n, s) => n + Math.max(0, Math.min(s.end, t) - s.start), 0);
  const ready = picked.rows.filter(r => r.arrival <= t && ran(r.id) < r.burst && (!now || now.id !== r.id)).map(r => `${r.id} (${r.burst - ran(r.id)} left)`);
  $('state').textContent = t >= end ? `Finished at time ${end}.` : `Time ${t}. CPU: ${now.id === 'switch' ? 'context switch' : now.id}. Waiting: ${ready.join(', ') || 'none'}.`;
  if (timer) box.scrollLeft = box.scrollWidth;
}

$('play').onclick = () => {
  if (timer) return stop();
  const s = $('time');
  if (+s.value >= +s.max) s.value = 0;
  $('play').textContent = 'Pause';
  timer = setInterval(() => { s.value = +s.value + 1; frame(); if (+s.value >= +s.max) stop(); }, +$('speed').value);
  frame();
};
$('time').oninput = () => { stop(); frame(); };
$('algo').onchange = show;
$('procs').oninput = e => { const { i, k } = e.target.dataset; $('preset').value = ''; procs[i][k] = e.target.value === '' ? NaN : +e.target.value; run(); };
$('procs').onclick = e => { const d = e.target.dataset.del; if (d !== undefined) { procs.splice(+d, 1); drawInputs(); run(); } };
$('add').onclick = () => { if (procs.length < 20) { procs.push({ arrival: 0, burst: 3, priority: 1 }); drawInputs(); run(); } };
$('rand').onclick = () => {
  const r = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  procs = Array.from({ length: r(4, 7) }, () => ({ arrival: r(0, 10), burst: r(1, 10), priority: r(1, 5) }));
  $('preset').value = '';
  drawInputs(); run();
};
$('preset').onchange = e => { if (e.target.value) { procs = copy(PRESETS[e.target.value]); drawInputs(); run(); } };
$('import').onclick = () => {
  const lines = $('csv').value.trim().split('\n').map(l => l.trim()).filter(l => l && !/^[a-z]/i.test(l));
  const list = lines.map(l => l.split(/[\s,]+/).map(Number));
  if (!list.length || list.length > 20 || list.some(v => v.length !== 3 || !int(v[0], 0) || !int(v[1], 1) || !int(v[2], 1))) {
    $('csvMsg').textContent = 'Could not load. Give 1 to 20 lines of: arrival, burst, priority.'; return;
  }
  procs = rows(list); $('preset').value = ''; $('csvMsg').textContent = `Loaded ${list.length} processes.`; drawInputs(); run();
};
$('export').onclick = () => {
  const head = 'algorithm,avg_waiting,avg_turnaround,avg_response,worst_wait,throughput,cpu_utilization,switches';
  const text = [head, ...results.map(r => [ALGOS[r.algo], f(r.wt), f(r.tat), f(r.rt), r.maxwt, r.tp.toFixed(3), f(r.util), r.switches].join(','))].join('\n');
  const fail = () => { $('csv').value = text; $('csvBox').open = true; $('csv').select(); $('copyMsg').textContent = 'Copy it from the text box above.'; };
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => { $('copyMsg').textContent = 'Copied.'; }, fail); else fail();
};
['q','cs','goal','auto'].forEach(i => $(i).oninput = run);
addEventListener('resize', () => { if (picked) frame(); });
drawInputs();
run();
