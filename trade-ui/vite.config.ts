import { defineConfig } from 'vite';

/**
 * TradeCanvas puts the tags of positions and orders at the right end of their lines and has no option
 * for the other end. This turns the function that places them around, for this build only: from the
 * plot's left edge, each next tag on the same height to the right of the last.
 */
const TAGS = {
  start: ['let i = t.right - 8 - r;', 'let i = t.left + 8;'],
  next: ['i = t.x0 - 8 - r;', 'i = t.x1 + 8;'],
  fits: ['let a = i >= t.left;', 'let a = i + r <= t.right;'],
  held: ['i = Math.max(t.left, i)', 'i = Math.max(t.left, Math.min(t.right - r, i))'],
};
const tagsOnTheLeft = {
  name: 'tags-on-the-left',
  transform(code, id) {
    if (!/@tradecanvas[\\/]core[\\/]dist[\\/]trading[\\/]tradingTags\.js$/.test(id.split('?')[0])) return null;
    for (const [from, to] of Object.values(TAGS)) {
      // Another version of the package: look at its layoutTags again.
      if (code.split(from).length !== 2) throw new Error(`tradingTags.js of @tradecanvas/core changed: "${from}" is not there once.`);
      code = code.replace(from, to);
    }
    this.info?.('position and order tags are on the left');
    return { code, map: null };
  },
};

/**
 * TradeCanvas writes an indicator's inputs beside its name in the legend row — "EMA 20",
 * "MACD 12 26 9" — so that two instances of one indicator can be told apart. For the indicators
 * written for this app (their id begins with `js:`) those figures repeat what the settings dialog
 * already says and push the name out of a row that is narrow to begin with: this leaves them out
 * for those, and keeps them for the chart's own indicators, where they tell one instance from another.
 */
const namesWithoutInputs = {
  name: 'names-without-inputs',
  transform(code, id) {
    if (!/@tradecanvas[\\/]chart[\\/]dist[\\/]indicatorLabel-[^\\/]+\.js$/.test(id.split('?')[0])) return null;
    // The row is the short name, the inputs, the symbol and the switched-off names, in that order.
    const built = /\.\.\.h,\s*\.\.\.m,\s*\.\.\.p\s*\]\.join\(" "\);/;
    // Another version of the package: look at how the row label is built again.
    if (code.split(built).length !== 2) throw new Error('indicatorLabel.js of @tradecanvas/chart changed: the row label is not built where it was.');
    this.info?.('the app\u2019s own indicators are named without their inputs');
    return { code: code.replace(built, '...h,\n\t\t// The app\u2019s own indicators are named without their inputs.\n\t\t...(i.startsWith("js:") ? [] : m),\n\t\t...p\n\t].join(" ");'), map: null };
  },
};

// The page is served to the app's WebView from its own assets, so every address stays relative.
export default defineConfig({
  base: './',
  plugins: [tagsOnTheLeft, namesWithoutInputs],
  build: { target: 'chrome92', outDir: 'dist', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000, modulePreload: false },
  worker: { format: 'iife' },
});
