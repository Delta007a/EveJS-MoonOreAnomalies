"use strict";
// Offline check for the transientNames confirm() fix. argv: <EveJS-Server root>
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(process.argv[2]);
const modDir = path.resolve(__dirname, "..");
const names = require("../lib/transientNames");
const build = names.getClientBuild(root);
assert.ok(build, "client build must be supported");
const state = names.install(root, modDir);
assert.equal(state.active, true, state.reason);
const receipt = `TIDI_HANDLER:OK\nMOON_NAMES:DELIVERED:build=${build}\nMOON_NAMES:READY:build=${build}\n`;
const packet = () => { const d = Buffer.from("0", "ascii"); const h = Buffer.alloc(5); h[0] = 0x74; h.writeUInt32LE(d.length, 1); return Buffer.concat([h, d]); };
// fullState only projects for ready sockets; detect via a projection of an empty dict.
function probe(socket) { const fs = [{ entries: [] }]; return state.fullState({ socket }, fs) !== fs; }
const cases = [
  ["wstring object", { type: "wstring", value: receipt }, true],
  ["Buffer", Buffer.from(receipt, "utf8"), true],
  ["plain string", receipt, true],
  ["wstring without READY", { type: "wstring", value: "MOON_NAMES:UNSUPPORTED_BUILD\n" }, false],
  ["wstring with a malformed value", { type: "wstring", value: [receipt] }, false],
  ["other object type", { type: "token", value: receipt }, false],
  ["null", null, false],
];
for (const [label, output, expected] of cases) {
  const socket = {};
  state.compose(socket, packet());
  state.confirm(socket, [Buffer.alloc(5), output, null]);
  assert.equal(probe(socket), expected, label);
  console.log(`ok  ${label}: ${expected ? "names enabled" : "names stay off"}`);
}
const unoffered = {};
state.confirm(unoffered, [Buffer.alloc(5), { type: "wstring", value: receipt }, null]);
assert.equal(probe(unoffered), false);
console.log("ok  a socket that was never offered the payload stays off");
state.restore();
console.log("\nall checks passed");
