type Tone = { frequency: number; endFrequency?: number; duration: number; type?: OscillatorType; gain?: number };

export class Soundscape {
  private context?: AudioContext;
  private muted = false;

  get isMuted(): boolean { return this.muted; }

  toggle(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  async warm(): Promise<void> {
    if (this.muted) return;
    const ContextClass = window.AudioContext;
    if (!ContextClass) return;
    this.context ??= new ContextClass();
    if (this.context.state === 'suspended') await this.context.resume();
  }

  play(kind: 'start' | 'move' | 'hit' | 'perfect' | 'fail' | 'record' | 'pause'): void {
    if (this.muted || !this.context || this.context.state !== 'running') return;
    const patterns: Record<typeof kind, Tone[]> = {
      start: [{ frequency: 392, endFrequency: 523, duration: 0.22, type: 'sine', gain: 0.048 }],
      move: [{ frequency: 170, endFrequency: 143, duration: 0.075, type: 'triangle', gain: 0.013 }],
      hit: [{ frequency: 310, endFrequency: 468, duration: 0.16, type: 'triangle', gain: 0.052 }],
      perfect: [
        { frequency: 220, endFrequency: 294, duration: 0.19, type: 'sine', gain: 0.055 },
        { frequency: 523, endFrequency: 784, duration: 0.25, type: 'sine', gain: 0.025 },
      ],
      fail: [{ frequency: 245, endFrequency: 74, duration: 0.28, type: 'sine', gain: 0.052 }],
      record: [
        { frequency: 392, endFrequency: 587, duration: 0.24, type: 'sine', gain: 0.04 },
        { frequency: 523, endFrequency: 784, duration: 0.32, type: 'sine', gain: 0.025 },
      ],
      pause: [{ frequency: 220, endFrequency: 164, duration: 0.16, type: 'sine', gain: 0.026 }],
    };
    patterns[kind].forEach((tone, index) => this.sweep(tone, index * 0.045));
  }

  private sweep(tone: Tone, offset: number): void {
    const context = this.context;
    if (!context) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + offset;
    const end = start + tone.duration;
    oscillator.type = tone.type ?? 'sine';
    oscillator.frequency.setValueAtTime(tone.frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, tone.endFrequency ?? tone.frequency), end);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(tone.gain ?? 0.04, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(end + 0.02);
  }
}
