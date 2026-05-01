# Status Effects System Architecture - Design Document

This status effects system is designed to operate within a deterministic game engine, prioritizing ultra-high performance, intelligent memory management (Zero-GC), and robust scalability.

---

## 1. System Architecture Overview

The system is architected into three distinct layers:
- **Data Layer (`effects.ts`):** Utilizes a flat array structure to optimize cache locality and memory footprint.
- **Coordination Layer (`TICK_EFFECTS.ts`):** A Reducer that handles the integration of effect logic into the core game loop.
- **Event Layer (`events.ts`):** Communicates state changes to the external world and the Narrative system.

---

## 2. Applied Design Principles

### A. Data-Oriented Design (DOD)
Instead of traditional Object-Oriented Programming (OOP) where each effect is an individual object, the system utilizes a **Flat Array (`Int32Array`)**.
- **Efficiency:** Each Actor owns a fixed-size integer array. Data is stored contiguously in memory, allowing for extremely fast CPU access (Cache locality).
- **Determinism:** The system uses 100% integer-based arithmetic. By avoiding floating-point numbers, we eliminate precision drift and guarantee identical results across all hardware.
- **Memory Efficiency:** This approach prevents memory fragmentation and eliminates per-tick garbage collection (GC) pressure.

### B. SOLID Principles
- **S (Single Responsibility):** `effects.ts` is strictly responsible for effect data management; `TICK_EFFECTS.ts` is solely responsible for tick coordination. Responsibilities are clearly decoupled.
- **O (Open/Closed):** The system is "open" to new effect types via the `EffectType` enum but "closed" to modification of core logic. The `tickEffects` function scales automatically based on `EFFECT_TYPE_COUNT`.
- **L (Liskov Substitution):** All effects (Buffs/Debuffs) adhere to the same 3-integer slot data structure, allowing for uniform processing.

### C. Design Patterns
- **Flyweight Pattern:** Uses a centralized integer array to represent thousands of states instead of allocating thousands of individual objects.
- **Object Pool / Buffer Reuse:** Employs a pre-allocated `expiredBuffer` to record expired effects. This enables the system to achieve **Zero-Allocation** during the hot path of the game loop.
- **Command/Event Sourcing:** Logic is triggered by a `Command`, processed within a `Reducer`, and results are broadcasted as `Events`.

---

## 3. Data Layout

Each effect occupies a "Slot" consisting of 3 contiguous integers:
| Offset | Field | Meaning |
| :--- | :--- | :--- |
| Slot + 0 | **Active** | 1: Active, 0: Inactive |
| Slot + 1 | **Magnitude** | Intensity of the effect (See Formulas below) |
| Slot + 2 | **Expiry** | Expiration timestamp (Epoch-seconds); -1: Permanent |

---

## 4. Calculation Formulas (Magnitude Semantics)

The system supports 6 effect types with the following magnitude-based logic:

### Debuffs
1. **POISONED:**
   - Formula: $HP_{new} = HP_{old} - Magnitude$ (per tick).
   - Magnitude: Flat damage value.
2. **STUNNED:**
   - Logic: Character is prevented from acting.
   - Magnitude: Priority level (higher priority is harder to cleanse).
3. **VULNERABLE:**
   - Formula: $Damage_{received} = Damage_{base} \times (1 + \frac{Magnitude}{100})$
   - Magnitude: Percentage increase in damage received.

### Buffs
4. **REGENERATION:**
   - Formula: $HP_{new} = HP_{old} + Magnitude$ (per tick).
   - Magnitude: Flat HP recovery value.
5. **HASTE:**
   - Formula: $Speed_{new} = Speed_{base} \times (1 + \frac{Magnitude}{100})$
   - Magnitude: Percentage increase in action/movement speed.
6. **SHIELDED:**
   - Formula: $Net\_Damage = \max(0, Incoming\_Damage - Magnitude)$
   - Magnitude: Absorption pool (decreletes as damage is taken).

---

## 5. Stacking and Overwrite Policy

The system strictly adheres to the requirement: **"An actor may have at most one instance of a status effect type at a time."**

- **Implementation:** By utilizing a fixed-size flat array where each `EffectType` maps to a specific index (slot), the system naturally prevents duplicate effects of the same type.
- **Overwrite Semantics:** When `applyEffect` is called for an effect type that is already active, the existing effect is **completely overwritten**. The new Magnitude and Expiry replace the old values. This ensures determinism and keeps the memory footprint constant.

---

## 6. Tick Flow Execution

```mermaid
graph TD
    A[TickEffectsCommand] --> B[Reducer]
    B --> C{Iterate World Actors}
    C --> D[Invoke tickEffects]
    D --> E{Check each Effect Slot}
    E -- Active && timed && now >= expiry --> F[Clear Slot & Record in ExpiredBuffer]
    E -- Inactive || permanent || now < expiry --> G[Skip]
    F --> H[Declare EffectDidEnd Event]
```
