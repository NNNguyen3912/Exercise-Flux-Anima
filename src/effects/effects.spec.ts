/**
 * Tests for the effects system.
 *
 * Write your tests here. The describe blocks and beforeEach are provided
 * as a starting point -- you write the test cases.
 *
 * You should cover: creation, apply, clear, reset, tick (including
 * boundary conditions and edge cases), and narrative integration.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  type ActorID,
  type CommandID,
  EffectType,
  EventType,
  createTransformerContext,
  type TransformerContext,
  type SmiTimestamp,
  Actor,
  Place,
} from '../scaffold';

import {
  createEffects,
  resetEffects,
  applyEffect,
  applyPermanentEffect,
  clearEffect,
  isEffectActive,
  getEffectMagnitude,
  tickEffects,
  type StatusEffects,
} from './effects';

import { EffectDidStart, EffectDidEnd } from './events';
import { EFFECT_LABELS } from './types';
import { renderEffectStart, renderEffectEnd } from '../narrative';

const ACTOR_ID: ActorID = 1;
const TRACE: CommandID = [1, 0, 0, 0];

// context.timestamp defaults to [1_740_000_060, 500]
const NOW_SEC = 1_740_000_060;
const NOW_MS = 500;

// =========================================================================
// 1. Data structure – creation & reset
// =========================================================================

describe('effects data structure', () => {
  let effects: StatusEffects;

  beforeEach(() => {
    effects = createEffects();
  });

  it('should return a new container on each call (no shared state)', () => {
    const effects1 = createEffects();
    const effects2 = createEffects();
    expect(effects1).not.toBe(effects2);
  });

  it('should start with all effects inactive', () => {
    for (const t of [
      EffectType.POISONED,
      EffectType.STUNNED,
      EffectType.VULNERABLE,
      EffectType.REGENERATION,
      EffectType.HASTE,
      EffectType.SHIELDED,
    ]) {
      expect(isEffectActive(effects, t)).toBe(false);
      expect(getEffectMagnitude(effects, t)).toBe(0);
    }
  });

  it('resetEffects should clear all active effects', () => {
    applyEffect(effects, EffectType.POISONED, 5, NOW_SEC + 10);
    applyPermanentEffect(effects, EffectType.STUNNED, 1);
    applyEffect(effects, EffectType.HASTE, 50, NOW_SEC + 20);

    resetEffects(effects);

    expect(isEffectActive(effects, EffectType.POISONED)).toBe(false);
    expect(isEffectActive(effects, EffectType.STUNNED)).toBe(false);
    expect(isEffectActive(effects, EffectType.HASTE)).toBe(false);
  });

  it('resetEffects should zero out magnitude values', () => {
    applyEffect(effects, EffectType.POISONED, 10, NOW_SEC + 10);
    resetEffects(effects);
    expect(getEffectMagnitude(effects, EffectType.POISONED)).toBe(0);
  });
});

// =========================================================================
// 2. Apply, clear, query operations
// =========================================================================

describe('effect operations', () => {
  let effects: StatusEffects;

  beforeEach(() => {
    effects = createEffects();
  });

  // -- applyEffect (timed) ------------------------------------------------

  it('applyEffect should activate an effect with correct magnitude', () => {
    applyEffect(effects, EffectType.POISONED, 5, NOW_SEC + 10);
    expect(isEffectActive(effects, EffectType.POISONED)).toBe(true);
    expect(getEffectMagnitude(effects, EffectType.POISONED)).toBe(5);
  });

  it('applyEffect should overwrite an existing effect of the same type', () => {
    applyEffect(effects, EffectType.POISONED, 5, NOW_SEC + 10);
    applyEffect(effects, EffectType.POISONED, 15, NOW_SEC + 30);
    expect(getEffectMagnitude(effects, EffectType.POISONED)).toBe(15);
  });

  it('multiple different effect types can be active simultaneously', () => {
    applyEffect(effects, EffectType.POISONED, 5, NOW_SEC + 10);
    applyEffect(effects, EffectType.STUNNED, 2, NOW_SEC + 5);
    applyEffect(effects, EffectType.HASTE, 50, NOW_SEC + 20);

    expect(isEffectActive(effects, EffectType.POISONED)).toBe(true);
    expect(isEffectActive(effects, EffectType.STUNNED)).toBe(true);
    expect(isEffectActive(effects, EffectType.HASTE)).toBe(true);
    expect(isEffectActive(effects, EffectType.VULNERABLE)).toBe(false);
  });

  // -- applyPermanentEffect -----------------------------------------------

  it('applyPermanentEffect should activate with correct magnitude', () => {
    applyPermanentEffect(effects, EffectType.SHIELDED, 100);
    expect(isEffectActive(effects, EffectType.SHIELDED)).toBe(true);
    expect(getEffectMagnitude(effects, EffectType.SHIELDED)).toBe(100);
  });

  it('applyPermanentEffect should overwrite a timed effect of the same type', () => {
    applyEffect(effects, EffectType.REGENERATION, 3, NOW_SEC + 10);
    applyPermanentEffect(effects, EffectType.REGENERATION, 8);
    expect(isEffectActive(effects, EffectType.REGENERATION)).toBe(true);
    expect(getEffectMagnitude(effects, EffectType.REGENERATION)).toBe(8);
  });

  // -- clearEffect --------------------------------------------------------

  it('clearEffect should deactivate an active effect', () => {
    applyEffect(effects, EffectType.POISONED, 5, NOW_SEC + 10);
    clearEffect(effects, EffectType.POISONED);
    expect(isEffectActive(effects, EffectType.POISONED)).toBe(false);
    expect(getEffectMagnitude(effects, EffectType.POISONED)).toBe(0);
  });

  it('clearEffect on an already inactive effect should be a no-op', () => {
    clearEffect(effects, EffectType.STUNNED);
    expect(isEffectActive(effects, EffectType.STUNNED)).toBe(false);
  });

  it('clearEffect should only affect the specified type', () => {
    applyEffect(effects, EffectType.POISONED, 5, NOW_SEC + 10);
    applyEffect(effects, EffectType.STUNNED, 1, NOW_SEC + 5);
    clearEffect(effects, EffectType.POISONED);
    expect(isEffectActive(effects, EffectType.POISONED)).toBe(false);
    expect(isEffectActive(effects, EffectType.STUNNED)).toBe(true);
  });

  // -- getEffectMagnitude edge cases --------------------------------------

  it('getEffectMagnitude should return 0 for inactive effects', () => {
    expect(getEffectMagnitude(effects, EffectType.POISONED)).toBe(0);
  });

  it('getEffectMagnitude should return 0 after clearing an effect', () => {
    applyEffect(effects, EffectType.VULNERABLE, 25, NOW_SEC + 10);
    clearEffect(effects, EffectType.VULNERABLE);
    expect(getEffectMagnitude(effects, EffectType.VULNERABLE)).toBe(0);
  });
});

// =========================================================================
// 3. tickEffects
// =========================================================================

describe('tickEffects', () => {
  let effects: StatusEffects;

  beforeEach(() => {
    effects = createEffects();
  });

  it('should not expire effects before their expiry time', () => {
    applyEffect(effects, EffectType.POISONED, 5, NOW_SEC + 10);
    const [, count] = tickEffects(effects, NOW_SEC);
    expect(count).toBe(0);
    expect(isEffectActive(effects, EffectType.POISONED)).toBe(true);
  });

  it('should expire effects exactly at their expiry time (now === expiry)', () => {
    const expiry = NOW_SEC + 10;
    applyEffect(effects, EffectType.POISONED, 5, expiry);
    const [expired, count] = tickEffects(effects, expiry);
    expect(count).toBe(1);
    expect(expired[0].type).toBe(EffectType.POISONED);
    expect(expired[0].magnitude).toBe(5);
    expect(isEffectActive(effects, EffectType.POISONED)).toBe(false);
  });

  it('should expire effects after their expiry time (now > expiry)', () => {
    const expiry = NOW_SEC + 10;
    applyEffect(effects, EffectType.STUNNED, 2, expiry);
    const [expired, count] = tickEffects(effects, expiry + 5);
    expect(count).toBe(1);
    expect(expired[0].type).toBe(EffectType.STUNNED);
    expect(isEffectActive(effects, EffectType.STUNNED)).toBe(false);
  });

  it('should skip inactive effects', () => {
    // No effects applied
    const [, count] = tickEffects(effects, NOW_SEC);
    expect(count).toBe(0);
  });

  it('should skip permanent effects (never expire)', () => {
    applyPermanentEffect(effects, EffectType.SHIELDED, 100);
    const [, count] = tickEffects(effects, NOW_SEC + 999_999);
    expect(count).toBe(0);
    expect(isEffectActive(effects, EffectType.SHIELDED)).toBe(true);
    expect(getEffectMagnitude(effects, EffectType.SHIELDED)).toBe(100);
  });

  it('should expire multiple effects in a single tick', () => {
    const expiry = NOW_SEC + 5;
    applyEffect(effects, EffectType.POISONED, 5, expiry);
    applyEffect(effects, EffectType.STUNNED, 1, expiry);
    applyEffect(effects, EffectType.VULNERABLE, 20, expiry);

    const [expired, count] = tickEffects(effects, expiry);
    expect(count).toBe(3);

    // Verify all three were expired
    const expiredTypes = [];
    for (let i = 0; i < count; i++) {
      expiredTypes.push(expired[i].type);
    }
    expect(expiredTypes).toContain(EffectType.POISONED);
    expect(expiredTypes).toContain(EffectType.STUNNED);
    expect(expiredTypes).toContain(EffectType.VULNERABLE);
  });

  it('should expire timed effects but keep permanent effects in the same tick', () => {
    const expiry = NOW_SEC + 5;
    applyEffect(effects, EffectType.POISONED, 5, expiry);
    applyPermanentEffect(effects, EffectType.REGENERATION, 10);

    const [expired, count] = tickEffects(effects, expiry);
    expect(count).toBe(1);
    expect(expired[0].type).toBe(EffectType.POISONED);
    expect(isEffectActive(effects, EffectType.REGENERATION)).toBe(true);
  });

  it('should record correct magnitude at time of expiry', () => {
    applyEffect(effects, EffectType.HASTE, 75, NOW_SEC + 3);
    const [expired, count] = tickEffects(effects, NOW_SEC + 3);
    expect(count).toBe(1);
    expect(expired[0].magnitude).toBe(75);
  });

  it('should not expire the same effect twice on consecutive ticks', () => {
    applyEffect(effects, EffectType.POISONED, 5, NOW_SEC + 5);

    // First tick: effect expires
    const [, count1] = tickEffects(effects, NOW_SEC + 5);
    expect(count1).toBe(1);

    // Second tick: nothing to expire
    const [, count2] = tickEffects(effects, NOW_SEC + 6);
    expect(count2).toBe(0);
  });

  it('should handle re-applying an effect after it expired', () => {
    applyEffect(effects, EffectType.POISONED, 5, NOW_SEC + 5);
    tickEffects(effects, NOW_SEC + 5);
    expect(isEffectActive(effects, EffectType.POISONED)).toBe(false);

    // Re-apply
    applyEffect(effects, EffectType.POISONED, 10, NOW_SEC + 20);
    expect(isEffectActive(effects, EffectType.POISONED)).toBe(true);
    expect(getEffectMagnitude(effects, EffectType.POISONED)).toBe(10);
  });
});

// =========================================================================
// 4. Narrative integration
// =========================================================================

describe('narrative integration', () => {
  it('EffectDidStart should produce correct narrative via renderEffectStart', () => {
    const ctx = createTransformerContext();
    const trace: CommandID = [1, 0, 0, 0];

    ctx.declareEvent(EffectDidStart as any, trace, ACTOR_ID, 10, EffectType.POISONED, 5);

    const events = ctx.getDeclaredEventsByType(EventType.EFFECT_DID_START);
    expect(events.length).toBe(1);

    const event = events[0] as any;
    const narrative = renderEffectStart('Kael', event);
    expect(narrative).toBe('Kael is afflicted with Poison (intensity 5).');
  });

  it('EffectDidEnd should produce correct narrative via renderEffectEnd', () => {
    const ctx = createTransformerContext();
    const trace: CommandID = [1, 0, 0, 0];

    ctx.declareEvent(EffectDidEnd as any, trace, ACTOR_ID, 10, EffectType.POISONED);

    const events = ctx.getDeclaredEventsByType(EventType.EFFECT_DID_END);
    expect(events.length).toBe(1);

    const event = events[0] as any;
    const narrative = renderEffectEnd('Kael', event);
    expect(narrative).toBe('Poison on Kael has ended.');
  });

  it('EFFECT_LABELS should have labels for all EffectType values', () => {
    for (const t of [
      EffectType.POISONED,
      EffectType.STUNNED,
      EffectType.VULNERABLE,
      EffectType.REGENERATION,
      EffectType.HASTE,
      EffectType.SHIELDED,
    ]) {
      expect(EFFECT_LABELS[t]).toBeDefined();
      expect(typeof EFFECT_LABELS[t]).toBe('string');
    }
  });

  it('narrative should work for all effect types', () => {
    const ctx = createTransformerContext();
    const trace: CommandID = [1, 0, 0, 0];

    // Test each effect type produces valid narrative
    const testCases = [
      { type: EffectType.POISONED, label: 'Poison' },
      { type: EffectType.STUNNED, label: 'Stun' },
      { type: EffectType.VULNERABLE, label: 'Vulnerability' },
      { type: EffectType.REGENERATION, label: 'Regeneration' },
      { type: EffectType.HASTE, label: 'Haste' },
      { type: EffectType.SHIELDED, label: 'Shield' },
    ];

    for (const { type, label } of testCases) {
      ctx.declareEvent(EffectDidStart as any, trace, ACTOR_ID, 10, type, 7);
      const events = ctx.getDeclaredEventsByType(EventType.EFFECT_DID_START);
      const event = events[events.length - 1] as any;
      const narrative = renderEffectStart('Hero', event);
      expect(narrative).toBe(`Hero is afflicted with ${label} (intensity 7).`);
    }
  });
});
