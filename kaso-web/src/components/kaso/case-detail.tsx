"use client"

import { cn } from "@/lib/utils"
import type { CaseData } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { LlmAnalysisSection } from "@/components/kaso/llm-analysis-section"
import {
  ArrowLeft,
  ArrowRight,
  XCircle,
  Download,
  FileText,
  CheckCircle2,
  HelpCircle,
  Clock,
  AlertCircle,
  RotateCcw,
} from "lucide-react"

interface CaseDetailProps {
  caso: CaseData
  onBack: () => void
  onReprocessExtraction: (id: string) => void
  isReprocessing?: boolean
}

function UrgencyBadge({ urgencia }: { urgencia: CaseData["urgencia"] }) {
  const config = {
    VENCIDO: { label: "VENCIDO", className: "bg-red-500 text-white border-transparent" },
    HOY: { label: "HOY", className: "bg-orange-400 text-white border-transparent" },
    MANANA: { label: "MANANA", className: "bg-yellow-400 text-white border-transparent" },
    PROXIMOS_7: { label: "PROXIMOS 7 DIAS", className: "bg-blue-500 text-white border-transparent" },
    NORMAL: { label: "SIN PLAZO", className: "bg-gray-200 text-gray-700 border-transparent" },
  }
  const c = config[urgencia]
  return <Badge className={cn("text-xs", c.className)}>{c.label}</Badge>
}

function StatusBadge({ estado }: { estado: CaseData["estado"] }) {
  const config = {
    INGRESADO: { label: "Ingresado", className: "bg-gray-100 text-gray-600 border-gray-200" },
    EN_REVISION: { label: "En revision", className: "bg-blue-50 text-blue-600 border-blue-200" },
    EN_GESTION: { label: "En gestion", className: "bg-green-50 text-green-600 border-green-200" },
    CERRADO: { label: "Cerrado", className: "bg-gray-50 text-gray-400 border-gray-200" },
  }
  const c = config[estado]
  return <Badge variant="outline" className={cn("border text-xs", c.className)}>{c.label}</Badge>
}

const nextState: Record<string, string> = {
  INGRESADO: "EN_REVISION",
  EN_REVISION: "EN_GESTION",
  EN_GESTION: "CERRADO",
}

export function CaseDetail({ caso, onBack, onReprocessExtraction, isReprocessing = false }: CaseDetailProps) {
  const datosExtraidos = caso.datosExtraidos ?? []
  const plazos = caso.plazos ?? []
  const historial = caso.historial ?? []
  const fechaIngreso = caso.fechaIngreso ?? caso.lastUpdate
  const ultimaActualizacion = caso.ultimaActualizacion ?? caso.lastUpdate

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-gray-200 bg-white px-4 py-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={onBack}
          className="h-8 w-8 text-gray-700 hover:bg-gray-100"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="sr-only">Volver al dashboard</span>
        </Button>
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-bold text-gray-900">{caso.expediente}</h1>
          <p className="truncate text-sm text-gray-500">{caso.caratula}</p>
        </div>
        <div className="flex items-center gap-2">
          <UrgencyBadge urgencia={caso.urgencia} />
          <StatusBadge estado={caso.estado} />
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-4">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Main content - 2 cols */}
            <div className="flex flex-col gap-6 lg:col-span-2">
              {/* Summary */}
              <Card className="border-gray-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold text-gray-900">Resumen</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex items-start gap-2">
                      <Clock className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
                      <div>
                        <p className="text-xs text-gray-500">Ingreso</p>
                        <p className="text-sm font-medium text-gray-900">
                          {new Date(fechaIngreso + "T12:00:00").toLocaleDateString("es-AR", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Extracted Data */}
              <Card className="border-gray-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm font-semibold text-gray-900">Datos extraidos</CardTitle>
                    {caso.extractionError && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                        <AlertCircle className="h-3 w-3" />
                        Revision manual
                      </span>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  {caso.extractionError && (
                    <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      {caso.extractionError}
                    </div>
                  )}
                  {datosExtraidos.length === 0 ? (
                    <p className="text-sm text-gray-500">Todavia no hay datos extraidos para este caso.</p>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {datosExtraidos.map((dato, i) => (
                        <div key={i} className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 p-3">
                          <div>
                            <p className="text-xs text-gray-500">{dato.campo}</p>
                            <p className="text-sm font-medium text-gray-900">{dato.valor}</p>
                          </div>
                          {dato.confirmado ? (
                            <span className="flex items-center gap-1 text-xs font-medium text-green-600">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Confirmado
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-xs font-medium text-orange-500">
                              <HelpCircle className="h-3.5 w-3.5" />
                              Sugerido
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Plazos */}
              <Card className="border-gray-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold text-gray-900">Plazos y audiencias</CardTitle>
                </CardHeader>
                <CardContent>
                  {plazos.length === 0 ? (
                    <p className="text-sm text-gray-500">No hay plazos registrados.</p>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {plazos.map((plazo) => (
                        <div key={plazo.id} className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                          <div className={cn(
                            "mt-0.5 h-2 w-2 rounded-full shrink-0",
                            new Date(plazo.fecha) < new Date() ? "bg-red-500" : "bg-blue-500"
                          )} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-0.5">
                              <span className="text-xs font-medium uppercase text-gray-500">{plazo.tipo}</span>
                              <span className="text-xs text-gray-500">
                                {new Date(plazo.fecha + "T12:00:00").toLocaleDateString("es-AR", {
                                  weekday: "short",
                                  day: "2-digit",
                                  month: "short",
                                })}
                              </span>
                            </div>
                            <p className="text-sm text-gray-900">{plazo.descripcion}</p>
                            {plazo.evidencia && (
                              <p className="mt-1 text-xs text-gray-500">Evidencia: {plazo.evidencia}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Timeline / History */}
              <Card className="border-gray-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold text-gray-900">Historial</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="relative">
                    <div className="absolute bottom-2 left-[7px] top-2 w-px bg-gray-200" />
                    <div className="flex flex-col gap-4">
                      {historial.map((item, i) => (
                        <div key={i} className="flex items-start gap-3 relative">
                          <div className="z-10 mt-0.5 h-[14px] w-[14px] shrink-0 rounded-full border-2 border-indigo-500 bg-white" />
                          <div>
                            <p className="text-sm text-gray-900">{item.accion}</p>
                            <p className="text-xs text-gray-500">
                              {new Date(item.fecha + "T12:00:00").toLocaleDateString("es-AR", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}{" "}
                              &middot; {item.usuario}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {caso.analisisJuridico && <LlmAnalysisSection data={caso.analisisJuridico} />}
            </div>

            {/* Sidebar */}
            <div className="flex flex-col gap-4">
              {/* Actions */}
              <Card className="border-gray-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold text-gray-900">Acciones</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  {caso.estado !== "CERRADO" && nextState[caso.estado] && (
                    <Button size="sm" className="w-full bg-indigo-600 text-white hover:bg-indigo-700">
                      <ArrowRight className="mr-1.5 h-3.5 w-3.5" />
                      Avanzar a {nextState[caso.estado].replace("_", " ")}
                    </Button>
                  )}
                  {caso.estado !== "CERRADO" && (
                    <Button size="sm" variant="outline" className="w-full border-gray-200 text-gray-800 hover:bg-gray-50">
                      <XCircle className="mr-1.5 h-3.5 w-3.5" />
                      Cerrar caso
                    </Button>
                  )}
                  <Button size="sm" variant="outline" className="w-full border-gray-200 text-gray-800 hover:bg-gray-50">
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Exportar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full border-gray-200 text-gray-800 hover:bg-gray-50"
                    onClick={() => onReprocessExtraction(caso.id)}
                    disabled={isReprocessing}
                  >
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                    {isReprocessing ? "Reprocesando..." : "Reprocesar extraccion"}
                  </Button>
                  <Separator className="bg-gray-200" />
                  <Button size="sm" variant="ghost" className="w-full text-gray-800 hover:bg-gray-100">
                    <FileText className="mr-1.5 h-3.5 w-3.5" />
                    Abrir PDF original
                  </Button>
                </CardContent>
              </Card>

              {/* Quick info */}
              <Card className="border-gray-200 bg-white shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold text-gray-900">Informacion</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="flex flex-col gap-3">
                    <div>
                      <dt className="text-xs text-gray-500">Expediente</dt>
                      <dd className="text-sm font-medium text-gray-900">{caso.expediente}</dd>
                    </div>
                    <Separator className="bg-gray-200" />
                    <div>
                      <dt className="text-xs text-gray-500">Ultima actualizacion</dt>
                      <dd className="text-sm font-medium text-gray-900">
                        {new Date(ultimaActualizacion + "T12:00:00").toLocaleDateString("es-AR", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </dd>
                    </div>
                    <Separator className="bg-gray-200" />
                    <div>
                      <dt className="text-xs text-gray-500">Total plazos</dt>
                      <dd className="text-sm font-medium text-gray-900">{plazos.length}</dd>
                    </div>
                    <Separator className="bg-gray-200" />
                    <div>
                      <dt className="text-xs text-gray-500">Datos confirmados</dt>
                      <dd className="text-sm font-medium text-gray-900">
                        {datosExtraidos.filter((d) => d.confirmado).length} / {datosExtraidos.length}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </ScrollArea>
    </div>
  )
}
