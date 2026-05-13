# Prompt para Codex — Migración Kaso: Monorepo → Multirepo

## Contexto del proyecto

Sos el agente fullstack senior a cargo del delivery de **Kaso**, una PWA para un estudio de abogados que gestiona casos jurídicos mediante PDFs digitales. El proyecto existe y está avanzado (Sprints 0–3 completados + hardening post Sprint 2). Tu tarea es **migrar la estructura actual de monorepo npm workspaces a multirepo**, respetando todo lo ya implementado y aplicando las mejoras definidas a continuación.

---

## Estado actual del proyecto (monorepo)

```
kaso/
  apps/
    web/        → Vite + React + TypeScript (Sprint 1–3 UI implementada)
    api/        → NestJS HTTP (auth, casos, claim, deadlines, upload, auditoría)
    worker/     → NestJS BullMQ (extract_pdf processor)
  packages/
    db/         → Prisma schema + migrations + seed
    shared/     → tipos compartidos, DTOs
  infra/
    compose.yaml
  .env.example
  package.json  → npm workspaces root
```

### Sprints completados
- **Sprint 0**: monorepo + compose + Prisma + seeds + auth base
- **Sprint 1**: casos + claim atómico + estados + auditoría + dashboard polling
- **Sprint 2**: upload PDF + storage + worker extract_pdf + EN_REVISION
- **Hardening post S2**: reprocess-extraction + fallback controlado en worker
- **Sprint 3**: deadlines + nextDeadlineAt + dashboard priorizado por urgencia

### Stack fijo
- Frontend: React + TypeScript + Vite + Tailwind CSS 4.1 + PWA
- Backend: NestJS (TypeScript)
- BD: PostgreSQL (dev: contenedor Podman, prod: Neon)
- Queue: Redis + BullMQ
- ORM: Prisma
- Infra dev: Podman + docker-compose.exe como provider externo (rootless, WSL2)
- Infra prod: Cloudflare Pages (front) + Render (api + worker + Redis managed) + Neon (Postgres)

---

## Objetivo de esta tarea

Migrar el monorepo a **tres repositorios separados** con la siguiente estructura:

```
kaso-web/      → Frontend Vite + React
kaso-api/      → NestJS HTTP + Prisma
kaso-worker/   → NestJS BullMQ + Prisma
```

**Estrategia de código compartido: Opción A — Inline por repo**
Los tipos, DTOs y zod schemas que estaban en `packages/shared` se copian directamente dentro de cada repo que los necesita, en una carpeta `src/shared/`. No hay paquete publicado ni submodule. El schema de Prisma se duplica entre `kaso-api` y `kaso-worker` (cada uno tiene su propio `prisma/`).

---

## Entorno de desarrollo (DEV)

### Condiciones del entorno
- **OS**: Windows con WSL2
- **Podman**: rootless (`rootless=true`)
- **Compose provider**: `docker-compose.exe` externo (no plugin nativo Podman)
- **Frontend**: corre en el HOST (fuera de Podman), puerto `5180`
- **Todo lo demás**: dentro de Podman

### Mapa de servicios dev

| Servicio     | Dónde corre   | Puerto host | Notas                              |
|--------------|---------------|-------------|-------------------------------------|
| `postgres`   | Podman        | `5432`      | Volumen nombrado `pg_data`          |
| `redis`      | Podman        | `6379`      | Sin persistencia en dev             |
| `api`        | Podman        | `3010`      | `CHOKIDAR_USEPOLLING=true`          |
| `worker`     | Podman        | sin puerto  | `CHOKIDAR_USEPOLLING=true`          |
| `web` (Vite) | Host WSL2     | `5180`      | `VITE_API_URL=http://localhost:3010`|

### Reglas críticas del compose para este entorno

1. **Red explícita obligatoria**: todos los servicios deben estar en una red nombrada definida explícitamente en el compose. No confiar en la red default del provider. Esto resuelve la resolución de hostnames entre contenedores con docker-compose.exe sobre Podman rootless.

2. **CHOKIDAR_USEPOLLING=true** en `api` y `worker`: los eventos inotify no se propagan en WSL2 desde filesystem Windows. Sin esto el hot-reload con `nest start --watch` no funciona.

3. **Solo volúmenes nombrados**: no usar bind mounts de rutas Windows (`C:\...`). Usar únicamente volúmenes nombrados de Podman (`pg_data`, `pdf_data`).

4. **healthcheck en postgres**: el servicio `api` y `worker` deben tener `depends_on` con condición `service_healthy` sobre postgres, no solo `service_started`. Con docker-compose.exe como provider sobre Podman rootless, los contenedores arrancan en orden pero postgres no siempre está listo para aceptar conexiones cuando NestJS intenta conectar Prisma.

5. **El frontend no va en el compose**: Vite corre en el host con `npm run dev`. El `.env` del frontend debe tener `VITE_API_URL=http://localhost:3010` documentado.

---

## Estructura de cada repo

### `kaso-api/`

```
kaso-api/
  src/
    shared/           ← tipos/DTOs copiados de packages/shared
      types.ts
      dtos/
      schemas/        ← zod schemas si los hay
    auth/
    cases/
    deadlines/
    notifications/
    prisma.service.ts
    app.module.ts
    main.ts
  prisma/
    schema.prisma     ← copia del schema actual
    migrations/       ← todas las migrations existentes
    seed.ts / seed.js
  infra/
    compose.yaml      ← orquesta postgres + redis + api + worker
    Dockerfile.dev    ← imagen de desarrollo con hot-reload
  .env.example
  package.json
  tsconfig.json
  nest-cli.json
```

### `kaso-worker/`

```
kaso-worker/
  src/
    shared/           ← mismos tipos necesarios, copiados
      types.ts
    processors/
      extract-pdf.processor.ts
      export-sheets.processor.ts  ← (Sprint 5, placeholder)
    prisma.service.ts
    app.module.ts
    main.ts
  prisma/
    schema.prisma     ← misma copia del schema
    migrations/       ← mismas migrations (para migrate deploy en CI)
  Dockerfile.dev
  .env.example
  package.json
  tsconfig.json
  nest-cli.json
```

### `kaso-web/`

```
kaso-web/
  src/
    shared/           ← tipos/DTOs del frontend copiados
      types.ts
    components/
    pages/
    hooks/
    services/         ← api client (fetch/axios)
  public/
    manifest.webmanifest
    sw.js (o vite-plugin-pwa)
  .env.example        ← VITE_API_URL=http://localhost:3010
  package.json
  vite.config.ts
  tailwind.config.ts
  tsconfig.json
```

---

## compose.yaml actualizado (en `kaso-api/infra/`)

```yaml
name: kaso-dev

networks:
  kaso-net:
    driver: bridge

volumes:
  pg_data:
  pdf_data:

services:
  postgres:
    image: postgres:16
    networks:
      - kaso-net
    environment:
      POSTGRES_DB: kaso
      POSTGRES_USER: kaso
      POSTGRES_PASSWORD: kaso
    ports:
      - "5432:5432"
    volumes:
      - pg_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U kaso -d kaso"]
      interval: 5s
      timeout: 5s
      retries: 10

  redis:
    image: redis:7-alpine
    networks:
      - kaso-net
    ports:
      - "6379:6379"

  api:
    build:
      context: ..
      dockerfile: Dockerfile.dev
    networks:
      - kaso-net
    environment:
      PORT: 3010
      DATABASE_URL: postgresql://kaso:kaso@postgres:5432/kaso
      REDIS_URL: redis://redis:6379
      JWT_SECRET: dev-secret
      STORAGE_DIR: /data/pdfs
      CHOKIDAR_USEPOLLING: "true"
      CHOKIDAR_INTERVAL: "1000"
    ports:
      - "3010:3010"
    volumes:
      - pdf_data:/data/pdfs
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started

  worker:
    build:
      context: ../../kaso-worker
      dockerfile: Dockerfile.dev
    networks:
      - kaso-net
    environment:
      DATABASE_URL: postgresql://kaso:kaso@postgres:5432/kaso
      REDIS_URL: redis://redis:6379
      STORAGE_DIR: /data/pdfs
      CHOKIDAR_USEPOLLING: "true"
      CHOKIDAR_INTERVAL: "1000"
    volumes:
      - pdf_data:/data/pdfs
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started
```

---

## Dockerfiles de desarrollo

### `kaso-api/Dockerfile.dev`

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
COPY prisma/ ./prisma/
RUN npm install
RUN npx prisma generate
COPY . .
EXPOSE 3010
CMD ["npm", "run", "start:dev"]
```

### `kaso-worker/Dockerfile.dev`

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
COPY prisma/ ./prisma/
RUN npm install
RUN npx prisma generate
COPY . .
CMD ["npm", "run", "start:dev"]
```

---

## Scripts de arranque dev (flujo completo)

```bash
# 1. Levantar infraestructura (postgres + redis + api + worker)
cd kaso-api/infra
docker-compose up -d --build

# 2. Aplicar migraciones
docker-compose exec api npx prisma migrate deploy

# 3. Seed
docker-compose exec api node prisma/seed.js

# 4. Levantar frontend (en otra terminal, en el host)
cd kaso-web
npm install
npm run dev
# → http://localhost:5180
```

---

## Instrucciones de migración paso a paso

### Paso 1 — Crear los tres repos vacíos
Crear `kaso-api`, `kaso-worker`, `kaso-web` como repositorios Git independientes.

### Paso 2 — Migrar `kaso-api`
1. Copiar todo el contenido de `apps/api/src/` → `kaso-api/src/`
2. Copiar `packages/db/prisma/` → `kaso-api/prisma/`
3. Copiar `packages/shared/src/` → `kaso-api/src/shared/`
4. Actualizar todos los imports que referencien `@kaso/db` → `@prisma/client` directo
5. Actualizar todos los imports que referencien `@kaso/shared` → `../shared/...` (rutas relativas)
6. Crear `package.json` standalone (sin workspaces, dependencias explícitas)
7. Crear `Dockerfile.dev`
8. Crear `infra/compose.yaml` con el diseño de arriba

### Paso 3 — Migrar `kaso-worker`
1. Copiar `apps/worker/src/` → `kaso-worker/src/`
2. Copiar `packages/db/prisma/` → `kaso-worker/prisma/` (misma copia)
3. Copiar solo los tipos necesarios de `packages/shared/` → `kaso-worker/src/shared/`
4. Actualizar imports igual que en api
5. Crear `package.json` standalone
6. Crear `Dockerfile.dev`

### Paso 4 — Migrar `kaso-web`
1. Copiar `apps/web/src/` → `kaso-web/src/`
2. Copiar los tipos del frontend de `packages/shared/` → `kaso-web/src/shared/`
3. Actualizar imports que referencien `@kaso/shared` → `../shared/...`
4. Crear `.env.example` con `VITE_API_URL=http://localhost:3010`
5. Verificar `vite.config.ts` — asegurarse que el puerto esté en `5180`
6. Crear `package.json` standalone

### Paso 5 — Verificación de red en compose
Confirmar que en el `compose.yaml` final:
- Existe la sección `networks: kaso-net: driver: bridge`
- Todos los servicios tienen `networks: - kaso-net`
- `api` y `worker` tienen `depends_on` con `condition: service_healthy` sobre postgres
- `CHOKIDAR_USEPOLLING: "true"` está en `api` y `worker`

### Paso 6 — Smoke test
```bash
# Levantar y verificar que todos los contenedores quedan healthy
docker-compose ps

# Verificar API responde
curl http://localhost:3010/health  # o el endpoint que tengas

# Verificar login funciona
curl -X POST http://localhost:3010/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@kaso.com","password":"kaso123"}'

# Verificar frontend alcanza la API
# Abrir http://localhost:5180 y hacer login
```

---

## Reglas de negocio a preservar (no tocar)

- Auth JWT con roles ADMIN y USER
- Claim atómico de caso (Postgres update condicional, HTTP 409 en segundo claim)
- Solo asignado puede editar y avanzar estados
- Auditoría append-only en CaseEvent
- Flujo: INGRESADO → EN_REVISION → EN_GESTION → CERRADO
- Polling: casos cada 15s, notificaciones cada 10–20s, eventos de caso cada 5–10s
- Recordatorios in-app sin notificación del SO
- Extracción PDF asincrónica con BullMQ (nunca bloquear el request HTTP)
- Reprocess-extraction disponible para asignado o ADMIN
- Deadlines con recálculo automático de proximoPlazo y urgencia

---

## Lo que NO hay que implementar en esta migración

- Cambios en lógica de negocio existente
- Nuevas features (eso es Sprint 4+)
- SSE / WebSockets (mejora futura)
- R2 / storage externo (mejora futura, en dev usamos volumen Podman)
- Extracción semántica con LLM (backlog)

---

## Definition of Done de esta migración

- [ ] Tres repos independientes con Git init propio
- [ ] `docker-compose up -d --build` en `kaso-api/infra/` levanta postgres + redis + api + worker sin errores
- [ ] `docker-compose ps` muestra todos los servicios healthy/running
- [ ] Migraciones aplicables con `docker-compose exec api npx prisma migrate deploy`
- [ ] Seed ejecutable con `docker-compose exec api node prisma/seed.js`
- [ ] Login funciona: `POST /auth/login` devuelve JWT
- [ ] `npm run dev` en `kaso-web/` levanta Vite en puerto 5180
- [ ] El frontend puede hacer login y ver el dashboard con datos reales de la API
- [ ] No hay imports rotos de `@kaso/db` ni `@kaso/shared` en ningún repo
- [ ] Hot-reload funciona en `api` y `worker` dentro de Podman (CHOKIDAR_USEPOLLING)
