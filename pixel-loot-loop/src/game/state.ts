import {
  BASE_POSITION,
  CAMP_HEAL_MS,
  GAME_HEIGHT,
  GAME_WIDTH,
  NIGHT_LENGTH_MS,
  UPGRADE_LABELS,
  type UpgradeId,
  WORLD_MARGIN
} from "./constants";

type EnemyKind = "slime" | "skitter" | "brute" | "spitter" | "fiend" | "warden" | "reaper";

export type BlessingId = "edge" | "tempo" | "reach" | "scavenge" | "mending";
export type MajorRelicId = "hearth" | "vault" | "hoard" | "ward" | "chain";
export type BossRewardId = "forge" | "feast" | "rush" | "magnet";
export type RewardId = BlessingId | MajorRelicId | BossRewardId;
export type RewardTier = "blessing" | "major";

const BLESSING_IDS: BlessingId[] = ["edge", "tempo", "reach", "scavenge", "mending"];
const MAJOR_RELIC_IDS: MajorRelicId[] = ["hearth", "vault", "hoard", "ward", "chain"];
const BOSS_REWARD_IDS: BossRewardId[] = ["forge", "feast", "rush", "magnet"];

const REWARD_LABELS: Record<RewardId, string> = {
  edge: "Ember Edge",
  tempo: "Quick Wick",
  reach: "Long Reach",
  scavenge: "Scavenge Sparks",
  mending: "Ash Mend",
  hearth: "Sanctum Coal",
  vault: "Vaultburst",
  hoard: "Greed Engine",
  ward: "Ash Ward",
  chain: "Cinder Chain",
  forge: "Forge Heart",
  feast: "Ash Feast",
  rush: "Night Rush",
  magnet: "Grave Magnet"
};

const BIG_DEPOSIT_THRESHOLD = 32;
const MANY_KILLS_THRESHOLD = 7;

interface NightStats {
  hitsTaken: number;
  biggestDeposit: number;
  kills: number;
}

export interface PlayerInput {
  x: number;
  y: number;
  aimX: number;
  aimY: number;
  attack: boolean;
}

export interface CrystalState {
  id: number;
  x: number;
  y: number;
  value: 1 | 2 | 3;
}

export interface EnemyState {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  hitFlashMs: number;
  dashTimerMs: number;
  dashTimeMs: number;
  dashX: number;
  dashY: number;
  shotCooldownMs: number;
  eliteLevel: number;
  sizeScale: number;
}

export interface ProjectileState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  ttlMs: number;
}

export interface UpgradeState {
  level: number;
  cost: number;
}

export type GameEvent =
  | {
      type: "collect";
      x: number;
      y: number;
      value: number;
    }
  | {
      type: "deposit";
      x: number;
      y: number;
      value: number;
    }
  | {
      type: "hit";
      x: number;
      y: number;
      lost: number;
    }
  | {
      type: "wardBlock";
      x: number;
      y: number;
    }
  | {
      type: "night";
      night: number;
    }
  | {
      type: "reward";
      night: number;
      tier: RewardTier;
      rerolls: number;
    }
  | {
      type: "attack";
      x: number;
      y: number;
      dirX: number;
      dirY: number;
      range: number;
      width: number;
    }
  | {
      type: "enemyDown";
      x: number;
      y: number;
      value: number;
      kind: EnemyKind;
    }
  | {
      type: "bossSpawn";
      night: number;
    }
  | {
      type: "upgrade";
      label: string;
    }
  | {
      type: "relic";
      label: string;
    }
  | {
      type: "heal";
      amount: number;
    }
  | {
      type: "gameover";
      saved: number;
      nights: number;
    }
  | {
      type: "projectileFire";
      x: number;
      y: number;
    };

export interface GameState {
  status: "title" | "playing" | "gameover";
  width: number;
  height: number;
  timeMs: number;
  night: number;
  saved: number;
  bank: number;
  carried: number;
  combo: number;
  prompt: string;
  shopOpen: boolean;
  nextId: number;
  crystalSpawnMs: number;
  enemySpawnMs: number;
  depositCooldownMs: number;
  campHealMs: number;
  rewardChoices: RewardId[];
  rewardNight: number;
  rewardTier: RewardTier | null;
  rewardRerolls: number;
  rewardBonusNotes: string[];
  bossRewardChoices: BossRewardId[];
  nightStats: NightStats;
  mendingCharge: number;
  nightWardCharges: number;
  bossNightSpawned: number;
  relics: Record<BlessingId, number>;
  majorRelics: Record<MajorRelicId, number>;
  player: {
    x: number;
    y: number;
    speed: number;
    bagCapacity: number;
    magnetRadius: number;
    hp: number;
    maxHp: number;
    invulnerableMs: number;
    attackCooldownMs: number;
    attackCooldown: number;
    attackDamage: number;
    attackRange: number;
    attackWidth: number;
  };
  upgrades: Record<UpgradeId, UpgradeState>;
  crystals: CrystalState[];
  enemies: EnemyState[];
  projectiles: ProjectileState[];
  events: GameEvent[];
}

export type GameStateSnapshot = Omit<GameState, "events">;

const UPGRADE_BASE_COST: Record<UpgradeId, number> = {
  boots: 10,
  bag: 12,
  magnet: 14,
  heart: 18
};

const UPGRADE_GROWTH: Record<UpgradeId, number> = {
  boots: 1.6,
  bag: 1.7,
  magnet: 1.75,
  heart: 1.9
};

export function createGameState(): GameState {
  const state: GameState = {
    status: "title",
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    timeMs: 0,
    night: 1,
    saved: 0,
    bank: 0,
    carried: 0,
    combo: 0,
    prompt: "Sweep the outer grass for crystal clusters.",
    shopOpen: false,
    nextId: 1,
    crystalSpawnMs: 900,
    enemySpawnMs: 2800,
    depositCooldownMs: 0,
    campHealMs: 0,
    rewardChoices: [],
    rewardNight: 0,
    rewardTier: null,
    rewardRerolls: 0,
    rewardBonusNotes: [],
    bossRewardChoices: [],
    nightStats: createNightStats(),
    mendingCharge: 0,
    nightWardCharges: 0,
    bossNightSpawned: 0,
    relics: createDefaultBlessings(),
    majorRelics: createDefaultMajorRelics(),
    player: {
      x: BASE_POSITION.x,
      y: BASE_POSITION.y + 24,
      speed: 62,
      bagCapacity: 7,
      magnetRadius: 12,
      hp: 4,
      maxHp: 4,
      invulnerableMs: 0,
      attackCooldownMs: 0,
      attackCooldown: 540,
      attackDamage: 1,
      attackRange: 28,
      attackWidth: 12
    },
    upgrades: {
      boots: {
        level: 0,
        cost: UPGRADE_BASE_COST.boots
      },
      bag: {
        level: 0,
        cost: UPGRADE_BASE_COST.bag
      },
      magnet: {
        level: 0,
        cost: UPGRADE_BASE_COST.magnet
      },
      heart: {
        level: 0,
        cost: UPGRADE_BASE_COST.heart
      }
    },
    crystals: [],
    enemies: [],
    projectiles: [],
    events: []
  };

  seedCrystals(state, 16);
  return state;
}

export function serializeGameState(state: GameState): GameStateSnapshot {
  return {
    status: state.status,
    width: state.width,
    height: state.height,
    timeMs: state.timeMs,
    night: state.night,
    saved: state.saved,
    bank: state.bank,
    carried: state.carried,
    combo: state.combo,
    prompt: state.prompt,
    shopOpen: state.shopOpen,
    nextId: state.nextId,
    crystalSpawnMs: state.crystalSpawnMs,
    enemySpawnMs: state.enemySpawnMs,
    depositCooldownMs: state.depositCooldownMs,
    campHealMs: state.campHealMs,
    rewardChoices: [...state.rewardChoices],
    rewardNight: state.rewardNight,
    rewardTier: state.rewardTier,
    rewardRerolls: state.rewardRerolls,
    rewardBonusNotes: [...state.rewardBonusNotes],
    bossRewardChoices: [...state.bossRewardChoices],
    nightStats: {
      ...state.nightStats
    },
    mendingCharge: state.mendingCharge,
    nightWardCharges: state.nightWardCharges,
    bossNightSpawned: state.bossNightSpawned,
    relics: {
      ...state.relics
    },
    majorRelics: {
      ...state.majorRelics
    },
    player: {
      ...state.player
    },
    upgrades: {
      boots: {
        ...state.upgrades.boots
      },
      bag: {
        ...state.upgrades.bag
      },
      magnet: {
        ...state.upgrades.magnet
      },
      heart: {
        ...state.upgrades.heart
      }
    },
    crystals: state.crystals.map((crystal) => ({
      ...crystal
    })),
    enemies: state.enemies.map((enemy) => ({
      ...enemy
    })),
    projectiles: state.projectiles.map((projectile) => ({
      ...projectile
    }))
  };
}

export function restoreGameState(snapshot: unknown): GameState | null {
  if (!isRecord(snapshot)) {
    return null;
  }

  const state = createGameState();
  const player = isRecord(snapshot.player) ? snapshot.player : {};
  const upgrades = isRecord(snapshot.upgrades) ? snapshot.upgrades : {};
  const nightStats = isRecord(snapshot.nightStats) ? snapshot.nightStats : {};

  state.status = isGameStatus(snapshot.status) ? snapshot.status : "title";
  state.width = GAME_WIDTH;
  state.height = GAME_HEIGHT;
  state.timeMs = numberOr(snapshot.timeMs, 0);
  state.night = Math.max(1, Math.floor(numberOr(snapshot.night, 1)));
  state.saved = Math.max(0, Math.floor(numberOr(snapshot.saved, 0)));
  state.bank = Math.max(0, Math.floor(numberOr(snapshot.bank, 0)));
  state.carried = Math.max(0, Math.floor(numberOr(snapshot.carried, 0)));
  state.combo = Math.max(0, Math.floor(numberOr(snapshot.combo, 0)));
  state.prompt = typeof snapshot.prompt === "string"
    ? snapshot.prompt
    : "Sweep the outer grass for crystal clusters.";
  state.crystalSpawnMs = Math.max(0, numberOr(snapshot.crystalSpawnMs, 900));
  state.enemySpawnMs = Math.max(0, numberOr(snapshot.enemySpawnMs, 2800));
  state.depositCooldownMs = Math.max(0, numberOr(snapshot.depositCooldownMs, 0));
  state.campHealMs = Math.max(0, numberOr(snapshot.campHealMs, 0));
  state.rewardChoices = parseRewardChoices(snapshot.rewardChoices);
  state.rewardNight = Math.max(
    0,
    Math.floor(numberOr(snapshot.rewardNight, state.rewardChoices.length > 0 ? state.night : 0))
  );
  state.rewardTier = parseRewardTier(snapshot.rewardTier);
  state.rewardRerolls = Math.max(0, Math.floor(numberOr(snapshot.rewardRerolls, 0)));
  state.rewardBonusNotes = parseRewardBonusNotes(snapshot.rewardBonusNotes);
  state.bossRewardChoices = parseBossRewardChoices(snapshot.bossRewardChoices);
  state.nightStats = {
    hitsTaken: Math.max(0, Math.floor(numberOr(nightStats.hitsTaken, 0))),
    biggestDeposit: Math.max(0, Math.floor(numberOr(nightStats.biggestDeposit, 0))),
    kills: Math.max(0, Math.floor(numberOr(nightStats.kills, 0)))
  };
  state.mendingCharge = Math.max(0, Math.floor(numberOr(snapshot.mendingCharge, 0)));
  state.nightWardCharges = Math.max(0, Math.floor(numberOr(snapshot.nightWardCharges, 0)));
  state.bossNightSpawned = Math.max(0, Math.floor(numberOr(snapshot.bossNightSpawned, 0)));
  state.relics = parseBlessings(snapshot.relics);
  state.majorRelics = parseMajorRelics(snapshot.majorRelics);

  state.upgrades = {
    boots: parseUpgrade(upgrades.boots, UPGRADE_BASE_COST.boots),
    bag: parseUpgrade(upgrades.bag, UPGRADE_BASE_COST.bag),
    magnet: parseUpgrade(upgrades.magnet, UPGRADE_BASE_COST.magnet),
    heart: parseUpgrade(upgrades.heart, UPGRADE_BASE_COST.heart)
  };

  recalcPlayerStats(state);

  state.player.x = clamp(numberOr(player.x, BASE_POSITION.x), WORLD_MARGIN, GAME_WIDTH - WORLD_MARGIN);
  state.player.y = clamp(
    numberOr(player.y, BASE_POSITION.y + 24),
    WORLD_MARGIN,
    GAME_HEIGHT - WORLD_MARGIN
  );
  state.player.invulnerableMs = Math.max(0, numberOr(player.invulnerableMs, 0));
  state.player.attackCooldownMs = Math.max(0, numberOr(player.attackCooldownMs, 0));
  state.player.hp = clamp(
    Math.floor(numberOr(player.hp, state.player.maxHp)),
    0,
    state.player.maxHp
  );

  state.crystals = parseCrystals(snapshot.crystals);
  state.enemies = parseEnemies(snapshot.enemies);
  state.projectiles = parseProjectiles(snapshot.projectiles);
  state.shopOpen =
    distance(state.player.x, state.player.y, BASE_POSITION.x, BASE_POSITION.y) <
    BASE_POSITION.radius + 12;
  state.events = [];

  if (state.rewardChoices.length > 0) {
    state.prompt = state.rewardTier === "major"
      ? `Night ${Math.max(state.rewardNight, state.night)} relic is ready. Choose one.`
      : `Night ${Math.max(state.rewardNight, state.night)} blessing ready. Choose one.`;
  } else if (state.bossRewardChoices.length > 0) {
    state.prompt = "Boss cinders are still hot. Claim a trophy.";
  }

  const highestId = Math.max(
    0,
    ...state.crystals.map((crystal) => crystal.id),
    ...state.enemies.map((enemy) => enemy.id)
  );
  state.nextId = Math.max(Math.floor(numberOr(snapshot.nextId, 1)), highestId + 1, 1);
  return state;
}

export function startRun(state: GameState) {
  const fresh = createGameState();

  Object.assign(state, fresh, {
    status: "playing"
  });
}

export function getBonusMultiplier(state: GameState) {
  return 1 + Math.min(state.combo, 12) * 0.08;
}

export function getUpgradeMeta(state: GameState, upgradeId: UpgradeId) {
  const upgrade = state.upgrades[upgradeId];
  return `${UPGRADE_LABELS[upgradeId]} Lv.${upgrade.level} | ${upgrade.cost} bank`;
}

export function getRewardLabel(rewardId: RewardId) {
  return REWARD_LABELS[rewardId];
}

export function getRewardMeta(state: GameState, rewardId: RewardId) {
  if (rewardId === "edge") {
    return `Ember wave damage ${state.player.attackDamage} -> ${state.player.attackDamage + 1}`;
  }

  if (rewardId === "tempo") {
    return `Cooldown ${state.player.attackCooldown}ms -> ${Math.max(180, state.player.attackCooldown - 70)}ms`;
  }

  if (rewardId === "reach") {
    return `Range ${state.player.attackRange} -> ${state.player.attackRange + 8}, width ${state.player.attackWidth} -> ${state.player.attackWidth + 4}`;
  }

  if (rewardId === "scavenge") {
    return `Enemy kills spill +${state.relics.scavenge + 1} shard bonus`;
  }

  if (rewardId === "mending") {
    return `Kills charge healing ${(state.relics.mending + 1)}x faster`;
  }

  if (rewardId === "hearth") {
    return `Camp ring burn ${formatDecimal((state.majorRelics.hearth + 1) * 1)} hp/sec`;
  }

  if (rewardId === "vault") {
    return `Deposits blast for ${30 + (state.majorRelics.vault + 1) * 8}px radius`;
  }

  if (rewardId === "hoard") {
    return `Every 5 carried shards add +${state.majorRelics.hoard + 1} damage`;
  }

  if (rewardId === "ward") {
    return `Block the first ${state.majorRelics.ward + 1} hit(s) each night`;
  }

  if (rewardId === "forge") {
    return `Attack damage ${state.player.attackDamage} -> ${state.player.attackDamage + 1}, carry +2`;
  }

  if (rewardId === "feast") {
    return `Heal to full and max HP ${state.player.maxHp} -> ${state.player.maxHp + 1}`;
  }

  if (rewardId === "rush") {
    return `Speed ${state.player.speed} -> ${state.player.speed + 9}, cooldown ${state.player.attackCooldown}ms -> ${Math.max(160, state.player.attackCooldown - 55)}ms`;
  }

  if (rewardId === "magnet") {
    return `Magnet ${state.player.magnetRadius} -> ${state.player.magnetRadius + 8}, bank +12`;
  }

  return `Kills refund ${(state.majorRelics.chain + 1) * 120}ms pulse cooldown`;
}

export function buyUpgrade(state: GameState, upgradeId: UpgradeId) {
  const upgrade = state.upgrades[upgradeId];

  if (state.status !== "playing" || !state.shopOpen || state.bank < upgrade.cost) {
    return false;
  }

  state.bank -= upgrade.cost;
  upgrade.level += 1;
  upgrade.cost = Math.ceil(
    UPGRADE_BASE_COST[upgradeId] * Math.pow(UPGRADE_GROWTH[upgradeId], upgrade.level)
  );

  recalcPlayerStats(state);

  if (upgradeId === "heart") {
    state.player.hp = state.player.maxHp;
  }

  state.prompt = `${UPGRADE_LABELS[upgradeId]} tuned up at the fire.`;
  state.events.push({
    type: "upgrade",
    label: UPGRADE_LABELS[upgradeId]
  });
  return true;
}

export function chooseNightReward(state: GameState, rewardId: RewardId) {
  const selectingBossReward = state.bossRewardChoices.includes(rewardId as BossRewardId);

  if (
    state.status !== "playing" ||
    (!selectingBossReward && state.rewardTier === null) ||
    (!state.rewardChoices.includes(rewardId) && !state.bossRewardChoices.includes(rewardId as BossRewardId))
  ) {
    return false;
  }

  if (isBossRewardId(rewardId)) {
    applyBossReward(state, rewardId);
    state.bossRewardChoices = [];
  } else if (isMajorRelicId(rewardId)) {
    state.majorRelics[rewardId] += 1;
    if (rewardId === "ward") {
      state.nightWardCharges += 1;
    }
  } else {
    state.relics[rewardId] += 1;
  }

  state.rewardChoices = [];
  state.rewardNight = 0;
  state.rewardTier = null;
  state.rewardRerolls = 0;
  state.rewardBonusNotes = [];
  recalcPlayerStats(state);
  state.prompt = `${REWARD_LABELS[rewardId]} catches fire. Cut a lane and bank big.`;
  state.events.push({
    type: "relic",
    label: REWARD_LABELS[rewardId]
  });
  return true;
}

export function rerollNightRewards(state: GameState) {
  if (
    state.status !== "playing" ||
    state.rewardTier === null ||
    state.rewardChoices.length === 0 ||
    state.rewardRerolls <= 0
  ) {
    return false;
  }

  const pool = state.rewardTier === "major" ? MAJOR_RELIC_IDS : BLESSING_IDS;
  state.rewardChoices = rollRewardChoices(pool, state.rewardChoices);
  state.rewardRerolls -= 1;
  state.prompt = "Campfire sparks reshuffle the offers.";
  return true;
}

export function updateGameState(
  state: GameState,
  input: PlayerInput,
  deltaMs: number
) {
  if (state.status !== "playing" || state.rewardChoices.length > 0 || state.bossRewardChoices.length > 0) {
    return;
  }

  state.events.length = 0;
  state.timeMs += deltaMs;
  state.depositCooldownMs = Math.max(0, state.depositCooldownMs - deltaMs);
  state.player.invulnerableMs = Math.max(0, state.player.invulnerableMs - deltaMs);
  state.player.attackCooldownMs = Math.max(0, state.player.attackCooldownMs - deltaMs);

  const nextNight = 1 + Math.floor(state.timeMs / NIGHT_LENGTH_MS);
  if (nextNight !== state.night) {
    const rewardTier: RewardTier = nextNight % 3 === 0 ? "major" : "blessing";
    const rewardBonuses = evaluateNightBonuses(state.nightStats);

    state.night = nextNight;
    state.rewardNight = nextNight;
    state.rewardTier = rewardTier;
    state.rewardChoices = rollRewardChoices(
      rewardTier === "major" ? MAJOR_RELIC_IDS : BLESSING_IDS
    );
    state.rewardRerolls = rewardBonuses.length;
    state.rewardBonusNotes = rewardBonuses;
    state.nightStats = createNightStats();
    state.nightWardCharges = state.majorRelics.ward;
    state.events.push({
      type: "night",
      night: state.night
    });
    state.events.push({
      type: "reward",
      night: state.night,
      tier: rewardTier,
      rerolls: state.rewardRerolls
    });
    state.prompt = rewardTier === "major"
      ? `Night ${state.night} relic is ready. Choose one.`
      : `Night ${state.night} blessing ready. Choose one.`;
    return;
  }

  updatePlayer(state, input, deltaMs);
  updateSpawns(state, deltaMs);
  updateCrystals(state, deltaMs);
  handleAttack(state, input);
  updateEnemies(state, deltaMs);
  updateProjectiles(state, deltaMs);
  handleDeposit(state);
  updateCampfireHeal(state, deltaMs);
  updatePrompt(state);
}

function updatePlayer(state: GameState, input: PlayerInput, deltaMs: number) {
  const slowFactor =
    1 - Math.min(0.22, (state.carried / Math.max(1, state.player.bagCapacity)) * 0.22);
  const step = (state.player.speed * slowFactor * deltaMs) / 1000;
  state.player.x = clamp(
    state.player.x + input.x * step,
    WORLD_MARGIN,
    state.width - WORLD_MARGIN
  );
  state.player.y = clamp(
    state.player.y + input.y * step,
    WORLD_MARGIN,
    state.height - WORLD_MARGIN
  );
  state.shopOpen =
    distance(state.player.x, state.player.y, BASE_POSITION.x, BASE_POSITION.y) <
    BASE_POSITION.radius + 12;
}

function updateSpawns(state: GameState, deltaMs: number) {
  const crystalCap = 28 + state.night * 3;
  const enemyCap = Math.min(16, 2 + state.night + Math.floor(state.saved / 40));
  const timeIntoNight = state.timeMs % NIGHT_LENGTH_MS;
  const bossNight = state.night >= 3 && state.night % 3 === 0;

  state.crystalSpawnMs -= deltaMs;
  state.enemySpawnMs -= deltaMs;

  if (state.crystals.length < crystalCap && state.crystalSpawnMs <= 0) {
    spawnCrystalCluster(state);
    state.crystalSpawnMs = Math.max(250, 1100 - state.night * 55 - state.saved * 2);
  }

  if (state.enemies.length < enemyCap && state.enemySpawnMs <= 0) {
    state.enemies.push(spawnEnemy(state));
    state.enemySpawnMs = Math.max(
      700,
      3200 - state.night * 140 - state.carried * 65
    );
  }

  if (
    bossNight &&
    state.bossNightSpawned !== state.night &&
    timeIntoNight >= NIGHT_LENGTH_MS * 0.55 &&
    !hasBossAlive(state)
  ) {
    state.enemies.push(spawnEnemy(state, "brute"));
    state.bossNightSpawned = state.night;
    state.prompt = `A campbreaker brute crashed into night ${state.night}.`;
    state.events.push({
      type: "bossSpawn",
      night: state.night
    });
  }
}

function updateCrystals(state: GameState, deltaMs: number) {
  const dt = deltaMs / 1000;

  state.crystals = state.crystals.filter((crystal) => {
    const toPlayerX = state.player.x - crystal.x;
    const toPlayerY = state.player.y - crystal.y;
    const dist = Math.max(0.001, Math.hypot(toPlayerX, toPlayerY));

    if (dist < state.player.magnetRadius * 2.4 && state.carried < state.player.bagCapacity) {
      const pull = ((state.player.magnetRadius * 36) / dist) * dt;
      crystal.x += toPlayerX * pull;
      crystal.y += toPlayerY * pull;
    }

    if (
      dist < state.player.magnetRadius &&
      state.carried + crystal.value <= state.player.bagCapacity
    ) {
      state.carried += crystal.value;
      state.combo += 1;
      state.events.push({
        type: "collect",
        x: crystal.x,
        y: crystal.y,
        value: crystal.value
      });
      return false;
    }

    return true;
  });
}

function handleAttack(state: GameState, input: PlayerInput) {
  if (!input.attack || state.player.attackCooldownMs > 0) {
    return;
  }

  const aimLength = Math.hypot(input.aimX, input.aimY);
  const aimX = aimLength > 0.001 ? input.aimX / aimLength : 1;
  const aimY = aimLength > 0.001 ? input.aimY / aimLength : 0;
  const attackDamage = state.player.attackDamage + getHoardBonus(state);

  state.player.attackCooldownMs = state.player.attackCooldown;
  state.events.push({
    type: "attack",
    x: state.player.x,
    y: state.player.y,
    dirX: aimX,
    dirY: aimY,
    range: state.player.attackRange,
    width: state.player.attackWidth
  });

  const survivors: EnemyState[] = [];

  for (const enemy of state.enemies) {
    const offsetX = enemy.x - state.player.x;
    const offsetY = enemy.y - state.player.y;
    const forward = offsetX * aimX + offsetY * aimY;
    const lateral = Math.abs(offsetX * aimY - offsetY * aimX);
    const inWave =
      forward >= 4 &&
      forward <= state.player.attackRange &&
      lateral <= state.player.attackWidth;

    if (!inWave) {
      survivors.push(enemy);
      continue;
    }

    enemy.hp -= attackDamage;
    enemy.hitFlashMs = 130;
    enemy.vx += aimX * 120;
    enemy.vy += aimY * 120;

    if (enemy.hp > 0) {
      survivors.push(enemy);
      continue;
    }

    defeatEnemy(state, enemy);
  }

  state.enemies = survivors;
}

function updateEnemies(state: GameState, deltaMs: number) {
  const dt = deltaMs / 1000;
  const campSafeRadius = BASE_POSITION.radius + 20;
  const survivors: EnemyState[] = [];

  for (const enemy of state.enemies) {
    const toPlayerX = state.player.x - enemy.x;
    const toPlayerY = state.player.y - enemy.y;
    const dist = Math.max(0.001, Math.hypot(toPlayerX, toPlayerY));
    const dirX = toPlayerX / dist;
    const dirY = toPlayerY / dist;
    const baseSpeed = enemy.kind === "skitter"
      ? 36 + state.night * 4
      : enemy.kind === "brute"
        ? 15 + state.night * 1.9
        : enemy.kind === "fiend"
          ? 34 + state.night * 3.4
          : enemy.kind === "warden"
            ? 17 + state.night * 1.8
            : enemy.kind === "reaper"
              ? 28 + state.night * 2.6
        : 21 + state.night * 3;
    const heavySlow = Math.max(0.72, 1 - enemy.eliteLevel * 0.08);

    enemy.hitFlashMs = Math.max(0, enemy.hitFlashMs - deltaMs);
    enemy.dashTimerMs -= deltaMs;
    enemy.dashTimeMs = Math.max(0, enemy.dashTimeMs - deltaMs);
    enemy.shotCooldownMs = Math.max(0, enemy.shotCooldownMs - deltaMs);

    let targetVX = dirX * baseSpeed * heavySlow;
    let targetVY = dirY * baseSpeed * heavySlow;

    if (enemy.kind === "skitter") {
      if (enemy.dashTimerMs <= 0 && dist < 100) {
        enemy.dashTimerMs = Math.max(850, 1750 - state.night * 55);
        enemy.dashTimeMs = 340;
        enemy.dashX = dirX;
        enemy.dashY = dirY;
      }

      if (enemy.dashTimeMs > 0) {
        targetVX = enemy.dashX * baseSpeed * 2.35;
        targetVY = enemy.dashY * baseSpeed * 2.35;
      } else {
        targetVX *= 0.72;
        targetVY *= 0.72;
      }
    } else if (enemy.kind === "brute") {
      if (enemy.dashTimerMs <= 0 && dist < 132) {
        enemy.dashTimerMs = Math.max(1400, 2600 - state.night * 70);
        enemy.dashTimeMs = 420;
        enemy.dashX = dirX;
        enemy.dashY = dirY;
      }

      if (enemy.dashTimeMs > 0) {
        targetVX = enemy.dashX * baseSpeed * 1.95;
        targetVY = enemy.dashY * baseSpeed * 1.95;
      } else {
        targetVX *= 0.58;
        targetVY *= 0.58;
      }
    } else if (enemy.kind === "spitter") {
      const preferredRange = 68;
      const leash = 18;
      const orbitX = -dirY;
      const orbitY = dirX;
      if (dist < preferredRange - leash) {
        targetVX = -dirX * baseSpeed * 1.15 + orbitX * 10;
        targetVY = -dirY * baseSpeed * 1.15 + orbitY * 10;
      } else if (dist > preferredRange + leash) {
        targetVX = dirX * baseSpeed * 0.92 + orbitX * 10;
        targetVY = dirY * baseSpeed * 0.92 + orbitY * 10;
      } else {
        targetVX = orbitX * (baseSpeed + 10);
        targetVY = orbitY * (baseSpeed + 10);
      }

      if (enemy.shotCooldownMs <= 0 && dist < 126 && dist > 36) {
        fireProjectile(state, enemy, dirX, dirY);
        enemy.shotCooldownMs = Math.max(850, 1760 - state.night * 32);
      }
    } else if (enemy.kind === "fiend") {
      if (enemy.dashTimerMs <= 0 && dist < 110) {
        enemy.dashTimerMs = Math.max(900, 1650 - state.night * 35);
        enemy.dashTimeMs = 260;
        enemy.dashX = dirX;
        enemy.dashY = dirY;
      }

      if (enemy.dashTimeMs > 0) {
        targetVX = enemy.dashX * baseSpeed * 1.8;
        targetVY = enemy.dashY * baseSpeed * 1.8;
      } else {
        targetVX *= 1.08;
        targetVY *= 1.08;
      }
    } else if (enemy.kind === "warden") {
      targetVX *= 0.72;
      targetVY *= 0.72;
    } else if (enemy.kind === "reaper") {
      const preferredRange = 44;
      const orbitX = -dirY;
      const orbitY = dirX;
      if (dist < preferredRange) {
        targetVX = -dirX * baseSpeed * 0.9 + orbitX * 20;
        targetVY = -dirY * baseSpeed * 0.9 + orbitY * 20;
      } else {
        targetVX = dirX * baseSpeed * 1.05 + orbitX * 14;
        targetVY = dirY * baseSpeed * 1.05 + orbitY * 14;
      }
    }

    enemy.vx += (targetVX - enemy.vx) * 0.1;
    enemy.vy += (targetVY - enemy.vy) * 0.1;

    const wobble = Math.sin((state.timeMs + enemy.id * 47) / 180) *
      (enemy.kind === "brute" || enemy.kind === "warden" ? 1.6 : enemy.kind === "reaper" ? 2.6 : 4);
    enemy.vx += (-dirY * wobble * dt) * 6;
    enemy.vy += (dirX * wobble * dt) * 6;

    const toCampX = enemy.x - BASE_POSITION.x;
    const toCampY = enemy.y - BASE_POSITION.y;
    const campDist = Math.max(0.001, Math.hypot(toCampX, toCampY));
    if (campDist < campSafeRadius) {
      const repel = (
        enemy.kind === "skitter"
          ? 300
          : enemy.kind === "brute"
            ? 160
            : enemy.kind === "warden"
              ? 140
              : 240
      ) *
        Math.max(0.7, 1 - enemy.eliteLevel * 0.1);
      const pressure = 1 + (campSafeRadius - campDist) / campSafeRadius;
      enemy.vx += (toCampX / campDist) * repel * pressure * dt;
      enemy.vy += (toCampY / campDist) * repel * pressure * dt;
    }

    enemy.x = clamp(enemy.x + enemy.vx * dt, WORLD_MARGIN, state.width - WORLD_MARGIN);
    enemy.y = clamp(enemy.y + enemy.vy * dt, WORLD_MARGIN, state.height - WORLD_MARGIN);

    const nextCampDist = Math.max(
      0.001,
      Math.hypot(enemy.x - BASE_POSITION.x, enemy.y - BASE_POSITION.y)
    );
    if (state.majorRelics.hearth > 0 && nextCampDist < BASE_POSITION.radius + 18) {
      enemy.hp -= (state.majorRelics.hearth * deltaMs) / 1000;
      enemy.hitFlashMs = Math.max(enemy.hitFlashMs, 80);
    }

    if (enemy.hp <= 0) {
      defeatEnemy(state, enemy);
      continue;
    }

    survivors.push(enemy);
  }

  state.enemies = survivors;
  separateEnemies(state.enemies);
  handleEnemyHits(state);
}

function handleEnemyHits(state: GameState) {
  if (state.player.invulnerableMs > 0 || state.shopOpen) {
    return;
  }

  for (const enemy of state.enemies) {
    const rangeBase = enemy.kind === "skitter"
      ? 8
      : enemy.kind === "brute"
        ? 12
        : enemy.kind === "fiend"
          ? 10
          : enemy.kind === "warden"
            ? 11
            : enemy.kind === "reaper"
              ? 10
              : 9;
    const range = rangeBase * enemy.sizeScale;
    const hit = distance(enemy.x, enemy.y, state.player.x, state.player.y) < range + 7;

    if (!hit) {
      continue;
    }

    if (state.nightWardCharges > 0) {
      applyWardBlock(state);
      break;
    }

    if (applyPlayerHit(state, 1)) {
      return;
    }
    break;
  }
}

function applyWardBlock(state: GameState) {
  state.nightWardCharges -= 1;
  state.player.invulnerableMs = 950;
  state.prompt = "Ash Ward flared. The night still counts as clean.";
  state.events.push({
    type: "wardBlock",
    x: state.player.x,
    y: state.player.y
  });
}

function applyPlayerHit(state: GameState, spillFactor: number) {
  if (state.nightWardCharges > 0) {
    applyWardBlock(state);
    return false;
  }

  state.player.invulnerableMs = 1200;
  state.player.hp -= 1;
  state.nightStats.hitsTaken += 1;

  const spilled = Math.min(
    state.carried,
    state.carried > 0 ? Math.max(1, Math.ceil(state.carried * 0.45 * spillFactor)) : 0
  );
  state.carried -= spilled;
  state.combo = 0;

  if (spilled > 0) {
    scatterCrystals(state, spilled, state.player.x, state.player.y);
  }

  state.events.push({
    type: "hit",
    x: state.player.x,
    y: state.player.y,
    lost: spilled
  });

  if (state.player.hp <= 0) {
    state.player.hp = 0;
    state.status = "gameover";
    state.prompt = "The swarm snuffed the run. Rekindle and go again.";
    state.events.push({
      type: "gameover",
      saved: state.saved,
      nights: state.night
    });
    return true;
  }

  state.prompt = spilled > 0 ? `Tag! You dropped ${spilled} shards.` : "Tag! Back to the fire.";
  return false;
}

function updateProjectiles(state: GameState, deltaMs: number) {
  const dt = deltaMs / 1000;
  const survivors: ProjectileState[] = [];

  for (const projectile of state.projectiles) {
    projectile.x += projectile.vx * dt;
    projectile.y += projectile.vy * dt;
    projectile.ttlMs -= deltaMs;

    if (
      projectile.ttlMs <= 0 ||
      projectile.x < WORLD_MARGIN - 4 ||
      projectile.x > state.width - WORLD_MARGIN + 4 ||
      projectile.y < WORLD_MARGIN - 4 ||
      projectile.y > state.height - WORLD_MARGIN + 4
    ) {
      continue;
    }

    if (
      state.player.invulnerableMs <= 0 &&
      !state.shopOpen &&
      distance(projectile.x, projectile.y, state.player.x, state.player.y) < projectile.radius + 6
    ) {
      applyPlayerHit(state, 0.3);
      continue;
    }

    survivors.push(projectile);
  }

  state.projectiles = survivors;
}

function handleDeposit(state: GameState) {
  if (
    state.depositCooldownMs > 0 ||
    state.carried <= 0 ||
    distance(state.player.x, state.player.y, BASE_POSITION.x, BASE_POSITION.y) >
      BASE_POSITION.radius + 3
  ) {
    return;
  }

  const value = Math.round(state.carried * getBonusMultiplier(state));
  state.bank += value;
  state.saved += value;
  state.nightStats.biggestDeposit = Math.max(state.nightStats.biggestDeposit, value);
  state.carried = 0;
  state.combo = 0;
  state.depositCooldownMs = 350;
  state.prompt = `Banked ${value}. Spend it before the next rush.`;
  state.events.push({
    type: "deposit",
    x: BASE_POSITION.x,
    y: BASE_POSITION.y,
    value
  });

  applyVaultBlast(state, value);
}

function updateCampfireHeal(state: GameState, deltaMs: number) {
  if (!state.shopOpen || state.player.hp >= state.player.maxHp) {
    state.campHealMs = 0;
    return;
  }

  state.campHealMs += deltaMs;

  if (state.campHealMs < CAMP_HEAL_MS) {
    return;
  }

  state.campHealMs = 0;
  state.player.hp += 1;
  state.events.push({
    type: "heal",
    amount: 1
  });
}

function updatePrompt(state: GameState) {
  if (state.status !== "playing") {
    return;
  }

  if (state.bossRewardChoices.length > 0) {
    state.prompt = "Boss cinders are still hot. Claim a trophy.";
    return;
  }

  if (state.rewardChoices.length > 0) {
    state.prompt = state.rewardTier === "major"
      ? `Night ${Math.max(state.rewardNight, state.night)} relic is ready. Choose one.`
      : `Night ${Math.max(state.rewardNight, state.night)} blessing ready. Choose one.`;
    return;
  }

  if (state.carried >= state.player.bagCapacity) {
    state.prompt = "Bag full. Sprint into the fire ring.";
    return;
  }

  if (state.shopOpen) {
    state.prompt = state.bank > 0
      ? "Safe in the ring. Press B to shop before diving back out."
      : "Safe by the fire. Heal up, or tap O for options.";
    return;
  }

  const closeThreat = state.enemies.some((enemy) => (
    distance(enemy.x, enemy.y, state.player.x, state.player.y) < 34
  ));
  if (closeThreat && state.player.attackCooldownMs <= 0) {
    state.prompt = "Space blasts an ember wave. Cut a lane, then bank out.";
    return;
  }

  if (state.combo >= 7) {
    state.prompt = "Greed bonus is hot. One hit will wipe it.";
    return;
  }

  if (state.night >= 3) {
    state.prompt = state.night >= 15
      ? "Bulky elites are joining the swarm. Big bodies, bigger health."
      : state.night >= 10
        ? "Spitters are lobbing shots from the outer lanes."
        : "Faster skitters are hunting the outer lanes.";
    if (getPlayerPowerTier(state) >= 1) {
      state.prompt = "The swarm is mutating to match your growing firepower.";
    }
    return;
  }

  state.prompt = "Sweep the outer grass for crystal clusters.";
}

function recalcPlayerStats(state: GameState) {
  state.player.speed = 62 + state.upgrades.boots.level * 11;
  state.player.bagCapacity = 7 + state.upgrades.bag.level * 3;
  state.player.magnetRadius = 12 + state.upgrades.magnet.level * 5;
  state.player.maxHp = 4 + state.upgrades.heart.level;
  state.player.attackCooldown = Math.max(180, 540 - state.relics.tempo * 70);
  state.player.attackDamage = 1 + state.relics.edge;
  state.player.attackRange = 28 + state.relics.reach * 8;
  state.player.attackWidth = 12 + state.relics.reach * 4;
  state.player.hp = Math.min(state.player.hp, state.player.maxHp);
  state.player.attackCooldownMs = Math.min(state.player.attackCooldownMs, state.player.attackCooldown);
}

function seedCrystals(state: GameState, count: number) {
  for (let index = 0; index < count; index += 1) {
    state.crystals.push(spawnCrystal(state));
  }
}

function spawnCrystalCluster(state: GameState) {
  let clusterX = 0;
  let clusterY = 0;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    clusterX = randomInRange(18, state.width - 18);
    clusterY = randomInRange(18, state.height - 18);
    if (distance(clusterX, clusterY, BASE_POSITION.x, BASE_POSITION.y) >= 32) {
      break;
    }
    if (attempt === 7) {
      return;
    }
  }

  const count = 1 + Math.floor(Math.random() * 3);
  for (let index = 0; index < count; index += 1) {
    const crystal = spawnCrystal(state);
    crystal.x = clamp(clusterX + randomInRange(-12, 12), 8, state.width - 8);
    crystal.y = clamp(clusterY + randomInRange(-12, 12), 8, state.height - 8);
    state.crystals.push(crystal);
  }
}

function spawnCrystal(state: GameState): CrystalState {
  let x = randomInRange(12, state.width - 12);
  let y = randomInRange(12, state.height - 12);

  while (distance(x, y, BASE_POSITION.x, BASE_POSITION.y) < 30) {
    x = randomInRange(12, state.width - 12);
    y = randomInRange(12, state.height - 12);
  }

  const roll = Math.random();
  const value = roll > 0.93 ? 3 : roll > 0.7 ? 2 : 1;

  return {
    id: state.nextId++,
    x,
    y,
    value
  };
}

function spawnEnemy(state: GameState, forcedKind?: EnemyKind): EnemyState {
  const side = Math.floor(Math.random() * 4);
  let x = BASE_POSITION.x;
  let y = BASE_POSITION.y;

  if (side === 0) {
    x = WORLD_MARGIN;
    y = randomInRange(WORLD_MARGIN, state.height - WORLD_MARGIN);
  } else if (side === 1) {
    x = state.width - WORLD_MARGIN;
    y = randomInRange(WORLD_MARGIN, state.height - WORLD_MARGIN);
  } else if (side === 2) {
    x = randomInRange(WORLD_MARGIN, state.width - WORLD_MARGIN);
    y = WORLD_MARGIN;
  } else {
    x = randomInRange(WORLD_MARGIN, state.width - WORLD_MARGIN);
    y = state.height - WORLD_MARGIN;
  }

  const kind: EnemyKind = forcedKind ?? rollEnemyKind(state);
  const eliteLevel = rollEliteLevel(state, kind);
  const sizeScale = getEnemySizeScale(kind, eliteLevel);
  const baseHp = kind === "skitter"
    ? 3
    : kind === "brute"
      ? 12 + state.night * 2
      : kind === "fiend"
        ? 5 + Math.floor(state.night * 0.45)
        : kind === "warden"
          ? 9 + Math.floor(state.night * 0.75)
          : kind === "reaper"
            ? 7 + Math.floor(state.night * 0.6)
      : kind === "spitter"
        ? 4 + Math.floor(state.night * 0.35)
        : 2;
  const maxHp = Math.max(baseHp, Math.round(baseHp * getEnemyHealthScale(kind, eliteLevel)));

  return {
    id: state.nextId++,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    hp: maxHp,
    maxHp,
    hitFlashMs: 0,
    dashTimerMs: kind === "brute" ? 1100 + Math.random() * 600 : 900 + Math.random() * 700,
    dashTimeMs: 0,
    dashX: 0,
    dashY: 0,
    shotCooldownMs: kind === "spitter" ? 700 + Math.random() * 500 : 0,
    eliteLevel,
    sizeScale
  };
}

function rollEnemyKind(state: GameState): EnemyKind {
  const roll = Math.random();
  const powerTier = getPlayerPowerTier(state);

  if (powerTier >= 3 && roll > 0.84) {
    return "reaper";
  }

  if (powerTier >= 2 && roll > 0.7) {
    return "warden";
  }

  if (powerTier >= 1 && roll > 0.56) {
    return "fiend";
  }

  if (state.night >= 10 && roll > 0.74) {
    return "spitter";
  }

  return Math.random() < Math.min(0.5, 0.2 + state.night * 0.06) ? "skitter" : "slime";
}

function rollEliteLevel(state: GameState, kind: EnemyKind) {
  if (state.night < 15) {
    return 0;
  }

  const baseChance = kind === "brute" ? 1 : Math.min(0.72, 0.24 + (state.night - 15) * 0.035);
  if (Math.random() > baseChance) {
    return 0;
  }

  const canRollSecondTier = state.night >= 21 && Math.random() > 0.62;
  return canRollSecondTier ? 2 : 1;
}

function getEnemySizeScale(kind: EnemyKind, eliteLevel: number) {
  const kindBase = kind === "brute"
    ? 1.7
    : kind === "spitter"
      ? 1.04
      : kind === "fiend"
        ? 1.12
        : kind === "warden"
          ? 1.3
          : kind === "reaper"
            ? 1.18
            : 1;
  return kindBase + eliteLevel * 0.22;
}

function getEnemyHealthScale(kind: EnemyKind, eliteLevel: number) {
  if (eliteLevel <= 0) {
    return 1;
  }

  const kindBonus = kind === "brute"
    ? 0.28
    : kind === "warden"
      ? 0.38
      : kind === "reaper"
        ? 0.2
        : kind === "spitter" || kind === "fiend"
          ? 0.14
          : 0;
  return 1 + eliteLevel * (1.05 + kindBonus);
}

function scatterCrystals(state: GameState, amount: number, x: number, y: number) {
  let remaining = amount;

  while (remaining > 0 && state.crystals.length < 42) {
    const crystalValue = nextScatterValue(remaining);
    remaining -= crystalValue;
    state.crystals.push({
      id: state.nextId++,
      x: clamp(x + randomInRange(-16, 16), 8, state.width - 8),
      y: clamp(y + randomInRange(-16, 16), 8, state.height - 8),
      value: crystalValue
    });
  }
}

function applyVaultBlast(state: GameState, depositValue: number) {
  if (state.majorRelics.vault <= 0 || state.enemies.length === 0) {
    return;
  }

  const radius = 30 + state.majorRelics.vault * 8;
  const damage = 1.2 + state.majorRelics.vault * 0.8 + Math.min(1.6, depositValue / 40);
  const survivors: EnemyState[] = [];

  for (const enemy of state.enemies) {
    const dist = distance(enemy.x, enemy.y, BASE_POSITION.x, BASE_POSITION.y);
    if (dist <= radius) {
      const safeDist = Math.max(0.001, dist);
      enemy.vx += ((enemy.x - BASE_POSITION.x) / safeDist) * 160;
      enemy.vy += ((enemy.y - BASE_POSITION.y) / safeDist) * 160;
      enemy.hp -= damage;
      enemy.hitFlashMs = Math.max(enemy.hitFlashMs, 110);
    }

    if (enemy.hp > 0) {
      survivors.push(enemy);
      continue;
    }

    defeatEnemy(state, enemy);
  }

  state.enemies = survivors;
}

function defeatEnemy(state: GameState, enemy: EnemyState) {
  const dropValue = (
    enemy.kind === "brute"
      ? 8
      : enemy.kind === "reaper"
        ? 6
        : enemy.kind === "warden"
          ? 5
          : enemy.kind === "fiend"
            ? 3
            : enemy.kind === "skitter"
              ? 2
              : 1
  ) +
    state.relics.scavenge +
    enemy.eliteLevel;
  state.nightStats.kills += 1;
  scatterCrystals(state, dropValue, enemy.x, enemy.y);
  chargeMending(state);

  if (state.majorRelics.chain > 0) {
    state.player.attackCooldownMs = Math.max(
      0,
      state.player.attackCooldownMs - state.majorRelics.chain * 120
    );
  }

  state.events.push({
    type: "enemyDown",
    x: enemy.x,
    y: enemy.y,
    value: dropValue,
    kind: enemy.kind
  });

  if (enemy.kind === "brute") {
    state.bossRewardChoices = pickUniqueRewards(BOSS_REWARD_IDS).slice(0, 2);
    state.prompt = "Boss cinders are still hot. Claim a trophy.";
  }
}

function applyBossReward(state: GameState, rewardId: BossRewardId) {
  if (rewardId === "forge") {
    state.relics.edge += 1;
    state.upgrades.bag.level += 1;
    state.upgrades.bag.cost = Math.ceil(
      UPGRADE_BASE_COST.bag * Math.pow(UPGRADE_GROWTH.bag, state.upgrades.bag.level)
    );
    return;
  }

  if (rewardId === "feast") {
    state.upgrades.heart.level += 1;
    state.upgrades.heart.cost = Math.ceil(
      UPGRADE_BASE_COST.heart * Math.pow(UPGRADE_GROWTH.heart, state.upgrades.heart.level)
    );
    state.player.maxHp += 1;
    state.player.hp = state.player.maxHp;
    return;
  }

  if (rewardId === "rush") {
    state.upgrades.boots.level += 1;
    state.upgrades.boots.cost = Math.ceil(
      UPGRADE_BASE_COST.boots * Math.pow(UPGRADE_GROWTH.boots, state.upgrades.boots.level)
    );
    state.relics.tempo += 1;
    return;
  }

  state.upgrades.magnet.level += 1;
  state.upgrades.magnet.cost = Math.ceil(
    UPGRADE_BASE_COST.magnet * Math.pow(UPGRADE_GROWTH.magnet, state.upgrades.magnet.level)
  );
  state.bank += 12;
  state.saved += 12;
}

function chargeMending(state: GameState) {
  if (state.relics.mending <= 0 || state.player.hp >= state.player.maxHp) {
    return;
  }

  state.mendingCharge += state.relics.mending;
  while (state.mendingCharge >= 4 && state.player.hp < state.player.maxHp) {
    state.mendingCharge -= 4;
    state.player.hp += 1;
    state.events.push({
      type: "heal",
      amount: 1
    });
  }
}

function getHoardBonus(state: GameState) {
  if (state.majorRelics.hoard <= 0) {
    return 0;
  }

  return Math.floor(state.carried / 5) * state.majorRelics.hoard;
}

function evaluateNightBonuses(stats: NightStats) {
  const notes: string[] = [];

  if (stats.hitsTaken === 0) {
    notes.push("No-hit +1 reroll");
  }

  if (stats.biggestDeposit >= BIG_DEPOSIT_THRESHOLD) {
    notes.push(`Big bank +1 reroll (${stats.biggestDeposit})`);
  }

  if (stats.kills >= MANY_KILLS_THRESHOLD) {
    notes.push(`Hunter +1 reroll (${stats.kills} kills)`);
  }

  return notes;
}

function hasBossAlive(state: GameState) {
  return state.enemies.some((enemy) => enemy.kind === "brute");
}

function getPlayerPowerTier(state: GameState) {
  const powerScore =
    state.player.attackDamage * 2.1 +
    state.player.maxHp * 0.95 +
    state.upgrades.heart.level * 0.5 +
    state.upgrades.bag.level * 0.35 +
    state.relics.edge * 0.5;

  if (powerScore >= 13) {
    return 3;
  }

  if (powerScore >= 10) {
    return 2;
  }

  if (powerScore >= 7.2) {
    return 1;
  }

  return 0;
}

function fireProjectile(state: GameState, enemy: EnemyState, dirX: number, dirY: number) {
  const speed = 66 + state.night * 2.2;
  const spread = randomInRange(-0.12, 0.12);
  const cos = Math.cos(spread);
  const sin = Math.sin(spread);
  const fireX = dirX * cos - dirY * sin;
  const fireY = dirX * sin + dirY * cos;

  state.projectiles.push({
    id: state.nextId++,
    x: enemy.x + fireX * 8,
    y: enemy.y + fireY * 8,
    vx: fireX * speed,
    vy: fireY * speed,
    radius: 4,
    ttlMs: 2400
  });
  state.events.push({
    type: "projectileFire",
    x: enemy.x,
    y: enemy.y
  });
}

function rollRewardChoices<T extends RewardId>(
  pool: readonly T[],
  previousChoices: readonly RewardId[] = []
) {
  let result = pickUniqueRewards(pool);

  if (previousChoices.length === result.length) {
    const previousSet = new Set(previousChoices);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (result.some((choice) => !previousSet.has(choice))) {
        break;
      }
      result = pickUniqueRewards(pool);
    }
  }

  return result;
}

function pickUniqueRewards<T extends RewardId>(pool: readonly T[]) {
  const shuffled = [...pool];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    const current = shuffled[index];
    shuffled[index] = shuffled[swapIndex];
    shuffled[swapIndex] = current;
  }

  return shuffled.slice(0, 3);
}

function createNightStats(): NightStats {
  return {
    hitsTaken: 0,
    biggestDeposit: 0,
    kills: 0
  };
}

function createDefaultBlessings(): Record<BlessingId, number> {
  return {
    edge: 0,
    tempo: 0,
    reach: 0,
    scavenge: 0,
    mending: 0
  };
}

function createDefaultMajorRelics(): Record<MajorRelicId, number> {
  return {
    hearth: 0,
    vault: 0,
    hoard: 0,
    ward: 0,
    chain: 0
  };
}

function separateEnemies(enemies: EnemyState[]) {
  for (let left = 0; left < enemies.length; left += 1) {
    for (let right = left + 1; right < enemies.length; right += 1) {
      const first = enemies[left];
      const second = enemies[right];
      const gapX = second.x - first.x;
      const gapY = second.y - first.y;
      const gap = Math.max(0.001, Math.hypot(gapX, gapY));
      const targetGap = 13 * ((first.sizeScale + second.sizeScale) * 0.5);
      if (gap > targetGap) {
        continue;
      }

      const push = (targetGap - gap) * 0.28;
      const dirX = gapX / gap;
      const dirY = gapY / gap;
      first.x -= dirX * push;
      first.y -= dirY * push;
      second.x += dirX * push;
      second.y += dirY * push;
    }
  }
}

function distance(ax: number, ay: number, bx: number, by: number) {
  return Math.hypot(ax - bx, ay - by);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function randomInRange(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function nextScatterValue(remaining: number): 1 | 2 | 3 {
  if (remaining >= 3 && Math.random() > 0.82) {
    return 3;
  }

  if (remaining >= 2 && Math.random() > 0.56) {
    return 2;
  }

  return 1;
}

function formatDecimal(value: number) {
  return value.toFixed(1).replace(/\.0$/, "");
}

function parseUpgrade(value: unknown, fallbackCost: number): UpgradeState {
  if (!isRecord(value)) {
    return {
      level: 0,
      cost: fallbackCost
    };
  }

  return {
    level: Math.max(0, Math.floor(numberOr(value.level, 0))),
    cost: Math.max(1, Math.floor(numberOr(value.cost, fallbackCost)))
  };
}

function parseCrystals(value: unknown): CrystalState[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!isRecord(entry)) {
      return [];
    }

    return [
      {
        id: Math.max(1, Math.floor(numberOr(entry.id, 1))),
        x: clamp(numberOr(entry.x, BASE_POSITION.x), 8, GAME_WIDTH - 8),
        y: clamp(numberOr(entry.y, BASE_POSITION.y), 8, GAME_HEIGHT - 8),
        value: parseCrystalValue(entry.value)
      }
    ];
  });
}

function parseEnemies(value: unknown): EnemyState[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!isRecord(entry)) {
      return [];
    }

    const kind: EnemyKind = entry.kind === "skitter"
      ? "skitter"
      : entry.kind === "brute"
        ? "brute"
        : entry.kind === "spitter"
          ? "spitter"
          : entry.kind === "fiend"
            ? "fiend"
            : entry.kind === "warden"
              ? "warden"
              : entry.kind === "reaper"
                ? "reaper"
          : "slime";
    const maxHp = kind === "skitter"
      ? 3
      : kind === "brute"
        ? Math.max(12, numberOr(entry.maxHp, 14))
        : kind === "fiend"
          ? Math.max(5, numberOr(entry.maxHp, 6))
          : kind === "warden"
            ? Math.max(9, numberOr(entry.maxHp, 11))
            : kind === "reaper"
              ? Math.max(7, numberOr(entry.maxHp, 9))
        : kind === "spitter"
          ? Math.max(4, numberOr(entry.maxHp, 6))
        : 2;

    return [
      {
        id: Math.max(1, Math.floor(numberOr(entry.id, 1))),
        kind,
        x: clamp(numberOr(entry.x, BASE_POSITION.x), WORLD_MARGIN, GAME_WIDTH - WORLD_MARGIN),
        y: clamp(numberOr(entry.y, BASE_POSITION.y), WORLD_MARGIN, GAME_HEIGHT - WORLD_MARGIN),
        vx: numberOr(entry.vx, 0),
        vy: numberOr(entry.vy, 0),
        hp: numberOr(entry.hp, maxHp),
        maxHp,
        hitFlashMs: Math.max(0, numberOr(entry.hitFlashMs, 0)),
        dashTimerMs: Math.max(0, numberOr(entry.dashTimerMs, 0)),
        dashTimeMs: Math.max(0, numberOr(entry.dashTimeMs, 0)),
        dashX: numberOr(entry.dashX, 0),
        dashY: numberOr(entry.dashY, 0),
        shotCooldownMs: Math.max(0, numberOr(entry.shotCooldownMs, 0)),
        eliteLevel: Math.max(0, Math.floor(numberOr(entry.eliteLevel, 0))),
        sizeScale: Math.max(
          1,
          numberOr(
            entry.sizeScale,
            kind === "brute"
              ? 1.7
              : kind === "spitter"
                ? 1.04
                : kind === "fiend"
                  ? 1.12
                  : kind === "warden"
                    ? 1.3
                    : kind === "reaper"
                      ? 1.18
                      : 1
          )
        )
      }
    ];
  });
}

function parseProjectiles(value: unknown): ProjectileState[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (!isRecord(entry)) {
      return [];
    }

    return [{
      id: Math.max(1, Math.floor(numberOr(entry.id, 1))),
      x: clamp(numberOr(entry.x, BASE_POSITION.x), WORLD_MARGIN - 8, GAME_WIDTH - WORLD_MARGIN + 8),
      y: clamp(numberOr(entry.y, BASE_POSITION.y), WORLD_MARGIN - 8, GAME_HEIGHT - WORLD_MARGIN + 8),
      vx: numberOr(entry.vx, 0),
      vy: numberOr(entry.vy, 0),
      radius: Math.max(2, numberOr(entry.radius, 4)),
      ttlMs: Math.max(0, numberOr(entry.ttlMs, 0))
    }];
  });
}

function parseBlessings(value: unknown): Record<BlessingId, number> {
  if (!isRecord(value)) {
    return createDefaultBlessings();
  }

  return {
    edge: Math.max(0, Math.floor(numberOr(value.edge, 0))),
    tempo: Math.max(0, Math.floor(numberOr(value.tempo, 0))),
    reach: Math.max(0, Math.floor(numberOr(value.reach, 0))),
    scavenge: Math.max(0, Math.floor(numberOr(value.scavenge, 0))),
    mending: Math.max(0, Math.floor(numberOr(value.mending, 0)))
  };
}

function parseMajorRelics(value: unknown): Record<MajorRelicId, number> {
  if (!isRecord(value)) {
    return createDefaultMajorRelics();
  }

  return {
    hearth: Math.max(0, Math.floor(numberOr(value.hearth, 0))),
    vault: Math.max(0, Math.floor(numberOr(value.vault, 0))),
    hoard: Math.max(0, Math.floor(numberOr(value.hoard, 0))),
    ward: Math.max(0, Math.floor(numberOr(value.ward, 0))),
    chain: Math.max(0, Math.floor(numberOr(value.chain, 0)))
  };
}

function parseRewardChoices(value: unknown): RewardId[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const parsed = value.filter(isRewardId);
  return Array.from(new Set(parsed)).slice(0, 3);
}

function parseBossRewardChoices(value: unknown): BossRewardId[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const parsed = value.filter(isBossRewardId);
  return Array.from(new Set(parsed)).slice(0, 2);
}

function parseRewardTier(value: unknown): RewardTier | null {
  return value === "blessing" || value === "major" ? value : null;
}

function parseRewardBonusNotes(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => (typeof entry === "string" ? [entry] : [])).slice(0, 3);
}

function parseCrystalValue(value: unknown): 1 | 2 | 3 {
  if (value === 3) {
    return 3;
  }

  if (value === 2) {
    return 2;
  }

  return 1;
}

function isMajorRelicId(value: RewardId): value is MajorRelicId {
  return value === "hearth" ||
    value === "vault" ||
    value === "hoard" ||
    value === "ward" ||
    value === "chain";
}

function isBossRewardId(value: RewardId | unknown): value is BossRewardId {
  return value === "forge" ||
    value === "feast" ||
    value === "rush" ||
    value === "magnet";
}

function isRewardId(value: unknown): value is RewardId {
  return value === "edge" ||
    value === "tempo" ||
    value === "reach" ||
    value === "scavenge" ||
    value === "mending" ||
    value === "hearth" ||
    value === "vault" ||
    value === "hoard" ||
    value === "ward" ||
    value === "chain" ||
    value === "forge" ||
    value === "feast" ||
    value === "rush" ||
    value === "magnet";
}

function isGameStatus(value: unknown): value is GameState["status"] {
  return value === "title" || value === "playing" || value === "gameover";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function numberOr(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
