import { Counter, sequence, chinese } from './engine.js?v=2';
import { NumberSpeech } from './speech.js?v=2';

const $ = id => document.getElementById(id);
const synth = window.speechSynthesis;
let voices = [], auditionToken = 0, auditionTimer, testing = false, invalid = false, lastPulse = '', longShown = false, appliedRange = '';
const rangeSignature = () => ['start','end','step'].map(id => $(id).value).join(',');
let preferences = {};
try { preferences = JSON.parse(localStorage.getItem('rhythm-counter-v1') || '{}'); } catch {}
const message = text => { $('message').textContent = text; $('message').hidden = !text; };
const selectedVoice = () => voices.find(v => v.voiceURI === $('voice').value);
const speech = new NumberSpeech({synth,Utterance:window.SpeechSynthesisUtterance,voice:selectedVoice});
const speak = (text, events) => speech.speak(text,events);

const counter = new Counter({speak, cancel:() => speech.cancel(), change:render});
counter.onError = message;
counter.onLong = () => { if (!longShown) { message('当前数字读得比设定间隔更久，会等它读完再报下一个，避免重叠。可把速度调慢一些。'); longShown = true; } };

function render(state) {
  $('number').textContent = state.current;
  $('number').classList.toggle('long', String(state.current).length > 2);
  $('word').textContent = chinese(state.current);
  $('round').textContent = state.round;
  $('currentLabel').textContent = state.total || state.inFlight ? '当前数字' : '从这里开始';
  $('progress').style.strokeDasharray = `${state.total || state.inFlight ? (state.index + 1) / state.length * 100 : 0} 100`;
  $('status').classList.toggle('running',state.running);
  $('statusText').textContent = state.running ? '正在报数' : state.finished ? '这一轮完成了' : state.total || state.inFlight || lastPulse ? '已暂停 · 随时继续' : '准备好了';
  $('playText').textContent = state.running ? '暂停' : state.finished ? '再数一轮' : state.total || lastPulse ? '继续报数' : '开始报数';
  $('playIcon').textContent = state.running ? 'Ⅱ' : '▶';
  $('play').setAttribute('aria-label', $('playText').textContent);
  $('play').disabled = invalid || !synth;
  $('playHint').textContent = state.running ? '随时暂停，调节速度不会从头开始。' : state.finished ? `已报完 ${state.total} 个数字。` : state.total || lastPulse ? '继续会接着数；中途打断的数字会重报一次。' : '点一下开始，让声音陪你数。';
  for (const id of ['start','end','step']) $(id).disabled = state.running;
  document.querySelectorAll('[data-preset]').forEach(b => b.disabled = state.running);
  $('audition').disabled = state.running || !synth;
  $('editHint').textContent = state.running ? '暂停后可以修改区间；修改会从头开始。' : '改区间会从头开始；也支持倒着数。';
  const key = `${state.round}-${state.index}`;
  if (state.running && state.inFlight && key !== lastPulse) {
    lastPulse = key; $('dial').classList.remove('pulse');
    void $('dial').offsetWidth; $('dial').classList.add('pulse');
  }
}

function save() {
  const settings = {start:Number($('start').value),end:Number($('end').value),step:Number($('step').value),bpm:counter.bpm,loop:counter.loop,voice:$('voice').value};
  try { localStorage.setItem('rhythm-counter-v1',JSON.stringify(settings)); } catch {}
}

function stopAudition() { auditionToken++; clearTimeout(auditionTimer); if (testing) speech.cancel(); testing = false; $('audition').textContent = '▷ 试听'; }

function updateRange() {
  stopAudition();
  try {
    if (['start','end','step'].some(id => $(id).value.trim() === '')) throw new Error('请填好起点、终点和每次增减的数字。');
    const start = Number($('start').value), end = Number($('end').value), step = Number($('step').value);
    const values = sequence(start,end,step);
    appliedRange = rangeSignature();
    invalid = false; lastPulse = ''; longShown = false; counter.reset(values); message('');
    $('rangeSummary').textContent = `${start} → ${values.at(-1)} · 每次${end >= start ? '加' : '减'} ${step}`;
    $('sequencePreview').textContent = values.length <= 6 ? values.map(chinese).join('、') : values.slice(0,5).map(chinese).join('、') + '……' + chinese(values.at(-1));
    if (values.length === 1) $('sequencePreview').textContent += '（起点和终点相同，只会报这一个数）';
    if (values.at(-1) !== end) $('sequencePreview').textContent += `（最后报 ${values.at(-1)}，不超过终点）`;
    document.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('selected',b.dataset.preset === `${start},${end},${step}`));
    save();
  } catch (err) { invalid = true; counter.pause(); $('sequencePreview').textContent = err.message; message(err.message); }
}

function updateSpeed() {
  const bpm = Number($('speed').value); counter.speed(bpm);
  $('bpmValue').textContent = bpm;
  const seconds = Number((60 / bpm).toFixed(2));
  $('interval').textContent = `每 ${seconds} 秒一个数`;
  $('speed').setAttribute('aria-valuetext',`每分钟 ${bpm} 次，每 ${seconds} 秒一个数`);
  $('speed').style.setProperty('--fill',`${(bpm - 6) / 114 * 100}%`);
  document.querySelectorAll('[data-bpm]').forEach(b => b.classList.toggle('selected',Number(b.dataset.bpm) === bpm));
  longShown = false; save();
}

function updateLoop() {
  counter.loop = $('loop').checked;
  $('loopDescription').textContent = counter.loop ? '数到终点，再从起点开始' : '这一轮数完，自动停止';
  save();
}

function loadVoices() {
  const previous = $('voice').value || preferences.voice || '';
  voices = (synth?.getVoices() || []).filter(v => /^(zh|cmn)(-|_|$)/i.test(v.lang)).sort((a,b) => Number(/CN/i.test(b.lang))-Number(/CN/i.test(a.lang)) || Number(b.localService)-Number(a.localService));
  $('voice').replaceChildren(new Option(voices.length ? '自动选择中文声音' : '设备默认中文声音',''));
  for (const voice of voices) $('voice').add(new Option(`${voice.name} · ${voice.lang}`,voice.voiceURI));
  if (voices.some(v => v.voiceURI === previous)) $('voice').value = previous;
  if (!$('voice').value && voices.length) $('voice').value = voices[0].voiceURI;
}

$('play').addEventListener('click',() => {
  stopAudition();
  if (counter.running) counter.pause();
  else {
    // Some mobile number fields defer `change` until after the start tap.
    // Read the visible values before playback, without resetting a paused run
    // when its range has not changed.
    if (rangeSignature() !== appliedRange) updateRange();
    if (invalid) return;
    message(''); loadVoices();
    if (synth?.getVoices().length && !voices.length) { message('这台设备还没有可用的中文语音。请先在系统语音设置中添加中文声音，再打开页面。'); return; }
    if (!invalid) counter.start();
  }
});
$('reset').addEventListener('click',() => { stopAudition(); lastPulse = ''; counter.reset(); message(''); });
$('speed').addEventListener('input',updateSpeed);
$('loop').addEventListener('change',updateLoop);
$('voice').addEventListener('change',() => { stopAudition(); save(); });
for (const id of ['start','end','step']) {
  $(id).addEventListener('input',updateRange);
  $(id).addEventListener('change',() => { if (rangeSignature() !== appliedRange) updateRange(); });
}
document.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click',() => { const values = b.dataset.preset.split(','); ['start','end','step'].forEach((id,i) => $(id).value = values[i]); updateRange(); }));
document.querySelectorAll('[data-bpm]').forEach(b => b.addEventListener('click',() => { $('speed').value = b.dataset.bpm; updateSpeed(); }));
$('audition').addEventListener('click',() => {
  if (testing) { stopAudition(); return; }
  stopAudition(); message(''); loadVoices(); testing = true; $('audition').textContent = '■ 停止试听';
  const token = auditionToken;
  const done = () => { if (token !== auditionToken) return; clearTimeout(auditionTimer); testing = false; $('audition').textContent = '▷ 试听'; };
  const fail = () => { if (token !== auditionToken) return; stopAudition(); message('没有听到中文语音？请检查音量、设备中文声音，或用 Safari / Chrome 打开。'); };
  auditionTimer = setTimeout(fail,10000);
  speak('一，二，三，四，五',{start:() => {},end:done,error:fail});
});
document.addEventListener('visibilitychange',() => { if (document.hidden) { stopAudition(); if (counter.running) { counter.pause(); message('切换应用或锁屏后已自动暂停；回来点“继续报数”即可。'); } } });
document.addEventListener('keydown',event => { if (event.code === 'Space' && event.target === document.body) { event.preventDefault(); $('play').click(); } });

try { sequence(preferences.start,preferences.end,preferences.step); for (const id of ['start','end','step']) $(id).value = preferences[id]; } catch {}
if (Number.isInteger(preferences.bpm) && preferences.bpm >= 6 && preferences.bpm <= 120) $('speed').value = preferences.bpm;
if (typeof preferences.loop === 'boolean') $('loop').checked = preferences.loop;
loadVoices(); synth?.addEventListener('voiceschanged',loadVoices);
updateRange(); updateSpeed(); updateLoop();
if (!synth) message('当前浏览器不支持语音播放，请用 Safari 或 Chrome 打开。');
