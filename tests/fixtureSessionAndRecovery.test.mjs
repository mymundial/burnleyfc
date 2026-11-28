import test from "node:test";
import assert from "node:assert/strict";
import { rememberEntrant, loadRememberedEntrant, forgetRememberedEntrant } from "../src/logic/competitionSession.js";
import { readRecoveryLink } from "../src/logic/recoveryLink.js";

const sampleToken = `${Buffer.from(JSON.stringify({ id: "a".repeat(64), fixture: "burnley-preston-matchday" })).toString("base64url")}.${"b".repeat(64)}`;
function fakeStorage() {
  const entries = new Map();
  return { entries, getItem: (name) => entries.get(name) || null, setItem: (name, value) => entries.set(name, value), removeItem: (name) => entries.delete(name) };
}
test("email-only sessions are isolated by fixture and never store names or email", () => {
  const storage = fakeStorage();
  const one = { email: "jerry@example.com", token: sampleToken, fixtureId: "burnley-preston-matchday" };
  rememberEntrant(one, storage);
  assert.deepEqual(loadRememberedEntrant(storage, one.fixtureId), { token: sampleToken, fixtureId: one.fixtureId, preview: false });
  assert.equal(loadRememberedEntrant(storage, "burnley-leeds-matchday"), null);
  assert.ok(!JSON.stringify([...storage.entries]).includes("jerry@example.com"));
  assert.ok(!JSON.stringify([...storage.entries]).includes("username"));
  rememberEntrant({ ...one, fixtureId: "burnley-leeds-matchday" }, storage);
  forgetRememberedEntrant(storage, "burnley-preston-matchday");
  assert.equal(loadRememberedEntrant(storage, "burnley-preston-matchday"), null);
  assert.equal(loadRememberedEntrant(storage, "burnley-leeds-matchday").token, sampleToken);
});
test("existing version-two sessions migrate in place and lose the stored username", () => {
  const storage = fakeStorage();
  storage.setItem("burnley-matchday-entry-v2:burnley-preston-matchday", JSON.stringify({
    version: 2, fixtureId: "burnley-preston-matchday", token: sampleToken, username: "OLDNAME",
  }));
  const restored = loadRememberedEntrant(storage, "burnley-preston-matchday");
  assert.equal(restored.token, sampleToken);
  assert.ok(!JSON.stringify([...storage.entries]).includes("OLDNAME"));
  assert.equal(JSON.parse(storage.getItem("burnley-matchday-entry-v2:burnley-preston-matchday")).version, 3);
});
test("email action codes are extracted without reading or carrying username metadata", () => {
  const simple = readRecoveryLink("https://game.example/?mode=signIn&oobCode=abc_123&recoveryUsername=OLDNAME");
  assert.deepEqual(simple, { oobCode: "abc_123" });
  const nested = readRecoveryLink(`https://game.example/?link=${encodeURIComponent("https://game.example/?mode=signIn&oobCode=xyz_987")}`);
  assert.deepEqual(nested, { oobCode: "xyz_987" });
  assert.equal(readRecoveryLink("https://game.example/?recoveryUsername=OLDNAME"), null);
});
