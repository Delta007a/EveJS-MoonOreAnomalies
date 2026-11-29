"use strict";
// Offline checks for the Moon pinning patch (0.5.13).
// argv: <EveJS root> <dir holding an unpatched lib/runtimeApi.js>
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(process.argv[2]);
const modDir = path.join(root, "mods", "moonOreAnomalies");
const origDir = path.resolve(process.argv[3]);
const rulesMod = require(path.join(modDir, "lib", "moonRules.js"));
const viability = require(path.join(modDir, "lib", "viability.js"));
const transforms = require(path.join(modDir, "lib", "sourceTransforms.js"));
const {createRuntimeApi} = require(path.join(modDir, "lib", "runtimeApi.js"));
const origApi = require(path.join(origDir, "lib", "runtimeApi.js")).createRuntimeApi;
const FQ = 30004058;
let checks = 0;
const ok = (label) => { checks += 1; console.log("ok  " + label); };

// 1. Rules file loads and validates.
const loaded = rulesMod.load(modDir);
assert.equal(loaded.ok, true, loaded.problems && loaded.problems.join("; "));
assert.deepEqual(loaded.rules.families.moon_r64.pinnedSystemIDs, [{systemID: FQ, count: 2}]);
ok("rules file validates; moon_r64.pinnedSystemIDs = [{systemID: 30004058, count: 2}]");
const rules = loaded.rules;

// 2. Full viability pass (same call the loader makes at server start). This
//    also runs the source transform, including the new count seam, against
//    the installed dungeonUniverseRuntime.js and parses the result.
const viable = viability.run(root, {enabled: true, rules});
assert.deepEqual([...viable.siteIDReport.pinnedSystems], ["moon_r64@FQ9W-C x2"]);
ok(`viability.run passes; pinned = ${viable.siteIDReport.pinnedSystems.join(",")}; ${viable.siteIDReport.solarSystemCount} systems`);

// 3. The count seam lands inside resolveSystemSitePlan, after the probability
//    adapter declares moonOrePlanApi in the same loop body.
const nativeFile = path.join(root, transforms.TARGET);
const transformed = transforms.transformUniverseRuntime(fs.readFileSync(nativeFile, "utf8"), rules.siteIDBases);
const planStart = transformed.indexOf("function resolveSystemSitePlan(");
const planEnd = transformed.indexOf("\nfunction ", planStart + 1);
const plan = transformed.slice(planStart, planEnd);
const declIndex = plan.indexOf("const moonOrePlanApi = ");
const countIndex = plan.indexOf("moonOrePlanApi.getSiteCountForSystem(numericSystemID, entry.family, moonOreNativeCount)");
assert.ok(declIndex > 0 && countIndex > declIndex, "count seam must follow the moonOrePlanApi declaration");
assert.equal(plan.split("const configuredCount =").length - 1, 1);
assert.match(plan, /const count = placement\?\.slotID \? Math\.min\(1, configuredCount\) : configuredCount;/);
ok("count seam is inside resolveSystemSitePlan, after moonOrePlanApi, feeding the native slot loop");

// 4. Pinned system always spawns R64, regardless of multiplier or cap, with 2 sites.
const rows = viability.readSolarSystemRows(root);
for (const settings of [{}, {spawnChanceMultiplier: 0}, {maxSitesPerSystem: 1}, {spawnChanceMultiplier: 0, maxSitesPerSystem: 1}]) {
  const api = createRuntimeApi({enabled: true, rules, version: "t", settings});
  assert.equal(api.slotSpawnsInSystem(FQ, "moon_r64", "nullsec", 0, () => []), true);
  assert.equal(api.getSiteCountForSystem(FQ, "moon_r64", 1), 2);
}
ok("FQ9W-C spawns moon_r64 (2 sites) with default, multiplier 0, cap 1, and both");
const before = origApi({enabled: true, rules, version: "t", settings: {}}).slotSpawnsInSystem(FQ, "moon_r64", "nullsec", 0, () => []);
console.log(`    (without the patch, FQ9W-C's own roll for R64 is: ${before ? "spawn" : "no spawn"})`);

// 5. With cap 1 the pin takes the seat: no other family is added in FQ9W-C.
const capped = createRuntimeApi({enabled: true, rules, version: "t", settings: {maxSitesPerSystem: 1}});
for (const family of ["moon_r4", "moon_r8", "moon_r16", "moon_r32"]) {
  assert.equal(capped.slotSpawnsInSystem(FQ, family, "nullsec", 0, () => []), false, family);
}
ok("cap 1: pinned R64 occupies FQ9W-C's only seat");

// 6. Every other decision and count is identical to the unpatched code.
let compared = 0;
for (const settings of [{}, {maxSitesPerSystem: 2}, {spawnChanceMultiplier: 2.5}]) {
  const patched = createRuntimeApi({enabled: true, rules, version: "t", settings});
  const original = origApi({enabled: true, rules, version: "t", settings});
  for (const row of rows) {
    const id = Number(row.solarSystemID);
    const band = viability.securityBandOf(row);
    for (const family of patched.listFamilies()) {
      if (id !== FQ) {
        assert.equal(patched.slotSpawnsInSystem(id, family, band, 0, () => []),
          original.slotSpawnsInSystem(id, family, band, 0, () => []), `${family}@${id}`);
        assert.equal(patched.getSiteCountForSystem(id, family, 1), 1, `count ${family}@${id}`);
        compared += 1;
      } else if (family !== "moon_r64") {
        assert.equal(patched.getSiteCountForSystem(id, family, 1), 1, `count ${family}@FQ`);
      }
    }
  }
}
ok(`${compared} non-pinned system/family decisions and counts match the original code`);

// 7. A bare-ID pin keeps the native count.
const bare = JSON.parse(JSON.stringify(rules));
bare.families.moon_r64.pinnedSystemIDs = [FQ];
assert.deepEqual(rulesMod.validate(bare), []);
assert.equal(createRuntimeApi({enabled: true, rules: bare, version: "t"}).getSiteCountForSystem(FQ, "moon_r64", 1), 1);
assert.deepEqual(viability.validatePinnedSystems(bare, rows), ["moon_r64@FQ9W-C"]);
ok("bare-ID pin form still works and keeps the native count of 1");

// 8. Bad pins fail the load by name.
const clone = JSON.parse(JSON.stringify(rules));
const jita = rows.find(r => r.solarSystemName === "Jita");
const pochven = rows.find(r => Number(r.regionID) === 10000070);
clone.families.moon_r64.pinnedSystemIDs = [Number(jita.solarSystemID)];
assert.throws(() => viability.validatePinnedSystems(clone, rows), /Jita.*highsec/);
clone.families.moon_r64.pinnedSystemIDs = [{systemID: Number(pochven.solarSystemID), count: 2}];
assert.throws(() => viability.validatePinnedSystems(clone, rows), /Pochven/);
clone.families.moon_r64.pinnedSystemIDs = [99999999];
assert.throws(() => viability.validatePinnedSystems(clone, rows), /not in the solar-system catalogue/);
const withPins = (pins) => rulesMod.validate({...clone, families: {...clone.families, moon_r64: {...clone.families.moon_r64, pinnedSystemIDs: pins}}});
assert.ok(withPins([FQ, {systemID: FQ, count: 2}]).some(p => /listed twice/.test(p)));
assert.ok(withPins("FQ9W-C").some(p => /must be an array/.test(p)));
assert.ok(withPins([{systemID: FQ, count: 0}]).some(p => /count: must be an integer from 1 to 10/.test(p)));
assert.ok(withPins([{systemID: FQ, count: 11}]).some(p => /count: must be an integer from 1 to 10/.test(p)));
assert.ok(withPins([{systemID: FQ, count: 1.5}]).some(p => /count: must be an integer/.test(p)));
assert.ok(withPins([{systemID: FQ, cnt: 2}]).some(p => /unknown field\(s\) cnt/.test(p)));
assert.ok(withPins([{count: 2}]).some(p => /positive integer solarSystemID/.test(p)));
ok("highsec, Pochven, unknown, duplicate, non-array, bad-count and misspelt pins are rejected");

console.log(`\n${checks} checks passed`);
