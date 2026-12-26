import type { IndicatorDescriptor } from '@tradecanvas/chart';
import type { IndicatorDrawing } from '@tradecanvas/commons';

/** A timeframe in seconds, as TradeCanvas means it. */
export type Timeframe = number;

/** Bars as columns, the way an indicator reads them. */
export interface Columns {
  length: number;
  time: Float64Array;
  open: Float64Array;
  high: Float64Array;
  low: Float64Array;
  close: Float64Array;
  volume: Float64Array;
}

export interface RunRequest {
  type: 'run';
  id: number;
  params: Record<string, unknown>;
  bars: Columns;
  mtf: Record<string, Columns>;
  chart: ChartFacts;
}

/**
 * What the chart is showing, and what the symbol costs.
 *
 * The money figures (`contract`, `tickSize`, `tickValue`) are what an indicator that counts
 * profit and loss needs: without them a price move has no value in the account's currency.
 * Every one of them is `0` when the broker has not said yet, so an indicator that counts money
 * is to fall back on something of its own rather than divide by zero.
 */
export interface ChartFacts {
  timeframe: string;
  /** One bar, in milliseconds. */
  period: number;
  symbol: string;
  /** The symbol's smallest price step, MetaTrader's `_Point`; 0 when it is not known yet. */
  point: number;
  /** Units of the base currency one lot holds (100000 for most FX pairs); 0 when unknown. */
  contract: number;
  /** The smallest price change the broker quotes; 0 when it is the point or unknown. */
  tickSize: number;
  /** The account's money one tick of one lot is worth; 0 when unknown. */
  tickValue: number;
  /** Decimals the price is written in. */
  digits: number;
  /** The smallest, the biggest and the step of a volume the broker takes, in lots. */
  volumeMin: number;
  volumeMax: number;
  volumeStep: number;
  /** The account's currency, as the broker names it ('' when unknown). */
  currency: string;
}

/** Small buttons on the chart, each of which switches an on/off input of the indicator. */
export interface IndicatorButtons {
  /** The on/off input that shows or hides them all. */
  show?: string;
  items: { input: string; label: string; color?: string; /** The input that holds its colour. */ colorInput?: string }[];
}

/** A place on the chart: a time in milliseconds, and a price. */
export interface TimePoint {
  time: number;
  value: number;
}
type Timed<T> = T extends unknown ? { [K in keyof T]: K extends 'from' | 'to' | 'at' ? TimePoint : K extends 'points' ? TimePoint[] : T[K] } : never;
/**
 * The chart's own shapes, placed by time, so bars loaded later do not move them.
 *
 * `table` has no place of its own: it sits in a corner of the pane (`position`), which is what
 * makes it the shape to write figures in.
 */
export type TimedDrawing = Timed<Extract<IndicatorDrawing, { kind: 'box' | 'line' | 'label' | 'polyline' | 'table' }>> & {
  /** Drawn behind the candles, by an indicator that has a `background` plot. */
  behind?: boolean;
};

export type ToWorker = { type: 'load'; code: string } | RunRequest;

export type FromWorker =
  | { type: 'loaded'; descriptor: IndicatorDescriptor; timeframes: string[]; buttons: IndicatorButtons | null }
  | { type: 'result'; id: number; lines: Record<string, Float64Array>; levels: number[] | null; drawings: TimedDrawing[]; ms: number }
  | { type: 'failed'; id: number | null; message: string; line: number | null }
  | { type: 'log'; level: 'info' | 'warn' | 'error'; text: string };
