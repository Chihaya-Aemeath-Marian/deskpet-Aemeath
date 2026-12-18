import type { LipSyncFrame } from './PmxPetViewer';
import type { TtsSpeakPayload } from '../types';

export class TtsPlayer {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private volume = 1.0;
  private currentSource: AudioBufferSourceNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private rafId = 0;
  private playGen = 0;
  private active = false;
  private onLipSync: (frame: LipSyncFrame) => void;
  private onActiveChange?: (active: boolean) => void;

  constructor(onLipSync: (frame: LipSyncFrame) => void, onActiveChange?: (active: boolean) => void) {
    this.onLipSync = onLipSync;
    this.onActiveChange = onActiveChange;
  }

  private setActive(next: boolean): void {
    if (this.active === next) return;
    this.active = next;
    this.onActiveChange?.(next);
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1));
    if (this.gainNode) {
      this.gainNode.gain.value = this.volume;
    }
  }

  private ensureContext(): AudioContext {
    if (!this.audioCtx) {
      this.audioCtx = new AudioContext();
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.45;
      this.gainNode = this.audioCtx.createGain();
      this.gainNode.gain.value = this.volume;
      // Place gain after analyser so lip-sync stays responsive even at low volume
      this.analyser.connect(this.gainNode);
      this.gainNode.connect(this.audioCtx.destination);
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public stop(): void {
    this.playGen++;
    if (this.currentSource) {
      try {
        this.currentSource.stop();
      } catch {
        // ignore
      }
      this.currentSource.disconnect();
      this.currentSource = null;
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.audioCtx && this.audioCtx.state === 'running') {
      void this.audioCtx.suspend().catch(() => {});
    }
    this.setActive(false);
    this.onLipSync({ level: 0, low: 0, mid: 0, high: 0 });
  }

  public async speak(payload: TtsSpeakPayload): Promise<{ ok: boolean; audioBase64?: string; error?: string }> {
    const res = await window.petAPI.ttsSpeak(payload);
    if (!res.ok || !res.audioBase64) {
      return { ok: false, error: res.error || '音声合成に失敗しました' };
    }

    await this.playBase64(res.audioBase64);
    return { ok: true, audioBase64: res.audioBase64 };
  }

  public async playBase64(audioBase64: string): Promise<void> {
    const binary = atob(audioBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    await this.playAudioBuffer(bytes.buffer);
  }

  public async playAudioBuffer(arrayBuffer: ArrayBuffer): Promise<void> {
    this.stop();
    const gen = this.playGen;
    const ctx = this.ensureContext();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    if (gen !== this.playGen) return;

    return new Promise<void>((resolve) => {
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.connect(this.analyser!);
      this.currentSource = source;
      this.setActive(true);

      source.onended = () => {
        if (this.currentSource === source) {
          this.stop();
        }
        resolve();
      };

      source.start(0);
      this.pumpAnalyser();
    });
  }

  private paused = false;
  public pauseAnalysis(value: boolean) {
    if (value === this.paused) return;
    this.paused = value;
    if (value) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    } else this.pumpAnalyser();
  }

  private pumpAnalyser = (): void => {
    if (this.paused) return;
    if (!this.analyser || !this.freqData || !this.currentSource || !this.audioCtx) return;

    this.analyser.getByteFrequencyData(this.freqData);
    const sampleRate = this.audioCtx.sampleRate;
    const binHz = sampleRate / this.analyser.fftSize;

    const avgBand = (minHz: number, maxHz: number): number => {
      const start = Math.max(0, Math.floor(minHz / binHz));
      const end = Math.min(this.freqData!.length - 1, Math.ceil(maxHz / binHz));
      if (end <= start) return 0;
      let sum = 0;
      for (let i = start; i <= end; i++) {
        sum += this.freqData![i];
      }
      return sum / ((end - start + 1) * 255);
    };

    const low = Math.min(1, avgBand(120, 450) * 2.2);
    const mid = Math.min(1, avgBand(450, 1800) * 2.6);
    const high = Math.min(1, avgBand(1800, 4800) * 3.0);
    const rawLevel = low * 0.35 + mid * 0.5 + high * 0.15;
    const level = rawLevel > 0.04 ? Math.min(1, (rawLevel - 0.04) * 2.4) : 0;

    this.onLipSync({ level, low, mid, high });
    this.rafId = requestAnimationFrame(this.pumpAnalyser);
  };
}
