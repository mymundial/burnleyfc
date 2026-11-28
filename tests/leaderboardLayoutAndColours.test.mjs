import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/components/competition/CompetitionUI.jsx", import.meta.url), "utf8");
const modal = source.split("export function CompetitionLeaderboardModal")[1];

test("competition results use a large personal position and score rather than username rows", () => {
  assert.match(modal, /<ModalHeader title="COMPETITION"/);
  assert.match(modal, />CURRENT RANKING<\/p>/);
  assert.doesNotMatch(modal, />YOUR POSITION|OUT OF 1,000 POINTS/);
  assert.equal((modal.match(/text-\[clamp\(48px,13vw,64px\)\]/g) || []).length, 2, "rank and score should use the same font size");
  assert.match(modal, /const position = hasSavedRanking \? String\(ownRanking\.rank\) : "—"/);
  assert.doesNotMatch(modal, /`#\$\{ownRanking\.rank\}`/);
  assert.equal((modal.match(/text-\[clamp\(48px,13vw,64px\)\] uppercase leading-none tabular-nums text-\[#F5F1E8\]/g) || []).length, 2, "ranking and best score both use white");
  assert.doesNotMatch(modal, /positionColour|D4AF37|C0C0C0|CD7F32/);
  assert.doesNotMatch(modal, /TOP 5|LeaderboardRow|LeaderboardHeader|username|topRows/i);
  assert.match(modal, /REPLAY<\/button>/);
});

test("no public end-state leaderboard exposes competitors' names or scores", () => {
  const closed = source.split("export function CompetitionAvailabilityModal")[1].split("export function CompetitionLeaderboardModal")[0];
  assert.doesNotMatch(closed, /top5|USERNAME|FINAL LEADERBOARD|LeaderboardRow/i);
  assert.match(closed, /WINNERS WILL BE CONTACTED BY EMAIL/);
  assert.doesNotMatch(source, /USERNAME|username/);
});
