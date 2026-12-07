const state = {
  mode: 'zh',
  voice: null,
  speed: Math.min(2, Math.max(0.5, Number(localStorage.getItem('pronunciador_speed')) || 1)),
  result: null,
  audio: null
};

const els = {
  modeBtns: document.querySelectorAll('.mode-btn'),
  inputLabel: document.getElementById('input-label'),
  input: document.getElementById('input-text'),
  analyzeBtn: document.getElementById('analyze-btn'),
  voiceSelect: document.getElementById('voice-select'),
  speedRange: document.getElementById('speed-range'),
  speedValue: document.getElementById('speed-value'),
  status: document.getElementById('status'),
  result: document.getElementById('result'),
  hanzi: document.getElementById('result-hanzi'),
  pinyin: document.getElementById('result-pinyin'),
  translation: document.getElementById('result-translation'),
  playPhrase: document.getElementById('play-phrase'),
  wordsBody: document.getElementById('words-body')
};

const MODES = {
  zh: { label: 'Frase en chino', placeholder: '你好，我叫 María' },
  es: { label: 'Frase en español (se traduce al chino)', placeholder: 'Me gusta mucho esta ciudad' }
};

function setStatus(message, type = 'loading') {
  if (!message) {
    els.status.classList.add('hidden');
    els.status.textContent = '';
    return;
  }
  els.status.textContent = message;
  els.status.className = `status ${type}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function api(path, options) {
  const res = await fetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

async function loadConfig() {
  try {
    const cfg = await api('/api/config');
    els.voiceSelect.innerHTML = cfg.voices
      .map((v) => `<option value="${v.code}" ${v.code === cfg.defaultVoice ? 'selected' : ''}>${v.name} — ${v.description}</option>`)
      .join('');
    state.voice = cfg.defaultVoice;
    if (!cfg.deepseek) setStatus('Falta la API key de DeepSeek en config.json.', 'error');
    else if (!cfg.tts) setStatus('Falta la configuración de Tencent TTS en config.json. El análisis funcionará pero sin audio.', 'error');
  } catch (err) {
    setStatus(err.message, 'error');
  }
}

els.modeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.mode = btn.dataset.mode;
    els.modeBtns.forEach((b) => b.classList.toggle('active', b === btn));
    els.inputLabel.textContent = MODES[state.mode].label;
    els.input.placeholder = MODES[state.mode].placeholder;
    els.input.focus();
  });
});

els.voiceSelect.addEventListener('change', () => {
  state.voice = Number(els.voiceSelect.value);
  if (state.result?.chinese) preloadPhrase();
});

function render(result) {
  state.result = result;
  els.hanzi.textContent = result.chinese;
  els.pinyin.textContent = result.pinyin || '';
  els.translation.textContent = result.translation || '';

  els.wordsBody.innerHTML = result.words
    .map((w, i) => `
      <tr>
        <td class="cell-hanzi">${escapeHtml(w.chinese)}</td>
        <td class="cell-pinyin">${escapeHtml(w.pinyin)}</td>
        <td class="cell-spanish">${escapeHtml(w.spanish)}</td>
        <td><button class="play-btn" data-word-index="${i}" type="button" title="Escuchar">▶</button></td>
      </tr>`)
    .join('');

  els.wordsBody.querySelectorAll('[data-word-index]').forEach((btn) => {
    btn.addEventListener('click', () => playWord(Number(btn.dataset.wordIndex), btn));
  });

  els.result.classList.remove('hidden');
}

async function requestTts(text) {
  const data = await api('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice: state.voice })
  });
  return data.url;
}

function playUrl(url) {
  const audio = new Audio(url);
  audio.playbackRate = state.speed;
  state.audio = audio;
  return audio;
}

async function preloadPhrase() {
  const chinese = state.result?.chinese;
  if (!chinese) return;
  els.playPhrase.disabled = true;
  try {
    const url = await requestTts(chinese);
    els.playPhrase.dataset.url = url;
  } catch (err) {
    setStatus(`Audio no disponible: ${err.message}`, 'error');
  } finally {
    els.playPhrase.disabled = false;
  }
}

async function playPhrase() {
  if (!state.result) return;
  els.playPhrase.disabled = true;
  els.playPhrase.classList.add('playing');
  try {
    let url = els.playPhrase.dataset.url;
    if (!url) {
      url = await requestTts(state.result.chinese);
      els.playPhrase.dataset.url = url;
    }
    const audio = playUrl(url);
    audio.onended = () => els.playPhrase.classList.remove('playing');
    await audio.play();
  } catch (err) {
    els.playPhrase.classList.remove('playing');
    const msg = err?.name === 'NotAllowedError'
      ? 'El navegador bloqueó la reproducción. Vuelve a pulsar el botón.'
      : `Audio no disponible: ${err.message}`;
    setStatus(msg, 'error');
  } finally {
    els.playPhrase.disabled = false;
  }
}

async function playWord(index, btn) {
  const word = state.result?.words?.[index];
  if (!word) return;
  btn.disabled = true;
  try {
    const url = await requestTts(word.chinese);
    const audio = playUrl(url);
    audio.onended = () => btn.classList.remove('playing');
    btn.classList.add('playing');
    await audio.play();
  } catch (err) {
    setStatus(`Audio no disponible: ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
  }
}

async function analyze() {
  const text = els.input.value.trim();
  if (!text) {
    setStatus('Escribe una frase para analizar.', 'error');
    els.input.focus();
    return;
  }

  els.analyzeBtn.disabled = true;
  setStatus(state.mode === 'es' ? 'Traduciendo y analizando con DeepSeek…' : 'Analizando la frase con DeepSeek…', 'loading');
  els.result.classList.add('hidden');
  els.playPhrase.dataset.url = '';

  try {
    const result = await api('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, mode: state.mode })
    });
    setStatus('');
    render(result);
    preloadPhrase();
  } catch (err) {
    setStatus(err.message, 'error');
  } finally {
    els.analyzeBtn.disabled = false;
  }
}

function applySpeed(value) {
  state.speed = value;
  els.speedValue.textContent = `${value.toFixed(1)}×`;
  localStorage.setItem('pronunciador_speed', String(value));
  if (state.audio) state.audio.playbackRate = value;
}

els.speedRange.value = String(state.speed);
els.speedValue.textContent = `${state.speed.toFixed(1)}×`;
els.speedRange.addEventListener('input', () => applySpeed(Number(els.speedRange.value)));

els.playPhrase.addEventListener('click', playPhrase);
els.analyzeBtn.addEventListener('click', analyze);
els.input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) analyze();
});

loadConfig();
els.input.focus();
