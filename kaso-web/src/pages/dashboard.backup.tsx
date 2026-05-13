"use client"

import { useState, useMemo, useEffect, useCallback, useRef } from "react"
import { cn } from "@/lib/utils"
import { mockNotifications } from "@/lib/mock-data"
import type { CaseStatus, UrgencyLevel, CaseData } from "@/lib/types"
import { AppSidebar } from "@/components/kaso/app-sidebar"
import { Topbar } from "@/components/kaso/topbar"
import { FilterBar } from "@/components/kaso/filter-bar"
import { DashboardSections } from "@/components/kaso/dashboard-section"
import { CaseDetail } from "@/components/kaso/case-detail"
import { NotificationsPanel } from "@/components/kaso/notifications-panel"
import { Button } from "@/components/ui/button"
import { Upload, X } from "lucide-react"
import { useAuth } from "@/context/AuthContext"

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
  deadlines?: Array<{
    id: string
    type: "VENCIMIENTO" | "AUDIENCIA" | "OTRO"
    dueAt: string
    label: string
    sourceSnippet?: string | null
  }>
  extractedData?: {
    extractionError?: string
    fields?: Array<{
      key: string
      label?: string
      value: string
      confidence?: number
    }>
    extractionConfirmation?: {
      confirmed?: boolean
    }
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

  const datosExtraidos = extractedFields.map((field) => ({
    campo: field.label ?? field.key,
    valor: field.value,
    confirmado: isConfirmed,
  }))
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
    plazos,
    historial: [],
  }
}

export default function KasoDashboard() {
  const { token, user } = useAuth()
  const apiBaseUrl = import.meta.env.VITE_API_URL || "http://localhost:3010"
  const [activeView, setActiveView] = useState("dashboard")

  const [searchQuery, setSearchQuery] = useState("")
  const [estadoFilter, setEstadoFilter] = useState<CaseStatus | "TODOS">("TODOS")
  const [asignacionFilter, setAsignacionFilter] = useState<"todos" | "mios" | "sin_asignar">("todos")
  const [urgenciaFilter, setUrgenciaFilter] = useState<UrgencyLevel | "TODOS">("TODOS")

  const [cases, setCases] = useState<CaseData[]>([])
  const [casesError, setCasesError] = useState<string | null>(null)
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const [isReprocessing, setIsReprocessing] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const currentUser = user?.email ?? ""

  const loadCases = useCallback(async () => {
    if (!token) return

    try {
      const res = await fetch(`${apiBaseUrl}/cases`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!res.ok) {
        throw new Error(`Failed to load cases: ${res.status}`)
      }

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
    const intervalId = window.setInterval(() => {
      void loadCases()
    }, 15000)

    return () => window.clearInterval(intervalId)
  }, [loadCases, token])

  const filteredCases = useMemo(() => {
    let result = cases

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter(
        (c) =>
          c.expediente.toLowerCase().includes(q) ||
          c.caratula.toLowerCase().includes(q) ||
          c.juzgado.toLowerCase().includes(q)
      )
    }

    if (estadoFilter !== "TODOS") {
      result = result.filter((c) => c.estado === estadoFilter)
    }

    if (asignacionFilter === "mios") {
      result = result.filter((c) => c.asignado === currentUser)
    } else if (asignacionFilter === "sin_asignar") {
      result = result.filter((c) => !c.asignado)
    }

    if (urgenciaFilter !== "TODOS") {
      result = result.filter((c) => c.urgencia === urgenciaFilter)
    }

    return result
  }, [cases, searchQuery, estadoFilter, asignacionFilter, urgenciaFilter])

  const selectedCase = selectedCaseId ? cases.find((c) => c.id === selectedCaseId) : null

  const unreadCount = mockNotifications.filter((n) => !n.leida).length

  async function handleTomar(id: string) {
    if (!token) return

    try {
      const res = await fetch(`${apiBaseUrl}/cases/${id}/claim`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!res.ok) {
        throw new Error("No se pudo tomar el caso")
      }

      await loadCases()
    } catch {
      setCasesError("No se pudo tomar el caso.")
    }
  }

  function handleOpenCase(id: string) {
    setSelectedCaseId(id)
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
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      })

      if (!res.ok) {
        throw new Error(`Upload failed: ${res.status}`)
      }

      const createdCase = (await res.json()) as { id: string }
      await loadCases()
      setUploadOpen(false)
      setSelectedUploadFile(null)
      setUploadError(null)
      setSelectedCaseId(createdCase.id)
    } catch {
      setUploadError("No se pudo subir el PDF. Intenta nuevamente.")
    } finally {
      setIsUploading(false)
    }
  }

  async function handleReprocessExtraction(id: string) {
    if (!token) return
    try {
      setIsReprocessing(true)
      const res = await fetch(`${apiBaseUrl}/cases/${id}/reprocess-extraction`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })
      if (!res.ok) {
        throw new Error("No se pudo reprocessar la extraccion")
      }
      await loadCases()
      setCasesError(null)
    } catch {
      setCasesError("No se pudo reprocessar la extraccion.")
    } finally {
      setIsReprocessing(false)
    }
  }

  function handleCloseUploadModal() {
    setUploadOpen(false)
    setSelectedUploadFile(null)
    setUploadError(null)
    setIsUploading(false)
  }

  return (
    <div className="flex h-screen flex-col bg-[#FAFAFF]">
      <div className="flex flex-1 flex-col">
        <Topbar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onUploadPdf={() => {
            setUploadOpen(true)
            setUploadError(null)
          }}
          onToggleNotifications={() => setNotificationsOpen(true)}
          unreadCount={unreadCount}
        />

        <div className="flex-1 overflow-auto">
          <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-4 p-4 xl:grid-cols-[16rem_minmax(0,1fr)]">
            <AppSidebar
              activeView={activeView}
              onNavigate={setActiveView}
            />

            <div className="min-w-0">
              {selectedCase ? (
                <CaseDetail
                  caso={selectedCase}
                  onBack={() => setSelectedCaseId(null)}
                  onReprocessExtraction={handleReprocessExtraction}
                  isReprocessing={isReprocessing}
                />
              ) : (
                <>
                  <FilterBar
                    estadoFilter={estadoFilter}
                    onEstadoChange={setEstadoFilter}
                    asignacionFilter={asignacionFilter}
                    onAsignacionChange={setAsignacionFilter}
                    urgenciaFilter={urgenciaFilter}
                    onUrgenciaChange={setUrgenciaFilter}
                  />

                  <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-4">
                    <SummaryCard
                      label="Vencidos"
                      value={cases.filter((c) => c.urgencia === "VENCIDO").length}
                      variant="destructive"
                    />
                    <SummaryCard
                      label="Hoy"
                      value={cases.filter((c) => c.urgencia === "HOY").length}
                      variant="warning"
                    />
                    <SummaryCard
                      label="Próximos 5 días"
                      value={cases.filter((c) => c.urgencia === "PROXIMOS_7").length}
                      variant="primary"
                    />
                    <SummaryCard
                      label="Total activos"
                      value={cases.filter((c) => c.estado !== "CERRADO").length}
                      variant="success"
                    />
                  </div>

                  <DashboardSections
                    cases={filteredCases}
                    onOpenCase={handleOpenCase}
                    onTomarCase={handleTomar}
                  />

                  {casesError && (
                    <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                      {casesError}
                    </div>
                  )}

                  {filteredCases.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-20 text-gray-500">
                      <p className="text-sm">No se encontraron casos con los filtros seleccionados.</p>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <NotificationsPanel
        open={notificationsOpen}
        onOpenChange={setNotificationsOpen}
        notifications={mockNotifications}
        onNotificationClick={(casoId) => {
          setSelectedCaseId(casoId)
        }}
      />

      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={handleCloseUploadModal}>
          <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-gray-900">Subir PDF</h2>
              <button onClick={handleCloseUploadModal} className="text-gray-400 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-gray-600 mb-4">
              Suba un documento PDF para crear un nuevo caso. Los datos serán extraídos automáticamente.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => handleUploadFileSelection(e.target.files?.[0] ?? null)}
            />
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onDrop={(e) => {
                e.preventDefault()
                handleUploadFileSelection(e.dataTransfer.files?.[0] ?? null)
              }}
              onDragOver={(e) => e.preventDefault()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  fileInputRef.current?.click()
                }
              }}
              className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 p-10"
            >
              <Upload className="h-10 w-10 text-gray-400 mb-3" />
              <p className="text-sm font-medium text-gray-700 mb-1">Arrastre un archivo o haga clic para seleccionar</p>
              <p className="text-xs text-gray-500">PDF de hasta 25 MB</p>
              {selectedUploadFile && (
                <p className="mt-3 max-w-full truncate text-xs font-medium text-gray-700">
                  Seleccionado: {selectedUploadFile.name}
                </p>
              )}
            </div>
            {uploadError && <p className="mt-3 text-xs text-red-600">{uploadError}</p>}
            <div className="flex justify-end mt-4">
              <Button
                onClick={handleUploadSubmit}
                disabled={isUploading}
                className="bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {isUploading ? "Subiendo..." : "Subir"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SummaryCard({
  label,
  value,
  variant,
}: {
  label: string
  value: number
  variant: "destructive" | "warning" | "primary" | "success"
}) {
  const variantStyles = {
    destructive: "bg-red-50 border-red-100",
    warning: "bg-orange-50 border-orange-100",
    primary: "bg-blue-50 border-blue-100",
    success: "bg-green-50 border-green-100",
  }

  const textStyles = {
    destructive: "text-red-600",
    warning: "text-orange-600",
    primary: "text-blue-600",
    success: "text-green-600",
  }

  return (
    <div className={cn(
      "flex flex-col items-center justify-center rounded-2xl border p-6",
      variantStyles[variant]
    )}>
      <span className={cn(
        "text-4xl font-bold mb-1",
        textStyles[variant]
      )}>
        {value}
      </span>
      <span className="text-sm text-gray-600">{label}</span>
    </div>
  )
}
