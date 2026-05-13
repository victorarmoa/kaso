# Prompt Codex — Sprint: Análisis jurídico LLM en Kaso
## (Vertex AI — Gemini 2.5 Flash)

## Contexto del proyecto

Kaso es una PWA para estudios de abogados. Stack: NestJS (API + Worker separados),
React + Vite + Tailwind CSS 4.1 (frontend), Postgres + Prisma, Redis + BullMQ.
Repositorios: `kaso-api`, `kaso-worker`, `kaso-web` (multirepo, cada uno independiente).

El worker ya procesa PDFs judiciales (Cédulas de Notificación del Poder Judicial de
la Nación Argentina) y persiste los datos extraídos en el campo `extractedData` (JSONB)
del modelo `Case`. El flujo actual termina con `extractedSchemaVersion = "v1"` y
los datos estructurados de la cédula (expediente, tribunal, carátula, etc.).

**Proveedor LLM:** Google Cloud Vertex AI, modelo `gemini-2.5-flash`.
El proyecto GCP ya existe y se llama **"Kaso"**.

**Ventaja clave de este modelo:** acepta PDF como input nativo (no solo texto).
El worker puede enviar el archivo PDF directamente al LLM sin pre-extraer texto.
El modelo lee el layout original del documento, lo que mejora la precisión.

Lo que falta: tras la extracción de metadata de la cédula, el worker debe invocar
Gemini 2.5 Flash enviándole el PDF completo para que analice la resolución judicial
embebida y produzca tres campos adicionales:

- `resumen`: qué resolvió el tribunal, en lenguaje claro
- `plazoDetectado`: plazo procesal detectado, o null si no hay
- `recomendacion`: acción concreta que debe tomar el abogado

Esos tres campos deben mostrarse en el detalle del caso en la PWA.

---

## Objetivo de este sprint

1. **Worker** — nuevo `LlmAnalyzerService` que usa Vertex AI SDK, envía el PDF
   directamente a Gemini 2.5 Flash e integra el resultado al processor `extract_pdf`.

2. **API** — los campos fluyen via `extractedData` JSONB; verificar que
   `GET /cases/:id` los expone en el response.

3. **Frontend** — nueva sección "Análisis jurídico" en el detalle del caso.

---

## `kaso-worker`

### 1. Instalar dependencia

```bash
npm install @google-cloud/vertexai
```

### 2. Variables de entorno requeridas

Agregar a `kaso-worker/.env.example`:

```
GOOGLE_CLOUD_PROJECT=kaso
GOOGLE_CLOUD_LOCATION=us-central1
# Solo para dev local:
# GOOGLE_APPLICATION_CREDENTIALS=/ruta/al/service-account.json
```

Agregar al servicio `worker` en `kaso-api/infra/compose.yaml`:

```yaml
environment:
  GOOGLE_CLOUD_PROJECT: ${GOOGLE_CLOUD_PROJECT}
  GOOGLE_CLOUD_LOCATION: ${GOOGLE_CLOUD_LOCATION}
```

### 3. Autenticación por entorno

**Desarrollo local — opción A (más simple):**
```bash
gcloud auth application-default login
```

**Desarrollo local — opción B (Service Account):**
```bash
export GOOGLE_APPLICATION_CREDENTIALS=/ruta/kaso-sa.json
```

**Railway (producción):**
El SDK de Google no puede leer un archivo de SA directamente desde una variable
de entorno string. Resolver así en `main.ts` del worker, antes de iniciar NestJS:

```typescript
// kaso-worker/src/main.ts
import * as fs from 'fs';

async function bootstrap() {
  // Escribir SA a disco si viene como JSON en variable de entorno
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON) {
    const tmpPath = '/tmp/gcp-sa.json';
    fs.writeFileSync(
      tmpPath,
      process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON,
    );
    process.env.GOOGLE_APPLICATION_CREDENTIALS = tmpPath;
  }

  // ... resto del bootstrap NestJS existente
}
bootstrap();
```

En Railway: agregar variable `GOOGLE_APPLICATION_CREDENTIALS_JSON` con el
contenido completo del JSON del Service Account.

El SA debe tener el rol **Vertex AI User** (`roles/aiplatform.user`) en el
proyecto GCP `kaso`.

---

### 4. Nuevo servicio: `src/llm/llm-analyzer.service.ts`

```typescript
import { Injectable, Logger } from '@nestjs/common';
import {
  VertexAI,
  HarmCategory,
  HarmBlockThreshold,
} from '@google-cloud/vertexai';
import * as fs from 'fs';

export interface LlmAnalysis {
  tipoResolucion: 'DECRETO' | 'AUTO';
  resumen: string;
  implicaAccion: boolean;
  urgencia: 'ALTA' | 'MEDIA' | 'BAJA';
  plazoDetectado: string | null;
  riesgoProcesal: 'ALTO' | 'MEDIO' | 'BAJO';
  recomendacion: string;
  requiereRevisionManual?: boolean;
}

// Prompt del sistema — v2.1
// Constante versionada. NO modificar en runtime.
const PROMPT_ANALIZAR_RESOLUCION = `
Actuá como un asistente jurídico especializado en derecho procesal argentino,
con conocimiento específico del fuero federal de Córdoba.

Vas a recibir un PDF que contiene una Cédula de Notificación del Poder Judicial
de la Nación. La cédula tiene embebida una resolución judicial a partir de la
página 2. Esa resolución puede ser un DECRETO (providencia de trámite, firmada
por el secretario) o un AUTO (resolución de fondo, firmada por el juez). También
puede ser una resolución de Cámara (segunda instancia) con votos de los jueces.

Ignorá el contenido de la página 1 (encabezado de la cédula) y los escritos
de partes que puedan aparecer después de la resolución judicial.
Señales de escritos de partes a ignorar: "Sr. Juez Federal:", "comparezco y digo",
"POR SER DE LEY".

Analizá la resolución judicial con criterio jurídico estricto y devolvé
EXCLUSIVAMENTE un objeto JSON con los siguientes campos, sin texto adicional
antes ni después:

{
  "tipoResolucion": "DECRETO" | "AUTO",
  "resumen": "explicación clara y concisa en español de qué resolvió el tribunal",
  "implicaAccion": true | false,
  "urgencia": "ALTA" | "MEDIA" | "BAJA",
  "plazoDetectado": "descripción del plazo" | null,
  "riesgoProcesal": "ALTO" | "MEDIO" | "BAJO",
  "recomendacion": "acción concreta y específica que debe tomar el abogado"
}

Reglas de clasificación:

URGENCIA:
- ALTA: plazo explícito corriendo, intimación con apercibimiento,
  orden de transferencia o embargo, traslado próximo a vencer
- MEDIA: resolución que modifica el estado del proceso (regulación de
  honorarios, sentencia de Cámara, auto interlocutorio sin plazo inmediato)
- BAJA: providencia de mero trámite sin plazo (agregar informe, tomar nota)

PLAZO:
- Si hay plazo explícito: indicarlo ("15 días", "5 días hábiles")
- Si hay traslado sin plazo explícito: asumir "5 días hábiles (art. 150 CPCCN)"
- Si no hay plazo: null

RIESGO PROCESAL:
- ALTO: vencimiento puede causar pérdida de derecho, ejecución o embargo
- MEDIO: impacto económico o procesal con margen de maniobra
- BAJO: sin consecuencias procesales inmediatas

RECOMENDACION:
- Acción concreta, no genérica. Mencionar el plazo si lo hay.
- Si hay múltiples acciones, numerarlas (1), 2), 3)...)
- Si la Cámara confirma algo desfavorable, evaluar REF ante CSJN

Reglas de integridad:
- No inventar información que no esté en el documento
- Si el PDF no contiene resolución judicial identificable:
  usar recomendacion = "Texto insuficiente. Revisar documento original."
  e implicaAccion = false
`.trim();

@Injectable()
export class LlmAnalyzerService {
  private readonly logger = new Logger(LlmAnalyzerService.name);
  private readonly vertexAI: VertexAI;
  private readonly modelName = 'gemini-2.5-flash';

  constructor() {
    this.vertexAI = new VertexAI({
      project: process.env.GOOGLE_CLOUD_PROJECT ?? 'kaso',
      location: process.env.GOOGLE_CLOUD_LOCATION ?? 'us-central1',
    });
  }

  /**
   * Analiza el PDF completo enviándolo directamente a Gemini 2.5 Flash.
   * El modelo acepta PDF nativo — no requiere pre-extracción de texto.
   *
   * @param pdfPath Ruta absoluta al PDF en STORAGE_DIR
   */
  async analizar(pdfPath: string): Promise<LlmAnalysis> {
    try {
      const pdfBuffer = fs.readFileSync(pdfPath);
      const pdfBase64 = pdfBuffer.toString('base64');

      const model = this.vertexAI.getGenerativeModel({
        model: this.modelName,
        safetySettings: [
          {
            category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
            threshold: HarmBlockThreshold.BLOCK_NONE,
          },
        ],
        generationConfig: {
          maxOutputTokens: 1024,
          temperature: 0,   // determinismo máximo para análisis jurídico
          topP: 0.1,
        },
      });

      const result = await model.generateContent({
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: pdfBase64,
                },
              },
              {
                text: PROMPT_ANALIZAR_RESOLUCION,
              },
            ],
          },
        ],
      });

      const texto =
        result.response?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';

      return this.parsearRespuesta(texto);
    } catch (err) {
      this.logger.error(`Error Vertex AI para ${pdfPath}`, err);
      return this.fallback();
    }
  }

  private parsearRespuesta(texto: string): LlmAnalysis {
    try {
      const limpio = texto.replace(/```json|```/g, '').trim();
      const resultado = JSON.parse(limpio) as LlmAnalysis;

      const requeridos: (keyof LlmAnalysis)[] = [
        'tipoResolucion', 'resumen', 'implicaAccion',
        'urgencia', 'plazoDetectado', 'riesgoProcesal', 'recomendacion',
      ];
      for (const campo of requeridos) {
        if (!(campo in resultado)) {
          throw new Error(`Campo faltante: ${campo}`);
        }
      }

      return resultado;
    } catch (err) {
      this.logger.warn('Parse error en respuesta LLM', { texto, err });
      return this.fallback();
    }
  }

  private fallback(): LlmAnalysis {
    return {
      tipoResolucion: 'DECRETO',
      resumen: 'No se pudo analizar automáticamente. Revisión manual requerida.',
      implicaAccion: false,
      urgencia: 'BAJA',
      plazoDetectado: null,
      riesgoProcesal: 'BAJO',
      recomendacion: 'Revisar el documento manualmente.',
      requiereRevisionManual: true,
    };
  }
}
```

---

### 5. Integrar en el processor `extract_pdf`

En `src/processors/extract-pdf.processor.ts`, después del parseo de la cédula
y antes de persistir en DB:

```typescript
// El pdfPath ya existe en el processor.
// Ejemplo: path.join(process.env.STORAGE_DIR, job.data.fileKey)

let llmAnalysis: LlmAnalysis | null = null;
let llmInvocado = false;

try {
  this.logger.log(`Invocando Gemini 2.5 Flash para caso ${caseId}`);
  llmAnalysis = await this.llmAnalyzerService.analizar(pdfPath);
  llmInvocado = true;
  this.logger.log(`Análisis LLM completado`, {
    caseId,
    urgencia:  llmAnalysis.urgencia,
    plazo:     llmAnalysis.plazoDetectado,
    revision:  llmAnalysis.requiereRevisionManual,
  });
} catch (err) {
  // No romper el job — el caso sigue procesándose sin análisis LLM
  this.logger.error(`Fallo análisis LLM para caso ${caseId}`, err);
}

// Merge con extractedData existente
const extractedData = {
  // ... campos ya extraídos (expediente, tribunal, carátula, etc.)
  resumen:                llmAnalysis?.resumen            ?? null,
  plazoDetectado:         llmAnalysis?.plazoDetectado     ?? null,
  recomendacion:          llmAnalysis?.recomendacion      ?? null,
  urgenciaLlm:            llmAnalysis?.urgencia           ?? null,
  riesgoProcesal:         llmAnalysis?.riesgoProcesal     ?? null,
  tipoResolucion:         llmAnalysis?.tipoResolucion     ?? null,
  implicaAccion:          llmAnalysis?.implicaAccion      ?? null,
  llmInvocado,
  requiereRevisionManual: llmAnalysis?.requiereRevisionManual ?? false,
};
```

### 6. Registrar en `WorkerModule`

```typescript
@Module({
  providers: [
    ExtractPdfProcessor,
    LlmAnalyzerService,
    // ... providers existentes
  ],
})
export class WorkerModule {}
```

---

## `kaso-api`

### No requiere migración de schema

`extractedData` ya es `Json` JSONB en Prisma. Los campos nuevos fluyen
automáticamente.

### Verificar DTO de respuesta

Si `GET /cases/:id` mapea `extractedData` manualmente, agregar:

```typescript
resumen:                extractedData?.resumen                ?? null,
plazoDetectado:         extractedData?.plazoDetectado         ?? null,
recomendacion:          extractedData?.recomendacion          ?? null,
urgenciaLlm:            extractedData?.urgenciaLlm            ?? null,
riesgoProcesal:         extractedData?.riesgoProcesal         ?? null,
tipoResolucion:         extractedData?.tipoResolucion         ?? null,
llmInvocado:            extractedData?.llmInvocado            ?? false,
requiereRevisionManual: extractedData?.requiereRevisionManual ?? false,
```

---

## `kaso-web`

### 1. Actualizar tipo `ExtractedData`

```typescript
export interface ExtractedData {
  // campos existentes
  expediente?: string;
  tribunal?: string;
  caratula?: string;
  fechaEmision?: string;
  destinatario?: string;

  // campos análisis LLM
  resumen?: string | null;
  plazoDetectado?: string | null;
  recomendacion?: string | null;
  urgenciaLlm?: 'ALTA' | 'MEDIA' | 'BAJA' | null;
  riesgoProcesal?: 'ALTO' | 'MEDIO' | 'BAJO' | null;
  tipoResolucion?: 'DECRETO' | 'AUTO' | null;
  implicaAccion?: boolean | null;
  llmInvocado?: boolean;
  requiereRevisionManual?: boolean;
}
```

### 2. Crear `src/components/cases/LlmAnalysisSection.tsx`

```tsx
import React from 'react';
import type { ExtractedData } from '../../types/case';

interface Props {
  data: ExtractedData;
}

const URGENCIA_STYLES: Record<string, string> = {
  ALTA:  'bg-red-100 text-red-800 border-red-200',
  MEDIA: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  BAJA:  'bg-green-100 text-green-800 border-green-200',
};

const RIESGO_STYLES: Record<string, string> = {
  ALTO:  'text-red-600 font-semibold',
  MEDIO: 'text-yellow-600 font-semibold',
  BAJO:  'text-green-600',
};

export function LlmAnalysisSection({ data }: Props) {
  if (!data.llmInvocado) {
    return (
      <div className="rounded-lg border border-dashed border-gray-300 p-4">
        <p className="text-sm text-gray-400 text-center">
          Análisis jurídico no disponible para este documento.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 space-y-4">

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-blue-800">
            Análisis jurídico
          </span>
          <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs
                           text-blue-600 border border-blue-200">
            IA · Gemini
          </span>
          {data.tipoResolucion && (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs
                             text-gray-600 border border-gray-200">
              {data.tipoResolucion}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {data.urgenciaLlm && (
            <span className={`rounded-full border px-2 py-0.5 text-xs font-medium
                              ${URGENCIA_STYLES[data.urgenciaLlm]}`}>
              {data.urgenciaLlm}
            </span>
          )}
          {data.riesgoProcesal && (
            <span className={`text-xs ${RIESGO_STYLES[data.riesgoProcesal]}`}>
              Riesgo {data.riesgoProcesal.toLowerCase()}
            </span>
          )}
        </div>
      </div>

      {/* Aviso revisión manual */}
      {data.requiereRevisionManual && (
        <div className="flex items-start gap-2 rounded-md bg-yellow-50
                        border border-yellow-200 p-3">
          <span className="text-sm">⚠️</span>
          <p className="text-xs text-yellow-800">
            El análisis automático no pudo completarse.
            Revisión manual recomendada.
          </p>
        </div>
      )}

      {/* Resumen */}
      {data.resumen && (
        <div>
          <p className="text-xs font-medium text-blue-700 uppercase
                        tracking-wide mb-1">
            Resumen
          </p>
          <p className="text-sm text-gray-800 leading-relaxed">
            {data.resumen}
          </p>
        </div>
      )}

      {/* Plazo detectado */}
      {data.plazoDetectado && (
        <div>
          <p className="text-xs font-medium text-blue-700 uppercase
                        tracking-wide mb-1">
            Plazo detectado
          </p>
          <div className="inline-flex items-center gap-1.5 rounded-md
                          bg-white border border-blue-200 px-3 py-1.5">
            <span className="text-base">⏱</span>
            <span className="text-sm font-medium text-gray-800">
              {data.plazoDetectado}
            </span>
          </div>
        </div>
      )}

      {/* Recomendación */}
      {data.recomendacion && (
        <div>
          <p className="text-xs font-medium text-blue-700 uppercase
                        tracking-wide mb-1">
            Acción recomendada
          </p>
          <div className="rounded-md bg-white border border-blue-200 p-3">
            <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-line">
              {data.recomendacion}
            </p>
          </div>
        </div>
      )}

    </div>
  );
}
```

### 3. Integrar en el detalle del caso

En el componente de detalle (`CaseDetail.tsx` o similar), dentro de la
sección de datos extraídos:

```tsx
{caso.extractedData && (
  <div className="mt-4">
    <LlmAnalysisSection data={caso.extractedData} />
  </div>
)}
```

---

## Checklist de implementación

### `kaso-worker`
- [ ] `npm install @google-cloud/vertexai`
- [ ] Crear `src/llm/llm-analyzer.service.ts`
- [ ] Integrar en `extract-pdf.processor.ts` (analizar + merge a extractedData)
- [ ] Registrar `LlmAnalyzerService` en `WorkerModule`
- [ ] Agregar vars a `compose.yaml` y `.env.example`
- [ ] Agregar bootstrap SA en `main.ts` para Railway
- [ ] Verificar rol `Vertex AI User` en SA del proyecto GCP `kaso`
- [ ] `npm run build` sin errores

### `kaso-api`
- [ ] Verificar que `GET /cases/:id` expone `extractedData` completo
- [ ] Si hay mapper manual, agregar los 8 campos nuevos
- [ ] Tests existentes siguen pasando

### `kaso-web`
- [ ] Actualizar tipo `ExtractedData`
- [ ] Crear `LlmAnalysisSection.tsx`
- [ ] Integrar en detalle del caso
- [ ] `npm run build` sin errores
- [ ] Smoke: subir PDF real → verificar sección "Análisis jurídico"

---

## Criterios de aceptación

1. Al subir un PDF de Cédula de Notificación, el worker lo envía a Gemini 2.5 Flash
   como PDF nativo y persiste `resumen`, `plazoDetectado` y `recomendacion`
   en `extractedData`.

2. El detalle del caso muestra la sección "Análisis jurídico" con los tres campos,
   badge de urgencia y etiqueta "IA · Gemini".

3. Si el LLM falla, el job no falla — el caso queda con
   `requiereRevisionManual: true` y la UI muestra el aviso.

4. Tests existentes del worker y API siguen pasando.

---

## Casos de prueba del corpus real

| PDF | Esperado |
|-----|---------|
| HEREDIA (decreto mero trámite) | urgencia BAJA, sin plazo |
| AVILA (auto honorarios) | urgencia MEDIA, sin plazo |
| TABERNERO (decreto traslado 15 días) | urgencia ALTA, plazo "15 días" |
| FLORES (decreto traslado planilla) | urgencia ALTA, plazo "5 días hábiles" |
| PEDROZO (sentencia Cámara) | urgencia MEDIA, recomendación sobre REF |

---

## Notas para el agente

- **No modificar schema Prisma.** `extractedData` es JSONB, soporta los
  campos nuevos sin migración.

- **No crear job BullMQ nuevo.** El LLM corre dentro del job `extract_pdf`
  existente.

- **temperature: 0** para máximo determinismo en análisis jurídico.

- **PDF nativo:** enviar el binario como `inlineData` con
  `mimeType: 'application/pdf'`. No pre-extraer texto — Gemini 2.5 Flash
  lee el PDF directamente, ve el layout original y mejora la precisión.

- **Límite tokens:** Gemini 2.5 Flash tiene 1M tokens de input. Las cédulas
  judiciales tienen ~2.000–8.000 tokens. Sin riesgo de overflow.

- **Latencia:** 2–5 segundos por PDF. Aceptable dado que es asincrónico.

- **Roles GCP necesarios para el SA:**
  - `roles/aiplatform.user` (Vertex AI User)
  - No se requieren otros roles adicionales para este caso de uso.
