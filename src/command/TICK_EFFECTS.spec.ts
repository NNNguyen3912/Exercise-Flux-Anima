/**
 * Tests for the TICK_EFFECTS reducer.
 *
 * Write your tests here. The describe block and beforeEach are provided
 * as a starting point -- you write the test cases.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  type ActorID,
  type PlaceID,
  type CommandID,
  EffectType,
  EventType,
  createTransformerContext,
  type TransformerContext,
  Actor,
  Place,
  type SmiTimestamp,
} from '../scaffold';

import { TickEffectsCommand, reducer } from './TICK_EFFECTS';
import { applyEffect, applyPermanentEffect, isEffectActive } from '../effects/effects';
import { EffectDidEnd } from '../effects/events';
import { renderEffectEnd } from '../narrative';

const PLACE_ID: PlaceID = 10;
const TRACE: CommandID = [1, 0, 0, 0];

// context.timestamp defaults to [1_740_000_060, 500]
const NOW_SEC = 1_740_000_060;
const NOW_MS = 500;

/** Helper: creates an actor in the world with effects container. */
function addActor(
  context: TransformerContext,
  id: ActorID,
  name: string,
  location: PlaceID = PLACE_ID,
): Actor {
  const actor = new Actor().init(id, name, location);
  context.world.actors.set(id, actor);
  return actor;
}

describe('TICK_EFFECTS reducer', () => {
  let context: TransformerContext;
  let command: TickEffectsCommand;
  let place: Place;

  beforeEach(() => {
    context = createTransformerContext();
    command = new TickEffectsCommand();
    command.id = TRACE;

    place = new Place().init(PLACE_ID);
    context.world.places.set(PLACE_ID, place);
  });

  it('should return context', () => {
    const result = reducer(context, command);
    expect(result).toBe(context);
  });

  it('should return context with no actors in the world', () => {
    const result = reducer(context, command);
    expect(result).toBe(context);
    expect(result.getDeclaredEvents().length).toBe(0);
  });

  it('should not declare events when no effects have expired', () => {
    const actor = addActor(context, 1, 'Kael');
    applyEffect(actor.effects, EffectType.POISONED, 5, NOW_SEC + 100);

    reducer(context, command);

    const events = context.getDeclaredEventsByType(EventType.EFFECT_DID_END);
    expect(events.length).toBe(0);
  });

  it('should declare EffectDidEnd when a timed effect expires', () => {
    const actor = addActor(context, 1, 'Kael');
    // Set expiry to exactly NOW_SEC so it expires this tick
    applyEffect(actor.effects, EffectType.POISONED, 5, NOW_SEC);

    reducer(context, command);

    const events = context.getDeclaredEventsByType(EventType.EFFECT_DID_END);
    expect(events.length).toBe(1);

    const event = events[0];
    expect((event as any).effectType).toBe(EffectType.POISONED);
    expect(event.actor).toBe(1);
    expect(event.location).toBe(PLACE_ID);
    expect(event.trace).toEqual(TRACE);
  });

  it('should not expire permanent effects', () => {
    const actor = addActor(context, 1, 'Kael');
    applyPermanentEffect(actor.effects, EffectType.SHIELDED, 100);

    reducer(context, command);

    const events = context.getDeclaredEventsByType(EventType.EFFECT_DID_END);
    expect(events.length).toBe(0);
    expect(isEffectActive(actor.effects, EffectType.SHIELDED)).toBe(true);
  });

  it('should handle multiple actors with expiring effects', () => {
    const actor1 = addActor(context, 1, 'Kael');
    const actor2 = addActor(context, 2, 'Lyra');

    applyEffect(actor1.effects, EffectType.POISONED, 5, NOW_SEC);
    applyEffect(actor2.effects, EffectType.STUNNED, 1, NOW_SEC);

    reducer(context, command);

    const events = context.getDeclaredEventsByType(EventType.EFFECT_DID_END);
    expect(events.length).toBe(2);

    // Verify both actors had events declared
    const actorIds = events.map((e) => e.actor);
    expect(actorIds).toContain(1);
    expect(actorIds).toContain(2);
  });

  it('should handle one actor with multiple expiring effects', () => {
    const actor = addActor(context, 1, 'Kael');
    applyEffect(actor.effects, EffectType.POISONED, 5, NOW_SEC);
    applyEffect(actor.effects, EffectType.STUNNED, 1, NOW_SEC);
    applyEffect(actor.effects, EffectType.VULNERABLE, 20, NOW_SEC);

    reducer(context, command);

    const events = context.getDeclaredEventsByType(EventType.EFFECT_DID_END);
    expect(events.length).toBe(3);

    const effectTypes = events.map((e) => (e as any).effectType);
    expect(effectTypes).toContain(EffectType.POISONED);
    expect(effectTypes).toContain(EffectType.STUNNED);
    expect(effectTypes).toContain(EffectType.VULNERABLE);
  });

  it('should only expire effects whose time has elapsed, not future ones', () => {
    const actor = addActor(context, 1, 'Kael');
    // Expired
    applyEffect(actor.effects, EffectType.POISONED, 5, NOW_SEC);
    // Not yet expired
    applyEffect(actor.effects, EffectType.HASTE, 50, NOW_SEC + 100);

    reducer(context, command);

    const events = context.getDeclaredEventsByType(EventType.EFFECT_DID_END);
    expect(events.length).toBe(1);
    expect((events[0] as any).effectType).toBe(EffectType.POISONED);
    expect(isEffectActive(actor.effects, EffectType.HASTE)).toBe(true);
  });

  it('should clear expired effects from the actor after ticking', () => {
    const actor = addActor(context, 1, 'Kael');
    applyEffect(actor.effects, EffectType.POISONED, 5, NOW_SEC);

    reducer(context, command);

    expect(isEffectActive(actor.effects, EffectType.POISONED)).toBe(false);
  });

  it('narrative integration: EffectDidEnd should produce correct text', () => {
    const actor = addActor(context, 1, 'Kael');
    applyEffect(actor.effects, EffectType.POISONED, 5, NOW_SEC);

    reducer(context, command);

    const events = context.getDeclaredEventsByType(EventType.EFFECT_DID_END);
    const event = events[0] as any;
    const narrative = renderEffectEnd('Kael', event);
    expect(narrative).toBe('Poison on Kael has ended.');
  });

  it('should ignore commands with wrong type', () => {
    const actor = addActor(context, 1, 'Kael');
    applyEffect(actor.effects, EffectType.POISONED, 5, NOW_SEC);

    // Create a command with wrong type
    const wrongCommand = { ...command, type: 999 } as any;
    reducer(context, wrongCommand);

    // Effect should still be active (reducer was skipped)
    expect(isEffectActive(actor.effects, EffectType.POISONED)).toBe(true);
    expect(context.getDeclaredEvents().length).toBe(0);
  });
});
