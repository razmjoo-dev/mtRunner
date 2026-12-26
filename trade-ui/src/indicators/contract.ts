/**
 * What an indicator must be, in words.
 *
 * The code comes from the user, so a mistake in it should not leave the author staring at an empty
 * chart. Every check here names the thing that is wrong, in the author's own words.
 *
 * Kept apart from the plugin itself because it does not need TradeCanvas: `test/plugin.mjs` runs it
 * on its own.
 */
import type { Timeframe } from './protocol';

export const TIMEFRAMES: Record<string, Timeframe> = {
  m1: 60, m3: 180, m5: 300, m15: 900, m30: 1800,
  h1: 3600, h2: 7200, h3: 10800, h4: 14400, h6: 21600, h8: 28800, h12: 43200,
  d1: 86400, w1: 604800, mn1: 2592000,
};

export const timeframeOf = (name: string): Timeframe => {
  const found = TIMEFRAMES[name.toLowerCase()];
  if (found === undefined) throw new Error(`Unknown timeframe "${name}".`);
  return found;
};

const PLACEMENTS = ['overlay', 'panel', 'background', 'sub-pane', 'oscillator'];
const PLOT_KINDS = ['line', 'histogram', 'dots', 'step', 'markers', 'background', 'area', 'barColor', 'candles'];

/** What a definition is made of, as the worker reports it. */
export type Definition = {
  placement?: string;
  plots?: readonly { key?: unknown; kind?: unknown; lineWidth?: unknown; dash?: unknown; color?: unknown }[];
  inputs?: Readonly<Record<string, unknown>>;
};

/** Why an indicator cannot be drawn, or null when it can. */
export function validate(
  definition: Definition,
  buttons: { items?: { input?: unknown }[] } | null,
  params: Record<string, unknown>,
): string | null {
  if (!definition || typeof definition !== 'object') return 'A definition object.';
  if (!PLACEMENTS.includes(String(definition.placement))) return `A placement of ${PLACEMENTS.join(', ')}.`;
  if (!Array.isArray(definition.plots) || definition.plots.length === 0) {
    return 'A plots list, each with a key, a kind, a lineWidth, a dash and a color.';
  }
  for (const plot of definition.plots) {
    if (!plot || !plot.key || !PLOT_KINDS.includes(String(plot.kind))) {
      return `A plot kind of ${PLOT_KINDS.join(', ')}.`;
    }
    if (typeof plot.lineWidth !== 'number' || typeof plot.dash !== 'string' || typeof plot.color !== 'string') {
      return 'A plots list, each with a key, a kind, a lineWidth, a dash and a color.';
    }
  }
  for (const [name, given] of Object.entries(definition.inputs ?? {})) {
    const input = (given ?? {}) as { kind?: unknown; default?: unknown; min?: number; max?: number; options?: { value: unknown }[] };
    if (typeof input.kind !== 'string') return `${name}: no \`kind\`.`;
    if (input.default === undefined) return `${name}: no \`default\`.`;
    const value = params[name];
    if (input.kind === 'int' || input.kind === 'number') {
      const number = Number(value);
      if (!Number.isFinite(number)) return `${name}: a number.`;
      if (input.min !== undefined && number < input.min) return `${name}: a number of ${input.min} or more.`;
      if (input.max !== undefined && number > input.max) return `${name}: a number of at most ${input.max}.`;
    } else if (input.kind === 'boolean' && typeof value !== 'boolean') {
      return `${name}: true or false.`;
    } else if (input.kind === 'choice' && !input.options?.some((option) => option.value === value)) {
      return `${name}: one of its choices.`;
    }
  }
  for (const item of buttons?.items ?? []) {
    const given = (definition.inputs?.[item.input as string] ?? {}) as { default?: unknown };
    if (typeof given.default !== 'boolean') {
      return `buttons: "${String(item.input)}" is not an on/off input.`;
    }
  }
  return null;
}
