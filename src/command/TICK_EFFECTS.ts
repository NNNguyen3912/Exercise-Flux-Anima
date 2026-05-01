/**
 * TICK_EFFECTS command and reducer.
 *
 * The command advances the status effects clock. The reducer walks every
 * actor in the world, ticks their effects,
 * and declares an EffectDidEnd event for every effect that expired.
 *
 * The command class is provided. Implement the reducer.
 */

import {
  CommandType,
  AbstractCommand,
  type Transformer,
  type TransformerContext,
  withCommandType,
} from '../scaffold';

import { tickEffects } from '../effects/effects';
import { EffectDidEnd } from '../effects/events';

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

export class TickEffectsCommand extends AbstractCommand<CommandType.TICK_EFFECTS> {
  readonly type = CommandType.TICK_EFFECTS;
}

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

/**
 * Walks every actor in the world, ticks their effects, and declares
 * an EffectDidEnd event for every effect that expired this tick.
 *
 * Key design decisions:
 *  - tickEffects returns a reusable [buffer, count] pair so the reducer
 *    loop never allocates per-actor.
 *  - Only the reducer calls context.declareEvent (never the effects system).
 *  - Events carry integer fields (effectType) — the narrative layer
 *    resolves display labels on the client side.
 */
const reducerCore: Transformer<TickEffectsCommand> = (
  context, command,
): TransformerContext => {
  const nowSec = context.timestamp[0];

  for (const actor of context.world.actors.values()) {
    const [expired, count] = tickEffects(actor.effects, nowSec);

    for (let i = 0; i < count; i++) {
      context.declareEvent(
        EffectDidEnd,
        command.id,
        actor.id,
        actor.location,
        expired[i].type,
      );
    }
  }

  return context;
};

export const reducer: Transformer<TickEffectsCommand> =
  withCommandType(CommandType.TICK_EFFECTS, reducerCore);
