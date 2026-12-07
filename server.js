import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config, isDeepseekConfigured, isTencentConfigured } from './config.js';
import { analyze, ApiError } from './lib/deepseek.js';
import { synthesize, VOICES } from './lib/tencent-tts.js';

const app = express();
app.use(express.json({ limit: '256kb' }));
app.use(express.static(config.publicDir));
app.use('/audio', express.static(config.audioDir, { maxAge: '365d', immutable: true }));

app.get('/api/config', (_req, res) => {
  res.json({
    voices: VOICES,
    defaultVoice: config.tencent.voiceType,
    deepseek: isDeepseekConfigured(),
    tts: isTencentConfigured()
  });
});

app.post('/api/analyze', async (req, res, next) => {
  try {
    const text = String(req.body?.text || '').trim();
    const mode = req.body?.mode === 'es' ? 'es' : 'zh';
    if (!text) throw new ApiError(400, 'Escribe una frase para analizar.');
    if (text.length > 200) throw new ApiError(400, 'La frase es demasiado larga (máximo 200 caracteres).');
    if (!isDeepseekConfigured()) throw new ApiError(503, 'Falta la API key de DeepSeek en config.json.');

    const result = await analyze(text, mode);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.post('/api/tts', async (req, res, next) => {
  try {
    const text = String(req.body?.text || '').trim();
    const voice = req.body?.voice ? Number(req.body.voice) : undefined;
    if (!text) throw new ApiError(400, 'Texto vacío para generar audio.');
    const { fileName } = await synthesize(text, voice);
    res.json({ file: fileName, url: `/audio/${fileName}` });
  } catch (err) {
    next(err);
  }
});

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error('[error]', err);
  res.status(status).json({ error: err.message || 'Error interno del servidor.' });
});

await fs.mkdir(config.audioDir, { recursive: true });

app.listen(config.port, () => {
  console.log(`Pronunciador escuchando en http://localhost:${config.port}`);
  console.log(`  DeepSeek: ${isDeepseekConfigured() ? 'OK' : 'SIN CONFIGURAR'}`);
  console.log(`  Tencent TTS: ${isTencentConfigured() ? 'OK' : 'SIN CONFIGURAR'}`);
});
