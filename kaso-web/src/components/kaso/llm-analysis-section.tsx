import { cn } from "@/lib/utils"

type LlmUrgencia = "ALTA" | "MEDIA" | "BAJA"
type LlmRiesgo = "ALTO" | "MEDIO" | "BAJO"

export type LlmAnalysisData = {
  llmProvider?: string
  llmModel?: string
  tipoResolucion?: "DECRETO" | "AUTO"
  resumen?: string
  implicaAccion?: boolean
  urgencia?: LlmUrgencia
  plazoDetectado?: string | null
  riesgoProcesal?: LlmRiesgo
  recomendacion?: string
  requiereRevisionManual?: boolean
}

function urgencyTone(urgencia: LlmUrgencia): string {
  if (urgencia === "ALTA") return "bg-red-50 text-red-700 border-red-200"
  if (urgencia === "MEDIA") return "bg-amber-50 text-amber-700 border-amber-200"
  return "bg-emerald-50 text-emerald-700 border-emerald-200"
}

function riskTone(riesgo: LlmRiesgo): string {
  if (riesgo === "ALTO") return "bg-red-50 text-red-700 border-red-200"
  if (riesgo === "MEDIO") return "bg-amber-50 text-amber-700 border-amber-200"
  return "bg-emerald-50 text-emerald-700 border-emerald-200"
}

export function LlmAnalysisSection({ data }: { data: LlmAnalysisData }) {
  const hasAny =
    Boolean(data?.resumen) ||
    Boolean(data?.plazoDetectado) ||
    Boolean(data?.recomendacion) ||
    Boolean(data?.urgencia) ||
    Boolean(data?.riesgoProcesal) ||
    Boolean(data?.requiereRevisionManual)

  if (!hasAny) return null

  return (
    <div className="rounded-2xl border border-blue-100 bg-blue-50/40 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-blue-700">Análisis jurídico</span>
          <span className="rounded-md border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-medium text-blue-700">
            IA · {data.llmModel ? data.llmModel : "Gemini"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.urgencia && (
            <span className={cn("rounded-md border px-2 py-0.5 text-[11px] font-medium", urgencyTone(data.urgencia))}>
              Urgencia {data.urgencia.toLowerCase()}
            </span>
          )}
          {data.riesgoProcesal && (
            <span className={cn("rounded-md border px-2 py-0.5 text-[11px] font-medium", riskTone(data.riesgoProcesal))}>
              Riesgo {data.riesgoProcesal.toLowerCase()}
            </span>
          )}
        </div>
      </div>

      {data.requiereRevisionManual && (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-yellow-200 bg-yellow-50 p-3">
          <span className="text-sm">⚠️</span>
          <p className="text-xs text-yellow-800">El análisis automático no pudo completarse. Revisión manual recomendada.</p>
        </div>
      )}

      {data.resumen && (
        <div className="mb-3">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-blue-700">Resumen</p>
          <p className="text-sm leading-relaxed text-gray-800">{data.resumen}</p>
        </div>
      )}

      {data.plazoDetectado && (
        <div className="mb-3">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-blue-700">Plazo detectado</p>
          <div className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-white px-3 py-1.5">
            <span className="text-base">⏱</span>
            <span className="text-sm font-medium text-gray-800">{data.plazoDetectado}</span>
          </div>
        </div>
      )}

      {data.recomendacion && (
        <div>
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-blue-700">Acción recomendada</p>
          <div className="rounded-md border border-blue-200 bg-white p-3">
            <p className="whitespace-pre-line text-sm leading-relaxed text-gray-800">{data.recomendacion}</p>
          </div>
        </div>
      )}
    </div>
  )
}

