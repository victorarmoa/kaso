# Prompt para Codex — Integración shadcn/ui + tema tweakcn en `kaso-web`

## Contexto

`kaso-web` es el frontend de una PWA jurídica llamada **Kaso**. Está construida con:
- **Vite + React + TypeScript**
- **Tailwind CSS v4** (ya instalado y funcionando)
- **tw-animate-css** (reemplaza tailwindcss-animate en v4)
- Sin shadcn/ui todavía

El dashboard ya tiene componentes propios (cards de casos, tabla de deadlines, badges de estado, formularios de upload). Tu tarea es:

1. Instalar y configurar shadcn/ui
2. Aplicar el tema exportado desde tweakcn
3. Migrar los componentes existentes a shadcn/ui
4. Agregar soporte de dark mode con toggle

**Hacé un commit git antes de empezar**: `git commit -m "chore: pre-shadcn baseline"` para tener punto de retorno.

---

## Stack y restricciones

- Tailwind v4 — NO hay `tailwind.config.js`, toda la config está en CSS
- El archivo CSS principal es `src/index.css` (o `src/globals.css`, verificar cuál existe)
- React 18+ con TypeScript strict
- Vite como bundler
- NO usar Next.js — este es un proyecto Vite puro
- NO instalar `tailwindcss-animate` — ya se usa `tw-animate-css`
- Puertos dev: frontend en `5180`, API en `http://localhost:3010`

---

## Paso 1 — Commit de seguridad

```bash
cd kaso-web
git add -A
git commit -m "chore: pre-shadcn baseline"
```

---

## Paso 2 — Inicializar shadcn/ui

```bash
npx shadcn@latest init
```

Responder al CLI exactamente así:

| Pregunta | Respuesta |
|---|---|
| Which style? | `new-york` |
| Which base color? | `neutral` |
| CSS variables? | `yes` |

Esto genera:
- `components.json` en la raíz del proyecto
- Modifica el CSS principal con variables de tema base
- Crea `src/lib/utils.ts` con el helper `cn()`

---

## Paso 3 — Verificar y corregir el CSS generado

Abrí el archivo CSS principal (`src/index.css` o `src/globals.css`) y verificá que tenga esta estructura exacta para Tailwind v4. Si el CLI generó algo diferente, corregirlo:

```css
@import "tailwindcss";
@import "tw-animate-css";

@custom-variant dark (&:is(.dark *));

:root {
  /* variables con valores hsl() o oklch() directamente */
  --background: oklch(...);
  --foreground: oklch(...);
  /* ... resto ... */
  --radius: 0.625rem;
}

.dark {
  --background: oklch(...);
  /* ... */
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px);
}
```

**Regla crítica**: en Tailwind v4, los colores van con el valor completo (`oklch(...)` o `hsl(...)`) en `:root`, y en `@theme inline` se mapean como `var(--nombre)` sin la función de color. Si el CLI generó el formato antiguo de Tailwind v3 (valores HSL sin envolver: `--background: 0 0% 100%`), migrarlo al formato v4.

---

## Paso 4 — Aplicar el tema de tweakcn

El usuario va a proveer el CSS exportado desde https://tweakcn.com/ (Tailwind v4, formato OKLCH).

Cuando el usuario pegue el CSS del tema:
1. Reemplazar **únicamente** los bloques `:root`, `.dark` y `@theme inline` en el CSS principal
2. NO tocar las líneas `@import "tailwindcss"`, `@import "tw-animate-css"` ni `@custom-variant dark`
3. NO mezclar variables del tema base generado por shadcn con las de tweakcn — tweakcn las sobreescribe todas

Si el usuario aún no tiene el CSS del tema, saltar este paso y continuar. Se puede aplicar después sin tocar nada más.

---

## Paso 5 — Instalar componentes shadcn/ui

Instalar los componentes necesarios para el dashboard de Kaso:

```bash
# Componentes core del dashboard
npx shadcn@latest add button
npx shadcn@latest add card
npx shadcn@latest add badge
npx shadcn@latest add table
npx shadcn@latest add input
npx shadcn@latest add label
npx shadcn@latest add select
npx shadcn@latest add textarea
npx shadcn@latest add dialog
npx shadcn@latest add dropdown-menu
npx shadcn@latest add avatar
npx shadcn@latest add separator
npx shadcn@latest add scroll-area
npx shadcn@latest add tabs

# Para notificaciones (reemplaza toast deprecado)
npx shadcn@latest add sonner

# Para el toggle de dark mode
npx shadcn@latest add toggle
```

Cada componente se instala en `src/components/ui/`. No modificar esos archivos directamente — son la capa base. Los componentes custom de Kaso van en `src/components/` (fuera de `ui/`).

---

## Paso 6 — Dark mode

### 6.1 Crear ThemeProvider

Crear `src/components/theme-provider.tsx`:

```tsx
import { createContext, useContext, useEffect, useState } from "react"

type Theme = "dark" | "light" | "system"

type ThemeProviderProps = {
  children: React.ReactNode
  defaultTheme?: Theme
  storageKey?: string
}

type ThemeProviderState = {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const ThemeProviderContext = createContext<ThemeProviderState>({
  theme: "system",
  setTheme: () => null,
})

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "kaso-theme",
  ...props
}: ThemeProviderProps) {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem(storageKey) as Theme) || defaultTheme
  )

  useEffect(() => {
    const root = window.document.documentElement
    root.classList.remove("light", "dark")

    if (theme === "system") {
      const systemTheme = window.matchMedia("(prefers-color-scheme: dark)")
        .matches
        ? "dark"
        : "light"
      root.classList.add(systemTheme)
      return
    }

    root.classList.add(theme)
  }, [theme])

  const value = {
    theme,
    setTheme: (theme: Theme) => {
      localStorage.setItem(storageKey, theme)
      setTheme(theme)
    },
  }

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  )
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext)
  if (context === undefined)
    throw new Error("useTheme must be used within a ThemeProvider")
  return context
}
```

### 6.2 Crear ModeToggle

Crear `src/components/mode-toggle.tsx`:

```tsx
import { Moon, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useTheme } from "@/components/theme-provider"

export function ModeToggle() {
  const { setTheme } = useTheme()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon">
          <Sun className="h-[1.2rem] w-[1.2rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute h-[1.2rem] w-[1.2rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          <span className="sr-only">Toggle theme</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => setTheme("light")}>
          Claro
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")}>
          Oscuro
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")}>
          Sistema
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
```

### 6.3 Wrappear la app en main.tsx

```tsx
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { ThemeProvider } from "@/components/theme-provider"
import App from "./App"
import "./index.css"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider defaultTheme="system" storageKey="kaso-theme">
      <App />
    </ThemeProvider>
  </StrictMode>
)
```

### 6.4 Agregar el toggle en el header del dashboard

En el componente de header/navbar principal del dashboard, importar y usar `<ModeToggle />`:

```tsx
import { ModeToggle } from "@/components/mode-toggle"

// Dentro del header:
<ModeToggle />
```

---

## Paso 7 — Migrar componentes existentes del dashboard

### Estrategia de migración

No borrar los componentes existentes de golpe. Migrar pantalla por pantalla en este orden de prioridad:

1. **Layout base** (sidebar, header, main wrapper)
2. **Dashboard principal** (cards de métricas, lista de casos)
3. **Vista de caso** (detalle, timeline de auditoría, deadlines)
4. **Formularios** (upload PDF, editar caso)
5. **Modales y confirmaciones**

** Preservá la estructura JSX existente, solo reemplazá los elementos HTML/clases por componentes shadcn equivalentes.

### Mapeo de componentes existentes → shadcn

| Componente actual | Reemplazar con |
|---|---|
| Card de caso custom | `<Card>`, `<CardHeader>`, `<CardContent>` |
| Badge de estado (INGRESADO, etc.) | `<Badge variant="...">` |
| Tabla de casos/deadlines | `<Table>`, `<TableHeader>`, `<TableRow>`, `<TableCell>` |
| Botones custom | `<Button variant="default|outline|ghost|destructive">` |
| Inputs de formulario | `<Input>` + `<Label>` |
| Select de estado | `<Select>`, `<SelectTrigger>`, `<SelectContent>`, `<SelectItem>` |
| Modal/Dialog | `<Dialog>`, `<DialogContent>`, `<DialogHeader>` |
| Dropdown de acciones | `<DropdownMenu>` |
| Toasts/notificaciones | `<Sonner>` (via `sonner` package) |
| Avatar de usuario | `<Avatar>`, `<AvatarFallback>` |

### Badges de estado de caso

Los estados de Kaso tienen semántica de urgencia. Usar variantes de Badge así:

```tsx
const estadoBadgeVariant = {
  INGRESADO: "secondary",
  EN_REVISION: "default",
  EN_GESTION: "default",
  CERRADO: "outline",
} as const

const estadoLabel = {
  INGRESADO: "Ingresado",
  EN_REVISION: "En revisión",
  EN_GESTION: "En gestión",
  CERRADO: "Cerrado",
} as const

// Uso:
<Badge variant={estadoBadgeVariant[caso.estado]}>
  {estadoLabel[caso.estado]}
</Badge>
```

Para urgencia de deadlines (usar className para color semántico):

```tsx
const urgenciaClasses = {
  CRITICA: "bg-destructive text-destructive-foreground",
  ALTA: "bg-orange-500 text-white",
  MEDIA: "bg-yellow-500 text-white",
  BAJA: "bg-secondary text-secondary-foreground",
} as const

<Badge className={urgenciaClasses[deadline.urgencia]}>
  {deadline.urgencia}
</Badge>
```

### Configurar alias de path `@/`

Verificar que `vite.config.ts` y `tsconfig.json` tengan el alias `@` apuntando a `src/`:

**vite.config.ts**:
```ts
import path from "path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5180,
  },
})
```

**tsconfig.json** (dentro de `compilerOptions`):
```json
{
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@/*": ["./src/*"]
    }
  }
}
```

Si no están, agregarlos antes de instalar cualquier componente de shadcn, porque los componentes generados usan `@/lib/utils` y `@/components/ui/...`.

---

## Paso 8 — Configurar Sonner para notificaciones

En el componente raíz del dashboard (o en `App.tsx`), agregar el Toaster de Sonner:

```tsx
import { Toaster } from "@/components/ui/sonner"

// Al final del JSX del App o layout:
<Toaster position="bottom-right" richColors />
```

Usar en cualquier componente:

```tsx
import { toast } from "sonner"

// Éxito
toast.success("Caso actualizado correctamente")

// Error
toast.error("No se pudo procesar el PDF")

// Info con descripción
toast.info("Procesando PDF", {
  description: "Este proceso puede tardar unos segundos"
})
```

Reemplazar cualquier sistema de toast/notificación propio que exista por Sonner.

---

## Paso 9 — PWA: verificar que el tema no rompa el manifest

En `public/manifest.webmanifest`, actualizar `theme_color` y `background_color` para que coincidan con el tema aplicado:

```json
{
  "theme_color": "#VALOR_DEL_TEMA",
  "background_color": "#VALOR_DEL_TEMA"
}
```

Los valores exactos dependen del tema elegido en tweakcn. Usar el color primario del tema para `theme_color` y el color de background para `background_color`.

---

## Definition of Done

- [ ] `npx shadcn@latest init` ejecutado sin errores
- [ ] `components.json` presente en la raíz de `kaso-web`
- [ ] `src/lib/utils.ts` con el helper `cn()` existe
- [ ] CSS principal tiene estructura correcta para Tailwind v4 (`@theme inline`)
- [ ] Alias `@/` funcionando en Vite y TypeScript (sin errores de import)
- [ ] Tema de tweakcn aplicado en `:root` y `.dark`
- [ ] Todos los componentes shadcn instalados corren sin errores de TypeScript
- [ ] ThemeProvider wrappea la app en `main.tsx`
- [ ] `<ModeToggle />` visible y funcional en el header del dashboard
- [ ] Dark mode cambia correctamente entre claro/oscuro/sistema
- [ ] Preferencia de tema persiste en localStorage con key `kaso-theme`
- [ ] Badge de estados de caso usa variantes de shadcn
- [ ] Badge de urgencia de deadlines usa clases semánticas correctas
- [ ] Sonner configurado y reemplaza el sistema de toast anterior
- [ ] `manifest.webmanifest` actualizado con colores del tema
- [ ] `npm run dev` levanta en puerto `5180` sin errores de consola
- [ ] No hay errores de TypeScript (`npm run tsc --noEmit` pasa limpio)

---

## Lo que NO hay que tocar en esta tarea

- Lógica de negocio (casos, deadlines, auditoría, claim)
- Servicios de API (`src/services/`)
- Hooks de datos (`useCase`, `useDeadlines`, etc.)
- Configuración de polling
- PWA service worker
- Variables de entorno (`VITE_API_URL`)

---

## Notas de compatibilidad Tailwind v4

- NO instalar `tailwindcss-animate` — ya está `tw-animate-css`
- NO crear `tailwind.config.js` — toda la config es en CSS con `@theme`
- Si el CLI de shadcn intenta instalar `tailwindcss-animate`, rechazarlo y verificar que `tw-animate-css` siga en el CSS
- Los colores en tweakcn v4 están en formato OKLCH — es correcto, no convertir a HSL
- `@layer base` ya no es necesario en v4 para las variables — van directo en `:root` fuera de cualquier `@layer`
