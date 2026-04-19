type SoundCue =
  | "attack"
  | "collect"
  | "deposit"
  | "enemyDown"
  | "hit"
  | "night"
  | "upgrade"
  | "heal"
  | "gameover"
  | "start";

type ToneSpec = {
  delayMs?: number;
  durationMs: number;
  frequency: number;
  toFrequency?: number;
  gain: number;
  type: OscillatorType;
};

const MASTER_VOLUME = 0.18;

export class AudioController {
  private context: AudioContext | null = null;

  private masterGain: GainNode | null = null;

  private muted = false;

  async unlock() {
    const context = this.ensureContext();

    if (!context || context.state === "running") {
      return;
    }

    await context.resume();
  }

  setMuted(value: boolean) {
    this.muted = value;
    this.applyMute();
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  isMuted() {
    return this.muted;
  }

  playCue(cue: SoundCue) {
    const context = this.ensureContext();

    if (!context || this.muted || context.state !== "running") {
      return;
    }

    const tones = this.getCueTones(cue);
    const startTime = context.currentTime;

    for (const tone of tones) {
      const oscillator = context.createOscillator();
      const gainNode = context.createGain();
      const toneStart = startTime + (tone.delayMs ?? 0) / 1000;
      const toneEnd = toneStart + tone.durationMs / 1000;

      oscillator.type = tone.type;
      oscillator.frequency.setValueAtTime(tone.frequency, toneStart);
      if (tone.toFrequency !== undefined) {
        oscillator.frequency.linearRampToValueAtTime(tone.toFrequency, toneEnd);
      }

      gainNode.gain.setValueAtTime(0.0001, toneStart);
      gainNode.gain.linearRampToValueAtTime(tone.gain, toneStart + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, toneEnd);

      oscillator.connect(gainNode);
      gainNode.connect(this.masterGain!);
      oscillator.start(toneStart);
      oscillator.stop(toneEnd + 0.02);
    }
  }

  private ensureContext() {
    if (this.context) {
      return this.context;
    }

    const ContextCtor = window.AudioContext;

    if (!ContextCtor) {
      return null;
    }

    this.context = new ContextCtor();
    this.masterGain = this.context.createGain();
    this.masterGain.connect(this.context.destination);
    this.applyMute();
    return this.context;
  }

  private applyMute() {
    if (!this.context || !this.masterGain) {
      return;
    }

    const nextGain = this.muted ? 0.0001 : MASTER_VOLUME;
    this.masterGain.gain.cancelScheduledValues(this.context.currentTime);
    this.masterGain.gain.setTargetAtTime(nextGain, this.context.currentTime, 0.015);
  }

  private getCueTones(cue: SoundCue): ToneSpec[] {
    if (cue === "attack") {
      return [
        {
          durationMs: 70,
          frequency: 330,
          toFrequency: 210,
          gain: 0.11,
          type: "sawtooth"
        },
        {
          delayMs: 28,
          durationMs: 90,
          frequency: 460,
          toFrequency: 300,
          gain: 0.08,
          type: "triangle"
        }
      ];
    }

    if (cue === "collect") {
      return [
        {
          durationMs: 85,
          frequency: 720,
          toFrequency: 860,
          gain: 0.12,
          type: "triangle"
        }
      ];
    }

    if (cue === "deposit") {
      return [
        {
          durationMs: 110,
          frequency: 420,
          toFrequency: 540,
          gain: 0.12,
          type: "square"
        },
        {
          delayMs: 80,
          durationMs: 150,
          frequency: 560,
          toFrequency: 780,
          gain: 0.11,
          type: "triangle"
        }
      ];
    }

    if (cue === "hit") {
      return [
        {
          durationMs: 180,
          frequency: 240,
          toFrequency: 90,
          gain: 0.16,
          type: "sawtooth"
        }
      ];
    }

    if (cue === "night") {
      return [
        {
          durationMs: 140,
          frequency: 260,
          toFrequency: 220,
          gain: 0.13,
          type: "square"
        },
        {
          delayMs: 110,
          durationMs: 180,
          frequency: 320,
          toFrequency: 280,
          gain: 0.1,
          type: "triangle"
        }
      ];
    }

    if (cue === "enemyDown") {
      return [
        {
          durationMs: 95,
          frequency: 220,
          toFrequency: 340,
          gain: 0.1,
          type: "square"
        },
        {
          delayMs: 54,
          durationMs: 110,
          frequency: 320,
          toFrequency: 520,
          gain: 0.08,
          type: "triangle"
        }
      ];
    }

    if (cue === "upgrade") {
      return [
        {
          durationMs: 90,
          frequency: 520,
          toFrequency: 660,
          gain: 0.1,
          type: "triangle"
        },
        {
          delayMs: 70,
          durationMs: 130,
          frequency: 700,
          toFrequency: 920,
          gain: 0.09,
          type: "triangle"
        }
      ];
    }

    if (cue === "heal") {
      return [
        {
          durationMs: 120,
          frequency: 480,
          toFrequency: 640,
          gain: 0.08,
          type: "sine"
        }
      ];
    }

    if (cue === "gameover") {
      return [
        {
          durationMs: 180,
          frequency: 300,
          toFrequency: 210,
          gain: 0.13,
          type: "sawtooth"
        },
        {
          delayMs: 150,
          durationMs: 240,
          frequency: 220,
          toFrequency: 120,
          gain: 0.12,
          type: "triangle"
        }
      ];
    }

    return [
      {
        durationMs: 120,
        frequency: 460,
        toFrequency: 600,
        gain: 0.09,
        type: "triangle"
      }
    ];
  }
}
