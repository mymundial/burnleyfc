import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const competition = readFileSync(new URL("../src/components/competition/CompetitionUI.jsx", import.meta.url), "utf8");
const match = readFileSync(new URL("../src/components/match/FootballGame.jsx", import.meta.url), "utf8");

test("registration, homepage ticker and terms return text match the new email-only entry", () => {
  assert.match(competition, /BACK TO COMPETITION ENTRY<\/button>/);
  assert.match(match, /PLAY TO WIN A BURNLEY FC E-GIFT CARD!/);
  assert.match(competition, /aria-label="Email address"/);
  assert.doesNotMatch(competition, /username|USERNAME/);
});

test("personal ranking modal closes to home and retains replay and retry", () => {
  const leaderboard = competition.split("export function CompetitionLeaderboardModal")[1];
  assert.ok(leaderboard, "ranking component exists");
  assert.match(leaderboard, /<ModalHeader title="COMPETITION" onClose=\{onHome\}/);
  assert.match(leaderboard, /<button type="button" onClick=\{onReplay\} className=\{`\$\{BLUE_BUTTON\} mt-2`\}>REPLAY<\/button>/);
  assert.doesNotMatch(leaderboard, /onClick=\{onHome\}[^\n]*>HOME<\/button>/);
  assert.doesNotMatch(leaderboard, /TOP 5/);
  assert.match(leaderboard, /RETRY SUBMISSION/);
});
