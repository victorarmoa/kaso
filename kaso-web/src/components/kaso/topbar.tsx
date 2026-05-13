"use client"

import { Search, Upload, Bell, Bug, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

interface TopbarProps {
  searchQuery: string
  onSearchChange: (query: string) => void
  onUploadPdf: () => void
  onToggleNotifications: () => void
  unreadCount: number
}

export function Topbar({
  searchQuery,
  onSearchChange,
  onUploadPdf,
  onToggleNotifications,
  unreadCount,
}: TopbarProps) {
  return (
    <header className="sticky top-0 z-30 w-full border-b border-gray-200 bg-white">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-6">
        {/* Logo */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 rounded-lg bg-gray-900 px-3 py-1.5 text-sm font-bold text-white">
            KASO
          </div>
          <span className="text-sm text-gray-500">Gestion de casos</span>
        </div>

        {/* Search */}
        <div className="relative mx-6 max-w-md flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            type="text"
            placeholder="Buscar expediente / carátula / texto..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="h-9 rounded-lg border-gray-200 bg-gray-50 pl-9 text-gray-900 placeholder:text-gray-400"
          />
        </div>

        {/* Actions */}
        <div className="flex items-center gap-3">
          <Button
            onClick={onUploadPdf}
            size="sm"
            className="h-9 rounded-lg bg-indigo-600 px-4 text-white hover:bg-indigo-700"
          >
            <Upload className="mr-1.5 h-4 w-4" />
            Subir PDF
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleNotifications}
            className="relative h-9 w-9 rounded-lg text-gray-700 hover:bg-gray-100"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="h-9 rounded-lg text-gray-700 hover:bg-gray-100"
          >
            <Bug className="mr-1.5 h-4 w-4" />
            Bugs
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-full bg-gray-900 text-gray-700 hover:bg-gray-100"
          >
            <User className="h-4 w-4 text-white" />
          </Button>
        </div>
      </div>
    </header>
  )
}
