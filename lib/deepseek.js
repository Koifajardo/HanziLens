import { config } from '../config.js';

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const SYSTEM_PROMPT = `Eres un experto en enseñanza de chino mandarín y traductor profesional de español a chino.

Respondes SIEMPRE con un único objeto JSON válido, sin markdown, sin comentarios y sin texto antes o después.

Esquema exacto:
{
  "chinese": "frase en caracteres chinos",
  "pinyin": "pinyin de la frase completa con tonos",
  "translation": "traducción al español de la frase china",
  "words": [
    { "chinese": "unidad léxica", "pinyin": "pinyin de esa unidad con tonos", "spanish": "significado en español" }
  ]
}

Reglas:
- "chinese": la frase analizada en caracteres chinos. En modo chino devuelve la frase EXACTAMENTE como fue dada, conservando signos de puntuación (，。？！、…). Si la entrada está en español, primero tradúcela al chino mandarín de forma natural y usa esa traducción.
- "pinyin": pinyin de la frase completa con marcas de tono, agrupando las sílabas de cada palabra juntas (sin espacios dentro de la palabra) y separando las palabras por un espacio.
- "translation": la traducción al español de la frase china.
- "words": la frase dividida en unidades léxicas naturales (palabras, partículas o frases hechas), en el mismo orden que aparecen.
- Cada words[i].chinese debe aparecer literalmente dentro de "chinese".
- Cada words[i].pinyin lleva marcas de tono y está completo para esa unidad, con las sílabas de la palabra unidas: nunca lo dividas en varias entradas.
- Cada words[i].spanish es el significado o la función de esa unidad en español, de forma breve.
- NO incluyas signos de puntuación, comas, puntos ni espacios como elementos de "words".
- No inventes ni alteres caracteres chinos.`;

function extractJson(text) {
  let raw = text.trim();
  raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new ApiError(502, 'DeepSeek devolvió una respuesta que no es JSON: ' + raw.slice(0, 200));
  }
  return JSON.parse(raw.slice(start, end + 1));
}

function validate(data) {
  if (typeof data.chinese !== 'string' || !data.chinese.trim()) {
    throw new ApiError(502, 'DeepSeek no devolvió la frase en chino.');
  }
  const words = Array.isArray(data.words)
    ? data.words.filter((w) => w && typeof w.chinese === 'string' && w.chinese.trim())
    : [];
  if (!words.length) {
    throw new ApiError(502, 'DeepSeek no devolvió el desglose palabra por palabra.');
  }
  return {
    chinese: data.chinese.trim(),
    pinyin: typeof data.pinyin === 'string' ? data.pinyin.trim() : '',
    translation: typeof data.translation === 'string' ? data.translation.trim() : '',
    words: words.map((w) => ({
      chinese: String(w.chinese).trim(),
      pinyin: String(w.pinyin ?? '').trim(),
      spanish: String(w.spanish ?? '').trim()
    }))
  };
}

async function chat(messages, temperature = 0.3) {
  const url = new URL('chat/completions', config.deepseek.baseUrl).toString();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.deepseek.apiKey}`
    },
    body: JSON.stringify({
      model: config.deepseek.model,
      messages,
      temperature,
      stream: false
    })
  });

  if (!res.ok) {
    const body = await res.text();
    const message = (() => {
      try {
        return JSON.parse(body)?.error?.message;
      } catch {
        return null;
      }
    })();
    const map = {
      401: 'API key de DeepSeek inválida.',
      402: 'Saldo insuficiente en DeepSeek.',
      429: 'Demasiadas solicitudes a DeepSeek, espera un momento.',
      500: 'Error del servidor de DeepSeek.'
    };
    throw new ApiError(res.status, map[res.status] || `Error DeepSeek ${res.status}: ${message || body.slice(0, 200)}`);
  }

  const json = await res.json();
  const content = json?.choices?.[0]?.message?.content;
  if (!content) throw new ApiError(502, 'DeepSeek devolvió una respuesta vacía.');
  return content;
}

/**
 * Analiza una frase.
 * @param {string} text texto introducido por el usuario
 * @param {'zh'|'es'} mode 'zh' = frase ya en chino; 'es' = frase en español (se traduce primero)
 */
export async function analyze(text, mode) {
  const userMessage = mode === 'es'
    ? `Frase en español a traducir al chino mandarín y analizar:\n${text}`
    : `Frase en chino a analizar:\n${text}`;

  const content = await chat([
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userMessage }
  ], 0.3);

  return validate(extractJson(content));
}

export { ApiError };
