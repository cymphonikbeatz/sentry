/**
 * Sentry Layer Stack History Engine
 *
 * Implements snapshot-based undo/redo with maximum 50 steps bounds,
 * transaction coalescing for slider drags, and redo invalidation on new edits.
 */

import { LayerStackState } from './types';

export const MAX_HISTORY_STEPS = 50;

export class LayerHistoryManager {
  private _past: LayerStackState[] = [];
  private _future: LayerStackState[] = [];
  private _present: LayerStackState;

  // Transaction support for continuous operations (e.g. slider drag)
  private _inTransaction = false;
  private _transactionStartState: LayerStackState | null = null;

  constructor(initialState: LayerStackState) {
    this._present = initialState;
  }

  get current(): LayerStackState {
    return this._present;
  }

  get canUndo(): boolean {
    return this._past.length > 0;
  }

  get canRedo(): boolean {
    return this._future.length > 0;
  }

  get pastLength(): number {
    return this._past.length;
  }

  get futureLength(): number {
    return this._future.length;
  }

  get isInTransaction(): boolean {
    return this._inTransaction;
  }

  /**
   * Begins a coalesced transaction (e.g., onSliderPointerDown).
   * Freezes the starting state so all intermediate updates don't generate separate undo steps.
   */
  beginTransaction(): void {
    if (!this._inTransaction) {
      this._inTransaction = true;
      this._transactionStartState = this._present;
    }
  }

  /**
   * Commits the coalesced transaction (e.g., onSliderPointerUp).
   * Pushes the pre-drag snapshot to past and records the current state.
   */
  commit(): void {
    if (!this._inTransaction) {
      return;
    }

    const startState = this._transactionStartState;
    this._inTransaction = false;
    this._transactionStartState = null;

    if (startState && startState !== this._present) {
      this._past.push(startState);
      if (this._past.length > MAX_HISTORY_STEPS) {
        this._past.shift();
      }
      // Any commit clears future (redo stack)
      this._future = [];
    }
  }

  /**
   * Pushes a new state to history.
   * If in an active transaction, updates current state without pushing to past stack.
   */
  push(nextState: LayerStackState): void {
    if (this._inTransaction) {
      this._present = nextState;
      return;
    }

    if (this._present === nextState) {
      return;
    }

    this._past.push(this._present);
    if (this._past.length > MAX_HISTORY_STEPS) {
      this._past.shift();
    }

    this._present = nextState;
    // New edit invalidates redo stack
    this._future = [];
  }

  /**
   * Reverts to the previous snapshot.
   */
  undo(): LayerStackState | null {
    if (this._inTransaction) {
      // End transaction before undo
      this._inTransaction = false;
      this._transactionStartState = null;
    }

    if (this._past.length === 0) {
      return null;
    }

    const previous = this._past.pop()!;
    this._future.push(this._present);
    this._present = previous;
    return this._present;
  }

  /**
   * Re-applies the next snapshot.
   */
  redo(): LayerStackState | null {
    if (this._inTransaction) {
      this._inTransaction = false;
      this._transactionStartState = null;
    }

    if (this._future.length === 0) {
      return null;
    }

    const next = this._future.pop()!;
    this._past.push(this._present);
    this._present = next;
    return this._present;
  }

  /**
   * Resets history to a new initial state (e.g. on new image load).
   */
  reset(initialState: LayerStackState): void {
    this._past = [];
    this._future = [];
    this._present = initialState;
    this._inTransaction = false;
    this._transactionStartState = null;
  }
}
