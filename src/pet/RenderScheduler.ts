import type { TargetFps } from '../types';

export class RenderScheduler {
  private next = 0;
  private activeUntil = 0;
  private restoreAt = 0;
  private ratio = 0;
  private targetFps: TargetFps = 60;
  private gameMode = false;

  setTargetFps(fps: TargetFps) {
    this.targetFps = fps === 30 || fps === 120 ? fps : 60;
    this.next = 0;
  }
  setGameMode(enabled: boolean) {
    if (this.gameMode === enabled) return;
    this.gameMode = enabled;
    this.next = 0;
  }
  engage(now:number) {
    if (now >= this.activeUntil) this.next = 0;
    this.activeUntil = now + 2400;
  }
  wake(now:number) { this.engage(now); this.next = 0; }
  resize(now:number) { this.restoreAt = now+160; this.wake(now); }
  reset() { this.next = 0; }
  due(now:number,active:boolean) {
    if (active) this.engage(now);
    const activeFps = this.gameMode ? 30 : this.targetFps;
    const desired = now < this.activeUntil ? activeFps : Math.min(30, activeFps);
    const tol = desired >= 120 ? 1.5 : desired >= 60 ? 2 : 1;
    if (now + tol < this.next) return false;
    const interval = 1000 / desired;
    this.next = this.next && now-this.next < interval ? this.next+interval : now+interval;
    return true;
  }
  dpr(w:number,h:number,native:number,now:number) {
    const cap = Math.sqrt(1_900_000/(w*h));
    const target = Math.min(now < this.restoreAt ? 1 : Math.min(native,1.5),cap);
    if (this.ratio && this.ratio <= cap && Math.abs(target-this.ratio)<.035 && target!==1) return this.ratio;
    this.ratio = !this.ratio || this.ratio > target ? target : Math.min(target,this.ratio+.1);
    return this.ratio;
  }
}
