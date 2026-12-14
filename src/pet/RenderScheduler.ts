export class RenderScheduler {
  private next = 0;
  private activeUntil = 0;
  private restoreAt = 0;
  private ratio = 0;
  engage(now:number) {
    if (now >= this.activeUntil) this.next = 0;
    this.activeUntil = now + 2400;
  }
  wake(now:number) { this.engage(now); this.next = 0; }
  resize(now:number) { this.restoreAt = now+160; this.wake(now); }
  reset() { this.next = 0; }
  due(now:number,active:boolean) {
    if (active) this.engage(now);
    if (now + 1 < this.next) return false;
    const interval = 1000 / (now < this.activeUntil ? 60 : 30);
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
