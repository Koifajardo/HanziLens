import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function readJson(file) {
  const full = path.join(__dirname, file);
  if (!fs.existsSync(full)) return null;
  return JSON.parse(fs.readFileSync(full, 'utf8'));
}

// Prioridad: config.json (local, ignorado por git) > config.example.json
const local = readJson('config.json');
const example = readJson('config.example.json');
const fileConfig = local || example || {};

const env = process.env;

export const config = {
  deepseek: {
    apiKey: env.DEEPSEEK_API_KEY || fileConfig.deepseek?.apiKey || '',
    baseUrl: env.DEEPSEEK_BASE_URL || fileConfig.deepseek?.baseUrl || 'https://api.deepseek.com/v1/',
    model: fileConfig.deepseek?.model || 'deepseek-chat'
  },
  tencent: {
    secretId: env.TENCENT_SECRET_ID || fileConfig.tencent?.secretId || '',
    secretKey: env.TENCENT_SECRET_KEY || fileConfig.tencent?.secretKey || '',
    region: fileConfig.tencent?.region || 'ap-singapore',
    useIntlEndpoint: Boolean(fileConfig.tencent?.useIntlEndpoint),
    voiceType: fileConfig.tencent?.voiceType ?? 101027,
    modelType: fileConfig.tencent?.modelType ?? 1,
    codec: fileConfig.tencent?.codec || 'mp3',
    speed: fileConfig.tencent?.speed ?? 0,
    volume: fileConfig.tencent?.volume ?? 0,
    sampleRate: fileConfig.tencent?.sampleRate ?? 16000
  },
  port: Number(env.PORT || fileConfig.port || 3000),
  audioDir: path.join(__dirname, 'audio'),
  publicDir: path.join(__dirname, 'public')
};

export function isDeepseekConfigured() {
  return Boolean(config.deepseek.apiKey) && !config.deepseek.apiKey.startsWith('sk-TU_');
}

export function isTencentConfigured() {
  return Boolean(config.tencent.secretId && config.tencent.secretKey) &&
    !config.tencent.secretId.startsWith('TU_') &&
    !config.tencent.secretKey.startsWith('TU_');
}
