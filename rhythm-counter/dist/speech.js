// Keep device speech events separate from the number sequence. Some engines
// finish audio without delivering `end`, or leave their queue marked busy.
export class NumberSpeech {
  constructor({synth, Utterance, voice = () => undefined, clock = () => performance.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id), recovered = () => {}}) {
    Object.assign(this, {synth, Utterance, voice, clock, setTimer, clearTimer, recovered});
    this.active = null;
    this.cancelledAt = -Infinity;
  }

  cancel() {
    const task = this.active;
    this.active = null;
    if (task) { task.done = true; this.clearTimer(task.timer); }
    // Avoid cancelling an empty queue: WebKit can apply that cancellation to
    // the next utterance even when it is submitted later from a user gesture.
    if (task || this.synth?.speaking || this.synth?.pending) {
      this.synth?.cancel(); this.cancelledAt = this.clock();
    }
  }

  speak(text, events) {
    if (!this.synth || !this.Utterance) { events.error(); return; }
    if (this.active) this.cancel();
    const utterance = new this.Utterance(text);
    const voice = this.voice();
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || 'zh-CN';
    utterance.rate = 1; utterance.volume = 1;
    const task = {utterance, done:false, started:false, submitted:this.clock(), startTime:0, idleChecks:0, timer:undefined};
    this.active = task; // Retain this exact utterance until it has settled.
    const current = () => !task.done && this.active === task;
    const start = () => {
      if (!current() || task.started) return;
      task.started = true; task.startTime = this.clock(); events.start();
    };
    const finish = (error = false, recover = false) => {
      if (!current()) return;
      // Native end is also evidence that playback started if start was omitted.
      if (!error && !task.started) start();
      task.done = true; this.clearTimer(task.timer); this.active = null;
      if (recover) { this.synth.cancel(); this.cancelledAt = this.clock(); }
      if (error) events.error(); else { if (recover) this.recovered(); events.end(); }
    };
    utterance.onstart = start;
    utterance.onend = () => finish();
    utterance.onerror = () => finish(true);
    const poll = () => {
      if (!current()) return;
      const busy = this.synth.speaking || this.synth.pending;
      if (!task.started && this.synth.speaking) start();
      if (task.started) {
        const elapsed = this.clock() - task.startTime;
        task.idleChecks = busy ? 0 : task.idleChecks + 1;
        // Two idle observations after confirmed playback substitute for a lost
        // end event. A conservative bound also recovers a stuck busy flag; the
        // app only sends short numbers (at most four digits), at normal speed.
        const bound = Math.max(3000, text.length * 700 + 1500);
        if ((!busy && task.idleChecks >= 2 && elapsed >= 600) || elapsed >= bound) { finish(false, true); return; }
      } else if (this.clock() - task.submitted >= 7000) { finish(true, true); return; }
      task.timer = this.setTimer(poll,100);
    };
    const submit = () => {
      if (!current()) return;
      try { if (this.synth.paused) this.synth.resume(); this.synth.speak(utterance); }
      catch { finish(true); return; }
      if (current()) task.timer = this.setTimer(poll,100);
    };
    // Do not put a new utterance in the same turn as a cancel: on iOS the
    // delayed cancellation can otherwise swallow the new utterance.
    const wait = Math.max(0, 100 - (this.clock() - this.cancelledAt));
    if (wait) task.timer = this.setTimer(submit,wait); else submit();
  }
}
