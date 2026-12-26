import { h, put } from './dom';
import { icon } from './icons';

/** What the dock's buttons do. */
export interface DockActions {
  /** Whether the cursor is on. */
  cursor(): boolean;
  /** Turn the cursor on or off. */
  setCursor(on: boolean): void;
  /** Bring the live candle back to the right edge of every chart. */
  scrollToLive(): void;
}

/**
 * The three small circles at the chart's bottom left: the cursor, the trading panel, and the button
 * that scrolls to the live candle. The trading panel's own button is given here so that all three
 * sit in one row, sized and coloured the same way.
 */
export class Dock {
  readonly el: HTMLElement;
  private readonly cursor: HTMLButtonElement;
  private readonly live: HTMLButtonElement;

  constructor(private readonly actions: DockActions, panelButton: HTMLElement) {
    this.cursor = h('button', { class: 'dock-btn cursor', 'aria-pressed': 'false', 'aria-label': 'کرسر', title: 'کرسر', onclick: () => this.actions.setCursor(!this.actions.cursor()) }, icon('crosshair'));
    panelButton.classList.add('dock-btn');
    this.live = h('button', { class: 'dock-btn live', 'aria-label': 'رفتن به کندل زنده', title: 'رفتن به کندل زنده', onclick: () => this.actions.scrollToLive() }, icon('live'));
    this.el = h('div', { class: 'dock', dir: 'ltr' }, this.cursor, panelButton, this.live);
  }

  /** The cursor's button shows whether it is on. */
  refresh(): void {
    const on = this.actions.cursor();
    this.cursor.classList.toggle('on', on);
    this.cursor.setAttribute('aria-pressed', String(on));
    put(this.cursor, icon('crosshair'));
    put(this.live, icon('live'));
  }
}
