// The sandbox an indicator runs in: what it is given, what is taken away, and how its shapes are
// bounded before they reach the chart. worker.ts is bundled with esbuild and run here with a stand-in
// for `self`, so the real file is the thing under test. node test/worker.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { tmpdir } from 'node:os';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';

/** A stand-in for @tradecanvas/core's defineIndicator: it hands `calculate` the bars as columns (as
 *  the real one does), keeps the definition, and turns a `calculate` answer into the
 *  `{ series, values }` the worker reads. */
const STUB = `
export function defineIndicator(definition) {
  return { descriptor: definition, calculate(data, config) {
    const bars = { length: data.length, time: [], open: [], high: [], low: [], close: [], volume: [] };
    for (let i = 0; i < data.length; i++) {
      bars.time[i] = data[i].time; bars.open[i] = data[i].open; bars.high[i] = data[i].high;
      bars.low[i] = data[i].low; bars.close[i] = data[i].close; bars.volume[i] = data[i].volume ?? 0;
    }
    const { drawings, ...lines } = definition.calculate({ bars, inputs: config.params, ta: {} });
    const keys = Object.keys(lines);
    const series = new Array(data.length).fill(null);
    const values = new Map();
    for (let i = 0; i < data.length; i++) {
      let point = null;
      for (const key of keys) { const v = lines[key][i]; if (v !== undefined && v !== null && !(typeof v === 'number' && Number.isNaN(v))) (point ??= {})[key] = v; }
      if (point) { series[i] = point; values.set(data[i].time, point); }
    }
    return { series, values };
  } };
}`;

const bundle = join(tmpdir(), `mt5-worker-${process.pid}.mjs`);
const result = await build({
  entryPoints: [new URL('../src/indicators/worker.ts', import.meta.url).pathname],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  write: false,
  plugins: [{
    name: 'core-stub',
    setup(b) {
      b.onResolve({ filter: /^@tradecanvas\/core$/ }, () => ({ path: 'core', namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: STUB, loader: 'js' }));
    },
  }],
});
assert.equal(result.errors.length, 0, `worker.ts bundles: ${result.errors.map((e) => e.text).join('; ')}`);
writeFileSync(bundle, result.outputFiles[0].text);

/**
 * The worker's side of the page. In a worker `self` *is* the global object, so it is made one here
 * too: the sandbox takes the network away from the global, which is what a real worker does. This
 * process does not use any of it afterwards.
 */
const posted = [];
const postMessage = (message) => posted.push(message);
globalThis.self = globalThis;
globalThis.postMessage = postMessage;
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
const realConsole = globalThis.console;
globalThis.console = { log() {}, info() {}, warn() {}, error() {}, debug() {} };
await import(bundle);

const take = () => posted.splice(0);
/** The last message of a kind, without taking the others away. */
const last = (type) => posted.filter((m) => m.type === type).pop();
const send = (message) => globalThis.onmessage({ data: message });

/** Columns of `rows` bars, as the plugin sends them. */
const columns = (rows) => {
  const out = { length: rows.length, time: [], open: [], high: [], low: [], close: [], volume: [] };
  rows.forEach((r, i) => {
    out.time[i] = 1_700_000_000_000 + i * 300_000;
    out.open[i] = r[0]; out.high[i] = r[1]; out.low[i] = r[2]; out.close[i] = r[3]; out.volume[i] = r[4] ?? 10;
  });
  for (const key of ['time', 'open', 'high', 'low', 'close', 'volume']) out[key] = Float64Array.from(out[key]);
  return out;
};
const FLAT = new Array(30).fill([1.1, 1.1005, 1.0995, 1.1, 10]);
const CHART = { timeframe: '5m', period: 300_000, symbol: 'TESTFX', point: 0.00001, contract: 100000, tickSize: 0.00001, tickValue: 1, digits: 5, volumeMin: 0.01, volumeMax: 100, volumeStep: 0.01, currency: 'USD' };
const run = (params, rows = FLAT, mtf = {}) => {
  send({ type: 'run', id: 1, params, bars: columns(rows), mtf, chart: CHART });
  return last('result');
};
const load = (code) => { take(); send({ type: 'load', code }); return take(); };

const boxBreakout = readFileSync(new URL('../src/indicators/boxBreakout.js', import.meta.url), 'utf8');

// --- The app's own indicator loads and runs --------------------------------------------
{
  const messages = load(boxBreakout);
  const loaded = messages.filter((m) => m.type === 'loaded').pop();
  assert.ok(loaded, 'it loads');
  assert.equal(loaded.descriptor.id, 'boxBreakout');
  assert.equal(loaded.descriptor.placement, 'overlay');
  assert.deepEqual(loaded.timeframes, [], 'it reads no other timeframe');
  assert.ok(loaded.buttons?.items.length === 2, 'it has its two buttons');
  for (const { input } of loaded.buttons.items) assert.equal(typeof loaded.descriptor.inputs[input].default, 'boolean', `${input} is an on/off input`);
  // A CSS colour in a plot becomes a place in the chart's own palette.
  assert.deepEqual(loaded.descriptor.plots[0].color, 0, 'the first colour is place 0');
  assert.ok(loaded.descriptor.defaultStyle.colors.includes('#3b82f6'), 'and the palette holds it');
  assert.equal(loaded.descriptor.plots[0].kind, 'background', 'it has the plot that lets shapes go behind');

  const out = run(Object.fromEntries(Object.entries(loaded.descriptor.inputs).map(([name, input]) => [name, input.default])));
  if (!out) { process.stderr.write('DEBUG posted: ' + JSON.stringify(posted, (k, v) => (v && v.buffer ? '<buf>' : v)).slice(0, 2000) + '\n'); }
  assert.ok(out, 'it runs');
  assert.equal(out.id, 1);
  assert.equal(out.levels, null, 'it draws no levels');
  assert.ok(out.ms >= 0, 'and says how long it took');
  const kinds = out.drawings.reduce((all, d) => ({ ...all, [d.kind]: (all[d.kind] ?? 0) + 1 }), {});
  assert.equal(kinds.box, 1, 'one box');
  assert.equal(kinds.table, 1, 'one table');
  assert.deepEqual(kinds.line, undefined, 'no position: the price never left the box');
  const box = out.drawings.find((d) => d.kind === 'box');
  assert.equal(box.behind, true);
  assert.ok(Number.isFinite(box.from.time) && Number.isFinite(box.from.value), 'placed by time and price');
  assert.ok(typeof box.color === 'string' && box.color.startsWith('rgba('), 'a colour see-through stays a colour');
}

// --- A table is bounded before it reaches the chart -------------------------------------
{
  const code = `
defineIndicator({
  id: 'tables', name: 'Tables', placement: 'overlay',
  inputs: {},
  calculate({ bars }) {
    const cells = [];
    for (let i = 0; i < 500; i++) cells.push({ column: 0, row: i, text: 'x'.repeat(500), columnSpan: 999, rowSpan: 999, size: 9999, width: 9999, align: 'sideways', bold: true });
    cells.push({ column: -3, row: -1, text: 'dropped' });
    cells.push({ row: 1, text: 'no column' });
    return { drawings: [{ kind: 'table', position: 'nowhere', columns: 999, rows: 999, cells,
      background: 'red', frameColor: 42, frameWidth: 9999, borderColor: 'blue', borderWidth: -5 }] };
  },
});`;
  const loaded = load(code).filter((m) => m.type === 'loaded').pop();
  assert.ok(loaded, 'it loads');
  const out = run({});
  const table = out.drawings.find((d) => d.kind === 'table');
  assert.ok(table, 'the table arrives');
  assert.equal(table.position, 'top-right', 'a corner that is not one of the nine becomes the top right');
  assert.equal(table.columns, 32, 'the columns are bounded');
  assert.equal(table.rows, 64, 'and so are the rows');
  assert.equal(table.cells.length, 400, 'at most 400 cells');
  const cell = table.cells[0];
  assert.equal(cell.columnSpan, 32, 'a span is bounded');
  assert.equal(cell.rowSpan, 64);
  assert.equal(cell.size, 64);
  assert.equal(cell.width, 100);
  assert.equal(cell.text.length, 400, 'a cell\'s text is cut');
  assert.equal(cell.align, undefined, 'an alignment that is not one of the three is dropped');
  assert.equal(cell.bold, true, 'and a switch that is on is kept');
  assert.equal(table.background, 'red');
  assert.equal(table.frameColor, undefined, 'a colour that is not text is dropped');
  assert.equal(table.frameWidth, 8);
  assert.equal(table.borderColor, 'blue');
  assert.equal(table.borderWidth, 0, 'a width under nought becomes nought');
  assert.ok(table.cells.every((c) => Number.isFinite(c.column) && Number.isFinite(c.row)), 'no cell without a place');
}

// --- The sandbox: what an indicator cannot reach ----------------------------------------
{
  const code = `
defineIndicator({
  id: 'reach', name: 'Reach', placement: 'panel', inputs: {},
  calculate() {
    console.log('fetch', typeof fetch, 'Worker', typeof Worker, 'indexedDB', typeof indexedDB, 'caches', typeof caches, 'WebSocket', typeof WebSocket, 'importScripts', typeof importScripts, 'BroadcastChannel', typeof BroadcastChannel);
    console.log('document', typeof document, 'window', typeof window);
    for (let i = 0; i < 60; i++) console.log('line', i);
    return { x: [1] };
  },
});`;
  load(code);
  const out = run({});
  assert.ok(out, 'it still runs');
  const logs = posted.filter((m) => m.type === 'log');
  assert.ok(logs.length <= 40, `at most 40 lines a run (got ${logs.length})`);
  const first = logs[0]?.text ?? '';
  for (const name of ['fetch', 'Worker', 'indexedDB', 'caches', 'WebSocket', 'importScripts', 'BroadcastChannel']) {
    assert.match(first, new RegExp(`${name} undefined`), `${name} is taken away`);
  }
  assert.match(logs[1]?.text ?? '', /document undefined/, 'there is no DOM');
  assert.match(logs[1]?.text ?? '', /window undefined/, 'and no window');
  assert.equal(typeof fetch, 'undefined', 'and the network is gone from the global too');
}

// --- A file that is not an indicator is refused, with words -----------------------------
{
  const cases = [
    ['// nothing here', /never called defineIndicator/],
    [`const f = () => ({}); defineIndicator({ id: 'a', name: 'A', calculate: f }); defineIndicator({ id: 'b', name: 'B', calculate: f });`, /called twice/],
    [`defineIndicator({ id: 'a', name: 'A' });`, /needs a calculate/],
    [`defineIndicator({ calculate() { return {}; } });`, /needs an id and a name/],
    [`defineIndicator({ id: 'a', name: 'A', inputs: { InpOn: { default: 3 } }, buttons: { items: [{ input: 'InpOn', label: 'On' }] }, calculate() { return {}; } });`, /is not an on\/off input/],
  ];
  for (const [code, why] of cases) {
    const messages = load(code);
    const failed = messages.filter((m) => m.type === 'failed').pop();
    assert.match(failed?.message ?? '', why, code.slice(0, 40));
  }

  // A shape whose kind is not one of the four is refused when it is drawn, not when it loads.
  const loaded = load(`defineIndicator({ id: 'a', name: 'A', calculate({ bars }) { return { drawings: [{ kind: 'blob' }] }; } });`).filter((m) => m.type === 'loaded').pop();
  assert.ok(loaded, 'a bad shape does not stop the file loading');
  run({});
  assert.match(last('failed')?.message ?? '', /kind is one of box, line, label, polyline, table/, 'and it is named when it is drawn');

  // A shape with no place is left out rather than refused.
  load(`defineIndicator({ id: 'a', name: 'A', calculate() { return { drawings: [{ kind: 'line', from: { time: 'x', value: 1 }, to: { time: 2, value: 2 } }] }; } });`);
  assert.deepEqual(run({}).drawings, [], 'a shape with no place is left out');
}

// --- A mistake in `calculate` is reported with the line it is on ------------------------
{
  const code = [
    `defineIndicator({`,
    `  id: 'broken', name: 'Broken', inputs: {},`,
    `  calculate() {`,
    `    return { x: nope };`,
    `  },`,
    `});`,
  ].join('\n');
  assert.ok(load(code).filter((m) => m.type === 'loaded').pop(), 'it loads');
  run({});
  const failed = last('failed');
  assert.match(failed.message, /nope is not defined/, 'the error is named');
  assert.equal(failed.line, 4, 'and its line in the user\'s own code');
  assert.equal(failed.id, 1, 'and the run it was of');
}

globalThis.console = realConsole;
rmSync(bundle, { force: true });
console.log('worker: the sandbox, the limits, the tables and the shapes as they should be');
