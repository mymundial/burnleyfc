import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/components/competition/CompetitionUI.jsx", import.meta.url), "utf8");
const modal = source.split("export function CompetitionLeaderboardModal")[1];

test("competition results use a large personal position and score rather than username rows", () => {
  assert.match(modal, /<ModalHeader title="MY RANKING"/);
  assert.match(modal, />YOUR POSITION</);
  assert.match(modal, /text-\[clamp\(48px,13vw,64px\)\]/);
  assert.match(modal, /text-\[clamp\(36px,10vw,48px\)\]/);
  assert.match(modal, />OUT OF 1,000 POINTS</);
  assert.doesNotMatch(modal, /TOP 5|LeaderboardRow|LeaderboardHeader|username|topRows/i);
  assert.match(modal, /REPLAY<\/button>/);
});

test("no public end-state leaderboard exposes competitors' names or scores", () => {
  const closed = source.split("export function CompetitionAvailabilityModal")[1].split("export function CompetitionLeaderboardModal")[0];
  assert.doesNotMatch(closed, /top5|USERNAME|FINAL LEADERBOARD|LeaderboardRow/i);
  assert.match(closed, /WINNERS WILL BE CONTACTED BY EMAIL/);
  assert.doesNotMatch(source, /USERNAME|username/);
});
