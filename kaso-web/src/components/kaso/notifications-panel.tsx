"use client"

import { cn } from "@/lib/utils"
import type { Notification } from "@/lib/types"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Clock, UserPlus, ArrowRightLeft, Server } from "lucide-react"

interface NotificationsPanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  notifications: Notification[]
  onNotificationClick: (casoId: string) => void
}

const iconMap = {
  plazo: Clock,
  asignacion: UserPlus,
  estado: ArrowRightLeft,
  sistema: Server,
}

export function NotificationsPanel({
  open,
  onOpenChange,
  notifications,
  onNotificationClick,
}: NotificationsPanelProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[380px] bg-card border-border p-0">
        <SheetHeader className="px-6 py-4 border-b border-border">
          <SheetTitle className="text-foreground">Notificaciones</SheetTitle>
          <SheetDescription className="text-muted-foreground">
            {notifications.filter((n) => !n.leida).length} sin leer
          </SheetDescription>
        </SheetHeader>
        <ScrollArea className="h-[calc(100vh-100px)]">
          <div className="flex flex-col">
            {notifications.map((notif) => {
              const notifType = notif.tipo ?? "sistema"
              const caseId = notif.casoId ?? notif.caseId
              const message = notif.mensaje ?? notif.message ?? ""
              const date = notif.fecha ?? notif.date ?? new Date().toISOString().slice(0, 10)
              const Icon = iconMap[notifType]
              return (
                <button
                  key={notif.id}
                  onClick={() => {
                    if (caseId) {
                      onNotificationClick(caseId)
                      onOpenChange(false)
                    }
                  }}
                  className={cn(
                    "flex items-start gap-3 px-6 py-4 text-left transition-colors hover:bg-accent/50 border-b border-border",
                    !notif.leida && "bg-primary/5"
                  )}
                >
                  <div className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                    notifType === "plazo" && "bg-destructive/15 text-destructive",
                    notifType === "asignacion" && "bg-warning/15 text-warning",
                    notifType === "estado" && "bg-primary/15 text-primary",
                    notifType === "sistema" && "bg-secondary text-muted-foreground",
                  )}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={cn(
                      "text-sm leading-relaxed text-foreground",
                      !notif.leida && "font-medium"
                    )}>
                      {message}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {new Date(date + "T12:00:00").toLocaleDateString("es-AR", {
                        day: "2-digit",
                        month: "short",
                      })}
                    </p>
                  </div>
                  {!notif.leida && (
                    <div className="h-2 w-2 rounded-full bg-primary shrink-0 mt-2" />
                  )}
                </button>
              )
            })}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}
