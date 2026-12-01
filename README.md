# MoonOreAnomalies 0.6.1

Adds verified EveJS 261126.2 support. Transient naming checks the client build, the native login builder and both scanner hooks.

Adds EveJS 261125.3 and EVE client build 3724492 support. Moon depletion uses the shared native replacement scheduler, including the configured cooldown. The official ore-anomaly pack 1.3.1 is supported.

The EveJS 261115.2 port wraps the updated login packet for anomaly naming. Offline checks covered all five Moon families, respawn and native Security mission selection.

Version 0.5.8 preserves EveJS Security mission pack receipts when adding Moon Ore templates. On EveJS 261108.1, the offline regression checks cover L3-L5 offer selection and all five Moon Ore families.

EveJS 261108.1 support updates the login packet, session-scoped scan results and the per-system scheduler. Moon cooldowns continue to use native persisted deadlines. Offline checks cover depletion, cooldown boundaries and scanner isolation.

Moon adds its names to the existing login packet without detecting other mods. Temporary IDs are applied to outgoing scan results only for connections where the packet includes the name adapter.

Offline login composition checks passed. The maintainer also checked the updated build in-game on EveJS 261028.1.

Version 0.5.4 introduced full-depletion completion and Launcher Configure controls. The 261108.1 port checks immediate and timed respawn boundaries offline.

## Population and respawn controls

Launcher **Mods > MoonOreAnomalies > Configure** exposes the enable switch, verbose logging and:

| Setting | Public default | Meaning |
| --- | --- | --- |
| Moon spawn chance multiplier | 1 | Multiplies the spawn chance for unpinned sites. A value of 0 stops new unpinned sites, 0.5 halves the chance, and values above 1 increase it up to 100%. |
| Maximum Moon anomalies per system | 0 | A value of 0 leaves supply uncapped. A value from 1 to 5 caps new unpinned supply after reserving one seat for each pinned family. |
| Mined-out respawn delay, minutes | 0 | 0 uses the next native rotation after grid teardown. A positive value starts at detected full depletion; replacement also waits for the old grid to empty. |

These are per-installation settings in `settings.json`. The public ZIP contains disabled/quiet defaults and no personal preset. Nonempty process environment still wins over JSON, legacy `.env`, then defaults. `.env.example` lists the three new variables. Settings changes require the normal Game server restart.

Density decisions and the cap are deterministic for a system/family. Lowering them preserves existing active sites and their remaining rocks; an over-cap installation drains down as those sites complete. A completed site reserves its seat during cooldown, so another Moon family cannot bypass the delay. The cooldown deadline is stored on the native dungeon instance and survives server reload; changing the configured delay affects subsequent completions, not a deadline already recorded. The engine may retire a completed slot without replacement if lower population settings no longer allow it.

Fully depleted owned Moon sites now enter the native `completed/depleted` lifecycle. Partial, unrecorded and unknown rock states never count as exhausted. The mod reuses native rock descriptors, persistence checks, occupied-grid teardown and the durable scheduler. Persistent template and site identities are retained. An already-empty site is detected when its scene is next materialized/ticked.

Targeted offline checks: all five families at delays 0 and 15 minutes, reload preserving deadlines, partial/unknown rock states, foreign-site guards, occupied-grid hold, native durable rotation and stale jobs; 2000-system probability/cap checks plus 200 systems through the native planner; existing-site preservation; DCB/Solo naming/login composition; official Launcher 1.0.76 settings parser. No GUI or gameplay client was started for those checks.

Supports native EveJS `261126.2` and `261130.2`.

The maintainer confirmed the four updated mods work together in-game on EveJS 261108.1.

## Install and update

Open `EveJS-MoonOreAnomalies-0.6.1.zip` with Launcher **Mods > Add ZIP**, enable the mod and open **Configure**. The ZIP contains `loader.js.disabled` and starts disabled. Configuration changes require a Game server restart and transient client features require a fresh client connection.

The package contains no personal `settings.json`, `.env`, runtime database or client archive. Launcher carries forward package-local files declared by the settings schema. Back up personal configuration before updating or removing a mod. For legacy customized source installations, transfer settings to the documented JSON configuration before updating; source files are replaced by updates.

## Behavior and defaults

Adds five Moon Ore anomaly families (R4 through R64) to the native anomaly lifecycle. Creation is **disabled by default**; verbose logging is also **false**. Enable the loader and the Configure creation switch when desired.

Settings are stored in `mods/moonOreAnomalies/settings.json`. Precedence: nonempty process environment, JSON settings, legacy `.env`, disabled/quiet defaults. Examples contain defaults only. Family/ore/probability rules remain in `data/moonOreSiteRules.json`; back up deliberate customizations before update. The reviewed `evejs.ore-anomalies@1.1.0` identity/hash guard remains mandatory and is not a user setting. Unknown computed namespace syntax fails closed; the new Homefront namespaces are reviewed explicitly.

## Pinning Moon Ore families

On the first Game start with Moon spawning enabled, the mod creates an empty `config/moonOreAnomaliesPins.json` under the EveJS root. Edit that file and restart Game to apply pins. It stays outside the mod folder through Launcher updates.

Use one array per family, from `moon_r4` through `moon_r64`. A numeric solar system ID keeps the family's normal slot count. An object can set the count explicitly from 1 to 10. For example, this pins two R64 sites in T-RPFU.

```json
{
  "moon_r64": [{ "systemID": 30003715, "count": 2 }]
}
```

Each pinned family bypasses the regular spawn chance and cap and takes one cap seat in that system, regardless of its site count. Unpinned families can use the remaining seats. Active sites retain their ore, and replacements follow the configured respawn delay. The family's security bands still apply. Pochven and private void systems are excluded.

## Names in the anomaly list, Probe Scanner and space

| Family | Transient client label |
| --- | --- |
| R4 | Ubiquitous Moon Ore Deposit (R4) |
| R8 | Common Moon Ore Deposit (R8) |
| R16 | Uncommon Moon Ore Deposit (R16) |
| R32 | Rare Moon Ore Deposit (R32) |
| R64 | Exceptional Moon Ore Deposit (R64) |

These describe native ore rarity families, not current market ISK value. Persistent template names and instance identities are retained to avoid content revision/instance churn. `client/names.json` defines presentation labels.

Launcher runs a read-only preflight for Moon gameplay. The transient name payload validates the server's login builder and scanner hooks for client builds 3396210 and 3724492. It checks five native method fingerprints before installing the client wrappers. A connection receives private name IDs only after confirming the installation during login. The scanner retains the name ID when it reconstructs an anomaly without its dungeon ID.

Moon adds its payload at the EveJS login call site and can coexist with fitting simulation in either preload order. The hooks belong to the connection and retire on disconnect. Reconnect replaces the previous adapter. `MOON_NAMES:DELIVERED` records payload execution and `MOON_NAMES:READY:build=...` records the verified installation. The server logs `CLIENT_READY` after receiving that confirmation.

## Safe removal

Keep the loader enabled, turn **Enable Moon Ore anomalies** off in Configure and restart once to retire owned anomalies. Confirm retirement success before disabling/removing the loader. Back up settings and deliberate rule customizations. No client archive restoration is needed.

## Provenance

Port of Delta0070's Moon Ore anomaly design/reference patch; see [CREDITS.md](CREDITS.md). Delta0070 has not endorsed this package. No separate license is asserted for that upstream patch; EveJS itself declares AGPL-3.0-only. No vendor client code is included.
