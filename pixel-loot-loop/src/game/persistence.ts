import {
  createGameState,
  restoreGameState,
  serializeGameState,
  type GameState,
  type GameStateSnapshot
} from "./state";

const STORAGE_KEY = "pixel-loot-loop-save-v1";

export interface PlayerProfile {
  bestSaved: number;
  totalRuns: number;
  muted: boolean;
}

interface PersistedEnvelope {
  version: 1;
  profile: PlayerProfile;
  savedAt: number;
  state: GameStateSnapshot;
}

export interface LoadedSession {
  profile: PlayerProfile;
  savedAt: number;
  state: GameState;
}

export function createDefaultProfile(): PlayerProfile {
  return {
    bestSaved: 0,
    totalRuns: 0,
    muted: false
  };
}

export function loadPersistedSession(): LoadedSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<PersistedEnvelope>;
    const state = restoreGameState(parsed.state);

    if (!state) {
      return null;
    }

    const profile = restoreProfile(parsed.profile);
    profile.bestSaved = Math.max(profile.bestSaved, state.saved);

    return {
      profile,
      savedAt: asNumber(parsed.savedAt, Date.now()),
      state
    };
  } catch {
    return null;
  }
}

export function savePersistedSession(state: GameState, profile: PlayerProfile) {
  try {
    const envelope: PersistedEnvelope = {
      version: 1,
      profile: {
        bestSaved: Math.max(profile.bestSaved, state.saved),
        totalRuns: Math.max(0, Math.floor(profile.totalRuns)),
        muted: profile.muted
      },
      savedAt: Date.now(),
      state: serializeGameState(state)
    };

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(envelope));
    return envelope.savedAt;
  } catch {
    return null;
  }
}

export function clearPersistedSession() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
}

export function createFreshSession() {
  return {
    profile: createDefaultProfile(),
    state: createGameState()
  };
}

function restoreProfile(value: unknown): PlayerProfile {
  if (!isRecord(value)) {
    return createDefaultProfile();
  }

  return {
    bestSaved: Math.max(0, Math.floor(asNumber(value.bestSaved, 0))),
    totalRuns: Math.max(0, Math.floor(asNumber(value.totalRuns, 0))),
    muted: Boolean(value.muted)
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asNumber(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
