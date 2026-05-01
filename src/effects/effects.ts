/**
 * Status effects system.
 *
 * Design the data representation and implement the functions listed below.
 * The README describes what each function does. You design the signatures.
 *
 * The scaffold (src/scaffold/entity.ts) depends on three exports from this
 * file. Do not rename them or change their arity:
 *
 *   - StatusEffects   (type)
 *   - createEffects() (no arguments, returns StatusEffects)
 *   - resetEffects(effects: StatusEffects): void
 *
 * Everything else -- data layout, field design, parameter lists, return
 * types, helpers -- is yours to design.
 */

import { type EffectType } from './types';
import { EFFECT_TYPE_COUNT } from './types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Each effect slot uses 3 contiguous elements in a flat array:
 *   [0] active  – 0 = inactive, 1 = active
 *   [1] magnitude
 *   [2] expiry  – epoch-seconds at which the effect ends.
 *                 -1 = permanent (never expires via tick).
 *
 * Total array length = EFFECT_TYPE_COUNT * STRIDE.
 */
const STRIDE = 3;
const OFF_ACTIVE = 0;
const OFF_MAGNITUDE = 1;
const OFF_EXPIRY = 2;

/** Sentinel value: the effect never expires via tick. */
const PERMANENT = -1;

// ---------------------------------------------------------------------------
// Data representation
// ---------------------------------------------------------------------------

/**
 * A flat Int32Array storing all effect slots for a single actor.
 *
 * Layout: for EffectType t, data lives at index (t * STRIDE + offset).
 *
 * Why Int32Array?
 *  - Fixed size: no hidden resizing or GC pressure.
 *  - Contiguous memory: cache-friendly iteration in tickEffects.
 *  - Integer-only: guarantees determinism (no floating point).
 */
export type StatusEffects = Int32Array;

// ---------------------------------------------------------------------------
// Creation / reset (required by scaffold -- do not change arity)
// ---------------------------------------------------------------------------

/** Create a new, empty effects container. All effects inactive. */
export const createEffects = (): StatusEffects => {
  // Int32Array is zero-filled by default → all slots inactive (active = 0).
  return new Int32Array(EFFECT_TYPE_COUNT * STRIDE);
};

/** Clear all effects in an existing container. */
export const resetEffects = (effects: StatusEffects): void => {
  effects.fill(0);
};

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

/**
 * Apply a timed effect. Overwrites any existing effect of the same type.
 * @param effects – the actor's effects container
 * @param type    – which effect
 * @param magnitude – intensity / strength of the effect
 * @param expiry  – epoch-seconds timestamp at which this effect expires
 */
export const applyEffect = (
  effects: StatusEffects,
  type: EffectType,
  magnitude: number,
  expiry: number,
): void => {
  const base = type * STRIDE;
  effects[base + OFF_ACTIVE] = 1;
  effects[base + OFF_MAGNITUDE] = magnitude;
  effects[base + OFF_EXPIRY] = expiry;
};

/**
 * Apply a permanent effect (one that never expires via tick).
 * Overwrites any existing effect of the same type.
 */
export const applyPermanentEffect = (
  effects: StatusEffects,
  type: EffectType,
  magnitude: number,
): void => {
  const base = type * STRIDE;
  effects[base + OFF_ACTIVE] = 1;
  effects[base + OFF_MAGNITUDE] = magnitude;
  effects[base + OFF_EXPIRY] = PERMANENT;
};

/**
 * Deactivate a single effect by type.
 * Zeroes out the entire slot so it reads as cleanly inactive.
 */
export const clearEffect = (
  effects: StatusEffects,
  type: EffectType,
): void => {
  const base = type * STRIDE;
  effects[base + OFF_ACTIVE] = 0;
  effects[base + OFF_MAGNITUDE] = 0;
  effects[base + OFF_EXPIRY] = 0;
};

/** Returns whether the given effect type is currently active. */
export const isEffectActive = (
  effects: StatusEffects,
  type: EffectType,
): boolean => {
  return effects[type * STRIDE + OFF_ACTIVE] === 1;
};

/** Returns the magnitude of a given effect type, or 0 if inactive. */
export const getEffectMagnitude = (
  effects: StatusEffects,
  type: EffectType,
): number => {
  const base = type * STRIDE;
  if (effects[base + OFF_ACTIVE] !== 1) return 0;
  return effects[base + OFF_MAGNITUDE];
};

// ---------------------------------------------------------------------------
// Tick
// ---------------------------------------------------------------------------

/**
 * Information about a single expired effect, returned by tickEffects.
 * We store this in a reusable buffer to avoid allocating new objects
 * on every tick call.
 */
export interface ExpiredEffect {
  type: EffectType;
  magnitude: number;
}

/**
 * Module-level reusable buffer for expired effects.
 *
 * tickEffects is called once per actor per tick inside a tight loop.
 * Allocating a new array every call would create GC pressure.
 * Instead we reuse this buffer and return a length so the caller
 * knows how many entries are valid.
 *
 * IMPORTANT: The caller (reducer) must consume the buffer before
 * the next tickEffects call, because the contents will be overwritten.
 */
const expiredBuffer: ExpiredEffect[] = [];
for (let i = 0; i < EFFECT_TYPE_COUNT; i++) {
  expiredBuffer.push({ type: 0 as EffectType, magnitude: 0 });
}

/**
 * Tick all effects for one actor.
 *
 * Iterates every effect slot. Skips inactive and permanent effects.
 * For any timed effect whose expiry has elapsed (nowSec >= expiry),
 * clears it and records it in the returned buffer.
 *
 * @param effects – the actor's effects container
 * @param nowSec  – current epoch-seconds (context.timestamp[0])
 * @returns [buffer, count] – the caller reads buffer[0..count-1]
 *          for the effects that just expired. The buffer is reused
 *          across calls; consume before calling tickEffects again.
 */
export const tickEffects = (
  effects: StatusEffects,
  nowSec: number,
): [ExpiredEffect[], number] => {
  let count = 0;

  for (let t = 0; t < EFFECT_TYPE_COUNT; t++) {
    const base = t * STRIDE;

    // Skip inactive
    if (effects[base + OFF_ACTIVE] !== 1) continue;

    // Skip permanent
    const expiry = effects[base + OFF_EXPIRY];
    if (expiry === PERMANENT) continue;

    // Check expiry
    if (nowSec >= expiry) {
      // Record before clearing
      expiredBuffer[count].type = t as EffectType;
      expiredBuffer[count].magnitude = effects[base + OFF_MAGNITUDE];
      count++;

      // Clear the slot
      effects[base + OFF_ACTIVE] = 0;
      effects[base + OFF_MAGNITUDE] = 0;
      effects[base + OFF_EXPIRY] = 0;
    }
  }

  return [expiredBuffer, count];
};
