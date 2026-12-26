<div dir="rtl">

# راهنمای نوشتن اندیکاتور برای MT5 Runner

این فایل را به هر هوش مصنوعی بدهید؛ همهٔ چیزی که برای نوشتن یک اندیکاتور روی نمودار این برنامه لازم است اینجاست: قالب کد، ورودی‌ها، انواع خطوط، شکل‌ها، جدول، محدودیت‌های محیط اجرا، و دو نمونهٔ کامل.

**چطور اندیکاتور را وارد برنامه کنم:** نوار ابزار بالای نمودار ← دکمهٔ «اندیکاتورهای من» (آیکون `</>`) ← «+ اندیکاتور تازه» ← کد را جای‌گذاری کنید ← «ذخیره و اجرا». برای اصلاح یک اندیکاتور موجود، روی نامش بزنید. کد در گوشی ذخیره می‌شود و هر بار برنامه باز شود اجرا می‌شود.

</div>

---

# Writing an indicator for MT5 Runner

## 1. What this is

MT5 Runner is an Android app that runs a hidden MetaTrader 5 and draws its market on a
[TradeCanvas](https://github.com/bonguynvan/tradecanvas) chart inside a WebView. Users can write
their own indicators in JavaScript. Those indicators live in
[`trade-ui/src/indicators/`](../src/indicators/) when they ship with the app, and in the phone's
`localStorage` (key `mt5:indicators`) when the user writes them.

An indicator is **one file that calls `defineIndicator(...)` exactly once**. Nothing else. No
imports, no `export`, no class, no drawing code.

```js
defineIndicator({
  id: 'myIndicator',
  name: 'My indicator',
  placement: 'panel',
  inputs: { fast: { default: 12, kind: 'int', min: 1, max: 500, label: 'Fast' } },
  plots: [{ key: 'diff', title: 'Diff', color: '#3b82f6', width: 2 }],
  levels: [0],
  calculate({ bars, inputs, ta }) {
    const fast = ta.ema(bars.close, inputs.fast);
    const slow = ta.ema(bars.close, inputs.slow);
    return { diff: fast.map((v, i) => (v == null || slow[i] == null ? null : v - slow[i])) };
  },
});
```

`defineIndicator` is the only global you are given besides the standard JavaScript library.
Everything else comes in through the `calculate` context (§5).

---

## 2. The sandbox: what you can and cannot do

Each indicator runs in **its own Web Worker**. This is a hard boundary, not a convention.

**You cannot:**

| | why |
|---|---|
| `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `WebTransport`, `BroadcastChannel` | deleted from the global scope; the page's content policy blocks the network anyway |
| `importScripts`, dynamic `import()`, `import` statements | the worker has no module loader and no files |
| `Worker`, `SharedWorker` | deleted |
| `indexedDB`, `caches`, `localStorage` | deleted or absent |
| the DOM, `document`, `window` | a worker has none |
| place an order, read the account, touch MetaTrader | the worker is handed bars and gives back lines. An indicator copied from a stranger cannot trade. |

**You can:**

- ordinary JavaScript: arrays, `Math`, `Map`, `Set`, `Float64Array`, `JSON`, `performance.now()`
- `console.log / info / warn / error` — up to **40 lines per run**, shown in the editor's console
- `defineIndicator(...)` once

**Limits that will stop a run:**

| limit | value | what happens |
|---|---|---|
| one run | **6000 ms** | the worker is terminated, the editor says `Stopped: one run took longer than 6 seconds.`, and the indicator restarts only on the next change of its inputs or timeframe — not on every tick |
| loading the file | 6000 ms | same |
| runs per indicator | at least **200 ms** apart | ticks arrive faster than anyone can see |
| drawings per run | **6000** | the last 6000 are kept; earlier ones are dropped |
| table cells | **400** | the first 400 are kept |
| one `calculate` | the whole series | it is called with every loaded bar on every run. Be O(n), not O(n²). |

If an indicator is slow enough to matter, the app's own [`plugin.ts`](../src/indicators/plugin.ts)
already batches runs, debounces them and fits the last answer onto bars that arrived since. You do
not need to cache anything yourself — but you must not allocate wildly per bar.

---

## 3. The definition object

```js
defineIndicator({ id, name, shortName, placement, category, timeframes, inputs, plots, fills,
                  scale, levels, levelLooks, alertConditions, buttons, defaultStyle, calculate })
```

| field | required | what |
|---|---|---|
| `id` | yes | a unique id, lowercase, no spaces: `'boxBreakout'`. The app rewrites it to `js:<id>` internally; **always test your id with `id.startsWith('js:')`** if you ever need to know whether an indicator is the user's own. |
| `name` | yes | the name in the Indicators dialog and the editor. |
| `shortName` | no | the name in the legend row. Defaults to `name`. |
| `placement` | no | `'overlay'` — on the prices. `'panel'` (default) — in a pane of its own under them. |
| `category` | no | `{ id, label }` for a group of your own in the picker; the app sets `{ id: 'mine', label: 'JavaScript' }`. |
| `timeframes` | no | other timeframes to read, e.g. `['5m', '1h']`. They arrive as `mtf['5m']` (§6). |
| `inputs` | no | the settings, by name (§4). |
| `plots` | no | how each line is drawn (§7). **Declare it**: without it, every field `calculate` returns counts as a line. |
| `fills` | no | shading between two plots (§8). |
| `scale` | no | the pane's value scale: `{ min, max, zero }`. |
| `levels` | no | horizontal lines across the pane: `[30, 70]`, or `(ctx) => number[]` to follow the inputs. |
| `levelLooks` | no | how some levels are drawn: `[{ price, color, lineStyle, width, title }]`. |
| `alertConditions` | no | moments a viewer can set an alert on (§11). |
| `buttons` | no | small buttons on the chart for on/off inputs (§12). |
| `defaultStyle` | no | the colours and line widths it starts with. The app fills this from your plot colours. |
| `calculate` | yes | the function (§5). |

---

## 4. Inputs

```js
inputs: {
  period:   { default: 14,   kind: 'int',    min: 1, max: 500, label: 'Period' },
  mult:     { default: 2,    kind: 'number', min: 0,            label: 'Multiplier' },
  show:     { default: true,                                    label: 'Show the line' },
  color:    { default: '#26a69a', kind: 'color',                label: 'Colour' },
  mode:     { default: 'sma', options: [{ value: 'sma', label: 'SMA' }, { value: 'ema', label: 'EMA' }], label: 'Average' },
  src:      { default: 'close', source: true,                   label: 'Price' },
  name:     { default: '',    kind: 'text',                     label: 'Its name' },
}
```

`kind` is read from the rest of the spec and the default when you leave it out: `source`, then
`options`, then the default's type (a number is `'number'`, stepped by 1 when whole; a `#rrggbb`
text is `'color'`; `true`/`false` is a switch). Only a declared `'int'` is rounded as it is typed.

| kind | edited as | value in `calculate` |
|---|---|---|
| `'int'` | a whole number | `number` |
| `'number'` | any number | `number` |
| `'boolean'` | a switch | `boolean` |
| `'choice'` | a select of `options` | the option's `value` |
| `'source'` | a price (`'close'`, `'hl2'`, `'ohlc4'`…) or another indicator's line (`'ind:<instanceId>:<key>'`) | a string; **the indicator then reads it as `bars.close`** |
| `'color'` | a colour picker | `'#rrggbb'` |
| `'text'` | free text | `string` |

Rules that matter:

- **Every input needs a `default`.** It is what the settings dialog starts with and what the legend
  row is compared against.
- **Give every input a `label`.** Without one, the settings dialog writes the name in words
  (`InpSmoother` becomes "Inp smoother").
- `min`/`max`/`step` bound what the dialog lets the user type. An input's default must sit inside
  them.
- Name inputs `InpSomething` in the app's own indicators so they sort together; the user's can be
  anything.
- **Numbers do not appear beside the name in the legend row** for an indicator whose id begins with
  `js:` — that is deliberate (§13). Do not put figures you need to see at a glance into inputs that
  only exist to be read; put them in a `label` or a `table` drawing instead.

---

## 5. `calculate` and its context

```js
calculate({ bars, inputs, ta, mtf, chart }) { ... }
```

| field | what |
|---|---|
| `bars` | the chart's bars as **columns**: `bars.time`, `open`, `high`, `low`, `close`, `volume` — each an array (or `Float64Array`) of `bars.length`, oldest first. `bars.time[i]` is **milliseconds** since the epoch. The last bar is the live one. |
| `inputs` | each input's value now: the one set in the settings dialog, else its default. |
| `ta` | the sums (§9). |
| `mtf` | other timeframes' bars, by the names in `timeframes`: `mtf['5m'].close`. Empty columns for a timeframe that has no data yet. |
| `chart` | what the chart is showing (§6). |

It returns **an object of lines by key**, and optionally `drawings`:

```js
return { upper, lower, middle, drawings: [...] };
```

A line is one value a bar, in the bars' order: `number | boolean | null | undefined`. `null`,
`undefined` and `NaN` all mean "no value here" and break the line. For a `markers` plot, `true`
marks the bar and `false` leaves it. For a plot in a pane of its own, a mark is a number: the value
it is drawn at.

**A line must be exactly `bars.length` long**, in the bars' order. The app fits the last answer onto
bars that arrived since, so a line that is too short leaves a gap and one that is too long is cut.

You may also return:

| field | what |
|---|---|
| `ahead` | values past the last bar (a line drawn some bars on). Drawn in the empty slots there; not in the legend, the axis tags or an export. |
| `palette` | colours the output names by itself, which a plot's `paletteBy` picks from. |
| `meta` | anything the host wants to carry along. |

Do **not** return `values` or `series`: the app builds those from your lines.

---

## 6. `chart` — the facts you are handed

```js
chart.timeframe   // '5m' — the chart's interval, as a string
chart.period      // one bar, in milliseconds (300000 for '5m')
chart.symbol      // the symbol's name, e.g. 'EURUSD'
chart.point       // MetaTrader's _Point, the symbol's smallest price step; 0 when unknown
chart.contract    // units of the base currency one lot holds (100000 for most FX); 0 when unknown
chart.tickSize    // the smallest price change the broker quotes; 0 when unknown
chart.tickValue   // the account's money one tick of one lot is worth; 0 when unknown
chart.digits      // decimals the price is written in
chart.volumeMin   // the smallest volume the broker takes, in lots
chart.volumeMax   // the biggest
chart.volumeStep  // the step between two volumes (0.01 for most)
chart.currency    // the account's currency, as the broker names it
```

**Every money figure is `0` until the broker has said otherwise.** An indicator that counts money
must fall back on something of its own rather than divide by zero. The usual way:

```js
/** What a price move of `delta` is worth on `lots`; 0 when the broker has not said. */
const worth = (delta, lots) => {
  if (chart.tickSize > 0 && chart.tickValue > 0) return (lots * delta * chart.tickValue) / chart.tickSize;
  if (chart.contract > 0) return lots * delta * chart.contract;
  return 0;
};
```

---

## 7. Plots — how a line is drawn

```js
plots: [
  { key: 'diff',    title: 'Diff',    color: '#3b82f6', width: 2 },
  { key: 'signal',  title: 'Signal',  color: '#f59e0b', kind: 'markers', shape: 'triangleUp', position: 'aboveBar' },
  { key: 'session', title: 'Session', color: '#22c55e', kind: 'background', opacity: 0.1 },
]
```

**Colours are CSS strings** (`'#3b82f6'`, `'rgba(38,166,154,0.3)'`). The app turns each one into a
place in the chart's own palette and puts the palette in `defaultStyle`, so the viewer can still
change a colour in the settings dialog. Drawings (§10) keep CSS strings as they are.

| field | what |
|---|---|
| `key` | the output field it is drawn from. Required. |
| `title` | its short name in the legend: "Upper", "%K". |
| `color` | its CSS colour. |
| `kind` | `'line'` (default), `'histogram'`, `'dots'`, `'step'`, `'markers'`, `'background'`, `'area'`, `'barColor'`, `'candles'`. |
| `width` | its own line width in px. |
| `lineStyle` | `'solid'` (default), `'dashed'`, `'dotted'`. |
| `opacity` | 0 to 1; for a line that should sit back. Default 1. For `'area'` and `'background'` it is the shade's strength (0.2 and 0.1 by default). |
| `tone` | `'sign'` — two-tone by the value's sign, with `downColor`. Or `{ field }` — an output field that is 1 for up. |
| `downColor` | the CSS colour of a two-tone plot's down side. |
| `colorBy` | an output field holding, at each bar, the index into the palette the plot is drawn in there. |
| `paletteBy` | as `colorBy`, into the output's own `palette`. |
| `base` | for `'histogram'` and `'area'`: the value its columns grow from. Default 0. |
| `join` | for `'dots'`: a line through the dots too. |
| `trackPrice` | a dotted line across the pane at its last value. |
| `breakOn` | an output field numbering periods; the line breaks between two bars of different periods. |

The kinds in full:

- **`'line'`** — a line through the values.
- **`'histogram'`** — a column a bar, from `base`.
- **`'dots'`** — a dot a bar.
- **`'step'`** — a line that goes across then down.
- **`'markers'`** — a shape on the bars that have a value. `shape`: `'dot'`, `'triangleUp'`,
  `'triangleDown'`, `'arrowUp'`, `'arrowDown'`, `'square'`, `'diamond'`, `'cross'`, `'xCross'`,
  `'labelUp'`, `'labelDown'`. `position`: `'value'`, `'aboveBar'`, `'belowBar'`, `'top'`,
  `'bottom'`. `char` draws a character instead of the shape; `text` writes words by each mark;
  `size` is its width in px (2 to 40); `length` makes arrows as long as each bar's measure.
- **`'background'`** — shades the whole height of the pane behind each bar that has a value,
  usually coloured bar by bar. **It draws no line and no value**: no legend entry, no axis tag, no
  export column. It is also the plot that lets an indicator's shapes be drawn `behind` the candles
  (§10).
- **`'area'`** — a line with the space between it and `base` shaded under it.
- **`'barColor'`** — paints the price bars it has a value at, over candles and OHLC bars, under
  every indicator's lines. Not on other chart types, and not zoomed out below a pixel a bar. It is
  no value either.
- **`'candles'`** — a candle a bar from four fields: `candle: { open, high, low }` names the output
  fields, `key` is the close. `candleShape: 'bar'` draws an OHLC bar instead.

> **A plot with no values is still a plot.** `{ key: 'boxes', kind: 'background' }` with nothing
> under it is how an indicator says "I draw shapes behind the candles" without shading anything.

---

## 8. Fills

```js
fills: [{ between: ['upper', 'lower'], color: '#22c55e', opacity: 0.15 }]
```

Shading between two plots, drawn under them. `color` is a CSS string like a plot's. `opacity`
defaults to 0.1. `colorBy` / `paletteBy` colour it bar by bar, `where` names an output field that
says where it is shaded, `acrossGaps` shades straight over the bars where one plot has no value, and
`gradient` shades from one colour to another on the bars that say so.

---

## 9. `ta` — the sums

Every one takes a value a bar and returns a value a bar (`undefined` where there is none yet), so one
feeds the next: `ta.ema(ta.rsi(bars.close, 14), 9)`. The averages are the built-in indicators' own —
an EMA starts as the simple average of its first `period` values.

```js
ta.sma(src, period)            // simple moving average
ta.ema(src, period)            // exponential moving average
ta.wma(src, period)            // linearly weighted
ta.rma(src, period)            // Wilder's smoothing (RMA, SMMA)
ta.stdev(src, period)          // standard deviation of the whole population
ta.highest(src, period)        // the highest of the last `period` values
ta.lowest(src, period)         // the lowest
ta.change(src, bars = 1)       // how far each value is from the one `bars` before it
ta.crossover(a, b)             // true where `a` goes over `b` (a line, or a level)
ta.crossunder(a, b)            // true where `a` goes under `b`
ta.rsi(src, period = 14)
ta.macd(src, fast = 12, slow = 26, signal = 9)   // { macd, signal, histogram }
ta.atr(bars, period = 14)
ta.bollinger(src, period = 20, mult = 2)         // { upper, middle, lower }
ta.indicator(id, input, params)                  // a built-in indicator's lines, by key
```

`ta.indicator` runs a built-in indicator itself, so its values are the chart's:

```js
const { k, d } = ta.indicator('stochastic', bars, { kPeriod: 14, dPeriod: 3 });
```

`input` is the bars, or a value a bar (which the indicator then reads as its prices: open, high, low
and close all that value, from its first one on). `params` are the indicator's own, each optional.
Not for the indicators that read another symbol, nor for `volumeProfile` and `candlepatterns`.

`src` may be any of `bars.open | high | low | close | volume`, or another line you worked out.

---

## 10. Drawings — shapes placed by time

`calculate` may return `drawings`, an array of shapes. Each is placed by **time in milliseconds**,
not by bar index, so bars loaded later do not move them. A shape whose time is before the bars
loaded so far begins at the first of them.

```js
return {
  drawings: [
    { kind: 'box',  behind: true, from: { time: t0, value: 1.105 }, to: { time: t1, value: 1.099 },
      color: '#3b82f6', fill: 'rgba(59,130,246,0.08)', lineStyle: 'solid' },
    { kind: 'line', from: { time: t0, value: 1.1 }, to: { time: t1, value: 1.104 },
      color: '#26a69a', width: 2, lineStyle: 'dashed' },
    { kind: 'label', at: { time: t1, value: 1.104 }, text: 'buy', position: 'above',
      color: '#26a69a', textColor: '#fff', size: 11, bold: true },
    { kind: 'polyline', points: [{ time: t0, value: 1 }, { time: t1, value: 2 }],
      color: '#f59e0b', width: 1, curved: false, closed: false, fill: undefined },
    { kind: 'table', position: 'top-right', columns: 2, rows: 3, cells: [ /* §10.5 */ ] },
  ],
};
```

Shapes are **part of the indicator**: shown and hidden with it, not pickable, movable or deletable
by the viewer, and not saved in a layout.

### 10.1 `box`

| field | what |
|---|---|
| `from`, `to` | two corners, each `{ time, value }`. |
| `color` | its border. `'transparent'` for none. Unset: the indicator's first colour. |
| `fill` | its inside. Unset: none. |
| `width` | its border's width in px. Default 1. |
| `lineStyle` | `'solid'`, `'dashed'`, `'dotted'`. |
| `extend` | `'none'` (default), `'left'`, `'right'`, `'both'` — carried on to the pane's edge. |
| `text`, `textColor`, `textSize`, `align`, `verticalAlign`, `textFont`, `textBold`, `textItalic`, `textWrap` | words written in it, a line under another at each `\n`. |

### 10.2 `line`

| field | what |
|---|---|
| `from`, `to` | `{ time, value }` each. |
| `color` | unset: the indicator's first colour. |
| `width` | px. Default 1. |
| `lineStyle` | `'solid'`, `'dashed'`, `'dotted'`. |
| `extend` | `'none'`, `'left'`, `'right'`, `'both'`. |

### 10.3 `label`

Text at a point, in a bubble that points at it or as text alone.

| field | what |
|---|---|
| `at` | `{ time, value }`. |
| `text` | the words. `\n` starts a new row. |
| `position` | `'above'` (default), `'below'`, `'left'`, `'right'`, `'center'`. It turns to the other side when there is no room. |
| `style` | `'bubble'` (default) or `'text'`. |
| `color` | the bubble's colour. Unset: the indicator's first colour. |
| `textColor` | unset: one that reads on the bubble. |
| `size` | px. Unset: the chart's small text size. |
| `align` | `'left'`, `'center'` (default), `'right'` — the side its lines are written from. |
| `font` | `'default'` or `'monospace'`. |
| `bold`, `italic` | booleans. |

### 10.4 `polyline`

A line through many points, in their order. `points` is an array of `{ time, value }`; a point whose
time or value is `NaN` is passed over. `curved` draws it curved through its points, `closed` carries
it on from the last point to the first, `fill` paints the shape its points make.

### 10.5 `table` — figures in a corner of the pane

This is the shape to write numbers in: a statistics table, a dashboard, a readout. It sits in a
corner of the pane and the bars move behind it. **It keeps clear of the legend and of other
indicators' tables**, and is made smaller, to half its size at the least, where the pane has no room
for it. Of one indicator's tables in one place, the last is shown.

```js
{
  kind: 'table',
  position: 'top-right',      // top-left | top-center | top-right
                              // middle-left | middle-center | middle-right
                              // bottom-left | bottom-center | bottom-right
  columns: 2,
  rows: 4,
  cells: [
    { column: 0, row: 0, columnSpan: 2, text: 'Box Breakout', bold: true,
      color: '#0f1217', textColor: '#e6e9ee', align: 'center' },
    { column: 0, row: 1, text: 'Trades', color: '#0f1217', textColor: '#97a0ae', align: 'right', width: 46 },
    { column: 1, row: 1, text: '128',    color: '#0f1217', textColor: '#e6e9ee', align: 'right', width: 54 },
  ],
  background: 'rgba(15, 18, 23, 0.82)',
  frameColor: 'rgba(42, 48, 58, 0.9)',
  frameWidth: 1,
  borderColor: 'rgba(42, 48, 58, 0.6)',
  borderWidth: 1,
}
```

A cell: `column` and `row` (both from 0), `text` (a line under another at each `\n`), `color`
(what it is painted; unset: nothing over the table's background), `textColor`, `size` (px),
`align` (`'left'`, `'center'`, `'right'`; default `'center'`), `verticalAlign` (`'top'`,
`'middle'`, `'bottom'`; default `'middle'`), `font` (`'default'` or `'monospace'`), `bold`,
`italic`, `width` / `height` (at least this much, in **percent of the pane**), `columnSpan` and
`rowSpan` (what else is in the columns or rows it takes is not drawn).

The app bounds what it passes on: at most **400 cells**, at most **32 columns** and **64 rows**,
`position` must be one of the nine corners, and a cell's size and spans are clamped. Anything else
in a cell is dropped.

### 10.6 `behind`

A shape with `behind: true` is drawn **behind the candles**, in the pass before them. That works
only when the indicator has a plot of `kind: 'background'` — a plot that draws nothing but says the
shapes go behind. Without it, `behind` is ignored and the shape is drawn over the candles.

Draw the shapes an indicator's lines sit on (boxes, zones, channels) behind; draw the ones that must
be read (entry and exit lines, signals) in front.

---

## 11. Alert conditions

```js
alertConditions: [{ key: 'crossUp', title: 'Cross up', message: 'The fast line went over the slow one' }]
```

Each is an output field, `1` on the bars it holds and `0` on the others; it is **not drawn**. Declare
`plots` beside them, or every field — these too — counts as a line on the scale.

```js
plots: [{ key: 'fast', title: 'Fast', color: '#3b82f6' }, { key: 'slow', title: 'Slow', color: '#f59e0b' }],
alertConditions: [{ key: 'crossUp', title: 'Cross up' }],
calculate({ bars, inputs, ta }) {
  const fast = ta.ema(bars.close, inputs.fast);
  const slow = ta.ema(bars.close, inputs.slow);
  return {
    fast, slow,
    crossUp: ta.crossover(fast, slow).map((up) => (up ? 1 : 0)),
  };
}
```

---

## 12. Buttons on the chart

```js
buttons: {
  show: 'InpShowPanel',                       // an on/off input that shows or hides them all
  items: [
    { input: 'InpM1_Enabled', label: 'M1', colorInput: 'InpM1Color' },
    { input: 'InpM3_Enabled', label: 'M3', colorInput: 'InpM3Color' },
  ],
}
```

Each item switches one **on/off input** — its default must be `true` or `false`, or the indicator
does not load. The button is drawn with the input's own colour (`colorInput` names a `'color'`
input) and struck through when the input is off. `show` names an on/off input that hides them all.

The buttons sit at the chart's top right, under the legend, on every chart the indicator is on.
They are the right place for a handful of on/off switches a user flips often; everything else
belongs in the settings dialog.

---

## 13. How the app names your indicator

The legend row of an indicator is its `shortName` followed by up to three of its **numeric** inputs,
so that two instances of one indicator can be told apart: `EMA 20`, `MACD 12 26 9`. A switch away
from its default is named instead (`OB 5 5 Broken`), and an input with `options` adds the label of
the value chosen.

**For an indicator whose id begins with `js:` — every indicator written for this app — the numbers
are left out**, and the row reads just its name. That is done by a build step in
[`vite.config.ts`](../vite.config.ts) (`namesWithoutInputs`); do not rely on the numbers being there,
and do not try to work around it. If you need a figure visible at a glance, put it in a `label` or a
`table` drawing.

---

## 14. Two complete examples

### 14.1 A panel oscillator with levels and an alert

```js
// Momentum — how far each close is from the close `period` bars before it, as a percentage.
defineIndicator({
  id: 'momentum',
  name: 'Momentum',
  shortName: 'Mom',
  placement: 'panel',
  inputs: {
    InpPeriod: { default: 14, kind: 'int', min: 1, max: 500, label: 'Period' },
    InpSmooth: { default: 5, kind: 'int', min: 1, max: 200, label: 'Smoothing' },
    InpColor: { default: '#3b82f6', kind: 'color', label: 'Colour' },
    InpShowZero: { default: true, label: 'Draw the zero line' },
  },
  plots: [
    { key: 'mom', title: 'Momentum', color: '#3b82f6', width: 2 },
    { key: 'avg', title: 'Average', color: '#f59e0b', width: 1, lineStyle: 'dashed' },
  ],
  levels: ({ inputs }) => (inputs.InpShowZero ? [0] : []),
  levelLooks: [{ price: 0, color: '#808080', lineStyle: 'solid' }],
  scale: { zero: true },
  alertConditions: [{ key: 'crossUp', title: 'Crosses zero up' }],
  calculate({ bars, inputs, ta }) {
    const n = bars.length;
    const mom = new Array(n).fill(null);
    const avg = new Array(n).fill(null);
    const crossUp = new Array(n).fill(0);
    for (let i = inputs.InpPeriod; i < n; i++) {
      const before = bars.close[i - inputs.InpPeriod];
      mom[i] = before !== 0 ? ((bars.close[i] - before) / before) * 100 : null;
    }
    const smooth = ta.ema(mom, inputs.InpSmooth);
    smooth.forEach((value, i) => (avg[i] = value ?? null));
    ta.crossover(mom, 0).forEach((up, i) => (crossUp[i] = up ? 1 : 0));
    return { mom, avg, crossUp };
  },
});
```

### 14.2 An overlay that draws boxes, lines, labels and a table

This is the shape of [`boxBreakout.js`](../src/indicators/boxBreakout.js), the strategy that ships
with the app: a box a bar, a line for each position, and a table of the figures.

```js
defineIndicator({
  id: 'boxBreakout',
  name: 'Box Breakout',
  shortName: 'Box Breakout',
  placement: 'overlay',
  inputs: {
    InpCapital: { default: 1000, kind: 'number', min: 1, label: 'Starting capital' },
    InpShowBoxes: { default: true, label: 'Draw the boxes' },
    InpBoxColor: { default: '#3b82f6', kind: 'color', label: 'Box colour' },
    InpShowTable: { default: true, label: 'Show the statistics table' },
    InpTablePos: { default: 'top-right', label: 'Table corner' },
  },
  // No values: with it, the shapes marked `behind` are drawn behind the candles.
  plots: [{ key: 'boxes', title: 'Boxes', kind: 'background', color: '#3b82f6' }],
  buttons: { show: 'InpShowPanel', items: [{ input: 'InpShowBoxes', label: 'Boxes', colorInput: 'InpBoxColor' }] },

  calculate({ bars, inputs, chart }) {
    const n = bars.length;
    const drawings = [];
    if (n < 2) return { drawings };

    // ... work the strategy out over the bars, collecting `boxes` and `trades` ...

    if (inputs.InpShowBoxes) {
      for (const box of boxes) {
        drawings.push({
          kind: 'box', behind: true,
          from: { time: bars.time[box.from], value: box.top },
          to: { time: bars.time[box.to], value: box.bottom },
          color: inputs.InpBoxColor, fill: 'rgba(59,130,246,0.08)',
        });
      }
    }
    for (const trade of trades) {
      drawings.push({
        kind: 'line',
        from: { time: trade.at, value: trade.entry },
        to: { time: trade.to, value: trade.exit },
        color: trade.win ? '#26a69a' : '#ef5350', width: 2,
      });
    }
    if (inputs.InpShowTable) drawings.push({ kind: 'table', position: inputs.InpTablePos, columns: 2, rows: 2, cells: [
      { column: 0, row: 0, text: 'Trades', align: 'right', width: 46 },
      { column: 1, row: 0, text: String(trades.length), align: 'right', width: 54 },
    ] });
    return { drawings };
  },
});
```

Read the whole file for the parts left out: the box state machine, one position at a time, the stop
and the target, cross and isolated margin, and the volume that follows the balance.

---

## 15. A checklist

Before you call it done:

- [ ] `defineIndicator(...)` is called **once**, and nothing else is exported or declared globally.
- [ ] `id` is unique and lowercase; `name` and `shortName` are set.
- [ ] `placement` is `'overlay'` if it draws on the prices, `'panel'` if it has a pane of its own.
- [ ] Every input has a `default`, a `label`, and `min`/`max` where they make sense; the default sits
      inside them.
- [ ] `plots` is declared, and every key `calculate` returns either has a plot or is meant to be
      invisible (a `background`, an `alertConditions` key, a `colorBy` field).
- [ ] Every line is exactly `bars.length` long, in the bars' order, with `null` where there is no
      value.
- [ ] Drawings are placed by **time in milliseconds**, from `bars.time[i]`, not by bar index.
- [ ] `behind: true` only on an indicator that has a `kind: 'background'` plot.
- [ ] A table's `position` is one of the nine corners, its `columns`/`rows` cover its cells, and it
      has fewer than 400 cells.
- [ ] Nothing divides by a `chart` figure without checking it is not `0`.
- [ ] It is O(n) over the bars, and finishes well inside 6000 ms.
- [ ] No `fetch`, no `import`, no `localStorage`, no DOM — none of them exist in the worker.
- [ ] It returns `{ drawings: [] }` (or lines of `null`) rather than throwing on `bars.length < 2`.

## 16. Testing an indicator without the app

An indicator is plain JavaScript, so it runs in Node:

```js
// test/myIndicator.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
let definition;
new Function('defineIndicator', readFileSync(new URL('../src/indicators/myIndicator.js', import.meta.url), 'utf8'))(
  (given) => (definition = given),
);
const inputs = Object.fromEntries(Object.entries(definition.inputs).map(([name, input]) => [name, input.default]));
const bars = { length: 3, time: [0, 1, 2], open: [1, 2, 3], high: [2, 3, 4], low: [0, 1, 2], close: [1.5, 2.5, 3.5], volume: [1, 1, 1] };
const chart = { timeframe: '5m', period: 300000, symbol: 'EURUSD', point: 0.00001, contract: 100000,
                tickSize: 0.00001, tickValue: 1, digits: 5, volumeMin: 0.01, volumeMax: 100,
                volumeStep: 0.01, currency: 'USD' };
const out = definition.calculate({ bars, inputs, ta: {}, mtf: {}, chart });
assert.equal(out.myLine.length, 3);
```

[`test/boxBreakout.mjs`](../test/boxBreakout.mjs) is a worked example of this, with the bars written
out by hand and every figure of the table asserted.

## 17. Where things are

| file | what |
|---|---|
| [`src/indicators/boxBreakout.js`](../src/indicators/boxBreakout.js) | the strategy that ships with the app — the fullest example |
| [`src/indicators/worker.ts`](../src/indicators/worker.ts) | the sandbox: what an indicator is given, what is taken away, the limits |
| [`src/indicators/protocol.ts`](../src/indicators/protocol.ts) | `Columns`, `ChartFacts`, `TimedDrawing` — the exact shapes crossing the boundary |
| [`src/indicators/plugin.ts`](../src/indicators/plugin.ts) | how a run is scheduled, batched and fitted onto the bars |
| [`src/library.ts`](../src/library.ts) | the user's indicators: their code, what is on the chart, the editor's events |
| [`src/editor.ts`](../src/editor.ts) | the code editor in the app |
| [`user-indicators/`](../user-indicators/) | the author's own two indicators, no longer shipped — their code, to paste in |
| [`test/boxBreakout.mjs`](../test/boxBreakout.mjs) | testing an indicator in Node |
