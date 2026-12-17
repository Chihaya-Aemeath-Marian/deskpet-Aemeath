import type { ExpressionId } from '../types';

export type ExpressionSource =
  | 'touch'
  | 'chat'
  | 'replay'
  | 'reminder'
  | 'outfit'
  | 'startup'
  | 'farewell';

export interface TransientExpression {
  expression: ExpressionId;
  source: ExpressionSource;
  expiresAt: number;
  revision: number;
}

export interface ExpressionApplyPayload {
  expression: ExpressionId;
  restoreBase?: ExpressionId;
  ttlMs?: number;
}

export interface ExpressionClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const DEFAULT_CLOCK: ExpressionClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>)
};

/**
 * Single source of truth for pet facial expression state.
 * Separates the user's persistent base expression from temporary reactions
 * (touch, chat, replay, reminder, startup, outfit transitions) and guards every
 * timer and async result with a monotonic revision counter so rapid taps or
 * out-of-order callbacks can never lock the face into a temporary reaction.
 */
export class ExpressionStateController {
  private base: ExpressionId = 'normal';
  private transient: TransientExpression | null = null;
  private revision = 0;
  private farewell = false;
  private timer: unknown = null;

  constructor(
    private readonly onApply: (payload: ExpressionApplyPayload) => void,
    private readonly clock: ExpressionClock = DEFAULT_CLOCK
  ) {}

  public getBase(): ExpressionId {
    return this.base;
  }

  public getActive(): ExpressionId {
    if (this.farewell) return 'smile';
    return this.transient ? this.transient.expression : this.base;
  }

  public getTransient(): Readonly<TransientExpression> | null {
    return this.transient;
  }

  public getRevision(): number {
    return this.revision;
  }

  public isFarewell(): boolean {
    return this.farewell;
  }

  private cancelTimer(): void {
    if (this.timer !== null) {
      this.clock.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /**
   * User explicitly selects a persistent base expression from the control panel.
   * Always bumps revision and cancels any active temporary reaction timer, even
   * when selecting the same expression currently playing temporarily.
   */
  public setBase(expr: ExpressionId): number {
    if (this.farewell) return this.revision;
    this.cancelTimer();
    this.base = expr;
    this.transient = null;
    this.revision++;
    this.onApply({ expression: this.base });
    return this.revision;
  }

  /**
   * Show a temporary reaction / event expression that automatically reverts to
   * the latest persistent `base` expression after `durationMs`. Never mutates `base`.
   */
  public showTransient(
    expr: ExpressionId,
    source: ExpressionSource,
    durationMs: number,
    expectedRevision?: number
  ): number | null {
    if (this.farewell) return null;
    if (expectedRevision !== undefined && expectedRevision !== this.revision) return null;
    const ttl = Math.max(1, Math.round(durationMs));
    this.cancelTimer();
    this.revision++;
    const rev = this.revision;
    this.transient = {
      expression: expr,
      source,
      expiresAt: this.clock.now() + ttl,
      revision: rev
    };
    this.onApply({
      expression: expr,
      restoreBase: this.base,
      ttlMs: ttl
    });
    this.timer = this.clock.setTimeout(() => {
      if (this.farewell || !this.transient || this.transient.revision !== rev) return;
      this.timer = null;
      this.transient = null;
      this.onApply({ expression: this.base });
    }, ttl);
    return rev;
  }

  /**
   * Cancel an active temporary expression if it matches optional `source` and `expectedRevision`.
   * Used on outfit rollback so a failed switch never clobbers a newer manual choice.
   */
  public clearTransient(source?: ExpressionSource, expectedRevision?: number): boolean {
    if (this.farewell || !this.transient) return false;
    if (source !== undefined && this.transient.source !== source) return false;
    if (expectedRevision !== undefined && this.transient.revision !== expectedRevision) return false;
    this.cancelTimer();
    this.transient = null;
    this.revision++;
    this.onApply({ expression: this.base });
    return true;
  }

  /**
   * Reconcile wall-clock expiry (e.g. after window wake or stage ready) and re-emit current snapshot.
   */
  public sync(): void {
    if (this.farewell) {
      this.onApply({ expression: 'smile' });
      return;
    }
    if (this.transient) {
      const remaining = this.transient.expiresAt - this.clock.now();
      if (remaining <= 0) {
        this.cancelTimer();
        this.transient = null;
        this.onApply({ expression: this.base });
        return;
      }
      this.onApply({
        expression: this.transient.expression,
        restoreBase: this.base,
        ttlMs: remaining
      });
      return;
    }
    this.onApply({ expression: this.base });
  }

  /**
   * Terminal farewell state during app quit; rejects subsequent touch/chat/reminder overrides.
   */
  public beginFarewell(expr: ExpressionId = 'smile'): void {
    this.cancelTimer();
    this.farewell = true;
    this.transient = null;
    this.revision++;
    this.onApply({ expression: expr });
  }

  public dispose(): void {
    this.cancelTimer();
  }
}
