/**
 * Effect type definitions.
 *
 * Add your effect type values to the EffectType enum.
 * The README specifies that POISONED must be one of them.
 */

export enum EffectType {
  // Debuffs
  POISONED,      // 0 – flat damage per tick
  STUNNED,       // 1 – action blocked; magnitude = priority level
  VULNERABLE,    // 2 – % extra damage taken

  // Buffs
  REGENERATION,  // 3 – flat HP restored per tick
  HASTE,         // 4 – % action speed increase
  SHIELDED,      // 5 – consumable damage absorption pool
}

/** Total number of distinct effect types. Used to pre-allocate arrays. */
export const EFFECT_TYPE_COUNT = Object.keys(EffectType).length / 2;

/**
 * Display labels for effect types, consumed by the narrative renderer.
 *
 * The narrative fixture (src/narrative.ts) accesses this via bracket notation:
 *
 *   EFFECT_LABELS[effectType]
 *
 * Populate this alongside your EffectType enum.
 */
export const EFFECT_LABELS: Record<number, string> = {
  [EffectType.POISONED]: 'Poison',
  [EffectType.STUNNED]: 'Stun',
  [EffectType.VULNERABLE]: 'Vulnerability',
  [EffectType.REGENERATION]: 'Regeneration',
  [EffectType.HASTE]: 'Haste',
  [EffectType.SHIELDED]: 'Shield',
};
