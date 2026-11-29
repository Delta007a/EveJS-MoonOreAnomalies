"use strict";

// Run with the path to an existing EveJS 261126.2 server. Its files are read-only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadPins } = require("../config");
const { rules } = require("../lib/moonRules").load(path.resolve(__dirname, ".."));
const viability = require("../lib/viability");
const transforms = require("../lib/sourceTransforms");
const { API_SYMBOL, createRuntimeApi } = require("../lib/runtimeApi");
const templates = require("../data/moonOreTemplates.v1.json").templatesByFamily;

const root = path.resolve(process.argv[2]);
const rows = viability.readSolarSystemRows(root);
const system = rows.find(row => row.solarSystemName === "T-RPFU");
const systemID = system.solarSystemID;
const otherID = rows.find(row => row.solarSystemID !== systemID &&
  row.regionID !== 10000070 && row.solarSystemID < 31000000 &&
  viability.securityBandOf(row) === "nullsec").solarSystemID;
const templateIDs = Object.fromEntries(Object.entries(templates).map(([family, row]) => [family, row.templateID]));

const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "moon-pins-"));
const pinFile = path.join(fixture, "config", "moonOreAnomaliesPins.json");
let pins;
try {
  assert.deepEqual(loadPins(fixture, rules), {});
  assert(!fs.existsSync(pinFile), "read-only preflight must not create configuration");
  assert.deepEqual(loadPins(fixture, rules, { create: true }), {});
  assert.deepEqual(JSON.parse(fs.readFileSync(pinFile, "utf8")), {});
  const preferences = JSON.stringify({
    moon_r64: [{ systemID, count: 2 }],
    moon_r32: [systemID],
  }, null, 2) + "\n";
  fs.writeFileSync(pinFile, preferences);
  pins = loadPins(fixture, rules, { create: true });
  assert.deepEqual(pins.moon_r64, [{ systemID, count: 2 }]);
  assert.deepEqual(pins.moon_r32, [{ systemID, count: undefined }]);
  assert.equal(fs.readFileSync(pinFile, "utf8"), preferences, "startup must preserve the user's file");
  for (const [bad, expected] of [
    [[], /object keyed by Moon family/],
    [{ moon_r99: [systemID] }, /unknown Moon family/],
    [{ moon_r64: systemID }, /expected an array/],
    [{ moon_r64: [true] }, /integer solarSystemID/],
    [{ moon_r64: [String(systemID)] }, /integer solarSystemID/],
    [{ moon_r64: [systemID, { systemID, count: 2 }] }, /listed twice/],
    [{ moon_r64: [{ systemID, count: 11 }] }, /count must be an integer/],
    [{ moon_r64: [{ systemID, cnt: 2 }] }, /only systemID and count/],
  ]) {
    fs.writeFileSync(pinFile, JSON.stringify(bad));
    assert.throws(() => loadPins(fixture, rules), expected);
  }
} finally {
  if (fs.existsSync(pinFile)) fs.unlinkSync(pinFile);
  if (fs.existsSync(path.dirname(pinFile))) fs.rmdirSync(path.dirname(pinFile));
  fs.rmdirSync(fixture);
}
console.log("PASS empty file creation, byte-for-byte preservation and pin validation");

const viable = viability.run(root, { enabled: true, rules, pins });
assert.deepEqual(viable.siteIDReport.pinnedSystems, ["moon_r64@T-RPFU x2", "moon_r32@T-RPFU"]);
for (const [row, diagnostic] of [
  [rows.find(row => row.solarSystemName === "Jita"), /Jita.*highsec/],
  [rows.find(row => row.regionID === 10000070), /Pochven/],
  [rows.find(row => row.solarSystemID >= 34000000 && row.solarSystemID < 35000000), /private void space/],
  [{ solarSystemID: 99999999 }, /not in the solar-system catalogue/],
]) {
  assert.throws(() => viability.validatePinnedSystems(rules, {
    moon_r64: [{ systemID: row.solarSystemID }],
  }, rows), diagnostic);
}

// Compile the real planning function with stand-ins for unrelated providers.
const native = viable.targets.dungeonUniverseRuntime.source;
const transformed = transforms.transformUniverseRuntime(native, rules.siteIDBases);
new Function("require", "module", "exports", transformed);
const from = transformed.indexOf("function resolveSystemSitePlan(");
const to = transformed.indexOf("\n}", from) + 2;
const families = [...Object.keys(rules.families), "ore_anomaly"].map(family => ({
  family,
  count: family === "ore_anomaly" ? 3 : 1,
  bands: new Set(["nullsec"]),
  matchersByBand: new Map(),
  tuningByBand: new Map(),
}));
const authority = {};
let reads = 0;
const context = {
  globalThis: authority,
  toInt: Number,
  normalizeLowerText: value => String(value).trim().toLowerCase(),
  isVoidSystemID: () => false,
  getSecurityBand: () => "nullsec",
  require: name => {
    if (name === "../faction/fwOpenModel") return { SPAWN_FACTIONS: {} };
    assert.equal(name, "../faction/fwTerritoryCatalog");
    return { getNativeFactionID: () => null };
  },
  listCompiledSpawnFamilies: () => families,
  STRICT_SECURITY_ORE_SELECTION_AUTHORITY: Symbol(),
  systemHostsFamily: () => true,
  resolveFamilySiteCountForSystem: entry => entry.count,
  dungeonRuntime: { listInstancesBySystem: () => { reads++; return []; } },
};
const plan = new Function(...Object.keys(context),
  transformed.slice(from, to) + "\nreturn resolveSystemSitePlan;")(...Object.values(context));
const allChance = structuredClone(rules);
for (const family of Object.values(allChance.families)) family.density.nullsec.p = 1;
function run(id, settings, options) {
  reads = 0;
  authority[Symbol.for(API_SYMBOL)] = createRuntimeApi({
    enabled: true, rules: allChance, pins, version: "test", templateIDs, settings,
  });
  return Object.fromEntries(plan(id, options).map(entry => [entry.family, entry.count]));
}
const constrained = { spawnChanceMultiplier: 0, maxSitesPerSystem: 1 };
assert.deepEqual(run(systemID, constrained), { moon_r32: 1, moon_r64: 2, ore_anomaly: 3 });
assert.equal(reads, 1, "unmatched families share the original snapshot");
assert.deepEqual(run(systemID, constrained, { families: ["moon_r64", "moon_r32"] }), { moon_r32: 1, moon_r64: 2 });
assert.equal(reads, 0, "pins need no runtime snapshot");
const capped = run(systemID, { maxSitesPerSystem: 3 });
assert.equal(Object.keys(capped).filter(family => family.startsWith("moon_")).length, 3);
assert.equal(capped.moon_r64, 2);
assert.equal(capped.moon_r32, 1);
assert.equal(reads, 1);
assert.deepEqual(run(otherID, constrained), { ore_anomaly: 3 });
assert.equal(reads, 1);
console.log("PASS native 261126.2 planner: pin priority, one seat per family and one shared site snapshot");
