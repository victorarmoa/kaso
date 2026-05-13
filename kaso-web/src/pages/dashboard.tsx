"use client"

import { useState, useMemo, useEffect, useCallback, useRef } from "react"
import { Bell, Bug, Clock3, FileText, Filter, Gavel, LayoutDashboard, Menu, Search, Upload, User, Users, X } from "lucide-react"
import { mockNotifications } from "@/lib/mock-data"
import type { CaseStatus, UrgencyLevel, CaseData } from "@/lib/types"
import { NotificationsPanel } from "@/components/kaso/notifications-panel"
import { LlmAnalysisSection } from "@/components/kaso/llm-analysis-section"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { useAuth } from "@/context/AuthContext"
import logoKasoUrl from "@/public/logo-kaso.svg"

type ApiCase = {
  id: string
  expediente: string
  caratula: string
  juzgado: string
  estado: CaseStatus
  urgencia: UrgencyLevel
  assignedUser: { email: string } | null
  proximoPlazo: string | null
  createdAt: string
  updatedAt: string
  extractedSchemaVersion?: string | null
  deadlines?: Array<{ id: string; type: "VENCIMIENTO" | "AUDIENCIA" | "OTRO"; dueAt: string; label: string; sourceSnippet?: string | null }>
  extractedData?: {
    extractionError?: string
    fields?: Array<{ key: string; label?: string; value: string; confidence?: number }>
    extractionConfirmation?: { confirmed?: boolean }
    llmProvider?: string
    llmModel?: string
    tipoResolucion?: "DECRETO" | "AUTO"
    resumen?: string
    implicaAccion?: boolean
    urgencia?: "ALTA" | "MEDIA" | "BAJA"
    plazoDetectado?: string | null
    riesgoProcesal?: "ALTO" | "MEDIO" | "BAJO"
    recomendacion?: string
    requiereRevisionManual?: boolean
    llmError?: string | null
  } | null
}

function formatDateOnly(isoDate: string): string {
  return new Date(isoDate).toISOString().slice(0, 10)
}

function mapApiCaseToUiCase(caso: ApiCase): CaseData {
  const createdDate = formatDateOnly(caso.createdAt)
  const updatedDate = formatDateOnly(caso.updatedAt)
  const extractedFields = caso.extractedData?.fields ?? []
  const isConfirmed = Boolean(caso.extractedData?.extractionConfirmation?.confirmed)

  const datosExtraidos = extractedFields.map((field) => ({ campo: field.label ?? field.key, valor: field.value, confirmado: isConfirmed }))
  const plazos = (caso.deadlines ?? []).map((deadline) => ({
    id: deadline.id,
    tipo: deadline.type,
    fecha: formatDateOnly(deadline.dueAt),
    descripcion: deadline.label,
    evidencia: deadline.sourceSnippet ?? undefined,
  }))

  return {
    id: caso.id,
    expediente: caso.expediente,
    caratula: caso.caratula,
    juzgado: caso.juzgado,
    estado: caso.estado,
    urgencia: caso.urgencia,
    asignado: caso.assignedUser?.email,
    proximoPlazo: caso.proximoPlazo ? formatDateOnly(caso.proximoPlazo) : undefined,
    lastUpdate: updatedDate,
    fechaIngreso: createdDate,
    ultimaActualizacion: updatedDate,
    datosExtraidos,
    extractionError: caso.extractedData?.extractionError ?? undefined,
    extractedSchemaVersion: caso.extractedSchemaVersion ?? undefined,
    analisisJuridico: caso.extractedData
      ? {
          llmProvider: caso.extractedData.llmProvider,
          llmModel: caso.extractedData.llmModel,
          tipoResolucion: caso.extractedData.tipoResolucion,
          resumen: caso.extractedData.resumen,
          implicaAccion: caso.extractedData.implicaAccion,
          urgencia: caso.extractedData.urgencia,
          plazoDetectado: caso.extractedData.plazoDetectado ?? null,
          riesgoProcesal: caso.extractedData.riesgoProcesal,
          recomendacion: caso.extractedData.recomendacion,
          requiereRevisionManual: caso.extractedData.requiereRevisionManual,
          llmError: caso.extractedData.llmError ?? null,
        }
      : undefined,
    plazos,
    historial: [],
  }
}

function statusTone(status: CaseStatus): string {
  if (status === "EN_REVISION") return "border-amber-200 bg-amber-50 text-amber-700"
  if (status === "EN_GESTION") return "border-sky-200 bg-sky-50 text-sky-700"
  if (status === "CERRADO") return "border-emerald-200 bg-emerald-50 text-emerald-700"
  return "border-neutral-200 bg-neutral-100 text-neutral-700"
}

function urgencyTone(urgencia: UrgencyLevel): string {
  if (urgencia === "VENCIDO") return "bg-rose-50 text-rose-700"
  if (urgencia === "HOY") return "bg-amber-50 text-amber-700"
  if (urgencia === "MANANA") return "bg-sky-50 text-sky-700"
  if (urgencia === "PROXIMOS_7") return "bg-indigo-50 text-indigo-700"
  return "bg-neutral-100 text-neutral-700"
}

function urgencyLabel(urgencia: UrgencyLevel): string {
  if (urgencia === "VENCIDO") return "VENCIDO"
  if (urgencia === "HOY") return "HOY"
  if (urgencia === "MANANA") return "MANANA"
  if (urgencia === "PROXIMOS_7") return "PROX. 7"
  return "NORMAL"
}

export default function KasoDashboard() {
  const { token, user, logout } = useAuth()
  const apiBaseUrl = import.meta.env.VITE_API_URL || "http://localhost:3010"

  const [activeView, setActiveView] = useState("dashboard")
  const [searchQuery, setSearchQuery] = useState("")
  const [estadoFilter, setEstadoFilter] = useState<CaseStatus | "TODOS">("TODOS")
  const [asignacionFilter, setAsignacionFilter] = useState<"todos" | "mios" | "sin_asignar">("todos")

  const [cases, setCases] = useState<CaseData[]>([])
  const [casesError, setCasesError] = useState<string | null>(null)
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null)

  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const unreadCount = mockNotifications.filter((n) => !n.leida).length

  const [uploadOpen, setUploadOpen] = useState(false)
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [isReprocessing, setIsReprocessing] = useState(false)
  const [isCancellingCreation, setIsCancellingCreation] = useState(false)
  const [pendingCreatedCaseId, setPendingCreatedCaseId] = useState<string | null>(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const currentUser = user?.email ?? ""

  const loadCases = useCallback(async () => {
    if (!token) return
    try {
      const res = await fetch(`${apiBaseUrl}/cases`, { headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) throw new Error(`Failed to load cases: ${res.status}`)
      const data = (await res.json()) as ApiCase[]
      setCases(data.map(mapApiCaseToUiCase))
      setCasesError(null)
    } catch {
      setCasesError("No se pudieron actualizar los casos.")
    }
  }, [apiBaseUrl, token])

  useEffect(() => {
    if (!token) return
    void loadCases()
    const intervalId = window.setInterval(() => void loadCases(), 15000)
    return () => window.clearInterval(intervalId)
  }, [loadCases, token])

  const filteredCases = useMemo(() => {
    let result = cases
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter((c) => c.expediente.toLowerCase().includes(q) || c.caratula.toLowerCase().includes(q) || c.juzgado.toLowerCase().includes(q))
    }
    if (estadoFilter !== "TODOS") result = result.filter((c) => c.estado === estadoFilter)
    if (asignacionFilter === "mios") result = result.filter((c) => c.asignado === currentUser)
    if (asignacionFilter === "sin_asignar") result = result.filter((c) => !c.asignado)
    if (pendingCreatedCaseId) {
      result = result.filter((c) => c.id !== pendingCreatedCaseId)
    }

    return result
  }, [cases, searchQuery, estadoFilter, asignacionFilter, currentUser, pendingCreatedCaseId])

  const selectedCase = useMemo(() => {
    if (!cases.length) return null
    if (selectedCaseId) {
      const exact = cases.find((c) => c.id === selectedCaseId)
      if (exact) return exact
    }
    if (filteredCases.length > 0) return filteredCases[0]
    return cases[0]
  }, [cases, filteredCases, selectedCaseId])

  const groupedByStatus = useMemo(() => ({
    INGRESADO: filteredCases.filter((c) => c.estado === "INGRESADO"),
    EN_REVISION: filteredCases.filter((c) => c.estado === "EN_REVISION"),
    EN_GESTION: filteredCases.filter((c) => c.estado === "EN_GESTION"),
    CERRADO: filteredCases.filter((c) => c.estado === "CERRADO"),
  }), [filteredCases])

  const isPendingCreation = Boolean(selectedCase && pendingCreatedCaseId && selectedCase.id === pendingCreatedCaseId)

  async function handleTomar(id: string) {
    if (!token) return
    try {
      const res = await fetch(`${apiBaseUrl}/cases/${id}/claim`, { method: "POST", headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) throw new Error("No se pudo tomar el caso")
      await loadCases()
    } catch {
      setCasesError("No se pudo tomar el caso.")
    }
  }

  async function handleReprocessExtraction(id: string) {
    if (!token) return
    try {
      setIsReprocessing(true)
      const res = await fetch(`${apiBaseUrl}/cases/${id}/reprocess-extraction`, { method: "POST", headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) throw new Error("No se pudo reprocessar la extraccion")
      await loadCases()
      setCasesError(null)
    } catch {
      setCasesError("No se pudo reprocessar la extraccion.")
    } finally {
      setIsReprocessing(false)
    }
  }

  function handleUploadFileSelection(file: File | null) {
    if (!file) return
    if (file.type !== "application/pdf") {
      setUploadError("Solo se permiten archivos PDF.")
      setSelectedUploadFile(null)
      return
    }
    setUploadError(null)
    setSelectedUploadFile(file)
  }

  async function handleUploadSubmit() {
    if (!token) {
      setUploadError("Sesion expirada. Inicia sesion nuevamente.")
      return
    }
    if (!selectedUploadFile) {
      setUploadError("Selecciona un PDF antes de subir.")
      return
    }

    try {
      setIsUploading(true)
      setUploadError(null)
      const formData = new FormData()
      formData.append("file", selectedUploadFile)

      const res = await fetch(`${apiBaseUrl}/cases/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })

      if (!res.ok) throw new Error(`Upload failed: ${res.status}`)

      const createdCase = (await res.json()) as { id: string }
      await loadCases()
      setSelectedCaseId(createdCase.id)
      setPendingCreatedCaseId(createdCase.id)
      setUploadOpen(false)
      setSelectedUploadFile(null)
      setUploadError(null)
    } catch {
      setUploadError("No se pudo subir el PDF. Intenta nuevamente.")
    } finally {
      setIsUploading(false)
    }
  }

  function handleCloseUploadModal() {
    setUploadOpen(false)
    setSelectedUploadFile(null)
    setUploadError(null)
    setIsUploading(false)
  }

  async function handleConfirmCaseCreation() {
    if (!pendingCreatedCaseId || selectedCaseId !== pendingCreatedCaseId) return
    setPendingCreatedCaseId(null)
    await loadCases()
  }

  async function handleCancelCaseCreation() {
    if (!token || !pendingCreatedCaseId || selectedCaseId !== pendingCreatedCaseId) return
    try {
      setIsCancellingCreation(true)
      const res = await fetch(`${apiBaseUrl}/cases/${pendingCreatedCaseId}/cancel-creation`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error("No se pudo cancelar la creación")
      setPendingCreatedCaseId(null)
      setSelectedCaseId(null)
      await loadCases()
      setCasesError(null)
    } catch {
      setCasesError("No se pudo cancelar la creación del caso.")
    } finally {
      setIsCancellingCreation(false)
    }
  }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <div className="min-h-screen lg:flex">
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-50 flex h-dvh w-55 flex-col border-r border-neutral-200 bg-white transition-transform lg:sticky lg:top-0 lg:z-auto lg:flex lg:translate-x-0",
            mobileMenuOpen ? "flex translate-x-0" : "hidden -translate-x-full",
          )}
        >
          <div className="shrink-0 border-b border-neutral-200 px-6 py-5">
            <div className="flex items-center gap-3">
              <img
                src={logoKasoUrl}
                alt="Kaso"
                className="h-13 w-auto"
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
            <p className="px-3 text-xs font-medium uppercase tracking-wide text-neutral-400">Navegación</p>
            <nav className="mt-3 space-y-1">
              {["dashboard", "casos", "documentos", "revisiones", "equipo"].map((item) => {
                const active = activeView === item
                return (
                  <button
                    key={item}
                    onClick={() => {
                      setActiveView(item)
                      setMobileMenuOpen(false)
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-medium",
                      active ? "bg-neutral-950 text-white" : "text-neutral-600 hover:bg-neutral-100",
                    )}
                  >
                    {item === "dashboard" && <LayoutDashboard className="h-4 w-4" />}
                    {item === "casos" && <Gavel className="h-4 w-4" />}
                    {item === "documentos" && <FileText className="h-4 w-4" />}
                    {item === "revisiones" && <Clock3 className="h-4 w-4" />}
                    {item === "equipo" && <Users className="h-4 w-4" />}
                    <span className="capitalize">{item}</span>
                  </button>
                )
              })}
            </nav>
          </div>

          <div className="sticky bottom-0 shrink-0 border-t border-neutral-200 bg-white p-4">
            <button onClick={logout} className="w-full rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-left text-sm font-medium text-neutral-700 hover:bg-white">
              Cerrar sesión ({user?.email ?? "usuario"})
            </button>
          </div>
        </aside>

        {mobileMenuOpen && (
          <button
            className="fixed inset-0 z-40 bg-black/30 lg:hidden"
            aria-label="Cerrar menú"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        <div className="flex-1">
          <header className="sticky top-2 z-40 bg-header-bg backdrop-blur">
            <div className="mx-auto max-w-[120rem] px-4 py-2 sm:px-6 lg:px-6">
              <div className="rounded-3xl bg-(--header-bg-card) px-6 py-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <button
                      className="mt-1 inline-flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-700 lg:hidden"
                      onClick={() => setMobileMenuOpen(true)}
                      aria-label="Abrir menú"
                    >
                      <Menu className="h-4 w-4" />
                    </button>
                    <div>
                      <h1 className="text-xl font-semibold tracking-tight text-(--header-text) sm:text-2xl">Dashboard de expedientes</h1>
                      <p className="text-xs text-(--header-text) sm:text-sm">Vista unificada de casos, documentos y estados operativos</p>
                    </div>
                  </div>

                  <div className="hidden items-center gap-3 md:flex">
                    <div className="relative w-90">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                      <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Expediente / carátula / texto..." className="h-10 rounded-xl border-neutral-200 bg-white pl-9" />
                    </div>
                    <button className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50">
                      <Filter className="h-4 w-4" /> Filtros
                    </button>
                    <button onClick={() => { setUploadOpen(true); setUploadError(null) }} className="inline-flex items-center gap-2 rounded-xl bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800">
                      <Upload className="h-4 w-4" /> Subir PDF
                    </button>
                    <button onClick={() => setNotificationsOpen(true)} className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50">
                      <Bell className="h-4 w-4" />
                      {unreadCount > 0 && <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">{unreadCount}</span>}
                    </button>
                    <button className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50"><Bug className="h-4 w-4" /></button>
                    <button className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-neutral-950 text-white"><User className="h-4 w-4" /></button>
                  </div>
                </div>
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-[120rem] px-3 py-4 sm:px-6 sm:py-6 lg:px-6">
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard label="Casos activos" value={cases.filter((c) => c.estado !== "CERRADO").length} badge="Live" tone="neutral" />
              <MetricCard label="En revisión" value={cases.filter((c) => c.estado === "EN_REVISION").length} badge="Prioridad" tone="amber" />
              <MetricCard label="Vencidos / Hoy" value={cases.filter((c) => c.urgencia === "VENCIDO" || c.urgencia === "HOY").length} badge="Urgente" tone="rose" />
              <MetricCard label="Cerrados" value={cases.filter((c) => c.estado === "CERRADO").length} badge="Mes" tone="emerald" />
            </section>

            {casesError && <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{casesError}</div>}

            <section className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-12">
              <div className="space-y-6 xl:col-span-8">
                <div className="rounded-2xl border border-neutral-200 bg-white shadow-sm sm:rounded-3xl">
                  <div className="border-b border-neutral-200 px-5 py-4 sm:px-6">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                      <div>
                        <h2 className="text-lg font-semibold text-neutral-950">Tabla de casos</h2>
                        
                      </div>
                      <div className="inline-flex rounded-2xl border border-neutral-200 bg-(--header-bg-card)/10 p-1">
                        <button onClick={() => setEstadoFilter("TODOS")} className={cn("rounded-xl px-3 py-2 text-xs font-medium", estadoFilter === "TODOS" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500")}>Todos</button>
                        <button onClick={() => setEstadoFilter("EN_GESTION")} className={cn("rounded-xl px-3 py-2 text-xs font-medium", estadoFilter === "EN_GESTION" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500")}>Activos</button>
                        <button onClick={() => setEstadoFilter("CERRADO")} className={cn("rounded-xl px-3 py-2 text-xs font-medium", estadoFilter === "CERRADO" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500")}>Cerrados</button>
                      </div>
                    </div>
                  </div>

                  <div className="md:hidden space-y-3 p-4">
                    {filteredCases.slice(0, 20).map((c) => (
                      <button
                        key={`mobile-${c.id}`}
                        onClick={() => setSelectedCaseId(c.id)}
                        className="w-full rounded-2xl border border-neutral-200 bg-white p-4 text-left"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-neutral-950">{c.expediente}</p>
                            <p className="mt-1 line-clamp-2 text-xs text-neutral-600">{c.caratula}</p>
                            <p className="mt-2 text-xs text-neutral-500">{c.juzgado}</p>
                          </div>
                          <span className={cn("rounded-full px-2 py-1 text-[11px] font-medium", urgencyTone(c.urgencia))}>
                            {urgencyLabel(c.urgencia)}
                          </span>
                        </div>
                        <div className="mt-3 flex items-center justify-between">
                          <span className={cn("rounded-full border px-2 py-1 text-[11px] font-medium", statusTone(c.estado))}>
                            {c.estado}
                          </span>
                          {!c.asignado && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                void handleTomar(c.id)
                              }}
                              className="rounded-xl bg-neutral-950 px-3 py-1.5 text-[11px] font-medium text-white"
                            >
                              Tomar
                            </button>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="hidden overflow-x-auto md:block">
                    <table className="min-w-full">
                      <thead>
                        <tr className="border-b border-neutral-200 bg-(--header-bg-card)/10 text-left">
                          <th className="px-5 py-3 text-xs font-medium uppercase tracking-wide text-neutral-500">Expediente</th>
                          <th className="px-5 py-3 text-xs font-medium uppercase tracking-wide text-neutral-500">Carátula</th>
                          <th className="px-5 py-3 text-xs font-medium uppercase tracking-wide text-neutral-500">Estado</th>
                          <th className="px-5 py-3 text-xs font-medium uppercase tracking-wide text-neutral-500">Responsable</th>
                          <th className="px-5 py-3 text-xs font-medium uppercase tracking-wide text-neutral-500">Urgencia</th>
                          <th className="px-5 py-3 text-xs font-medium uppercase tracking-wide text-neutral-500">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200">
                        {filteredCases.slice(0, 20).map((c) => (
                          <tr key={c.id} className="bg-white">
                            <td className="px-5 py-4"><p className="text-sm font-medium text-neutral-950">{c.expediente}</p><p className="mt-1 text-xs text-neutral-500">{c.juzgado}</p></td>
                            <td className="px-5 py-4"><p className="text-sm text-neutral-800">{c.caratula}</p></td>
                            <td className="px-5 py-4"><span className={cn("rounded-full border px-2.5 py-1 text-xs font-medium", statusTone(c.estado))}>{c.estado}</span></td>
                            <td className="px-5 py-4"><p className="text-sm text-neutral-800">{c.asignado ?? "Sin asignar"}</p></td>
                            <td className="px-5 py-4"><span className={cn("rounded-full px-2 py-1 text-xs font-medium", urgencyTone(c.urgencia))}>{urgencyLabel(c.urgencia)}</span></td>
                            <td className="px-5 py-4">
                              <div className="flex gap-2">
                                <button onClick={() => setSelectedCaseId(c.id)} className="rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50">Ver detalle</button>
                                {!c.asignado && <button onClick={() => void handleTomar(c.id)} className="rounded-xl bg-neutral-950 px-3 py-2 text-xs font-medium text-white hover:bg-neutral-800">Tomar</button>}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl border border-neutral-200 bg-white shadow-sm sm:rounded-3xl">
                  <div className="border-b border-neutral-200 px-5 py-4 sm:px-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-lg font-semibold text-neutral-950">Vista kanban por estados</h2>
                        <p className="mt-1 text-sm text-neutral-600">Seguimiento visual del pipeline operativo</p>
                      </div>
                      <button onClick={() => void loadCases()} className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-white">Actualizar vista</button>
                    </div>
                  </div>

                  <div className="p-4 sm:p-6">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      {([ ["INGRESADO", "neutral"], ["EN_REVISION", "amber"], ["EN_GESTION", "sky"], ["CERRADO", "emerald"] ] as const).map(([status, tone]) => (
                        <KanbanColumn key={status} status={status} tone={tone} cases={groupedByStatus[status]} onSelect={(id) => setSelectedCaseId(id)} />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <aside className="space-y-6 xl:col-span-4">
                <div className="rounded-2xl border border-neutral-200 bg-white shadow-sm sm:rounded-3xl">
                  <div className="border-b border-neutral-200 px-5 py-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h2 className="text-lg font-semibold text-neutral-950">Detalle de expediente</h2>
                        <p className="mt-1 text-sm text-neutral-600">Vista completa del caso seleccionado</p>
                      </div>
                      {selectedCase && (
                        <div className="flex flex-col items-end gap-2">
                          <span className={cn("rounded-full border px-3 py-1 text-xs font-medium", statusTone(selectedCase.estado))}>{selectedCase.estado}</span>
                          {isPendingCreation && (
                            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-[11px] font-medium text-indigo-700">
                              Pendiente de confirmación
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-5">
                    {selectedCase ? (
                      <>
                        <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
                          <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">Expediente</p>
                          <h3 className="mt-2 text-xl font-semibold tracking-tight text-neutral-950">{selectedCase.expediente}</h3>
                          <p className="mt-2 text-sm leading-6 text-neutral-600">{selectedCase.caratula}</p>
                          <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs text-neutral-600">
                            <span className="text-sm">🗓</span>
                            <span>Ingreso: {selectedCase.fechaIngreso ?? "-"}</span>
                          </div>
                        </div>

                        <div className="mt-5 rounded-2xl border border-neutral-200 bg-white shadow-sm">
                          <div className="border-b border-neutral-200 px-5 py-4">
                            <h2 className="text-lg font-semibold text-neutral-950">Panel de extracción</h2>
                            <p className="mt-1 text-sm text-neutral-600">Campos detectados desde el PDF</p>
                          </div>
                          <div className="p-5">
                            {selectedCase?.datosExtraidos && selectedCase.datosExtraidos.length > 0 ? (
                              <div className="space-y-3">
                                {selectedCase.datosExtraidos.slice(0, 6).map((field) => (
                                  <div key={`${selectedCase.id}-${field.campo}`} className="flex items-center justify-between rounded-2xl bg-neutral-50 px-4 py-3">
                                    <span className="text-sm text-neutral-700">{field.campo}</span>
                                    <span className="max-w-[12rem] truncate text-sm font-medium text-neutral-950">{field.valor}</span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="rounded-2xl bg-neutral-50 px-4 py-3 text-sm text-neutral-500">Sin campos extraídos todavía.</div>
                            )}
                          </div>
                        </div>

                        {selectedCase.extractionError && <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4"><p className="text-sm leading-6 text-neutral-700">{selectedCase.extractionError}</p></div>}
                        {selectedCase.analisisJuridico && (
                          <div className="mt-5">
                            <LlmAnalysisSection data={selectedCase.analisisJuridico} />
                          </div>
                        )}

                        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                          {isPendingCreation ? (
                            <>
                              <button
                                onClick={() => void handleConfirmCaseCreation()}
                                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-xs font-medium text-white hover:bg-emerald-700"
                              >
                                Confirmar creación
                              </button>
                              <button
                                onClick={() => void handleCancelCaseCreation()}
                                disabled={isCancellingCreation}
                                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                              >
                                {isCancellingCreation ? "Cancelando..." : "Cancelar creación"}
                              </button>
                            </>
                          ) : (
                            <>
                              {!selectedCase.asignado && (
                                <button onClick={() => void handleTomar(selectedCase.id)} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-neutral-950 px-4 py-3 text-xs font-medium text-white hover:bg-neutral-800">
                                  Tomar caso
                                </button>
                              )}
                              <button onClick={() => void handleReprocessExtraction(selectedCase.id)} disabled={isReprocessing} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-neutral-200 bg-white px-4 py-3 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-60">
                                {isReprocessing ? "Reprocesando..." : "Reprocesar extracción"}
                              </button>
                            </>
                          )}
                        </div>
                      </>
                    ) : (
                      <p className="text-sm text-neutral-500">No hay caso seleccionado.</p>
                    )}
                  </div>
                </div>
              </aside>
            </section>
          </main>
        </div>
      </div>

      <NotificationsPanel open={notificationsOpen} onOpenChange={setNotificationsOpen} notifications={mockNotifications} onNotificationClick={(casoId) => setSelectedCaseId(casoId)} />

      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={handleCloseUploadModal}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900">Subir PDF</h2>
              <button onClick={handleCloseUploadModal} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
            </div>
            <p className="mb-4 text-sm text-gray-600">Suba un PDF para crear un caso y disparar extracción automática.</p>
            <input ref={fileInputRef} type="file" accept="application/pdf" className="hidden" onChange={(e) => handleUploadFileSelection(e.target.files?.[0] ?? null)} />
            <div role="button" tabIndex={0} onClick={() => fileInputRef.current?.click()} onDrop={(e) => { e.preventDefault(); handleUploadFileSelection(e.dataTransfer.files?.[0] ?? null) }} onDragOver={(e) => e.preventDefault()} className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 p-10">
              <Upload className="mb-3 h-10 w-10 text-gray-400" />
              <p className="mb-1 text-sm font-medium text-gray-700">Arrastre un archivo o haga clic para seleccionar</p>
              <p className="text-xs text-gray-500">PDF de hasta 25 MB</p>
              {selectedUploadFile && <p className="mt-3 max-w-full truncate text-xs font-medium text-gray-700">Seleccionado: {selectedUploadFile.name}</p>}
            </div>
            {uploadError && <p className="mt-3 text-xs text-red-600">{uploadError}</p>}
            <div className="mt-4 flex justify-end">
              <Button onClick={() => void handleUploadSubmit()} disabled={isUploading} className="bg-neutral-950 text-white hover:bg-neutral-800 disabled:opacity-60">{isUploading ? "Subiendo..." : "Subir"}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function MetricCard({ label, value, badge, tone }: { label: string; value: number; badge: string; tone: "neutral" | "amber" | "rose" | "emerald" }) {
  const badgeTone = { neutral: "bg-neutral-100 text-neutral-700", amber: "bg-amber-50 text-amber-700", rose: "bg-rose-50 text-rose-700", emerald: "bg-emerald-50 text-emerald-700" }
  return (
    <div className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium text-neutral-500">{label}</p>
      <div className="mt-2 flex items-end justify-between">
        <p className="text-3xl font-semibold tracking-tight text-neutral-950">{value}</p>
        <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", badgeTone[tone])}>{badge}</span>
      </div>
    </div>
  )
}

function KanbanColumn({ status, tone, cases, onSelect }: { status: CaseStatus; tone: "neutral" | "amber" | "sky" | "emerald"; cases: CaseData[]; onSelect: (id: string) => void }) {
  const toneShell = { neutral: "border-neutral-200 bg-neutral-50", amber: "border-amber-200 bg-amber-50", sky: "border-sky-200 bg-sky-50", emerald: "border-emerald-200 bg-emerald-50" }
  const toneChip = { neutral: "text-neutral-700 ring-neutral-200", amber: "text-amber-700 ring-amber-100", sky: "text-sky-700 ring-sky-100", emerald: "text-emerald-700 ring-emerald-100" }

  return (
    <div className={cn("rounded-3xl border p-4", toneShell[tone])}>
      <div className="mb-4 flex items-center justify-between">
        <div><p className="text-sm font-medium text-neutral-950">{status}</p><p className="text-xs text-neutral-500">{cases.length} casos</p></div>
        <span className={cn("rounded-full bg-white px-2.5 py-1 text-xs font-medium ring-1", toneChip[tone])}>{cases.length}</span>
      </div>
      <div className="space-y-3">
        {cases.slice(0, 3).map((c) => (
          <button key={c.id} onClick={() => onSelect(c.id)} className="w-full rounded-2xl border border-neutral-200 bg-white p-4 text-left shadow-sm">
            <p className="text-sm font-medium text-neutral-950">{c.expediente}</p>
            <p className="mt-1 line-clamp-2 text-xs text-neutral-500">{c.caratula}</p>
            <div className="mt-3 flex items-center justify-between">
              <span className="text-xs text-neutral-500">{c.asignado ?? "Sin asignar"}</span>
              <span className={cn("rounded-full px-2 py-1 text-xs font-medium", urgencyTone(c.urgencia))}>{urgencyLabel(c.urgencia)}</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-neutral-50 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">{label}</p>
      <p className="mt-1 text-sm font-medium text-neutral-900">{value}</p>
    </div>
  )
}
