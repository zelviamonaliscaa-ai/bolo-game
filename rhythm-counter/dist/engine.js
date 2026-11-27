export function sequence(start, end, step) {
  if (![start, end, step].every(Number.isInteger) || start < 0 || end < 0 || start > 9999 || end > 9999 || step < 1 || step > 9999) throw new Error('请填写 0–9999 的整数，步长至少为 1。');
  if (start !== end && step > Math.abs(end - start)) throw new Error('每次增减超过了整个区间，这样只会重复起点。连续报数请把“每次增减”设为 1。');
  const direction = end >= start ? 1 : -1;
  return Array.from({length: Math.floor(Math.abs(end - start) / step) + 1}, (_, i) => start + i * step * direction);
}

export function chinese(n) {
  if (n === 0) return '零';
  const digits = '零一二三四五六七八九', units = ['', '十', '百', '千'];
  let output = '', zero = false;
  for (let p = 3; p >= 0; p--) {
    const d = Math.floor(n / 10 ** p) % 10;
    if (d) { if (zero) output += '零'; output += digits[d] + units[p]; zero = false; }
    else if (output && n % 10 ** p) zero = true;
  }
  output = output.replace(/^一十/, '十');
  return output.replace(/二百/g, '两百').replace(/二千/g, '两千');
}

export class Counter {
  constructor({speak, cancel, change, clock = () => performance.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id)}) {
    Object.assign(this, {speak, cancel, change, clock, setTimer, clearTimer});
    this.values = sequence(1, 10, 1); this.bpm = 60; this.loop = true;
    this.token = 0; this.total = 0; this.running = false; this.inFlight = false; this.current = 1; this.round = 1; this.index = 0; this.finished = false;
  }
  snapshot() { return {running:this.running, inFlight:this.inFlight, total:this.total, current:this.current, round:this.round, index:this.index, length:this.values.length, finished:this.finished}; }
  emit() { this.change(this.snapshot()); }
  clear() { this.clearTimer(this.timer); this.clearTimer(this.watchdog); }
  pause() { this.running = false; this.token++; this.clear(); this.cancel(); this.inFlight = false; this.emit(); }
  reset(values = this.values) { this.pause(); this.values = values; this.total = 0; this.current = values[0]; this.round = 1; this.index = 0; this.finished = false; this.emit(); }
  start() { if (this.running) return; if (this.finished) this.reset(); this.running = true; this.finished = false; this.emit(); this.next(); }
  speed(bpm) { this.bpm = bpm; if (this.running && !this.inFlight) { this.clearTimer(this.timer); this.schedule(); } }
  schedule() { this.timer = this.setTimer(() => this.next(), Math.max(0, this.lastStart + 60000 / this.bpm - this.clock())); }
  next() {
    if (!this.running) return;
    if (this.inFlight) return;
    if (!this.loop && this.total >= this.values.length) { this.running = false; this.finished = true; this.emit(); return; }
    const token = ++this.token;
    const index = this.total % this.values.length;
    let settled = false, started = false;
    this.inFlight = true;
    const fail = message => { if (token !== this.token) return; this.pause(); this.onError?.(message); };
    this.watchdog = this.setTimer(() => fail('语音没有启动。请检查设备中文语音，再点“继续”。'), 8000);
    this.speak(chinese(this.values[index]), {
      start: () => {
        if (token !== this.token || settled || started) return;
        started = true;
        this.clearTimer(this.watchdog);
        this.watchdog = this.setTimer(() => fail('语音响应超时，已暂停。请再试一次。'), 20000);
        this.lastStart = this.clock(); this.current = this.values[index]; this.index = index; this.round = Math.floor(this.total / this.values.length) + 1; this.emit();
      },
      end: () => {
        if (token !== this.token || !this.running || settled) return;
        settled = true;
        this.clearTimer(this.watchdog); this.total++; this.inFlight = false;
        if (!this.loop && this.total >= this.values.length) { this.running = false; this.finished = true; this.emit(); return; }
        if (this.clock() - this.lastStart > 60000 / this.bpm + 150) this.onLong?.();
        this.emit(); this.schedule();
      },
      error: () => { if (!settled) { settled = true; fail('没有成功播放中文语音。请试试其他声音，或用 Safari / Chrome 打开。'); } }
    });
  }
}
