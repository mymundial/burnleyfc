import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const ui = source("../src/components/competition/CompetitionUI.jsx");
const app = source("../src/App.jsx");
const match = source("../src/components/match/MatchScreen.jsx");
const game = source("../src/components/match/FootballGame.jsx");
const welcome = ui.split("export function CompetitionWelcomeBackModal")[1].split("export function CompetitionRegistrationModal")[0];
const registration = ui.split('  return <ModalFrame label="Competition registration"')[1].split("export function CompetitionRecoveryLinkModal")[0];
const home = ui.split("export function CompetitionHomeOverlay")[1].split("function FormInput")[0];

test("welcome-back and email-only registration panels fit their content", () => {
  assert.match(ui, /function ModalFrame\(\{ children, label, expanded = false, entrySized = false \}\)/);
  assert.match(ui, /max-w-\[408px\]/);
  assert.match(welcome, /<ModalFrame label="Welcome back to the competition">/);
  assert.doesNotMatch(welcome, /entrySized|flex-1|min-h-0/);
  assert.match(welcome, /<div className="flex flex-col gap-2">/);
  assert.doesNotMatch(registration, /entrySized/);
});

test("welcome panel is username-free, and NOT YOU appears below CONTINUE", () => {
  const panelStart = welcome.indexOf("${INNER}");
  const panelEnd = welcome.indexOf("</div>", panelStart);
  const greeting = welcome.indexOf("READY FOR ANOTHER GO?");
  const continueButton = welcome.indexOf("onClick={onContinue}");
  const switchButton = welcome.indexOf(">NOT YOU?</button>");
  assert.ok(panelStart !== -1 && panelEnd !== -1);
  assert.ok(panelStart < greeting && greeting < panelEnd);
  assert.ok(panelEnd < continueButton && continueButton < switchButton);
  assert.match(welcome, /home-copy-bold text-center text-\[clamp\(21px,6vw,28px\)\] uppercase leading-tight text-\[#F5F1E8\]">READY FOR ANOTHER GO\?/);
  assert.doesNotMatch(welcome, /username/i);
  assert.match(welcome, /onClick=\{onContinue\}/);
  assert.match(welcome, /onClick=\{onSwitchPlayer\}/);
});

test("home panel buttons hide during entry modals while badge stays visible", () => {
  assert.match(app, /homeMenuVisible=\{!registrationOpen && !welcomeOpen && !recoveryLink && !availability\}/);
  assert.match(match, /homeMenuVisible=\{homeMenuVisible\}/);
  assert.match(game, /showButtons=\{homeMenuVisible\}/);
  assert.match(home, /showButtons = true/);
  const logoIndex = home.indexOf("<img src={BURNLEY_CREST}");
  const menuIndex = home.indexOf("{showButtons && <div");
  assert.ok(logoIndex >= 0 && menuIndex > logoIndex);
  assert.match(app, /onClose=\{\(\) => setRegistrationOpen\(false\)\}/);
  assert.match(app, /onClose=\{\(\) => setWelcomeOpen\(false\)\}/);
  assert.match(app, /const goHome = \(\) => resetMatch\("home"\)/);
});
