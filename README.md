# Adaptive CPU Scheduling Visualizer

Simulates CPU scheduling algorithms, draws Gantt charts, compares performance and recommends an algorithm for a workload.

## Run
Open `index.html` (or the single file `cpu_scheduling_visualizer.html`) in a browser. Nothing to install.

Tests (needs Node.js 18 or later): `node --test`
Rebuild the single file after editing: `node build.js`

## Files
| File | Purpose |
|---|---|
| engine.js | Scheduling algorithms, metrics, ranking, workload analysis |
| app.js | Inputs, animation, charts and tables |
| index.html, style.css | Page layout and appearance |
| tests/engine.test.js | Automated tests |

## How the adaptive selection works
1. Workload analysis: burst variation, arrival spread and priority levels.
2. A rule-based prediction from those traits and the chosen goal.
3. Every algorithm is simulated, and the best result for the goal is recommended. This is the final decision.
4. Optionally, every Round Robin quantum (up to 50) is tried and the best one is used.

## Algorithm notes
- A lower priority number means a higher priority.
- Aging: priority improves by one level for every 5 time units since arrival; non-preemptive.
- MLFQ: three queues with quantum q, 2q and first come first served. New processes enter the top queue.
- Ties: the running process continues, then earlier arrival, then lower process number.

## Metrics
- Turnaround = completion - arrival
- Waiting = turnaround - burst
- Response = first run - arrival
- Throughput = processes / (last completion - first arrival)
- CPU utilization = total burst / (last completion - first arrival)

## Limits
CPU bursts only (no I/O), single core, up to 20 processes, whole-number times. The quantum is also the top queue slice for MLFQ.
