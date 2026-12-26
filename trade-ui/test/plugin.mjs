// The page's half of the indicators: the check that turns a mistake in an indicator into words the
// author can read. node test/plugin.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const out = await build({
  entryPoints: [new URL('../src/indicators/contract.ts', import.meta.url).pathname],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  write: false,
});
assert.equal(out.errors.length, 0, `contract.ts bundles: ${out.errors.map((e) => e.text).join('; ')}`);
const module = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
const { validate } = module;

/** A definition as the worker reports it: inputs by name, plots as a list. */
const definition = (extra) => ({
  placement: 'overlay',
  inputs: { InpLength: { kind: 'int', default: 14 } },
  plots: [{ key: 'line', kind: 'line', lineWidth: 1, dash: '', color: '#3b82f6' }],
  ...extra,
});
const check = (given = definition(), params = { InpLength: 14 }, buttons = null) => validate(given, buttons, params);

// --- A good indicator -------------------------------------------------------------------
assert.equal(check(), null, 'a well-formed indicator is accepted');

// --- What it cannot do without ----------------------------------------------------------
assert.equal(check(definition({ placement: 'nowhere' })), 'A placement of overlay, panel, background, sub-pane, oscillator.', 'and a placement it knows');
assert.equal(check(definition({ plots: [] })), 'A plots list, each with a key, a kind, a lineWidth, a dash and a color.', 'and at least one plot');
assert.equal(check(definition({ plots: [{ key: 'line', kind: 'line' }] })), 'A plots list, each with a key, a kind, a lineWidth, a dash and a color.', 'each with what a plot needs');
assert.equal(check(definition({ plots: [{ key: 'line', kind: 'blob', lineWidth: 1, dash: '', color: '#fff' }] })), 'A plot kind of line, histogram, dots, step, markers, background, area, barColor, candles.', 'and a kind it knows');
assert.equal(check(definition({ inputs: { InpLength: { default: 14 } } })), 'InpLength: no `kind`.', 'and every input a kind');
assert.equal(check(definition({ inputs: { InpLength: { kind: 'int' } } })), 'InpLength: no `default`.', 'and every input a default');
assert.equal(check(definition({ inputs: { InpLength: { kind: 'int', default: 14, min: 1, max: 100 } } }), { InpLength: 0 }),
  'InpLength: a number of 1 or more.', 'a number below its least is refused');
assert.equal(check(definition({ inputs: { InpLength: { kind: 'int', default: 14, min: 1, max: 100 } } }), { InpLength: 101 }),
  'InpLength: a number of at most 100.', 'and one above its most');
assert.equal(check(definition({ inputs: { InpLength: { kind: 'int', default: 14 } } }), { InpLength: 'x' }), 'InpLength: a number.', 'and a number that is not one');
assert.equal(check(definition({ inputs: { InpOn: { kind: 'boolean', default: true } } }), { InpOn: true }, { items: [{ input: 'InpOn' }] }),
  null, 'a button over an on/off input is accepted');
assert.equal(check(definition({ buttons: [{ input: 'InpLength' }] }), { InpLength: 14 }, { items: [{ input: 'InpLength' }] }),
  'buttons: "InpLength" is not an on/off input.', 'and over anything else is refused');
assert.equal(check(definition({ inputs: { InpOn: { kind: 'boolean', default: true } } }), { InpOn: 'yes' }), 'InpOn: true or false.', 'a switch that is not one or the other');

console.log('contract: what an indicator needs, and what it is told when it does not have it');
