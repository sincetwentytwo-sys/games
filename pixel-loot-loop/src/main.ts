import Phaser from "phaser";
import "./style.css";
import { GameScene, type HudRefs } from "./game/GameScene";
import { GAME_HEIGHT, GAME_WIDTH, type UpgradeId } from "./game/constants";

function getElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);

  if (!element) {
    throw new Error(`Missing element: ${selector}`);
  }

  return element;
}

function getHudRefs(): HudRefs {
  const shopButtons = {
    boots: getElement<HTMLButtonElement>('[data-upgrade="boots"]'),
    bag: getElement<HTMLButtonElement>('[data-upgrade="bag"]'),
    magnet: getElement<HTMLButtonElement>('[data-upgrade="magnet"]'),
    heart: getElement<HTMLButtonElement>('[data-upgrade="heart"]')
  } satisfies Record<UpgradeId, HTMLButtonElement>;

  const shopMeta = {
    boots: getElement<HTMLElement>("#meta-boots"),
    bag: getElement<HTMLElement>("#meta-bag"),
    magnet: getElement<HTMLElement>("#meta-magnet"),
    heart: getElement<HTMLElement>("#meta-heart")
  } satisfies Record<UpgradeId, HTMLElement>;

  return {
    statusPanel: getElement("#status-panel"),
    hudToggleButton: getElement<HTMLButtonElement>("#hud-toggle-button"),
    savedValue: getElement("#saved-value"),
    bankValue: getElement("#bank-value"),
    carryValue: getElement("#carry-value"),
    bonusValue: getElement("#bonus-value"),
    nightValue: getElement("#night-value"),
    stageNightValue: getElement("#stage-night-value"),
    stageTimerValue: getElement("#stage-timer-value"),
    bestValue: getElement("#best-value"),
    hpValue: getElement("#hp-value"),
    quickSaved: getElement("#quick-saved"),
    quickCarry: getElement("#quick-carry"),
    quickBest: getElement("#quick-best"),
    hudDetails: getElement("#hud-details"),
    saveStatus: getElement("#save-status"),
    controlsHint: getElement("#controls-hint"),
    promptChip: getElement("#prompt-chip"),
    menuOverlay: getElement("#menu-overlay"),
    menuKicker: getElement("#menu-kicker"),
    menuTitle: getElement("#menu-title"),
    menuBody: getElement("#menu-body"),
    menuCloseButton: getElement<HTMLButtonElement>("#menu-close-button"),
    menuBankValue: getElement("#menu-bank-value"),
    menuShopSection: getElement("#menu-shop-section"),
    menuOptionsSection: getElement("#menu-options-section"),
    menuMuteButton: getElement<HTMLButtonElement>("#menu-mute-button"),
    overlay: getElement("#overlay"),
    overlayKicker: getElement("#overlay-kicker"),
    overlayTitle: getElement("#overlay-title"),
    overlayBody: getElement("#overlay-body"),
    overlayActions: getElement("#overlay-actions"),
    overlayRewardTools: getElement("#overlay-reward-tools"),
    overlayRewardSummary: getElement("#overlay-reward-summary"),
    overlayRerollButton: getElement<HTMLButtonElement>("#overlay-reroll-button"),
    overlayChoiceList: getElement("#overlay-choice-list"),
    overlayButton: getElement<HTMLButtonElement>("#overlay-button"),
    overlaySecondaryButton: getElement<HTMLButtonElement>("#overlay-secondary-button"),
    rewardButtons: [
      getElement<HTMLButtonElement>("#reward-button-0"),
      getElement<HTMLButtonElement>("#reward-button-1"),
      getElement<HTMLButtonElement>("#reward-button-2")
    ],
    rewardLabels: [
      getElement("#reward-label-0"),
      getElement("#reward-label-1"),
      getElement("#reward-label-2")
    ],
    rewardMetas: [
      getElement("#reward-meta-0"),
      getElement("#reward-meta-1"),
      getElement("#reward-meta-2")
    ],
    shopButtons,
    shopMeta
  };
}

const hud = getHudRefs();
const scene = new GameScene(hud);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game-root",
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  antialias: false,
  antialiasGL: false,
  autoRound: true,
  pixelArt: true,
  roundPixels: true,
  backgroundColor: "#081119",
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  scene: [scene]
});
