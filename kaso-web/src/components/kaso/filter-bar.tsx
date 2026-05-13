"use client"

import { cn } from "@/lib/utils"
import type { CaseStatus, UrgencyLevel } from "@/lib/types"

interface FilterBarProps {
  estadoFilter: CaseStatus | "TODOS"
  onEstadoChange: (estado: CaseStatus | "TODOS") => void
  asignacionFilter: "todos" | "mios" | "sin_asignar"
  onAsignacionChange: (asignacion: "todos" | "mios" | "sin_asignar") => void
  urgenciaFilter: UrgencyLevel | "TODOS"
  onUrgenciaChange: (urgencia: UrgencyLevel | "TODOS") => void
}

const estados: { value: CaseStatus | "TODOS"; label: string }[] = [
  { value: "TODOS", label: "Todos" },
  { value: "INGRESADO", label: "Ingresado" },
  { value: "EN_GESTION", label: "En gestión" },
  { value: "EN_REVISION", label: "En revisión" },
  { value: "CERRADO", label: "Cerrado" },
]

const asignaciones: { value: "todos" | "mios" | "sin_asignar"; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "mios", label: "Solo míos" },
  { value: "sin_asignar", label: "Sin asignar" },
]

function ChipGroup<T extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string
  items: { value: T; label: string }[]
  value: T
  onChange: (val: T) => void
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-sm font-semibold text-gray-900 whitespace-nowrap">{label}</span>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <button
            key={item.value}
            onClick={() => onChange(item.value)}
            className={cn(
              "px-3 py-1 text-sm font-medium rounded-md transition-colors whitespace-nowrap",
              value === item.value
                ? "bg-teal-500 text-white"
                : "text-gray-600 hover:bg-gray-100"
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function FilterBar({
  estadoFilter,
  onEstadoChange,
  asignacionFilter,
  onAsignacionChange,
}: FilterBarProps) {
  return (
    <div className="bg-white rounded-2xl shadow-lg/5 border border-gray-200 p-6 mb-6">
      <h2 className="text-lg font-semibold text-gray-900 mb-4">Filtro de casos</h2>
      <div className="flex flex-wrap items-center gap-6">
        <ChipGroup label="Estado" items={estados} value={estadoFilter} onChange={onEstadoChange} />
        <ChipGroup label="Asignación" items={asignaciones} value={asignacionFilter} onChange={onAsignacionChange} />
      </div>
    </div>
  )
}
