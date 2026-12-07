# HanziLens

Analiza frases en chino **palabra por palabra**: muestra caracteres, pinyin con tonos, significado en español y genera audio con voces de Tencent Cloud TTS. También traduce frases del español al chino antes de analizarlas.

Aplicación web con backend en Node.js/Express y frontend estático (HTML/CSS/JS).

## Funcionalidades

- **Frase en chino**: introduces una frase en chino y obtienes la traducción, el pinyin completo y el desglose por unidades léxicas (chino · pinyin · español).
- **Frase en español**: la traduce al chino con DeepSeek y después muestra el mismo desglose.
- **Audio TTS**: reproduce la frase completa y cada palabra por separado. Los MP3 se guardan en `audio/` y se reutilizan desde caché.
- 7 voces de Tencent TTS y control de velocidad de reproducción (0.5×–2×).

## Requisitos

- Node.js **18 o superior** (usa `fetch` nativo y `crypto`).
- Una **API key de DeepSeek**.
- Credenciales de **Tencent Cloud TTS** (SecretId y SecretKey).

## Instalación

```bash
git clone https://github.com/Koifajardo/HanziLens.git
cd HanziLens
npm install
cp config.example.json config.json
```

Edita `config.json` y rellena las claves (ver siguiente apartado). Después:

```bash
npm start          # o ./iniciar.sh
```

Abre <http://localhost:3000>.

## API keys necesarias

### 1. DeepSeek (obligatoria)

Se usa para traducir y para generar el desglose palabra por palabra (modelo `deepseek-chat`).

1. Crea una cuenta en <https://platform.deepseek.com>.
2. Ve a **API keys** y crea una nueva clave (`sk-...`).
3. Recarga saldo si es necesario (el análisis consume tokens).

```json
"deepseek": {
  "apiKey": "sk-TU_API_KEY",
  "baseUrl": "https://api.deepseek.com/v1/",
  "model": "deepseek-chat"
}
```

### 2. Tencent Cloud TTS (obligatoria para el audio)

Se usa para sintetizar la voz (acción `TextToVoice`, versión `2019-08-23`).

1. Crea una cuenta en Tencent Cloud y **activa el servicio de síntesis de voz (TTS)**:
   - Consola china: <https://console.cloud.tencent.com/tts>
   - Consola internacional: <https://console.tencentcloud.com/tts>
2. Crea las claves API en **CAM > Gestión de claves de API**: <https://console.cloud.tencent.com/cam/capi>
3. Copia el `SecretId` y el `SecretKey` en `config.json`.

```json
"tencent": {
  "secretId": "TU_SECRET_ID",
  "secretKey": "TU_SECRET_KEY",
  "region": "ap-singapore",
  "useIntlEndpoint": false,
  "voiceType": 101027,
  "modelType": 1,
  "codec": "mp3",
  "speed": 0,
  "volume": 0,
  "sampleRate": 16000
}
```

Notas:

- **`useIntlEndpoint`**: `false` para la consola china (`tts.tencentcloudapi.com`), `true` para la internacional (`tts.intl.tencentcloudapi.com`).
- **`region`**: región del servicio, por ejemplo `ap-shanghai`, `ap-beijing` o `ap-singapore`.
- **`voiceType`**: voz usada por defecto. Valores disponibles:

  | Código | Voz |
  | --- | --- |
  | 101027 | 小晓 (Xiaoxiao) |
  | 101028 | 小语 (Xiaoyu) |
  | 101029 | 小燕 (Xiaoyan) |
  | 101030 | 小辰 (Xiaochen) |
  | 101031 | 小梦 (Xiaomeng) |
  | 101032 | 智健 (Zhijian) |
  | 101033 | 华晓晓 (Huaxiaoxiao) |

  La voz también se puede cambiar desde la interfaz.

- El `AppId` de Tencent **no** es necesario: esta implementación firma las peticiones con TC3-HMAC-SHA256 usando solo `SecretId` y `SecretKey`.

### Variables de entorno (alternativa a `config.json`)

`config.json` es lo más sencillo en local. Para despliegues también puedes usar variables de entorno, que tienen prioridad:

| Variable | Uso |
| --- | --- |
| `DEEPSEEK_API_KEY` | API key de DeepSeek |
| `DEEPSEEK_BASE_URL` | URL base de DeepSeek (por defecto `https://api.deepseek.com/v1/`) |
| `TENCENT_SECRET_ID` | SecretId de Tencent Cloud |
| `TENCENT_SECRET_KEY` | SecretKey de Tencent Cloud |
| `PORT` | Puerto HTTP (por defecto `3000`) |

## Uso

1. Elige el modo **Frase en chino** o **Frase en español**.
2. Escribe la frase (máximo 200 caracteres; el audio directo admite hasta 120).
3. Pulsa **Analizar**.
4. Reproduce la frase completa con el botón ▶ grande o cada palabra con su botón.
5. Ajusta la **voz** y la **velocidad** con los controles.

## Endpoints

| Método | Ruta | Cuerpo | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/config` | — | Voces disponibles y estado de las credenciales |
| `POST` | `/api/analyze` | `{ "text": "...", "mode": "zh" \| "es" }` | Traduce (si aplica) y devuelve el desglose |
| `POST` | `/api/tts` | `{ "text": "...", "voice": 101027 }` | Genera/recupera el audio y devuelve su URL |
| `GET` | `/audio/<archivo>.mp3` | — | Audio generado (caché) |

Ejemplo de respuesta de `/api/analyze`:

```json
{
  "chinese": "我喜欢学中文。",
  "pinyin": "wǒ xǐhuān xué zhōngwén.",
  "translation": "Me gusta aprender chino.",
  "words": [
    { "chinese": "我", "pinyin": "wǒ", "spanish": "yo" },
    { "chinese": "喜欢", "pinyin": "xǐhuān", "spanish": "gustar" },
    { "chinese": "学", "pinyin": "xué", "spanish": "aprender" },
    { "chinese": "中文", "pinyin": "zhōngwén", "spanish": "chino (idioma)" }
  ]
}
```

## Estructura del proyecto

```
.
├── server.js              # Express: rutas /api/analyze, /api/tts y estáticos
├── config.js              # Carga de config.json y variables de entorno
├── config.example.json    # Plantilla de configuración (sin claves reales)
├── iniciar.sh             # Script de arranque
├── lib/
│   ├── deepseek.js        # Cliente DeepSeek + prompt JSON
│   └── tencent-tts.js     # Firma TC3-HMAC-SHA256 y llamada a TextToVoice
├── public/                # Interfaz web (HTML/CSS/JS)
└── audio/                 # Audios generados (caché, ignorado por git)
```

## Seguridad

- **No subas `config.json` al repositorio**: contiene tus claves. Ya está incluido en `.gitignore`.
- Usa `config.example.json` como plantilla y comparte solo esa versión.
- Si una clave se expone, revócala y genera una nueva en la consola del proveedor.
- Los audios (`audio/`) y `node_modules/` tampoco se versionan.
