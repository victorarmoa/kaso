"use client"

import { cn } from "@/lib/utils"
import type { CaseData } from "@/lib/types"
import { CaseCard } from "./case-card"
import { AlertTriangle, Clock, CalendarDays, MoreHorizontal, HelpCircle } from "lucide-react"

interface DashboardSectionProps {
  title: string
  count: number
  icon: React.ReactNode
  cases: CaseData[]
  compact?: boolean
  variant?: "destructive" | "warning" | "default" | "muted"
  onOpenCase: (id: string) => void
  onTomarCase: (id: string) => void
}

export function DashboardSection({
  title,
  count,
  icon,
  cases,
  compact = false,
  variant = "default",
  onOpenCase,
  onTomarCase,
}: DashboardSectionProps) {
  if (cases.length === 0) return null

  return (
    <section className="mb-8">
      {/* Section header */}
      <div className="flex items-center gap-2 mb-4 pb-2 border-b border-gray-300">
        <span className={cn(
          "flex items-center justify-center h-6 w-6 rounded-md",
          variant === "destructive" && "bg-red-100 text-red-600",
          variant === "warning" && "bg-orange-100 text-orange-600",
          variant === "default" && "bg-blue-100 text-blue-600",
          variant === "muted" && "bg-gray-100 text-gray-600",
        )}>
          {icon}
        </span>
        <h2 className={cn(
          "text-sm font-semibold",
          variant === "destructive" && "text-red-600",
          variant === "warning" && "text-orange-600",
          variant === "default" && "text-blue-600",
          variant === "muted" && "text-gray-600",
        )}>
          {title}
        </h2>
        <span className={cn(
          "flex items-center justify-center h-5 min-w-5 rounded-full px-1.5 text-[10px] font-bold",
          variant === "destructive" && "bg-red-500 text-white",
          variant === "warning" && "bg-orange-400 text-white",
          variant === "default" && "bg-blue-500 text-white",
          variant === "muted" && "bg-gray-300 text-gray-700",
        )}>
          {count}
        </span>
      </div>

      {/* Cards grid or list */}
      {compact ? (
        <div className="flex flex-col gap-2">
          {cases.map((caso) => (
            <CaseCard
              key={caso.id}
              caso={caso}
              compact
              onOpen={onOpenCase}
              onTomar={onTomarCase}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cases.map((caso) => (
            <CaseCard
              key={caso.id}
              caso={caso}
              onOpen={onOpenCase}
              onTomar={onTomarCase}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export function DashboardSections({
  cases,
  onOpenCase,
  onTomarCase,
}: {
  cases: CaseData[]
  onOpenCase: (id: string) => void
  onTomarCase: (id: string) => void
}) {
  const byDeadlineAsc = (a: CaseData, b: CaseData) => (a.proximoPlazo ?? "9999-12-31").localeCompare(b.proximoPlazo ?? "9999-12-31")
  const vencidos = cases.filter((c) => c.urgencia === "VENCIDO").sort(byDeadlineAsc)
  const hoy = cases.filter((c) => c.urgencia === "HOY").sort(byDeadlineAsc)
  const manana = cases.filter((c) => c.urgencia === "MANANA").sort(byDeadlineAsc)
  const proximos7 = cases
    .filter((c) => c.urgencia === "PROXIMOS_7")
    .sort(byDeadlineAsc)
  const sinPlazo = cases.filter((c) => c.urgencia === "NORMAL").sort((a, b) => (b.lastUpdate ?? "").localeCompare(a.lastUpdate ?? ""))

  // "Resto" = MANANA (could also include other)
  const resto = manana

  return (
    <>
      <DashboardSection
        title="Vencidos"
        count={vencidos.length}
        icon={<AlertTriangle className="h-3.5 w-3.5" />}
        cases={vencidos}
        variant="destructive"
        onOpenCase={onOpenCase}
        onTomarCase={onTomarCase}
      />
      <DashboardSection
        title="Hoy"
        count={hoy.length}
        icon={<Clock className="h-3.5 w-3.5" />}
        cases={hoy}
        variant="warning"
        onOpenCase={onOpenCase}
        onTomarCase={onTomarCase}
      />
      <DashboardSection
        title="Proximos 7 dias"
        count={proximos7.length}
        icon={<CalendarDays className="h-3.5 w-3.5" />}
        cases={proximos7}
        onOpenCase={onOpenCase}
        onTomarCase={onTomarCase}
      />
      <DashboardSection
        title="Resto"
        count={resto.length}
        icon={<MoreHorizontal className="h-3.5 w-3.5" />}
        cases={resto}
        compact
        variant="muted"
        onOpenCase={onOpenCase}
        onTomarCase={onTomarCase}
      />
      <DashboardSection
        title="Sin plazos"
        count={sinPlazo.length}
        icon={<HelpCircle className="h-3.5 w-3.5" />}
        cases={sinPlazo}
        compact
        variant="muted"
        onOpenCase={onOpenCase}
        onTomarCase={onTomarCase}
      />
    </>
  )
}
