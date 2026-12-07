import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config, isTencentConfigured } from '../config.js';

export const VOICES = [
  { code: 101027, name: '小晓 (Xiaoxiao)', description: 'Voz femenina suave y natural' },
  { code: 101028, name: '小语 (Xiaoyu)', description: 'Voz femenina joven y amigable' },
  { code: 101029, name: '小燕 (Xiaoyan)', description: 'Voz masculina clara y expresiva' },
  { code: 101030, name: '小辰 (Xiaochen)', description: 'Voz masculina profesional' },
  { code: 101031, name: '小梦 (Xiaomeng)', description: 'Voz masculina dulce y cálida' },
  { code: 101032, name: '智健 (Zhijian)', description: 'Voz femenina inteligente' },
  { code: 101033, name: '华晓晓 (Huaxiaoxiao)', description: 'Voz femenina estándar de alta calidad' }
];

const MAX_TEXT_LENGTH = 120;

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

// Firma TC3-HMAC-SHA256 (API v3 de Tencent Cloud)
// Port de MandarinChat: app/.../tts/TencentTts.kt
function generateTC3Signature({ secretId, secretKey, service, host, method, path, payload, timestamp }) {
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const contentType = 'application/json; charset=utf-8';

  const canonicalHeaders = `content-type:${contentType}\nhost:${host}\n`;
  const signedHeaders = 'content-type;host';
  const canonicalRequest = [
    method,
    path,
    '',
    canonicalHeaders,
    signedHeaders,
    sha256Hex(payload)
  ].join('\n');

  const credentialScope = `${date}/${service}/tc3_request`;
  const stringToSign = [
    'TC3-HMAC-SHA256',
    String(timestamp),
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join('\n');

  const kDate = hmac(`TC3${secretKey}`, date);
  const kService = hmac(kDate, service);
  const kSigning = hmac(kService, 'tc3_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return `TC3-HMAC-SHA256 Credential=${secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
}

function audioFileName({ text, voiceType }) {
  const hash = crypto.createHash('sha256')
    .update(`${text}|${voiceType}|${config.tencent.sampleRate}|${config.tencent.speed}|${config.tencent.volume}|${config.tencent.codec}`)
    .digest('hex');
  return `tencent_${hash}.${config.tencent.codec}`;
}

async function readCache(fileName) {
  try {
    const full = path.join(config.audioDir, fileName);
    const stat = await fs.stat(full);
    if (stat.size > 100) return await fs.readFile(full);
  } catch {
    /* no cacheado */
  }
  return null;
}

async function writeCache(fileName, buffer) {
  await fs.mkdir(config.audioDir, { recursive: true });
  const full = path.join(config.audioDir, fileName);
  await fs.writeFile(full, buffer);
  return fileName;
}

class TtsError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function synthesize(text, voiceType) {
  const cleanText = String(text || '').trim();
  if (!cleanText) throw new TtsError(400, 'Texto vacío para sintetizar.');
  if (cleanText.length > MAX_TEXT_LENGTH) {
    throw new TtsError(400, `El texto supera los ${MAX_TEXT_LENGTH} caracteres permitidos por la API de TTS.`);
  }
  if (!isTencentConfigured()) {
    throw new TtsError(503, 'Credenciales de Tencent Cloud TTS no configuradas (config.json).');
  }

  const voice = Number(voiceType) || config.tencent.voiceType;
  const fileName = audioFileName({ text: cleanText, voiceType: voice });

  const cached = await readCache(fileName);
  if (cached) return { fileName, audio: cached, cached: true };

  const { secretId, secretKey, region, useIntlEndpoint } = config.tencent;
  const host = useIntlEndpoint ? 'tts.intl.tencentcloudapi.com' : 'tts.tencentcloudapi.com';
  const timestamp = Math.floor(Date.now() / 1000);
  const nonce = crypto.randomInt(1000000, 9999999);

  const body = JSON.stringify({
    Text: cleanText,
    SessionId: crypto.randomUUID().replace(/-/g, ''),
    ModelType: config.tencent.modelType,
    VoiceType: voice,
    Codec: config.tencent.codec,
    Speed: config.tencent.speed,
    Volume: config.tencent.volume,
    SampleRate: config.tencent.sampleRate
  });

  const authorization = generateTC3Signature({
    secretId,
    secretKey,
    service: 'tts',
    host,
    method: 'POST',
    path: '/',
    payload: body,
    timestamp
  });

  const res = await fetch(`https://${host}/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      Authorization: authorization,
      Host: host,
      'X-TC-Action': 'TextToVoice',
      'X-TC-Version': '2019-08-23',
      'X-TC-Region': region,
      'X-TC-Timestamp': String(timestamp),
      'X-TC-Nonce': String(nonce),
      'X-TC-RequestClient': 'SDK_NODEJS'
    },
    body
  });

  const raw = await res.text();
  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new TtsError(502, `Respuesta no válida de Tencent TTS: ${raw.slice(0, 200)}`);
  }

  const response = json.Response || {};
  if (response.Error) {
    throw new TtsError(502, `Tencent TTS ${response.Error.Code}: ${response.Error.Message}`);
  }
  if (!response.Audio) {
    throw new TtsError(502, 'Tencent TTS no devolvió audio.');
  }

  const audio = Buffer.from(response.Audio, 'base64');
  await writeCache(fileName, audio);
  return { fileName, audio, cached: false };
}
