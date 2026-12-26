// boxBreakout.js on bars made up here: the boxes, the positions, the stops, the targets, the volume
// and the figures the table says. node test/boxBreakout.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../src/indicators/boxBreakout.js', import.meta.url), 'utf8');
let definition;
new Function('defineIndicator', source)((given) => (definition = given));
assert.ok(definition, 'the file calls defineIndicator()');
assert.equal(definition.id, 'boxBreakout');
assert.equal(definition.placement, 'overlay');
// A `background` plot is what lets its shapes be drawn behind the candles.
assert.ok(definition.plots.some((plot) => plot.kind === 'background'), 'a background plot');

const inputs = Object.fromEntries(Object.entries(definition.inputs).map(([name, input]) => [name, input.default]));
/** A symbol the broker has described: EURUSD, 5 decimals, 100000 to a lot, 0.01 lots. */
const spec = { point: 0.00001, contract: 100000, tickSize: 0.00001, tickValue: 1, digits: 5, volumeMin: 0.01, volumeMax: 100, volumeStep: 0.01, currency: 'USD' };
const chart = { timeframe: '5m', period: 300_000, symbol: 'EURUSD', ...spec };

const BASE = 1_700_000_000_000;
/** Bars written out: each `[open, high, low, close]`, five minutes apart. */
const series = (rows) => ({
  length: rows.length,
  time: rows.map((_, i) => BASE + i * 300_000),
  open: rows.map((r) => r[0]),
  high: rows.map((r) => r[1]),
  low: rows.map((r) => r[2]),
  close: rows.map((r) => r[3]),
  volume: rows.map(() => 10),
});
/** Twenty bars that go nowhere: the box they make is never broken. */
const FLAT = new Array(20).fill([1.1, 1.1005, 1.0995, 1.1]);
const run = (rows, over = {}, given = chart) => definition.calculate({ bars: series(rows), inputs: { ...inputs, ...over }, chart: given });
const of = (out, kind) => out.drawings.filter((d) => d.kind === kind);
const closed = (out) => of(out, 'line').filter((d) => d.lineStyle !== 'dashed');
const open = (out) => of(out, 'line').filter((d) => d.lineStyle === 'dashed');
/** A price, within a hair: 1.1005 + 2 x 0.001 is not exactly 1.1025 in binary floating point. */
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} is not ${expected}`);
/** A figure of the table, by the label beside it. */
const figure = (out, label) => {
  const table = of(out, 'table')[0];
  const row = table.cells.find((c) => c.text === label)?.row;
  assert.ok(row !== undefined, `the table has a row for ${label}`);
  return table.cells.find((c) => c.row === row && c.column === 1).text;
};

// --- Nothing to work out -----------------------------------------------------------------
assert.deepEqual(definition.calculate({ bars: series([]), inputs, chart }).drawings, [], 'no bars');
assert.deepEqual(definition.calculate({ bars: series([FLAT[0]]), inputs, chart }).drawings, [], 'one bar');

// --- A box that is never broken is one box, and no position ------------------------------
{
  const out = run(FLAT);
  assert.deepEqual(of(out, 'box').length, 1, 'one box');
  const box = of(out, 'box')[0];
  near(box.from.value, 1.1005, 'the top is the high');
  near(box.to.value, 1.0995, 'the bottom is the low');
  assert.equal(box.from.time, BASE, 'from the first bar');
  assert.equal(box.to.time, BASE + 19 * 300_000, 'to the last one');
  assert.equal(box.lineStyle, 'dotted', 'a box still open is dotted');
  assert.equal(box.behind, true, 'and drawn behind the candles');
  assert.deepEqual(of(out, 'line'), [], 'no position');
  assert.equal(figure(out, 'کل معاملات'), '0', 'the table says no trades');
}

// --- A break up opens a buy at the top of the box, and it stays open --------------------
{
  const rows = [...FLAT.slice(0, 10), [1.1002, 1.1008, 1.1002, 1.1006], ...new Array(9).fill([1.1004, 1.1007, 1.1003, 1.1006])];
  const out = run(rows);
  assert.equal(of(out, 'box').length, 2, 'the box that broke, and the one that took its place');
  assert.equal(of(out, 'box')[0].lineStyle, 'solid', 'a broken box is solid');
  assert.deepEqual(closed(out), [], 'nothing closed yet');
  const live = open(out);
  assert.equal(live.length, 1, 'one position is open');
  near(live[0].from.value, 1.1005, 'entered at the top of the box');
  near(live[0].to.value, 1.1006, 'and drawn to the newest close');
  assert.equal(figure(out, 'کل معاملات'), '0', 'an open position is not a trade yet');
}

// --- A stop is the height of the box: it is the far side of it --------------------------
{
  // The box is 1.1005 to 1.0995, so a buy at the top is stopped at the bottom.
  const rows = [
    ...FLAT.slice(0, 10),
    [1.1002, 1.1008, 1.1002, 1.1006], // breaks up: buy at 1.1005, stop 1.0995, target 1.1025
    [1.1004, 1.1006, 1.0990, 1.0995], // falls through the stop; that also breaks the new box down
    ...new Array(8).fill([1.0996, 1.0998, 1.0994, 1.0996]),
  ];
  const out = run(rows);
  const done = closed(out);
  assert.equal(done.length, 2, 'the buy stopped, and the sell that the break down opened');
  assert.equal(done[0].color, '#ef5350', 'a stop is drawn in the loss colour');
  near(done[0].from.value, 1.1005, 'entered at the top of the box');
  near(done[0].to.value, 1.0995, 'stopped at the bottom of it');
  assert.equal(done[1].color, '#26a69a', 'the sell hit its target');
  near(done[1].from.value, 1.1002, 'entered at the bottom of the second box');
  assert.equal(figure(out, 'کل معاملات'), '2');
  assert.equal(figure(out, 'سودده'), '1');
  assert.equal(figure(out, 'ضررده'), '1');
  assert.equal(figure(out, 'نرخ برد'), '50.0٪');
  // 0.1 lots, 100000 to a lot, 0.00001 a tick worth 1: -10.00 then +12.00.
  assert.equal(figure(out, 'سود و زیان'), '+2.00');
  assert.equal(figure(out, 'بالانس'), '1002.00');
  assert.equal(figure(out, 'ارزش'), '1002.00', 'nothing open, so the equity is the balance');
  assert.equal(figure(out, 'مارجین'), '0.00', 'nothing open, so no margin is used');
}

// --- A target is a multiple of the stop -------------------------------------------------
{
  // Break up at 1.1005, stop 1.0995, target two stops above it: 1.1025. The bar that reaches the
  // target closes back inside the box the breakout made, so nothing else is opened after it.
  const rows = [...FLAT.slice(0, 10), [1.1002, 1.1008, 1.1002, 1.1006], [1.1006, 1.1030, 1.1005, 1.1007], ...new Array(8).fill([1.1004, 1.1007, 1.1003, 1.1006])];
  const out = run(rows);
  const done = closed(out);
  assert.equal(done.length, 1, 'one position, closed');
  near(done[0].to.value, 1.1025, 'two stops above the entry');
  assert.equal(done[0].color, '#26a69a', 'a target is drawn in the win colour');
  assert.equal(figure(out, 'سودده'), '1');
  assert.equal(figure(out, 'ضررده'), '0');
  assert.equal(figure(out, 'سود و زیان'), '+20.00', '0.1 lots, 0.002 of price, 100000 to a lot');
}

// --- Manual stop and target -------------------------------------------------------------
{
  const rows = [
    ...FLAT.slice(0, 10),
    [1.1002, 1.1008, 1.1002, 1.1006],
    [1.1007, 1.1010, 1.1007, 1.1009], // the typed target: 1.1005 + 0.0004
    ...new Array(8).fill([1.1008, 1.1009, 1.1007, 1.1008]),
  ];
  const out = run(rows, { InpAutoSL: false, InpSLManual: 0.0005, InpAutoTP: false, InpTPManual: 0.0004 });
  const done = closed(out);
  near(done[0].to.value, 1.1009, 'the target typed in');
  assert.equal(done[0].color, '#26a69a', 'and it was hit');
  near(done[0].from.value, 1.1005, 'the entry is still the top of the box');
}

// --- A stop of zero opens nothing -------------------------------------------------------
{
  const rows = [...FLAT.slice(0, 10), [1.1002, 1.1008, 1.1002, 1.1006], ...new Array(9).fill([1.1004, 1.1007, 1.1003, 1.1006])];
  const out = run(rows, { InpAutoSL: false, InpSLManual: 0 });
  assert.deepEqual(of(out, 'line'), [], 'no stop, no trade');
  assert.equal(figure(out, 'کل معاملات'), '0');
}

// --- Candles inside the box make no new lines and open nothing --------------------------
{
  // A slow drift that stays inside the first box, then one break out of it.
  const rows = [...FLAT.slice(0, 10), [1.1001, 1.1002, 1.0999, 1.1001], [1.1002, 1.1003, 1.1000, 1.1002], [1.1003, 1.1004, 1.1001, 1.1003], [1.1002, 1.1008, 1.1002, 1.1006], ...new Array(6).fill([1.1004, 1.1007, 1.1003, 1.1006])];
  const out = run(rows);
  const boxes = of(out, 'box');
  assert.equal(boxes.length, 2, `one box for the drift inside, one for the break (got ${boxes.length})`);
  assert.equal(boxes[0].to.time, boxes[1].from.time, 'the second box starts where the first broke');
  assert.equal(closed(out).length, 0, 'nothing was opened while the price was inside');
}

// --- Only one position at a time --------------------------------------------------------
{
  const rows = [
    ...FLAT.slice(0, 10),
    [1.1002, 1.1008, 1.1002, 1.1006], // buy at 1.1005
    [1.1009, 1.1015, 1.1009, 1.1014], // breaks up again while the buy is open: drawn, not traded
    [1.1015, 1.1020, 1.1015, 1.1019],
    ...new Array(8).fill([1.1017, 1.1019, 1.1016, 1.1018]),
  ];
  const out = run(rows);
  const lines = of(out, 'line');
  assert.equal(lines.length, 1, 'the second break opens nothing');
  assert.equal(open(out).length, 1, 'the first position is still open');
  assert.equal(figure(out, 'کل معاملات'), '0', 'and nothing has closed');
}

// --- The volume follows the balance -----------------------------------------------------
{
  const rows = [...FLAT.slice(0, 10), [1.1002, 1.1008, 1.1002, 1.1006], ...new Array(9).fill([1.1004, 1.1007, 1.1003, 1.1006])];
  assert.equal(figure(run(rows), 'حجم هر معامله'), '0.10 لات', '1000 of capital, 0.01 a 100');
  assert.equal(figure(run(rows, { InpCapital: 2500 }), 'حجم هر معامله'), '0.25 لات', '2500 of capital, stepped to 0.01');
  assert.equal(figure(run(rows, { InpCapital: 40 }), 'حجم هر معامله'), '0.01 لات', 'and never under the smallest lot');
}

// --- Cross and isolated margin ----------------------------------------------------------
{
  const rows = [...FLAT.slice(0, 10), [1.1002, 1.1008, 1.1002, 1.1006], ...new Array(9).fill([1.1004, 1.1007, 1.1003, 1.1006])];
  assert.equal(figure(run(rows), 'حالت مارجین'), 'Cross', 'cross margin by default');
  assert.equal(figure(run(rows, { InpCrossMargin: false }), 'حالت مارجین'), 'Isolated', 'isolated when asked');
  // 0.1 lots of EURUSD at 1.1005 is 11005 of notional; at 1:100 that is 110.05 of margin.
  assert.equal(figure(run(rows), 'مارجین'), '110.05', 'the margin one position takes');
}

// --- A break on the wick instead of the close -------------------------------------------
{
  const rows = [...FLAT.slice(0, 10), [1.1002, 1.1010, 1.1002, 1.1004], ...new Array(9).fill([1.1004, 1.1008, 1.1003, 1.1005])];
  const onClose = run(rows);
  assert.deepEqual(of(onClose, 'line'), [], 'a wick alone does not break the box');
  const onWick = run(rows, { InpUseClose: false });
  assert.equal(open(onWick).length, 1, 'the wick does when asked');
  near(open(onWick)[0].from.value, 1.1005, 'entered at the top of the box');
}

// --- Nothing known of the symbol: no money, but the trades still count ------------------
{
  const rows = [...FLAT.slice(0, 10), [1.1002, 1.1008, 1.1002, 1.1006], ...new Array(9).fill([1.1004, 1.1007, 1.1003, 1.1006])];
  const bare = { timeframe: '5m', period: 300_000, symbol: '', point: 0, contract: 0, tickSize: 0, tickValue: 0, digits: 0, volumeMin: 0, volumeMax: 0, volumeStep: 0, currency: '' };
  const out = run(rows, {}, bare);
  assert.equal(open(out).length, 1, 'the position is drawn');
  assert.equal(figure(out, 'سود و زیان'), '0.00', 'and the money is nought without a contract size');
}

// --- The shapes, the buttons and the inputs ---------------------------------------------
{
  const out = run(FLAT);
  const table = of(out, 'table')[0];
  assert.equal(table.position, 'top-right', 'the table sits in a corner of the pane');
  assert.equal(table.columns, 2);
  assert.ok(table.cells.every((c) => c.column < 2 && c.row < table.rows), 'every cell is inside the table');
  assert.ok(of(out, 'table').length <= 1, 'one table');
  assert.equal(figure(run(FLAT, { InpTablePos: 'bottom-left' }), 'کل معاملات'), '0');
  assert.equal(of(run(FLAT, { InpTablePos: 'bottom-left' }), 'table')[0].position, 'bottom-left', 'the corner can be asked for');
  assert.deepEqual(of(run(FLAT, { InpShowBoxes: false }), 'box'), [], 'the boxes can be hidden');
  assert.deepEqual(of(run(FLAT, { InpShowTable: false }), 'table'), [], 'and so can the table');
}
assert.ok(definition.buttons, 'it has buttons');
for (const { input } of definition.buttons.items) assert.equal(typeof inputs[input], 'boolean', `${input} is an on/off input`);
for (const [name, input] of Object.entries(definition.inputs)) assert.ok(name in inputs, `${name} has a default`);
for (const [name, input] of Object.entries(definition.inputs)) if (input.min !== undefined) assert.ok(inputs[name] >= input.min, `${name} starts inside its bounds`);
for (const [name, input] of Object.entries(definition.inputs)) if (input.max !== undefined) assert.ok(inputs[name] <= input.max, `${name} starts inside its bounds`);

console.log('boxBreakout: the boxes, the breaks, one position at a time, the stops, the targets, the volume, the margin and the table all as they should be');
