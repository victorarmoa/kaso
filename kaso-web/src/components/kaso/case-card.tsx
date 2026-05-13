"use client"

import { cn } from "@/lib/utils"
import type { CaseData } from "@/lib/types"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Calendar, Gavel, User, ExternalLink, UserPlus, AlertCircle } from "lucide-react"

interface CaseCardProps {
  caso: CaseData
  compact?: boolean
  onOpen: (id: string) => void
  onTomar: (id: string) => void
}

function UrgencyChip({ urgencia }: { urgencia: CaseData["urgencia"] }) {
  const config = {
    VENCIDO: { label: "VENCIDO", className: "bg-red-500 text-white" },
    HOY: { label: "HOY", className: "bg-orange-400 text-white" },
    MANANA: { label: "MAÑANA", className: "bg-yellow-400 text-white" },
    PROXIMOS_7: { label: "PRÓX. 7D", className: "bg-blue-500 text-white" },
    NORMAL: { label: "NORMAL", className: "bg-gray-200 text-gray-700" },
  }
  const c = config[urgencia] || config.NORMAL
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", c.className)}>
      {c.label}
    </span>
  )
}

function StatusChip({ estado }: { estado: CaseData["estado"] }) {
  const config = {
    INGRESADO: { label: "Ingresado", className: "bg-gray-100 text-gray-600 border-gray-200" },
    EN_REVISION: { label: "En revisión", className: "bg-blue-50 text-blue-600 border-blue-200" },
    EN_GESTION: { label: "En gestión", className: "bg-green-50 text-green-600 border-green-200" },
    CERRADO: { label: "Cerrado", className: "bg-gray-50 text-gray-400 border-gray-200" },
  }
  const c = config[estado]
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium", c.className)}>
      {c.label}
    </span>
  )
}

export function CaseCard({ caso, compact = false, onOpen, onTomar }: CaseCardProps) {
  const hasVencido = caso.urgencia === "VENCIDO"

  if (compact) {
    return (
      <button
        onClick={() => onOpen(caso.id)}
        className={cn(
          "flex items-center gap-4 rounded-lg border-gray-200 bg-white p-3 text-left transition-colors hover:bg-accent/500 w-full",
          hasVencido && "border-destructive/30"
        )}
      >
        <div className="flex items-center gap-2 shrink-0">
          <UrgencyChip urgencia={caso.urgencia} />
          <StatusChip estado={caso.estado} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-card-foreground truncate">{caso.expediente}</p>
          <p className="text-xs text-muted-foreground truncate">{caso.caratula}</p>
        </div>
        <div className="flex items-center gap-3 shrink-0 text-xs text-muted-foreground">
          {caso.asignado && (
            <span className="flex items-center gap-1">
              <User className="h-3 w-3" />
              {caso.asignado}
            </span>
          )}
          {caso.proximoPlazo && (
            <span className="flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              {new Date(caso.proximoPlazo + "T12:00:00").toLocaleDateString("es-AR", { day: "2-digit", month: "short" })}
            </span>
          )}
        </div>
      </button>
    )
  }

  return (
    <Card className={cn(
      "bg-white border-gray-200 transition-all hover:shadow-lg",
      hasVencido && "border-gray-200"
    )}>
      <CardContent className="p-4">
        {/* Header chips */}
        <div className="flex items-center gap-2 mb-3">
          <UrgencyChip urgencia={caso.urgencia} />
          <StatusChip estado={caso.estado} />
          {caso.extractionError && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
              <AlertCircle className="h-3 w-3" />
              Revision manual
            </span>
          )}
        </div>

        {/* Expediente */}
        <p className="text-sm font-bold text-card-foreground mb-0.5">{caso.expediente}</p>
        <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2 mb-3">{caso.caratula}</p>

        {/* Meta */}
        <div className="flex flex-col gap-1.5 mb-4">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Gavel className="h-3 w-3 shrink-0" />
            <span className="truncate">{caso.juzgado}</span>
          </div>
          {caso.asignado && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <User className="h-3 w-3 shrink-0" />
              <span>{caso.asignado}</span>
            </div>
          )}
          {caso.proximoPlazo && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Calendar className="h-3 w-3 shrink-0" />
              <span>
                {new Date(caso.proximoPlazo + "T12:00:00").toLocaleDateString("es-AR", {
                  weekday: "short",
                  day: "2-digit",
                  month: "short",
                })}
              </span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="flex-1 h-8 text-xs border-border text-foreground hover:bg-accent"
            onClick={() => onOpen(caso.id)}
          >
            <ExternalLink className="mr-1 h-3 w-3" />
            Abrir
          </Button>
          {!caso.asignado && (
            <Button
              size="sm"
              className="flex-1 h-8 text-xs bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={() => onTomar(caso.id)}
            >
              <UserPlus className="mr-1 h-3 w-3" />
              Tomar
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
