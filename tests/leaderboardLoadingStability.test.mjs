import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/components/competition/CompetitionUI.jsx", import.meta.url), "utf8");
const modal = source.split("export function CompetitionLeaderboardModal")[1];

test("ranking and score panel remains mounted while a result arrives", () => {
  assert.match(modal, /const ownRanking = leaderboard\?\.myRanking/);
  assert.match(modal, /const position = hasSavedRanking \? String\(ownRanking.rank\) : "—"/);
  assert.match(modal, /const bestScore = hasSavedRanking \? ownRanking.score : currentScore\?\.points \?\? "—"/);
  assert.match(modal, /\{position\}/);
  assert.match(modal, /\{bestScore\}/);
  assert.doesNotMatch(modal, /TOP 5|topRows\.map/);
});

test("submission state is clear without changing the modal height unnecessarily", () => {
  assert.doesNotMatch(modal, /SAVING RESULT/);
  assert.doesNotMatch(modal, /min-h-\[13px\]|statusMessage \|\|/);
  assert.match(modal, /flex flex-col items-center justify-center gap-1 px-4 py-3/);
  assert.match(modal, /SCORE NOT SUBMITTED/);
  assert.match(modal, /RETRY SUBMISSION/);
  assert.match(modal, /PREVIEW ONLY/);
  assert.match(modal, />REPLAY<\/button>/);
  assert.doesNotMatch(modal, /submitting \? "invisible"|aria-hidden=\{submitting\}/);
});
