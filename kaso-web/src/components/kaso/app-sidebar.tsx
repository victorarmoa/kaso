"use client"

import { cn } from "@/lib/utils"
import {
  LayoutDashboard,
  Bell,
  FileText,
  Users,
} from "lucide-react"

interface AppSidebarProps {
  activeView: string
  onNavigate: (view: string) => void
}

const navItems = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "notificaciones", label: "Notificaciones", icon: Bell, badge: 6 },
  { id: "pdfs", label: "PDFs", icon: FileText },
  { id: "equipo", label: "Equipo", icon: Users },
]

export function AppSidebar({ activeView, onNavigate }: AppSidebarProps) {
  return (
    <aside className="w-full xl:sticky xl:top-20 xl:w-64">
      {/* Menu Card */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4">
        <h2 className="text-xs font-semibold text-gray-500 mb-3 px-2 uppercase tracking-wide">Menú</h2>
        <nav className="flex flex-col gap-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={cn(
                "flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors relative",
                activeView === item.id
                  ? "bg-gray-900 text-white"
                  : "text-gray-700 hover:bg-gray-50"
              )}
            >
              <div className="flex items-center gap-3">
                <item.icon className="h-5 w-5 shrink-0" />
                <span>{item.label}</span>
              </div>
              {item.badge && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>
    </aside>
  )
}
