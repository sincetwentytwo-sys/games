export const GAME_WIDTH = 320;
export const GAME_HEIGHT = 180;

export const BASE_POSITION = {
  x: GAME_WIDTH * 0.5,
  y: GAME_HEIGHT * 0.5,
  radius: 19
};

export const WORLD_MARGIN = 10;
export const NIGHT_LENGTH_MS = 22000;
export const CAMP_HEAL_MS = 4200;

export type UpgradeId = "boots" | "bag" | "magnet" | "heart";

export const UPGRADE_LABELS: Record<UpgradeId, string> = {
  boots: "Boots",
  bag: "Bag",
  magnet: "Magnet",
  heart: "Heart"
};
