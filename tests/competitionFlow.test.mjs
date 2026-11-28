import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import handler, { buildLeaderboard } from "../api/competition.js";

const stores = Object.fromEntries([
  "burnleyMatchdayParticipants", "burnleyMatchdaySubmissions",
  "burnleyMatchdayStatistics", "burnleyMatchdayRequestLimits",
].map((collection) => [collection, new Map()]));
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
process.env.FIREBASE_PROJECT_ID = "test-matchday";
process.env.FIREBASE_CLIENT_EMAIL = "test@example.iam.gserviceaccount.com";
process.env.FIREBASE_PRIVATE_KEY = keys.privateKey.export({ type: "pkcs8", format: "pem" });
process.env.COMPETITION_TOKEN_SECRET = "this-is-a-test-secret-with-32-or-more-characters";
process.env.COMPETITION_FIXTURE_ID = "burnley-preston-matchday";
process.env.COMPETITION_START_AT = "2026-01-01T00:00:00Z";
process.env.COMPETITION_END_AT = "2032-01-01T00:00:00Z";
process.env.FIREBASE_WEB_API_KEY = "fake-test-web-api-key";
process.env.COMPETITION_PUBLIC_URL = "https://test-game.vercel.app";

let version = 0;
let emailSends = 0;
const nextUpdateTime = () => new Date(Date.UTC(2026, 10, 20, 12) + ++version * 1000).toISOString();
const fire = async (url, request = {}) => {
  const parsed = new URL(String(url));
  const method = request.method || "GET";
  if (parsed.hostname === "oauth2.googleapis.com") return { ok: true, status: 200, json: async () => ({ access_token: "test-oauth", expires_in: 3500 }) };
  const body = request.body ? JSON.parse(request.body) : {};
  if (parsed.hostname === "identitytoolkit.googleapis.com") {
    let result;
    if (parsed.pathname.endsWith("sendOobCode")) { emailSends++; result = { email: body.email }; }
    else if (parsed.pathname.endsWith("signInWithEmailLink") && body.oobCode === "valid-code") result = { email: body.email, idToken: "verified-id-token", localId: "verified-account" };
    else if (parsed.pathname.endsWith("signInWithEmailLink") && body.oobCode === "expired-code") return { ok: false, status: 400, json: async () => ({ error: { message: "EXPIRED_OOB_CODE" } }) };
    else if (parsed.pathname.endsWith("signInWithEmailLink") && body.oobCode === "mismatch-code") return { ok: false, status: 400, json: async () => ({ error: { message: "EMAIL_MISMATCH" } }) };
    else return { ok: false, status: 400, json: async () => ({ error: { message: "INVALID_OOB_CODE" } }) };
    return { ok: true, status: 200, json: async () => result };
  }
  const after = parsed.pathname.split("/documents")[1] || "";
  if (method === "POST" && after === ":commit") {
    const writes = body.writes || [];
    const resolve = (name) => {
      const segments = name.split("/documents/")[1].split("/");
      return { map: stores[segments[0]], id: segments[1] };
    };
    const conflict = writes.some((write) => {
      const { map, id } = resolve(write.delete || write.update.name);
      if (!map) return true;
      const old = map.get(id);
      return (write.currentDocument?.exists === false && Boolean(old)) ||
        (write.currentDocument?.exists === true && !old) ||
        (write.currentDocument?.updateTime && old?.updateTime !== write.currentDocument.updateTime);
    });
    if (conflict) return { ok: false, status: 412, json: async () => ({ error: { status: "FAILED_PRECONDITION", message: "conflict" } }) };
    for (const write of writes) {
      const { map, id } = resolve(write.delete || write.update.name);
      if (write.delete) { map.delete(id); continue; }
      const old = map.get(id);
      const chosen = write.updateMask?.fieldPaths;
      const newFields = chosen ? { ...old?.fields, ...Object.fromEntries(chosen.map((key) => [key, write.update.fields[key]])) } : { ...write.update.fields };
      for (const transform of write.updateTransforms || []) {
        const before = Number(newFields[transform.fieldPath]?.integerValue || 0);
        const added = Number(transform.increment?.integerValue || 0);
        newFields[transform.fieldPath] = { integerValue: String(before + added) };
      }
      map.set(id, { name: write.update.name, fields: newFields, updateTime: nextUpdateTime() });
    }
    return { ok: true, status: 200, json: async () => ({}) };
  }
  const segments = after.replace(/^\//, "").split("/");
  const map = stores[segments[0]];
  const document = map?.get(segments[1]);
  if (method === "GET" && segments.length > 1 && segments[1]) {
    return document ? { ok: true, status: 200, json: async () => document }
      : { ok: false, status: 404, json: async () => ({ error: { message: "not found" } }) };
  }
  if (method === "GET" && map) return { ok: true, status: 200, json: async () => ({ documents: [...map.values()] }) };
  return { ok: false, status: 404, json: async () => ({ error: { message: "not found" } }) };
};
globalThis.fetch = fire;
const invoke = async (method, body, token = null, query = null) => {
  const res = { code: 200, data: null, setHeader() { return this; }, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  await handler({ method, body, query: query || {}, headers: token ? { authorization: `Bearer ${token}` } : {} }, res);
  return res;
};
const register = (email) => invoke("POST", { action: "register", email, termsAccepted: true });
const shots = (n, goal = false) => Array.from({ length: 5 }, () => ({ power: n, accuracy: n, goal }));
const submit = (token, n, matchId = randomUUID()) => invoke("POST", { action: "submit", matchId, shots: shots(n) }, token);
const player = (email) => [...stores.burnleyMatchdayParticipants.values()].find((doc) => doc.fields.email.stringValue === email)?.fields;
const stats = () => [...stores.burnleyMatchdayStatistics.values()][0]?.fields;

test("email-only registration, consent, private identifiers and existing email uniqueness", async () => {
  const rejected = await invoke("POST", { action: "register", email: "jerry@example.com", termsAccepted: false });
  assert.equal(rejected.code, 400);
  const jerry = await register("jerry@example.com");
  assert.equal(jerry.code, 200);
  assert.ok(jerry.data.token);
  assert.ok(!("username" in jerry.data));
  assert.ok(!("username" in player("jerry@example.com")));
  const duplicate = await register("JERRY@EXAMPLE.COM");
  assert.equal(duplicate.data.error, "EMAIL ADDRESS ALREADY REGISTERED");
  const different = await invoke("POST", { action: "register", username: "INAPPROPRIATE", email: "new@example.com", termsAccepted: true });
  assert.equal(different.code, 200); // Legacy clients cannot save an unwanted display name.
  assert.ok(!("username" in player("new@example.com")));
  const top = await invoke("GET");
  assert.equal(top.data.totalPlayers, 0);
  assert.equal(top.data.statistics.totalMatchesCompleted, 0);
  assert.equal(top.data.statistics.totalUniquePlayers, 0);
  assert.ok(!JSON.stringify(top.data).includes("jerry@example.com"));
  assert.ok(!("top5" in top.data));
  assert.deepEqual((await invoke("GET", null, jerry.data.token, { action: "session" })).data, { fixtureId: process.env.COMPETITION_FIXTURE_ID, email: "jerry@example.com" });
  assert.ok(!JSON.stringify((await invoke("GET")).data).includes("jerry@example.com"));
  assert.equal((await invoke("GET", null, "tampered", { action: "session" })).code, 401);
});

test("every game counts exactly once and best scores update only upward", async () => {
  const token = (await register("clarets@example.com")).data.token;
  const attemptId = randomUUID();
  const [first, retried] = await Promise.all([submit(token, 40, attemptId), submit(token, 40, attemptId)]);
  assert.equal(first.data.myRanking.score, 800);
  assert.equal(retried.data.myRanking.score, 800);
  assert.equal(player("clarets@example.com").matchesCompleted.integerValue, "1");
  assert.equal(stats().totalMatchesCompleted.integerValue, "1");
  assert.equal(stats().totalUniquePlayers.integerValue, "1");
  const firstBestTime = player("clarets@example.com").bestScoreRecordedAt.stringValue;
  await submit(token, 30);
  assert.equal(player("clarets@example.com").bestScore.integerValue, "800");
  assert.equal(player("clarets@example.com").bestScoreRecordedAt.stringValue, firstBestTime);
  assert.equal(player("clarets@example.com").matchesCompleted.integerValue, "2");
  await submit(token, 50);
  assert.equal(player("clarets@example.com").bestScore.integerValue, "1000");
  assert.equal(stats().totalMatchesCompleted.integerValue, "3");
  assert.equal(stats().totalUniquePlayers.integerValue, "1");
  const next = await register("two@example.com");
  await submit(next.data.token, 48);
  assert.equal(stats().totalUniquePlayers.integerValue, "2");
  assert.equal(stats().totalMatchesCompleted.integerValue, "4");
  const board = await invoke("GET");
  assert.equal(board.data.totalPlayers, 2);
  assert.ok(!("top5" in board.data));
  assert.ok(!("myRanking" in board.data) || board.data.myRanking === null);
  assert.ok(!JSON.stringify(board.data).includes("@"));
  assert.ok(!JSON.stringify(board.data).includes("1000"));
  const mine = await invoke("GET", null, next.data.token);
  assert.deepEqual(mine.data.myRanking, { rank: 2, score: 960 });
  assert.ok(!JSON.stringify(mine.data).includes("clarets@example.com"));
  assert.equal((await invoke("POST", { action: "submit", matchId: randomUUID(), shots: shots(150) }, token)).code, 400);
});

test("simultaneous submissions preserve the higher score and count both unique matches", async () => {
  const token = (await register("race@example.com")).data.token;
  const [lower, higher] = await Promise.all([submit(token, 35), submit(token, 50)]);
  assert.equal(lower.code, 200);
  assert.equal(higher.code, 200);
  assert.equal(player("race@example.com").bestScore.integerValue, "1000");
  assert.equal(player("race@example.com").matchesCompleted.integerValue, "2");
  assert.equal((await invoke("GET")).data.statistics.totalMatchesCompleted, 6);
});

test("email verification recovers original account without a username and preserves results", async () => {
  const before = player("jerry@example.com");
  const start = await invoke("POST", { action: "recoveryStart", email: "jerry@example.com" });
  assert.equal(start.code, 200);
  assert.equal(emailSends, 1);
  assert.ok(!JSON.stringify(start.data).includes("jerry@example.com"));
  const resent = await invoke("POST", { action: "recoveryStart", email: "jerry@example.com" });
  assert.equal(resent.code, 200);
  assert.equal(emailSends, 2);
  const unknown = await invoke("POST", { action: "recoveryStart", email: "unknown@example.com" });
  assert.equal(unknown.code, 200);
  assert.equal(emailSends, 2);
  const expiredCode = await invoke("POST", { action: "recoveryFinish", email: "jerry@example.com", oobCode: "expired-code" });
  assert.equal(expiredCode.code, 401);
  assert.equal(expiredCode.data.error, "EMAIL LINK EXPIRED");
  const mismatch = await invoke("POST", { action: "recoveryFinish", email: "jerry@example.com", oobCode: "mismatch-code" });
  assert.equal(mismatch.code, 401);
  assert.equal(mismatch.data.error, "EMAIL DOES NOT MATCH LINK");
  const wrongCode = await invoke("POST", { action: "recoveryFinish", email: "jerry@example.com", oobCode: "bad-code" });
  assert.equal(wrongCode.data.error, "INVALID EMAIL LINK");
  assert.notEqual(wrongCode.code, 200);
  const recovery = await invoke("POST", { action: "recoveryFinish", email: "jerry@example.com", oobCode: "valid-code" });
  assert.equal(recovery.code, 200);
  assert.ok(!("username" in recovery.data));
  assert.equal(stores.burnleyMatchdayParticipants.size, 5);
  assert.equal(player("jerry@example.com").matchesCompleted.integerValue, before.matchesCompleted.integerValue);
  assert.deepEqual((await invoke("GET", null, recovery.data.token, { action: "session" })).data, { fixtureId: process.env.COMPETITION_FIXTURE_ID, email: "jerry@example.com" });
});

test("historical usernames stay private even if already present in Firestore", async () => {
  const doc = [...stores.burnleyMatchdayParticipants.values()].find((row) => row.fields.email.stringValue === "jerry@example.com");
  doc.fields.username = { stringValue: "OLDUSERNAME" }; // Simulate an existing deployment.
  const publicInfo = await invoke("GET");
  assert.ok(!JSON.stringify(publicInfo.data).includes("OLDUSERNAME"));
  const recovery = await invoke("POST", { action: "recoveryFinish", email: "jerry@example.com", oobCode: "valid-code" });
  assert.equal(recovery.code, 200);
  assert.ok(!JSON.stringify(recovery.data).includes("OLDUSERNAME"));
  assert.ok(!JSON.stringify((await invoke("GET", null, recovery.data.token)).data).includes("OLDUSERNAME"));
});

test("closed and upcoming schedule reject registration and score submissions", async () => {
  const token = (await register("timed@example.com")).data.token;
  const end = process.env.COMPETITION_END_AT;
  process.env.COMPETITION_END_AT = "2026-01-02T00:00:00Z";
  assert.equal((await register("late@example.com")).data.error, "COMPETITION CLOSED");
  assert.equal((await submit(token, 50)).data.error, "COMPETITION CLOSED");
  assert.equal((await invoke("GET")).data.competition.status, "closed");
  process.env.COMPETITION_END_AT = end;
  const start = process.env.COMPETITION_START_AT;
  process.env.COMPETITION_START_AT = "2030-12-31T00:00:00Z";
  assert.equal((await register("early@example.com")).data.error, "COMPETITION NOT OPEN");
  process.env.COMPETITION_START_AT = start;
});

test("rank tie-breaks follow goals then accuracy", () => {
  const rank = buildLeaderboard([
    { id: "alice", username: "ALICE", points: 420, goalsScored: 2, accuracyTotal: 210, perfectHits: 4, createdAt: "2026-11-18T10:00:00Z" },
    { id: "bob", username: "BOB", points: 420, goalsScored: 3, accuracyTotal: 200, perfectHits: 1, createdAt: "2026-11-18T10:00:00Z" },
  ], "alice");
  assert.equal(rank.myRanking.rank, 2);
  assert.deepEqual(rank.myRanking, { rank: 2, score: 420 });
  assert.ok(!("top5" in rank));
});

test("half-step meter positions submit odd totals and reject unsupported precision", async () => {
  const token = (await register("odd@example.com")).data.token;
  const oddShots = Array.from({ length: 5 }, () => ({ power: 50, accuracy: 50, goal: true }));
  oddShots[0].power = 49.5;
  const odd = await invoke("POST", { action: "submit", matchId: randomUUID(), shots: oddShots }, token);
  assert.equal(odd.code, 200);
  assert.equal(odd.data.myRanking.score, 999);
  assert.equal(player("odd@example.com").bestScore.integerValue, "999");
  const invalidShots = oddShots.map((shot) => ({ ...shot }));
  invalidShots[0].power = 49.3;
  const invalid = await invoke("POST", { action: "submit", matchId: randomUUID(), shots: invalidShots }, token);
  assert.equal(invalid.code, 400);
  invalidShots[0].power = "49.5";
  const wrongType = await invoke("POST", { action: "submit", matchId: randomUUID(), shots: invalidShots }, token);
  assert.equal(wrongType.code, 400);
  assert.equal(player("odd@example.com").matchesCompleted.integerValue, "1");
  const perfect = await submit(token, 50);
  assert.equal(perfect.code, 200);
  assert.equal(player("odd@example.com").bestScore.integerValue, "1000");
  assert.equal(player("odd@example.com").matchesCompleted.integerValue, "2");
});

