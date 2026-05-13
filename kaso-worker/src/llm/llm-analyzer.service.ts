import { Injectable, Logger } from '@nestjs/common';
// Import dinámico para no romper builds/tests cuando la dependencia no está instalada en el entorno.

export type LlmUrgencia = 'ALTA' | 'MEDIA' | 'BAJA';
export type LlmRiesgo = 'ALTO' | 'MEDIO' | 'BAJO';
export type LlmTipoResolucion = 'DECRETO' | 'AUTO';

export interface LlmAnalysis {
    tipoResolucion: LlmTipoResolucion;
    resumen: string;
    implicaAccion: boolean;
    urgencia: LlmUrgencia;
    plazoDetectado: string | null;
    riesgoProcesal: LlmRiesgo;
    recomendacion: string;
    requiereRevisionManual?: boolean;
}

const PROMPT_ANALIZAR_RESOLUCION_V21 = `
Actuá como un asistente jurídico especializado en derecho procesal argentino (fuero federal de Córdoba).

Vas a recibir un PDF que contiene una Cédula de Notificación del Poder Judicial de la Nación.
- Ignorá la página 1 (encabezado de la cédula).
- La resolución judicial embebida comienza a partir de la página 2.
- Ignorá escritos de partes y adjuntos posteriores (comprobantes, planillas), salvo para entender el contexto.

Clasificá la resolución como:
- DECRETO: providencia / trámite (frecuentemente firmada por secretario) o
- AUTO: resolución de fondo / interlocutoria (firmada por juez) o sentencia de Cámara.

Detectá si hay plazo procesal (ej. "por el término de 5 días", "15 días", "término de ley") y devolvelo como string; si no hay, null.

Devolvé EXCLUSIVAMENTE un JSON válido, sin markdown, con estas claves:
{
  "tipoResolucion": "DECRETO" | "AUTO",
  "resumen": string,
  "implicaAccion": boolean,
  "urgencia": "ALTA" | "MEDIA" | "BAJA",
  "plazoDetectado": string | null,
  "riesgoProcesal": "ALTO" | "MEDIO" | "BAJO",
  "recomendacion": string,
  "requiereRevisionManual"?: boolean
}

Si el PDF no permite determinar con confianza el contenido de la resolución, seteá "requiereRevisionManual": true, mantené el JSON, y completá igual "resumen" y "recomendacion" con lo mejor posible.
`;

function coerceBoolean(value: unknown): boolean | null {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
        const v = value.trim().toLowerCase();
        if (v === 'true') return true;
        if (v === 'false') return false;
    }
    return null;
}

function pickString(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function isUrgencia(value: unknown): value is LlmUrgencia {
    return value === 'ALTA' || value === 'MEDIA' || value === 'BAJA';
}

function isRiesgo(value: unknown): value is LlmRiesgo {
    return value === 'ALTO' || value === 'MEDIO' || value === 'BAJO';
}

function isTipo(value: unknown): value is LlmTipoResolucion {
    return value === 'DECRETO' || value === 'AUTO';
}

function safeExtractModelText(response: any): string {
    const parts = response?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
        const text = parts.map((p: any) => p?.text).filter(Boolean).join('\n');
        if (text) return text;
    }
    return `${response?.text ?? ''}`.trim();
}

function extractFirstJsonObject(text: string): string | null {
    const trimmed = text.trim();
    const start = trimmed.indexOf('{');
    if (start < 0) return null;

    let depth = 0;
    for (let i = start; i < trimmed.length; i++) {
        const ch = trimmed[i];
        if (ch === '{') depth += 1;
        if (ch === '}') {
            depth -= 1;
            if (depth === 0) {
                return trimmed.slice(start, i + 1);
            }
        }
    }
    return null;
}

function validateAnalysis(raw: unknown): LlmAnalysis | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;

    const tipoResolucion = obj.tipoResolucion;
    const resumen = pickString(obj.resumen);
    const implicaAccion = coerceBoolean(obj.implicaAccion);
    const urgencia = obj.urgencia;
    const plazoDetectadoRaw = obj.plazoDetectado;
    const riesgoProcesal = obj.riesgoProcesal;
    const recomendacion = pickString(obj.recomendacion);
    const requiereRevisionManual = coerceBoolean(obj.requiereRevisionManual);

    const plazoDetectado =
        plazoDetectadoRaw === null || plazoDetectadoRaw === undefined ? null : pickString(plazoDetectadoRaw);

    if (!isTipo(tipoResolucion)) return null;
    if (!resumen) return null;
    if (implicaAccion === null) return null;
    if (!isUrgencia(urgencia)) return null;
    if (!isRiesgo(riesgoProcesal)) return null;
    if (!recomendacion) return null;

    return {
        tipoResolucion,
        resumen,
        implicaAccion,
        urgencia,
        plazoDetectado,
        riesgoProcesal,
        recomendacion,
        requiereRevisionManual: requiereRevisionManual ?? undefined,
    };
}

@Injectable()
export class LlmAnalyzerService {
    private readonly logger = new Logger(LlmAnalyzerService.name);

    async analyzePdf(fileBuffer: Buffer): Promise<{ analysis: LlmAnalysis | null; rawText: string; error: string | null }> {
        const project = process.env.GOOGLE_CLOUD_PROJECT;
        const location = process.env.GOOGLE_CLOUD_LOCATION;
        if (!project || !location) {
            return {
                analysis: null,
                rawText: '',
                error: 'LLM disabled: missing GOOGLE_CLOUD_PROJECT/GOOGLE_CLOUD_LOCATION',
            };
        }

        let vertexModule: any;
        try {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            vertexModule = require('@google-cloud/vertexai');
        } catch (err) {
            return {
                analysis: null,
                rawText: '',
                error: 'LLM disabled: missing @google-cloud/vertexai dependency',
            };
        }

        const VertexAI = vertexModule.VertexAI as any;
        const HarmCategory = vertexModule.HarmCategory as any;
        const HarmBlockThreshold = vertexModule.HarmBlockThreshold as any;

        const vertexAI = new VertexAI({ project, location });
        const model = vertexAI.getGenerativeModel({
            model: 'gemini-2.5-flash',
            generationConfig: { temperature: 0 },
            safetySettings: [
                { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
                { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
            ],
        });

        try {
            const request = {
                contents: [
                    {
                        role: 'user',
                        parts: [
                            { text: PROMPT_ANALIZAR_RESOLUCION_V21 },
                            {
                                inlineData: {
                                    mimeType: 'application/pdf',
                                    data: fileBuffer.toString('base64'),
                                },
                            },
                        ],
                    },
                ],
            };

            const result = await model.generateContent(request as any);
            const response = result.response ?? result;
            const rawText = safeExtractModelText(response);

            const jsonStr = extractFirstJsonObject(rawText);
            if (!jsonStr) {
                return { analysis: null, rawText, error: 'LLM response missing JSON object' };
            }

            let parsed: unknown;
            try {
                parsed = JSON.parse(jsonStr);
            } catch {
                return { analysis: null, rawText, error: 'LLM response JSON parse failed' };
            }

            const analysis = validateAnalysis(parsed);
            if (!analysis) {
                return { analysis: null, rawText, error: 'LLM response JSON schema invalid' };
            }

            return { analysis, rawText, error: null };
        } catch (err) {
            const message = err instanceof Error ? err.message : 'LLM error';
            this.logger.warn(`LLM analyze failed: ${message}`);
            return { analysis: null, rawText: '', error: message };
        }
    }
}
