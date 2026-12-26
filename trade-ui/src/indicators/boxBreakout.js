// Box Breakout — paper trading
// Each candle's high and low become two horizontal lines, carried on to the right until the price
// closes outside them (or touches them, if `InpUseClose` is off). A close above the top opens a buy,
// a close below the bottom opens a sell. While the price is between the two lines nothing is opened
// and the candles inside are not used: their own highs and lows make no new lines and their levels
// do not matter. Only one position is open at a time.
//
// The stop is the height of the box that made the signal (or a distance you type), the target a
// multiple of that stop (or a distance you type). A position ends on the first bar that reaches its
// stop or its target; when one bar reaches both, the stop is taken, the cautious reading.
//
// This is a paper strategy: it works the trades out over the bars the chart has loaded and draws
// them. No order goes to the broker — an indicator runs in a worker with no way to MetaTrader.
// What it counts is what such a strategy would have done, on the history you can see.
//
// The volume is relative: `InpLotsPer100` lots for every 100 of balance. What a price move is worth
// comes from the broker's own contract size and tick value (`chart.contract`, `chart.tickSize`,
// `chart.tickValue`); when the broker has not said, the profit counts as 0.

const UP = '#26a69a';
const DOWN = '#ef5350';
const BOX = '#3b82f6';
const DARK = '#0f1217';
const TEXT = '#e6e9ee';
const DIM = '#97a0ae';
/** How many boxes may be drawn at the most. */
const MOST_BOXES = 400;

defineIndicator({
  id: 'boxBreakout',
  name: 'Box Breakout',
  shortName: 'Box Breakout',
  placement: 'overlay',
  inputs: {
    InpShowPanel: { default: true, label: 'Show the buttons on the chart' },

    // The account.
    InpCapital: { default: 1000, kind: 'number', min: 1, label: 'Starting capital' },
    InpLeverage: { default: 100, kind: 'int', min: 1, max: 1000, label: 'Leverage (1:N)' },
    InpCrossMargin: { default: true, label: 'Cross margin (off: isolated)' },
    InpLotsPer100: { default: 0.01, kind: 'number', min: 0, label: 'Lots per 100 of balance' },

    // The stop and the target.
    InpAutoSL: { default: true, label: 'Stop is the height of the box' },
    InpSLManual: { default: 0, kind: 'number', min: 0, label: 'Stop distance (price, when not auto)' },
    InpAutoTP: { default: true, label: 'Target is a multiple of the stop' },
    InpTPMultiple: { default: 2, kind: 'number', min: 0.1, label: 'Target multiple' },
    InpTPManual: { default: 0, kind: 'number', min: 0, label: 'Target distance (price, when not auto)' },

    // What counts as a break.
    InpUseClose: { default: true, label: 'Break on the close (off: on the wick)' },

    // What is drawn.
    InpShowBoxes: { default: true, label: 'Draw the boxes' },
    InpBoxColor: { default: BOX, kind: 'color', label: 'Box colour' },
    InpBoxFill: { default: 8, kind: 'int', min: 0, max: 100, label: 'Box fill transparency %' },
    InpMaxBoxes: { default: 200, kind: 'int', min: 1, max: MOST_BOXES, label: 'Most boxes drawn' },
    InpShowPositions: { default: true, label: 'Draw the positions' },
    InpWinColor: { default: UP, kind: 'color', label: 'Colour of a target hit' },
    InpLossColor: { default: DOWN, kind: 'color', label: 'Colour of a stop hit' },
    InpShowTable: { default: true, label: 'Show the statistics table' },
    InpTablePos: { default: 'top-right', label: 'Table corner' },
  },

  // It has no values: with it, the shapes marked `behind` are drawn behind the candles.
  plots: [{ key: 'boxes', title: 'Boxes', kind: 'background', color: BOX }],

  // Two small buttons at the chart's top right.
  buttons: {
    show: 'InpShowPanel',
    items: [
      { input: 'InpShowTable', label: 'Stats' },
      { input: 'InpShowBoxes', label: 'Boxes', colorInput: 'InpBoxColor' },
    ],
  },

  calculate({ bars, inputs, chart }) {
    const n = bars.length;
    const spec = {
      contract: chart.contract || 0,
      tickSize: chart.tickSize || 0,
      tickValue: chart.tickValue || 0,
      digits: Math.max(0, Math.min(8, Math.round(chart.digits || 0))),
      volumeMin: chart.volumeMin || 0,
      volumeMax: chart.volumeMax || 0,
      volumeStep: chart.volumeStep || 0,
    };
    if (n < 2) return { drawings: [] };

    const boxes = [];
    const trades = [];
    let balance = Math.max(0, Number(inputs.InpCapital) || 0);
    let equity = balance;
    let used = 0;
    let open = null;
    let box = null;

    /** What a price move of `delta` is worth on `lots`; 0 when the broker has not said. */
    const worth = (delta, lots) => {
      if (spec.tickSize > 0 && spec.tickValue > 0) return (lots * delta * spec.tickValue) / spec.tickSize;
      if (spec.contract > 0) return lots * delta * spec.contract;
      return 0;
    };
    /** The margin one position takes: its value in the account's money over the leverage. */
    const marginOf = (lots, price) => {
      const notional = spec.contract > 0 ? lots * spec.contract * price : 0;
      return notional / Math.max(1, Number(inputs.InpLeverage) || 1);
    };
    /** The volume the balance asks for: `InpLotsPer100` lots for every 100, stepped and bounded. */
    const volumeFor = () => volumeOf(balance, inputs, spec);
    /** Opens a position at `level`, the side of the box the price broke, on bar `i`. */
    const enter = (side, level, i) => {
      const height = box.top - box.bottom;
      const stop = inputs.InpAutoSL ? height : Math.max(0, Number(inputs.InpSLManual) || 0);
      // No stop, no trade: a position that cannot end would never be counted.
      if (!(stop > 0)) return null;
      const target = inputs.InpAutoTP ? stop * Math.max(0, Number(inputs.InpTPMultiple) || 0) : Math.max(0, Number(inputs.InpTPManual) || 0);
      const up = side === 'buy';
      const lots = volumeFor();
      if (lots <= 0) return null;
      const margin = marginOf(lots, level);
      // Cross margin: the whole account stands behind the position. Isolated: what is free does.
      if (margin > (inputs.InpCrossMargin ? Math.max(balance, equity) : balance)) return null;
      used = margin;
      return { side, lots, entry: level, sl: up ? level - stop : level + stop, tp: target > 0 ? (up ? level + target : level - target) : 0, at: bars.time[i] };
    };
    /** Ends the open position at `price` on bar `i`: a stop, a target or a margin call. */
    const closeAt = (price, i, win) => {
      const up = open.side === 'buy';
      const profit = worth(up ? price - open.entry : open.entry - price, open.lots);
      balance += profit;
      equity = balance;
      trades.push({ ...open, exit: price, to: bars.time[i], win, profit });
      open = null;
      used = 0;
    };
    /** Ends the open position on this bar if its stop or its target is inside it. */
    const settle = (i, high, low) => {
      if (!open) return;
      const up = open.side === 'buy';
      const stop = up ? low <= open.sl : high >= open.sl;
      const target = open.tp > 0 && (up ? high >= open.tp : low <= open.tp);
      if (!stop && !target) return;
      // Both inside one bar: the stop is taken, the cautious reading.
      closeAt(target && !stop ? open.tp : open.sl, i, target && !stop);
    };

    for (let i = 0; i < n; i++) {
      const high = bars.high[i];
      const low = bars.low[i];
      const close = bars.close[i];
      settle(i, high, low);

      // Mark to market, and a margin call when the account no longer covers the position.
      if (open) {
        const up = open.side === 'buy';
        equity = balance + worth(up ? close - open.entry : open.entry - close, open.lots);
        if (inputs.InpCrossMargin && used > 0 && equity <= used) closeAt(close, i, false);
      }

      if (!box) {
        box = { from: i, to: i, top: high, bottom: low, broken: null };
        continue;
      }
      // A break is the close outside the box, or the wick touching it when `InpUseClose` is off.
      const up = inputs.InpUseClose ? close > box.top : high > box.top;
      const down = inputs.InpUseClose ? close < box.bottom : low < box.bottom;
      if (!up && !down) {
        // Inside: the lines are carried on; the candles here make no new lines and open nothing.
        box.to = i;
        continue;
      }
      box.to = i;
      box.broken = up ? 'buy' : 'sell';
      boxes.push(box);
      // Only one position at a time: a break while one is open is drawn but not traded.
      if (!open) {
        open = enter(box.broken, up ? box.top : box.bottom, i);
        // The bar that opened it can end it too: its own range is already known.
        if (open) settle(i, high, low);
      }
      box = { from: i, to: i, top: high, bottom: low, broken: null };
    }
    if (box) boxes.push(box);

    const drawings = [];
    if (inputs.InpShowBoxes) {
      const css = String(inputs.InpBoxColor ?? BOX);
      const fill = see(css, inputs.InpBoxFill);
      const most = Math.max(1, Math.min(MOST_BOXES, Math.round(inputs.InpMaxBoxes) || 1));
      for (const b of boxes.slice(-most)) {
        drawings.push({
          kind: 'box',
          behind: true,
          from: { time: bars.time[b.from], value: b.top },
          to: { time: bars.time[b.to], value: b.bottom },
          // The box still open is dotted and faint; one the price broke is solid.
          color: b.broken ? css : see(css, 55),
          fill,
          lineStyle: b.broken ? 'solid' : 'dotted',
        });
      }
    }
    if (inputs.InpShowPositions) {
      for (const t of trades) {
        drawings.push({
          kind: 'line',
          from: { time: t.at, value: t.entry },
          to: { time: t.to, value: t.exit },
          color: t.win ? String(inputs.InpWinColor ?? UP) : String(inputs.InpLossColor ?? DOWN),
          width: 2,
        });
      }
      // The one still open: from its entry to the newest bar, dashed, in its side's colour.
      if (open) {
        drawings.push({
          kind: 'line',
          from: { time: open.at, value: open.entry },
          to: { time: bars.time[n - 1], value: bars.close[n - 1] },
          color: open.side === 'buy' ? String(inputs.InpWinColor ?? UP) : String(inputs.InpLossColor ?? DOWN),
          width: 2,
          lineStyle: 'dashed',
        });
      }
    }
    if (inputs.InpShowTable) drawings.push(tableOf(inputs, { trades, balance, equity, used, open, spec }));
    return { drawings };
  },
});

/** `#rrggbb` (or any CSS colour) at a per cent of transparency. */
function see(css, transparency) {
  const hex = /^#([0-9a-f]{6})/i.exec(css);
  if (!hex) return css;
  const value = parseInt(hex[1], 16);
  const alpha = 1 - Math.min(100, Math.max(0, Number(transparency) || 0)) / 100;
  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/** A figure with `digits` decimals. */
function figure(value, digits = 2) {
  return Number.isFinite(value) ? value.toFixed(digits) : '0';
}

/** The volume the balance asks for: `InpLotsPer100` lots for every 100, stepped and bounded. */
function volumeOf(balance, inputs, spec) {
  const per100 = Math.max(0, Number(inputs.InpLotsPer100) || 0);
  const step = spec.volumeStep > 0 ? spec.volumeStep : 0.01;
  let lots = Math.round(((Math.max(0, balance) / 100) * per100) / step) * step;
  if (spec.volumeMin > 0) lots = Math.max(lots, spec.volumeMin);
  if (spec.volumeMax > 0) lots = Math.min(lots, spec.volumeMax);
  return lots > 0 ? lots : 0;
}

/** The statistics table in a corner of the pane. */
function tableOf(inputs, state) {
  const { trades, balance, equity, used, open, spec } = state;
  const wins = trades.filter((t) => t.win).length;
  const losses = trades.length - wins;
  const net = trades.reduce((sum, t) => sum + t.profit, 0);
  const rate = trades.length > 0 ? (wins / trades.length) * 100 : 0;
  const rows = [
    ['کل معاملات', String(trades.length), TEXT],
    ['سودده', String(wins), UP],
    ['ضررده', String(losses), DOWN],
    ['نرخ برد', `${figure(rate, 1)}٪`, TEXT],
    ['سود و زیان', `${net > 0 ? '+' : ''}${figure(net)}`, net > 0 ? UP : net < 0 ? DOWN : TEXT],
    ['بالانس', figure(balance), TEXT],
    ['ارزش', figure(equity), TEXT],
    ['مارجین', figure(used), TEXT],
    ['مارجین آزاد', figure(Math.max(0, equity - used)), TEXT],
    ['حالت مارجین', inputs.InpCrossMargin ? 'Cross' : 'Isolated', DIM],
    ['حجم هر معامله', `${figure(volumeOf(balance, inputs, spec), 2)} لات`, DIM],
  ];
  const cells = [
    { column: 0, row: 0, columnSpan: 2, text: 'Box Breakout', bold: true, color: DARK, textColor: TEXT, align: 'center' },
    ...rows.flatMap(([label, value, colour], i) => [
      { column: 0, row: i + 1, text: label, color: DARK, textColor: DIM, align: 'right', width: 46 },
      { column: 1, row: i + 1, text: value, color: DARK, textColor: colour, align: 'right', width: 54, bold: i === 4 },
    ]),
  ];
  if (open) {
    cells.push({
      column: 0,
      row: rows.length + 1,
      columnSpan: 2,
      text: `باز: ${open.side === 'buy' ? 'خرید' : 'فروش'} ${open.lots} @ ${figure(open.entry, spec.digits || 5)}`,
      color: DARK,
      textColor: DIM,
      align: 'center',
    });
  }
  return {
    kind: 'table',
    position: String(inputs.InpTablePos ?? 'top-right'),
    columns: 2,
    rows: rows.length + 1 + (open ? 1 : 0),
    cells,
    background: 'rgba(15, 18, 23, 0.82)',
    frameColor: 'rgba(42, 48, 58, 0.9)',
    frameWidth: 1,
    borderColor: 'rgba(42, 48, 58, 0.6)',
    borderWidth: 1,
  };
}
