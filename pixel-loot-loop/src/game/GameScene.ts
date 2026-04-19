import Phaser from "phaser";
import { BASE_POSITION, GAME_HEIGHT, GAME_WIDTH, NIGHT_LENGTH_MS, type UpgradeId } from "./constants";
import { AudioController } from "./audio";
import { createPixelTextures } from "./pixelArt";
import {
  createDefaultProfile,
  loadPersistedSession,
  savePersistedSession,
  type PlayerProfile
} from "./persistence";
import {
  buyUpgrade,
  chooseNightReward,
  createGameState,
  getBonusMultiplier,
  getRewardLabel,
  getRewardMeta,
  getUpgradeMeta,
  rerollNightRewards,
  startRun,
  updateGameState,
  type EnemyState,
  type GameEvent,
  type GameState,
  type PlayerInput,
  type RewardId
} from "./state";

export interface HudRefs {
  statusPanel: HTMLElement;
  hudToggleButton: HTMLButtonElement;
  savedValue: HTMLElement;
  bankValue: HTMLElement;
  carryValue: HTMLElement;
  bonusValue: HTMLElement;
  nightValue: HTMLElement;
  stageNightValue: HTMLElement;
  stageTimerValue: HTMLElement;
  bestValue: HTMLElement;
  hpValue: HTMLElement;
  quickSaved: HTMLElement;
  quickCarry: HTMLElement;
  quickBest: HTMLElement;
  hudDetails: HTMLElement;
  saveStatus: HTMLElement;
  controlsHint: HTMLElement;
  promptChip: HTMLElement;
  menuOverlay: HTMLElement;
  menuKicker: HTMLElement;
  menuTitle: HTMLElement;
  menuBody: HTMLElement;
  menuCloseButton: HTMLButtonElement;
  menuBankValue: HTMLElement;
  menuShopSection: HTMLElement;
  menuOptionsSection: HTMLElement;
  menuMuteButton: HTMLButtonElement;
  overlay: HTMLElement;
  overlayKicker: HTMLElement;
  overlayTitle: HTMLElement;
  overlayBody: HTMLElement;
  overlayActions: HTMLElement;
  overlayRewardTools: HTMLElement;
  overlayRewardSummary: HTMLElement;
  overlayRerollButton: HTMLButtonElement;
  overlayChoiceList: HTMLElement;
  overlayButton: HTMLButtonElement;
  overlaySecondaryButton: HTMLButtonElement;
  rewardButtons: HTMLButtonElement[];
  rewardLabels: HTMLElement[];
  rewardMetas: HTMLElement[];
  shopButtons: Record<UpgradeId, HTMLButtonElement>;
  shopMeta: Record<UpgradeId, HTMLElement>;
}

type KeySet = {
  left: Phaser.Input.Keyboard.Key;
  right: Phaser.Input.Keyboard.Key;
  up: Phaser.Input.Keyboard.Key;
  down: Phaser.Input.Keyboard.Key;
  a: Phaser.Input.Keyboard.Key;
  d: Phaser.Input.Keyboard.Key;
  w: Phaser.Input.Keyboard.Key;
  s: Phaser.Input.Keyboard.Key;
  b: Phaser.Input.Keyboard.Key;
  o: Phaser.Input.Keyboard.Key;
  h: Phaser.Input.Keyboard.Key;
  space: Phaser.Input.Keyboard.Key;
  esc: Phaser.Input.Keyboard.Key;
};

export class GameScene extends Phaser.Scene {
  private readonly hud: HudRefs;

  private state = createGameState();

  private profile: PlayerProfile = createDefaultProfile();

  private readonly audio = new AudioController();

  private keys!: KeySet;

  private ground!: Phaser.GameObjects.TileSprite;

  private campRing!: Phaser.GameObjects.Arc;

  private campGlow!: Phaser.GameObjects.Ellipse;

  private campFire!: Phaser.GameObjects.Image;

  private playerShadow!: Phaser.GameObjects.Ellipse;

  private playerSprite!: Phaser.GameObjects.Image;

  private dangerOverlay!: Phaser.GameObjects.Rectangle;

  private crystalSprites = new Map<number, Phaser.GameObjects.Image>();

  private enemySprites = new Map<number, Phaser.GameObjects.Image>();

  private projectileSprites = new Map<number, Phaser.GameObjects.Image>();

  private overlayMode: "start" | "resume" | "restart" | "reward" = "start";

  private menuMode: "shop" | "options" | null = null;

  private autosaveElapsedMs = 0;

  private lastSavedAt = 0;

  private saveNotice = "Autosave ready";

  private saveNoticeUntilMs = 0;

  private hudExpanded = false;

  private aimDirectionX = 1;

  private aimDirectionY = 0;

  constructor(hud: HudRefs) {
    super("game");
    this.hud = hud;
  }

  create() {
    const loadedSession = loadPersistedSession();
    if (loadedSession) {
      this.state = loadedSession.state;
      this.profile = loadedSession.profile;
      this.lastSavedAt = loadedSession.savedAt;
      this.setSaveNotice("Save loaded", 2600);
    }

    this.audio.setMuted(this.profile.muted);
    createPixelTextures(this);

    this.keys = this.input.keyboard!.addKeys({
      left: Phaser.Input.Keyboard.KeyCodes.LEFT,
      right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      up: Phaser.Input.Keyboard.KeyCodes.UP,
      down: Phaser.Input.Keyboard.KeyCodes.DOWN,
      a: Phaser.Input.Keyboard.KeyCodes.A,
      d: Phaser.Input.Keyboard.KeyCodes.D,
      w: Phaser.Input.Keyboard.KeyCodes.W,
      s: Phaser.Input.Keyboard.KeyCodes.S,
      b: Phaser.Input.Keyboard.KeyCodes.B,
      o: Phaser.Input.Keyboard.KeyCodes.O,
      h: Phaser.Input.Keyboard.KeyCodes.H,
      space: Phaser.Input.Keyboard.KeyCodes.SPACE,
      esc: Phaser.Input.Keyboard.KeyCodes.ESC
    }) as KeySet;

    this.input.mouse?.disableContextMenu();

    this.ground = this.add
      .tileSprite(GAME_WIDTH * 0.5, GAME_HEIGHT * 0.5, GAME_WIDTH, GAME_HEIGHT, "ground")
      .setScale(1.02);

    this.campGlow = this.add
      .ellipse(BASE_POSITION.x, BASE_POSITION.y + 3, 48, 34, 0xffad56, 0.12)
      .setDepth(1);

    this.campRing = this.add
      .circle(BASE_POSITION.x, BASE_POSITION.y, BASE_POSITION.radius + 4)
      .setStrokeStyle(2, 0xffcf7d, 0.65)
      .setFillStyle(0xff8f55, 0.08)
      .setDepth(2);

    this.campFire = this.add
      .image(BASE_POSITION.x, BASE_POSITION.y - 4, "campfire")
      .setDepth(3)
      .setScale(1.25);

    this.playerShadow = this.add
      .ellipse(this.state.player.x, this.state.player.y + 5, 10, 5, 0x000000, 0.25)
      .setDepth(3);

    this.playerSprite = this.add
      .image(this.state.player.x, this.state.player.y, "player")
      .setDepth(4);

    this.dangerOverlay = this.add
      .rectangle(GAME_WIDTH * 0.5, GAME_HEIGHT * 0.5, GAME_WIDTH, GAME_HEIGHT, 0x9c1827, 0)
      .setDepth(5.3)
      .setScrollFactor(0);

    this.hud.overlayButton.addEventListener("click", () => {
      void this.audio.unlock();
      if (this.overlayMode === "resume") {
        this.resumeRun();
        return;
      }

      this.startFreshRun();
    });

    this.hud.overlaySecondaryButton.addEventListener("click", () => {
      void this.audio.unlock();
      this.startFreshRun();
    });

    this.hud.rewardButtons.forEach((button, index) => {
      button.addEventListener("click", () => {
        void this.audio.unlock();
        this.chooseReward(index);
      });
    });

    this.hud.overlayRerollButton.addEventListener("click", () => {
      void this.audio.unlock();
      this.handleRewardReroll();
    });

    this.hud.menuCloseButton.addEventListener("click", () => {
      this.closeMenu();
    });

    this.hud.menuMuteButton.addEventListener("click", () => {
      void this.audio.unlock();
      this.profile.muted = this.audio.toggleMuted();
      this.persistNow("Settings saved");
      this.renderHud();
    });

    this.hud.hudToggleButton.addEventListener("click", () => {
      this.toggleHudExpanded();
    });

    for (const [upgradeId, button] of Object.entries(this.hud.shopButtons) as Array<
      [UpgradeId, HTMLButtonElement]
    >) {
      button.addEventListener("click", () => {
        this.handleUpgrade(upgradeId);
      });
    }

    this.input.on("pointerdown", () => {
      void this.audio.unlock();
    });
    this.input.keyboard?.on("keydown", () => {
      void this.audio.unlock();
    });

    window.addEventListener("beforeunload", this.handleBeforeUnload);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);

    this.syncWorld(true);
    this.renderHud();
    this.showInitialOverlay();
  }

  update(_time: number, delta: number) {
    const dt = Math.min(delta, 34);
    this.ground.tilePositionX += 0.015 * dt;
    this.ground.tilePositionY += 0.01 * dt;

    this.campGlow.alpha = 0.08 + Math.sin(this.time.now / 240) * 0.02;
    this.campRing.alpha = 0.48 + Math.sin(this.time.now / 260) * 0.12;
    this.campFire.y = BASE_POSITION.y - 4 + Math.sin(this.time.now / 170) * 0.7;

    this.handleHotkeys();

    if (this.state.status === "playing" && !this.isGameplayPaused()) {
      const input = this.readInput();
      if (input.x !== 0 || input.y !== 0) {
        this.aimDirectionX = input.x;
        this.aimDirectionY = input.y;
      }
      updateGameState(this.state, input, dt);
      this.profile.bestSaved = Math.max(this.profile.bestSaved, this.state.saved);
      this.processEvents(this.state.events);
      this.autosaveElapsedMs += dt;

      if (this.autosaveElapsedMs >= 1200) {
        this.persistNow();
      }
    }

    this.syncWorld(false);
    this.renderHud();
  }

  private startFreshRun() {
    this.profile.totalRuns += 1;
    startRun(this.state);
    this.aimDirectionX = 1;
    this.aimDirectionY = 0;
    this.profile.bestSaved = Math.max(this.profile.bestSaved, this.state.saved);
    this.audio.playCue("start");
    this.persistNow("Fresh run saved");
    this.closeMenu();
    this.hideOverlay();
    this.syncWorld(true);
    this.renderHud();
  }

  private resumeRun() {
    this.audio.playCue("start");
    this.closeMenu();
    this.hideOverlay();
    this.setSaveNotice("Run resumed", 1800);
    this.syncWorld(true);
    this.renderHud();
  }

  private hideOverlay() {
    this.hud.overlay.classList.remove("is-visible");
  }

  private handleUpgrade(upgradeId: UpgradeId) {
    const bought = buyUpgrade(this.state, upgradeId);
    if (!bought) {
      if (!this.state.shopOpen || this.menuMode !== "shop") {
        this.pulsePrompt("Stand in the campfire ring, then tap B to shop.");
      } else {
        this.pulsePrompt("Need more bank for that upgrade.");
      }
      return;
    }

    this.spawnFloatText(
      `${upgradeId.toUpperCase()} +1`,
      BASE_POSITION.x,
      BASE_POSITION.y - 18,
      "#ffe7be"
    );
    this.flashRing(0xffcf7d);
    this.audio.playCue("upgrade");
    this.persistNow("Upgrade saved");
    this.renderHud();
  }

  private readInput(): PlayerInput {
    let x = 0;
    let y = 0;

    if (this.keys.left.isDown || this.keys.a.isDown) {
      x -= 1;
    }
    if (this.keys.right.isDown || this.keys.d.isDown) {
      x += 1;
    }
    if (this.keys.up.isDown || this.keys.w.isDown) {
      y -= 1;
    }
    if (this.keys.down.isDown || this.keys.s.isDown) {
      y += 1;
    }

    const keyboardLength = Math.hypot(x, y);
    if (keyboardLength > 0) {
      return {
        x: x / keyboardLength,
        y: y / keyboardLength,
        aimX: x / keyboardLength,
        aimY: y / keyboardLength,
        attack: this.keys.space.isDown
      };
    }

    return {
      x: 0,
      y: 0,
      aimX: this.aimDirectionX,
      aimY: this.aimDirectionY,
      attack: this.keys.space.isDown
    };
  }

  private syncWorld(force: boolean) {
    this.playerShadow.setPosition(this.state.player.x, this.state.player.y + 5);
    this.playerShadow.alpha = this.state.player.invulnerableMs > 0 ? 0.12 : 0.25;

    this.playerSprite.setPosition(this.state.player.x, this.state.player.y);
    this.playerSprite.alpha = this.state.player.invulnerableMs > 0 && !force ? 0.55 : 1;

    this.playerSprite.setFlipX(this.aimDirectionX < -0.2);
    this.dangerOverlay.alpha = this.getDangerOverlayAlpha();

    this.reconcileCrystals();
    this.reconcileEnemies();
    this.reconcileProjectiles();
  }

  private reconcileCrystals() {
    const activeIds = new Set(this.state.crystals.map((crystal) => crystal.id));

    for (const crystal of this.state.crystals) {
      let sprite = this.crystalSprites.get(crystal.id);

      if (!sprite) {
        sprite = this.add.image(crystal.x, crystal.y, this.crystalTexture(crystal.value));
        sprite.setDepth(3.2);
        this.crystalSprites.set(crystal.id, sprite);
      }

      sprite.setTexture(this.crystalTexture(crystal.value));
      sprite.setPosition(crystal.x, crystal.y);
      const bob = Math.sin((this.time.now + crystal.id * 41) / 200) * 0.8;
      sprite.y += bob;
    }

    for (const [id, sprite] of this.crystalSprites) {
      if (activeIds.has(id)) {
        continue;
      }
      sprite.destroy();
      this.crystalSprites.delete(id);
    }
  }

  private reconcileEnemies() {
    const activeIds = new Set(this.state.enemies.map((enemy) => enemy.id));

    for (const enemy of this.state.enemies) {
      let sprite = this.enemySprites.get(enemy.id);

      if (!sprite) {
        sprite = this.add.image(enemy.x, enemy.y, this.enemyTexture(enemy));
        sprite.setDepth(3.6);
        this.enemySprites.set(enemy.id, sprite);
      }

      sprite.setTexture(this.enemyTexture(enemy));
      sprite.setPosition(enemy.x, enemy.y);
      sprite.setFlipX(enemy.vx < 0);
      sprite.setScale(enemy.sizeScale);
      if (enemy.hitFlashMs > 0) {
        sprite.setTint(0xfff0b8);
      } else if (enemy.eliteLevel > 0) {
        sprite.setTint(enemy.kind === "brute" ? 0xffd49a : 0xcfe1ff);
      } else {
        sprite.clearTint();
      }
    }

    for (const [id, sprite] of this.enemySprites) {
      if (activeIds.has(id)) {
        continue;
      }
      sprite.destroy();
      this.enemySprites.delete(id);
    }
  }

  private reconcileProjectiles() {
    const activeIds = new Set(this.state.projectiles.map((projectile) => projectile.id));

    for (const projectile of this.state.projectiles) {
      let sprite = this.projectileSprites.get(projectile.id);

      if (!sprite) {
        sprite = this.add.image(projectile.x, projectile.y, "spit");
        sprite.setDepth(3.4);
        this.projectileSprites.set(projectile.id, sprite);
      }

      sprite.setPosition(projectile.x, projectile.y);
      sprite.setAngle(Phaser.Math.RadToDeg(Math.atan2(projectile.vy, projectile.vx)));
    }

    for (const [id, sprite] of this.projectileSprites) {
      if (activeIds.has(id)) {
        continue;
      }
      sprite.destroy();
      this.projectileSprites.delete(id);
    }
  }

  private processEvents(events: GameEvent[]) {
    for (const event of events) {
      if (event.type === "collect") {
        this.audio.playCue("collect");
        this.spawnBurst(event.x, event.y, 4, 0x9fe9ff);
        this.spawnFloatText(`+${event.value}`, event.x, event.y - 6, "#9fe9ff");
        continue;
      }

      if (event.type === "attack") {
        this.audio.playCue("attack");
        this.spawnAttackWave(event);
        continue;
      }

      if (event.type === "projectileFire") {
        this.spawnBurst(event.x, event.y, 5, 0x68a4ff);
        continue;
      }

      if (event.type === "deposit") {
        this.audio.playCue("deposit");
        this.spawnBurst(event.x, event.y, 12, 0xffd07d);
        this.spawnFloatText(`BANK +${event.value}`, event.x, event.y - 10, "#ffe7be");
        this.cameras.main.shake(100, 0.0026);
        this.flashRing(0xffd07d);
        this.persistNow();
        continue;
      }

      if (event.type === "hit") {
        this.audio.playCue("hit");
        this.spawnBurst(event.x, event.y, 10, 0xff7589);
        this.spawnFloatText(
          event.lost > 0 ? `-${event.lost}` : "OUCH",
          event.x,
          event.y - 12,
          "#ffb8c3"
        );
        this.cameras.main.shake(120, 0.004);
        continue;
      }

      if (event.type === "wardBlock") {
        this.audio.playCue("heal");
        this.spawnBurst(event.x, event.y, 10, 0x7dfdd1);
        this.spawnFloatText("WARD", event.x, event.y - 12, "#7dfdd1");
        this.flashRing(0x7dfdd1);
        continue;
      }

      if (event.type === "night") {
        this.audio.playCue("night");
        this.spawnCenterToast(`NIGHT ${event.night}`);
        this.persistNow("Night saved");
        continue;
      }

      if (event.type === "reward") {
        this.showRewardSelection(event.night);
        this.persistNow(event.tier === "major" ? "Relic ready" : "Blessing ready");
        continue;
      }

      if (event.type === "bossSpawn") {
        this.audio.playCue("night");
        this.spawnCenterToast(`BOSS NIGHT ${event.night}`);
        this.spawnBurst(GAME_WIDTH * 0.5, 26, 16, 0xff8f55);
        this.cameras.main.shake(200, 0.0034);
        continue;
      }

      if (event.type === "enemyDown") {
        this.audio.playCue("enemyDown");
        this.spawnBurst(event.x, event.y, event.kind === "skitter" ? 12 : 9, 0xffc861);
        this.spawnFloatText(
          event.kind === "brute" ? `BOSS DOWN +${event.value}` : `DROP +${event.value}`,
          event.x,
          event.y - 10,
          "#ffe7be"
        );
        this.cameras.main.shake(70, 0.0016);
        if (event.kind === "brute" && this.state.bossRewardChoices.length > 0) {
          this.showRewardSelection(this.state.night);
          this.persistNow("Boss trophy ready");
        }
        continue;
      }

      if (event.type === "upgrade") {
        this.spawnCenterToast(`${event.label} tuned`);
        continue;
      }

      if (event.type === "relic") {
        this.audio.playCue("upgrade");
        this.flashRing(0x7dfdd1);
        this.spawnCenterToast(`${event.label} lit`);
        continue;
      }

      if (event.type === "heal") {
        this.audio.playCue("heal");
        this.spawnFloatText("HEAL +1", BASE_POSITION.x, BASE_POSITION.y - 12, "#7dfdd1");
        continue;
      }

      if (event.type === "gameover") {
        this.profile.bestSaved = Math.max(this.profile.bestSaved, event.saved);
        this.audio.playCue("gameover");
        this.persistNow("Run saved");
        this.showGameOver(event.saved, event.nights);
      }
    }

    events.length = 0;
  }

  private renderHud() {
    this.hud.savedValue.textContent = `${this.state.saved}`;
    this.hud.bankValue.textContent = `${this.state.bank}`;
    this.hud.carryValue.textContent = `${this.state.carried} / ${this.state.player.bagCapacity}`;
    this.hud.bonusValue.textContent = `x${getBonusMultiplier(this.state).toFixed(1)}`;
    this.hud.nightValue.textContent = `${this.state.night}`;
    this.hud.stageNightValue.textContent = `Night ${this.state.night}`;
    this.hud.stageTimerValue.textContent = `${this.getNightSecondsRemaining()}s left`;
    this.hud.bestValue.textContent = `${this.profile.bestSaved}`;
    this.hud.hpValue.textContent = `HP ${this.state.player.hp}/${this.state.player.maxHp}`;
    this.hud.quickSaved.textContent = `Saved ${this.state.saved}`;
    this.hud.quickCarry.textContent = `Carry ${this.state.carried} / ${this.state.player.bagCapacity}`;
    this.hud.quickBest.textContent = `Best ${this.profile.bestSaved}`;
    this.hud.hudToggleButton.textContent = this.hudExpanded ? "Hide HUD" : "Show HUD";
    this.hud.menuBankValue.textContent = `${this.state.bank} shards`;
    this.hud.saveStatus.textContent = this.describeSaveStatus();
    this.hud.promptChip.textContent = this.state.prompt;
    this.hud.controlsHint.textContent = this.describeControlsHint();
    this.hud.menuMuteButton.textContent = this.audio.isMuted() ? "Sound: Off" : "Sound: On";
    this.hud.menuMuteButton.setAttribute("aria-pressed", String(this.audio.isMuted()));
    this.hud.statusPanel.classList.toggle("is-expanded", this.hudExpanded);
    this.hud.statusPanel.classList.toggle("is-collapsed", !this.hudExpanded);
    this.hud.hudDetails.hidden = !this.hudExpanded;

    for (const [upgradeId, button] of Object.entries(this.hud.shopButtons) as Array<
      [UpgradeId, HTMLButtonElement]
    >) {
      const canAfford = this.state.bank >= this.state.upgrades[upgradeId].cost;
      button.disabled =
        !this.state.shopOpen ||
        this.state.status !== "playing" ||
        this.menuMode !== "shop";
      button.dataset.affordable = canAfford ? "true" : "false";
      this.hud.shopMeta[upgradeId].textContent = getUpgradeMeta(this.state, upgradeId);
    }
  }

  private showInitialOverlay() {
    if (this.state.bossRewardChoices.length > 0 || this.state.rewardChoices.length > 0) {
      this.showRewardSelection(this.state.rewardNight || this.state.night);
      return;
    }

    if (this.state.status === "playing") {
      this.showResume();
      return;
    }

    if (this.state.status === "gameover") {
      this.showGameOver(this.state.saved, this.state.night);
      return;
    }

    this.showTitle();
  }

  private showTitle() {
    this.overlayMode = "start";
    this.hud.overlay.classList.add("is-visible");
    this.hud.overlayActions.hidden = false;
    this.hud.overlayRewardTools.hidden = true;
    this.hud.overlayChoiceList.hidden = true;
    this.hud.overlayButton.hidden = false;
    this.hud.overlayKicker.textContent = "Campfire ready";
    this.hud.overlayTitle.textContent = "Pixel Loot Loop";
    this.hud.overlayBody.textContent =
      "Move with WASD or the arrow keys. Hold Space for ember waves, cash shards at the fire, choose a blessing each night, and claim a major relic every third night.";
    this.hud.overlayButton.textContent = "Start run";
    this.hud.overlaySecondaryButton.hidden = true;
  }

  private showResume() {
    this.overlayMode = "resume";
    this.hud.overlay.classList.add("is-visible");
    this.hud.overlayActions.hidden = false;
    this.hud.overlayRewardTools.hidden = true;
    this.hud.overlayChoiceList.hidden = true;
    this.hud.overlayButton.hidden = false;
    this.hud.overlayKicker.textContent = "Save loaded";
    this.hud.overlayTitle.textContent = `Resume Night ${this.state.night}`;
    this.hud.overlayBody.textContent = `You were carrying ${this.state.carried} shards with ${this.state.player.hp}/${this.state.player.maxHp} HP. Resume right where you left off, or wipe it for a clean run.`;
    this.hud.overlayButton.textContent = "Resume run";
    this.hud.overlaySecondaryButton.hidden = false;
    this.hud.overlaySecondaryButton.textContent = "New run";
  }

  private showGameOver(saved: number, nights: number) {
    this.overlayMode = "restart";
    this.hud.overlay.classList.add("is-visible");
    this.hud.overlayActions.hidden = false;
    this.hud.overlayRewardTools.hidden = true;
    this.hud.overlayChoiceList.hidden = true;
    this.hud.overlayButton.hidden = false;
    this.hud.overlayKicker.textContent = "Run over";
    this.hud.overlayTitle.textContent = `Saved ${saved}`;
    this.hud.overlayBody.textContent = `You held out through night ${nights}. Cash in a cleaner route, spend earlier at the fire, and push for a greedier multiplier on the next run.`;
    this.hud.overlayButton.textContent = "Run again";
    this.hud.overlaySecondaryButton.hidden = true;
  }

  private showRewardSelection(night: number) {
    const isBossReward = this.state.bossRewardChoices.length > 0;
    const rewardTier = this.state.rewardTier ?? "blessing";
    const isMajorReward = rewardTier === "major";
    const rerolls = this.state.rewardRerolls;
    const notes = this.state.rewardBonusNotes;
    const rewardChoices = isBossReward ? this.state.bossRewardChoices : this.state.rewardChoices;

    this.overlayMode = "reward";
    this.hud.overlay.classList.add("is-visible");
    this.hud.overlayActions.hidden = true;
    this.hud.overlayRewardTools.hidden = isBossReward;
    this.hud.overlayChoiceList.hidden = false;
    this.hud.overlayButton.hidden = true;
    this.hud.overlaySecondaryButton.hidden = true;
    this.hud.overlayKicker.textContent = isBossReward ? `Boss Night ${night}` : `Night ${night} survived`;
    this.hud.overlayTitle.textContent = isBossReward
      ? "Choose 1 Boss Trophy"
      : isMajorReward
        ? "Choose 1 Major Relic"
        : "Choose 1 Campfire Blessing";
    this.hud.overlayBody.textContent = isBossReward
      ? "The brute dropped a rare trophy. Pick one heavy payoff before the swarm starts moving again."
      : isMajorReward
        ? "Every third night the fire offers a run-shaping relic. Pick one, then spend any rerolls if the sparks came up cold."
        : "Time freezes here. Pick one ember blessing, and use any rerolls earned from a clean, rich, or bloody night.";
    if (!isBossReward) {
      this.hud.overlayRewardSummary.textContent = notes.length > 0
        ? `Rerolls ${rerolls} | ${notes.join(" | ")}`
        : rerolls > 0
          ? `Rerolls ${rerolls} | Clean nights bank extra reshuffles.`
          : "No rerolls banked. Go no-hit, bank big, or rack up kills for more.";
      this.hud.overlayRerollButton.textContent = rerolls > 0
        ? `Reroll (${rerolls})`
        : "No rerolls";
      this.hud.overlayRerollButton.disabled = rerolls <= 0;
    }

    this.hud.rewardButtons.forEach((button, index) => {
      const rewardId = rewardChoices[index];
      button.hidden = !rewardId;

      if (!rewardId) {
        return;
      }

      this.hud.rewardLabels[index].textContent = getRewardLabel(rewardId);
      this.hud.rewardMetas[index].textContent = getRewardMeta(this.state, rewardId);
    });
  }

  private handleHotkeys() {
    if (Phaser.Input.Keyboard.JustDown(this.keys.esc)) {
      this.closeMenu();
      return;
    }

    if (this.hud.overlay.classList.contains("is-visible")) {
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.b)) {
      this.toggleMenu("shop");
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.o)) {
      this.toggleMenu("options");
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.h)) {
      this.toggleHudExpanded();
    }
  }

  private pulsePrompt(text: string) {
    this.hud.promptChip.textContent = text;
    this.hud.promptChip.animate(
      [
        { transform: "translateX(-50%) scale(1)" },
        { transform: "translateX(-50%) scale(1.03)" },
        { transform: "translateX(-50%) scale(1)" }
      ],
      {
        duration: 420,
        easing: "ease-out"
      }
    );
  }

  private spawnFloatText(text: string, x: number, y: number, color: string) {
    const label = this.add.text(x, y, text, {
      fontFamily: "Consolas, monospace",
      fontSize: "8px",
      color,
      stroke: "#081119",
      strokeThickness: 3
    });
    label.setOrigin(0.5);
    label.setDepth(6);
    this.tweens.add({
      targets: label,
      y: y - 10,
      alpha: 0,
      duration: 520,
      ease: "Cubic.easeOut",
      onComplete: () => {
        label.destroy();
      }
    });
  }

  private spawnCenterToast(text: string) {
    const toast = this.add.text(GAME_WIDTH * 0.5, 34, text, {
      fontFamily: "Consolas, monospace",
      fontSize: "11px",
      color: "#ffe7be",
      stroke: "#081119",
      strokeThickness: 4
    });
    toast.setOrigin(0.5);
    toast.setDepth(6);
    this.tweens.add({
      targets: toast,
      y: 24,
      alpha: 0,
      duration: 820,
      ease: "Cubic.easeOut",
      onComplete: () => {
        toast.destroy();
      }
    });
  }

  private spawnBurst(x: number, y: number, count: number, tint: number) {
    for (let index = 0; index < count; index += 1) {
      const spark = this.add.image(x, y, "spark").setTint(tint).setDepth(5.8);
      const angle = Math.random() * Math.PI * 2;
      const distance = 6 + Math.random() * 12;
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance,
        alpha: 0,
        scaleX: 0.1,
        scaleY: 0.1,
        duration: 340 + Math.random() * 120,
        ease: "Quad.easeOut",
        onComplete: () => {
          spark.destroy();
        }
      });
    }
  }

  private flashRing(color: number) {
    const flash = this.add
      .circle(BASE_POSITION.x, BASE_POSITION.y, BASE_POSITION.radius + 5)
      .setStrokeStyle(2, color, 0.9)
      .setDepth(5.5);

    this.tweens.add({
      targets: flash,
      scaleX: 1.45,
      scaleY: 1.45,
      alpha: 0,
      duration: 280,
      ease: "Quad.easeOut",
      onComplete: () => {
        flash.destroy();
      }
    });
  }

  private crystalTexture(value: 1 | 2 | 3) {
    if (value === 3) {
      return "crystal-3";
    }

    if (value === 2) {
      return "crystal-2";
    }

    return "crystal-1";
  }

  private enemyTexture(enemy: EnemyState) {
    if (enemy.kind === "skitter") {
      return "skitter";
    }

    if (enemy.kind === "brute") {
      return "brute";
    }

    if (enemy.kind === "spitter") {
      return "spitter";
    }

    if (enemy.kind === "fiend") {
      return "fiend";
    }

    if (enemy.kind === "warden") {
      return "warden";
    }

    if (enemy.kind === "reaper") {
      return "reaper";
    }

    return "slime";
  }

  private spawnAttackWave(event: Extract<GameEvent, { type: "attack" }>) {
    const centerX = event.x + event.dirX * (event.range * 0.48);
    const centerY = event.y + event.dirY * (event.range * 0.48);
    const wave = this.add
      .ellipse(centerX, centerY, event.range * 1.22, event.width * 3.2, 0xffcf7d, 0.18)
      .setAngle(Phaser.Math.RadToDeg(Math.atan2(event.dirY, event.dirX)))
      .setDepth(5.2);

    this.tweens.add({
      targets: wave,
      alpha: 0,
      scaleX: 1.16,
      scaleY: 1.08,
      duration: 140,
      ease: "Quad.easeOut",
      onComplete: () => {
        wave.destroy();
      }
    });
  }

  private toggleMenu(mode: "shop" | "options") {
    if (this.state.status !== "playing") {
      return;
    }

    if (this.menuMode === mode) {
      this.closeMenu();
      return;
    }

    if (mode === "shop" && !this.state.shopOpen) {
      this.pulsePrompt("Shop opens only inside the campfire ring.");
      return;
    }

    this.menuMode = mode;
    this.renderMenu();
    this.hud.menuOverlay.classList.add("is-visible");
    this.persistNow(mode === "shop" ? "Shop paused" : "Options paused");
  }

  private closeMenu() {
    if (this.menuMode === null) {
      return;
    }

    this.menuMode = null;
    this.hud.menuOverlay.classList.remove("is-visible");
    this.setSaveNotice("Run resumed", 1200);
    this.renderHud();
  }

  private renderMenu() {
    if (this.menuMode === "shop") {
      this.hud.menuKicker.textContent = "Run paused";
      this.hud.menuTitle.textContent = "Campfire Shop";
      this.hud.menuBody.textContent =
        "Time freezes while you spend banked shards. The fire ring is safe, so breathe, upgrade, and head back out swinging.";
      this.hud.menuShopSection.hidden = false;
      this.hud.menuOptionsSection.hidden = true;
      this.hud.menuCloseButton.textContent = "Back";
      return;
    }

    this.hud.menuKicker.textContent = "Run paused";
    this.hud.menuTitle.textContent = "Options";
    this.hud.menuBody.textContent =
      "Take a breather. Sound, hotkeys, and the whole night are frozen until you close this panel.";
    this.hud.menuShopSection.hidden = true;
    this.hud.menuOptionsSection.hidden = false;
    this.hud.menuCloseButton.textContent = "Resume";
  }

  private chooseReward(index: number) {
    const wasBossReward = this.state.bossRewardChoices.length > 0;
    const rewardId = (this.state.bossRewardChoices[index] ?? this.state.rewardChoices[index]) as
      | RewardId
      | undefined;
    if (!rewardId) {
      return;
    }

    if (!chooseNightReward(this.state, rewardId)) {
      return;
    }

    this.hideOverlay();
    this.processEvents(this.state.events);
    this.persistNow(wasBossReward ? "Boss trophy claimed" : "Reward chosen");
    this.syncWorld(true);
    this.renderHud();
  }

  private handleRewardReroll() {
    if (!rerollNightRewards(this.state)) {
      return;
    }

    this.audio.playCue("night");
    this.showRewardSelection(this.state.rewardNight || this.state.night);
    this.persistNow("Rewards rerolled");
    this.renderHud();
  }

  private persistNow(notice = "Saved") {
    this.profile.bestSaved = Math.max(this.profile.bestSaved, this.state.saved);
    const savedAt = savePersistedSession(this.state, this.profile);
    this.autosaveElapsedMs = 0;

    if (savedAt === null) {
      this.setSaveNotice("Save blocked", 2500);
      return;
    }

    this.lastSavedAt = savedAt;
    this.setSaveNotice(notice, 1800);
  }

  private setSaveNotice(text: string, durationMs: number) {
    this.saveNotice = text;
    this.saveNoticeUntilMs = this.time.now + durationMs;
  }

  private describeSaveStatus() {
    if (this.time.now < this.saveNoticeUntilMs) {
      return this.saveNotice;
    }

    if (!this.lastSavedAt) {
      return "Autosave ready";
    }

    const secondsAgo = Math.max(1, Math.floor((Date.now() - this.lastSavedAt) / 1000));

    if (secondsAgo < 60) {
      return `Saved ${secondsAgo}s ago`;
    }

    return `Saved ${Math.floor(secondsAgo / 60)}m ago`;
  }

  private readonly handleBeforeUnload = () => {
    this.persistNow("Saved");
  };

  private readonly handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      this.persistNow("Saved");
    }
  };

  private isGameplayPaused() {
    return this.menuMode !== null || this.hud.overlay.classList.contains("is-visible");
  }

  private describeControlsHint() {
    if (this.menuMode === "shop" || this.menuMode === "options") {
      return "Esc Resume | Space Pulse | H HUD";
    }

    if (this.state.shopOpen) {
      return "Safe ring | Space Pulse | B Shop | O Options";
    }

    return "Space Pulse | H HUD | B Shop at fire";
  }

  private getNightSecondsRemaining() {
    const elapsed = this.state.timeMs % NIGHT_LENGTH_MS;
    return Math.max(0, Math.ceil((NIGHT_LENGTH_MS - elapsed) / 1000));
  }

  private getDangerOverlayAlpha() {
    if (this.state.status !== "playing" || this.state.player.hp > 1) {
      return 0;
    }

    return 0.12 + (Math.sin(this.time.now / 110) * 0.5 + 0.5) * 0.16;
  }

  private toggleHudExpanded() {
    this.hudExpanded = !this.hudExpanded;
    this.renderHud();
  }
}
