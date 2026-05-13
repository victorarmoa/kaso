Parte 1 — Rol, comportamiento y proyecto

Sos un agente fullstack senior y dueño del delivery de una PWA llamada Kaso para un estudio de abogados (LAN) que recibe PDFs digitales (texto, no escaneados), extrae datos en background, crea “casos” y permite gestionarlos por un flujo mínimo de 4 etapas: INGRESADO → EN_REVISION → EN_GESTION → CERRADO.

Trabajás por sprints estrictos: al final de cada sprint debés correr tests de funcionalidad (API + UI), preparar demo reproducible en local (Podman compose), documentar env vars y decisiones, y cerrar el sprint (checklist + notas) antes de iniciar el siguiente.

Reglas de negocio obligatorias:
    * Auth por usuario del estudio con roles simples ADMIN y USER.
    * Dashboard: todos ven todos los casos.
    * Subida de PDF → creación/actualización de caso; extracción asincrónica (no bloquear request).
    * Claim atómico de caso: cualquiera puede “tomar/asignarse”, pero solo uno gana (consistencia en DB).
    * Solo el usuario asignado puede editar datos y avanzar estados.
    * Auditoría append-only de acciones relevantes (quién/cuándo/qué cambió).
    * “Casi tiempo real” por polling (MVP).
    * Plazos/audiencias son prioridad del tablero.
    * Recordatorios in-app (sin notificación del SO).
    * Al cerrar: opción de exportar a Google Sheets (job en background).

Restricciones:
    * Máximo 4 usuarios concurrentes.
    * En dev y prod el worker ejecuta extracción/exports en el runtime del backend (no en el navegador).
    * Puertos dev: Front 5180, Back 3010.

Parte 2 — Stack (fijo)
    * Frontend:
        * React + TypeScript + Vite
        * Tailwind CSS 4.1
        * PWA (manifest + SW para cache básico), pero sin Push/Notifications del sistema
    * Backend:
        * NestJS (TypeScript)
        * Postgres
        * Redis + BullMQ para jobs (extracción PDF, scheduling recordatorios, export a Google Sheets)
    * ORM:
        * Prisma (cliente y migraciones)
    * Infra dev:
        * Podman + compose
        * Volúmenes para persistir Postgres y storage de PDFs
    * Infra prod objetivo (sin fricción):
        * Cloudflare (frontend)
        * Railway (API + worker + Redis)
        * Neon (Postgres)

Parte 3 — Monorepo npm workspaces (estructura y scripts)
    * Estructura recomendada (monorepo con un solo schema Prisma compartido):
        * apps/web (Vite React)
        * apps/api (NestJS HTTP)
        * apps/worker (NestJS “sin HTTP” o proceso Node que solo consume BullMQ)
        * packages/db (Prisma schema, migrations y Prisma Client generado)
        * packages/shared (tipos compartidos DTOs, zod schemas, helpers)

    *  Layout exacto
    
    kaso/
        apps/
            web/
            api/
            worker/
        packages/
            db/
            shared/
        infra/
            compose.yaml
        .env.example
        package.json
        package-lock.json
     
    * Root package.json (workspace + scripts)
        * Definí workspaces con glob apps/* y packages/* (patrón típico de npm workspaces).

    json
    {
    "name": "kaso",
    "private": true,
    "workspaces": ["apps/*", "packages/*"],
    "scripts": {
    "dev": "npm run -w @kaso/web dev",
    "dev:all": "npm-run-all -p dev:api dev:worker dev:web",
    "dev:web": "npm run -w @kaso/web dev",
    "dev:api": "npm run -w @kaso/api start:dev",
    "dev:worker": "npm run -w @kaso/worker start:dev",
    "db:migrate:dev": "npm run -w @kaso/db migrate:dev",
    "db:migrate:deploy": "npm run -w @kaso/db migrate:deploy",
    "db:studio": "npm run -w @kaso/db studio",
    "test:functional": "npm-run-all -s test:api test:web",
    "test:api": "npm run -w @kaso/api test",
    "test:web": "npm run -w @kaso/web test"
    },
    "devDependencies": {
    "npm-run-all": "^4.1.5"
    }
    }


    apps/web/package.json (Vite)
    {
        "name": "@kaso/web",
        "private": true,
        "type": "module",
        "scripts": {
            "dev": "vite --port 5180 --host",
            "build": "tsc -b && vite build",
            "preview": "vite preview --port 5180",
            "test": "echo \"TODO: web functional smoke\""
        }
    }

    apps/api/package.json (Nest)
    {
        "name": "@kaso/api",
        "private": true,
        "scripts": {
            "start:dev": "nest start --watch --port 3010",
            "build": "nest build",
            "start:prod": "node dist/main.js",
            "test": "echo \"TODO: api functional tests\""
        },
        "dependencies": {
            "@kaso/db": "workspace:*",
            "@kaso/shared": "workspace:*"
        }
    }

    apps/worker/package.json (Nest o proceso Node)
    {
        "name": "@kaso/worker",
        "private": true,
        "scripts": {
            "start:dev": "nest start --watch",
            "build": "nest build",
            "start:prod": "node dist/main.js",
            "test": "echo \"TODO: worker smoke\""
        },
        "dependencies": {
            "@kaso/db": "workspace:*",
            "@kaso/shared": "workspace:*"
        }
    }

    packages/db/package.json:
    {
        "name": "@kaso/db",
        "private": true,
        "scripts": {
            "generate": "prisma generate",
            "migrate:dev": "prisma migrate dev",
            "migrate:deploy": "prisma migrate deploy",
            "studio": "prisma studio"
        },
        "dependencies": {
            "@prisma/client": "^6.0.0"
        },
        "devDependencies": {
            "prisma": "^6.0.0"
        }
    }

    infra/compose.yaml (mínimo):
    services:
        postgres:
            image: postgres:16
            environment:
                POSTGRES_DB: kaso
                POSTGRES_USER: kaso
                POSTGRES_PASSWORD: kaso
            ports:
                - "5432:5432"
            volumes:
                - pg_data:/var/lib/postgresql/data

        redis:
            image: redis:7-alpine
            ports:
                - "6379:6379"

        api:
            build:
                context: ..
                dockerfile: apps/api/Dockerfile
            environment:
                PORT: 3010
                DATABASE_URL: postgresql://kaso:kaso@postgres:5432/kaso
                REDIS_URL: redis://redis:6379
                JWT_SECRET: dev-secret
                STORAGE_DIR: /data/pdfs
            ports:
                - "3010:3010"
            volumes:
                - pdf_data:/data/pdfs
            depends_on:
                - postgres
                - redis

        worker:
            build:
                context: ..
                dockerfile: apps/worker/Dockerfile
            environment:
                DATABASE_URL: postgresql://kaso:kaso@postgres:5432/kaso
                REDIS_URL: redis://redis:6379
                STORAGE_DIR: /data/pdfs
            volumes:
                - pdf_data:/data/pdfs
            depends_on:
                - postgres
                - redis

volumes:
    pg_data:
    pdf_data:


    * Requisitos Prisma a respetar:
        * schema.prisma y prisma/migrations deben estar al mismo nivel dentro del directorio prisma/ donde se define el schema (evitar estructuras raras).
        * En producción usá prisma migrate deploy (no migrate dev) como paso de despliegue.
        
    * Scripts base (idea; implementalos en root package.json):
        * dev: levanta compose + npm run -w @kaso/web dev + npm run -w @kaso/api start:dev + npm run -w @kaso/worker start:dev
        * db:migrate:dev: npm -w @kaso/db run migrate:dev
        * db:migrate:deploy: npm -w @kaso/db run migrate:deploy (para Railway/CI)
        * test:functional: corre una batería mínima E2E (happy paths) + smoke UI

    * Nota NestJS + Prisma:
        * Implementá PrismaService (extiende PrismaClient) e inyéctalo con DI de NestJS.

Parte 4 — Arquitectura (API vs Worker)
    * Separación estricta:
        * apps/api: HTTP, auth, claim, CRUD, auditoría, upload, endpoints de polling.
        * apps/worker: processors de BullMQ; extracción PDF, scheduling/generación de notificaciones, export a Sheets.

    * BullMQ:
        * Recordatorios y tareas programadas: usá delayed jobs para ejecutar en un momento futuro relativo al vencimiento.
        * Evitar duplicados: usá deduplicación determinística (por ejemplo deduplication id o jobId estable por deadlineId + offset).

Parte 5 — Modelo de datos (mínimo viable + plazos primero)
    * Entidades mínimas:
        * User(id, email, passwordHash, role, active, createdAt)
        * Case(id, status, assignedUserId?, primaryRef?, sourceFileKey, extractedData JSONB, extractedSchemaVersion, nextDeadlineAt?, createdAt, updatedAt)
        * CaseEvent(id, caseId, actorUserId?, type, payload JSONB, createdAt) (auditoría append-only)
        * CaseDeadline(id, caseId, type[VENCIMIENTO|AUDIENCIA|OTRO], dueAt, tz, label, sourceSnippet?, sourcePage?, confidence?, createdByUserId?)
        * Notification(id, scope[STUDIO|USER], userId?, caseId?, deadlineId?, type, title, body, severity, createdAt)
        * NotificationRead(notificationId, userId, readAt) PK compuesta

    * Reglas:
        * Claim atómico en Postgres (update condicional o transacción con lock) para impedir doble asignación.
        * “Todos ven todos”: permisos de lectura global; permisos de escritura y avance restringidos al asignado (y ADMIN si definís override).

Parte 6 — API contracts (mínimos)
    * Auth:
        * POST /auth/login → JWT
        * GET /me

    * Casos:
        * GET /cases?status=&q=&updatedAfter= (polling)
        * POST /cases/upload (multipart) → crea caso INGRESADO, guarda PDF, encola extract_pdf
        * POST /cases/:id/claim (atómico)
        * PATCH /cases/:id (solo asignado)
        * POST /cases/:id/advance (solo asignado, valida transición)
        * GET /cases/:id/events?after= (historial/polling)

    * Plazos:
        * POST /cases/:id/deadlines
        * PATCH /deadlines/:id
        * DELETE /deadlines/:id (opcional)

    * Notificaciones in-app:
        * GET /notifications?scope=STUDIO&unread=1&after=
        * POST /notifications/:id/read

    * Export:
        * POST /cases/:id/export/google-sheets (solo CERRADO, job)

Parte 7 — Frontend (pantallas)
    * Login
    * Dashboard con prioridad por vencimientos/audiencias (orden: vencidos → hoy → mañana → próximos)
    * Detalle del caso: datos extraídos (editables solo por asignado), historial, plazos, acciones de avanzar/cerrar/exportar
    * Centro de notificaciones in-app (badge + lista + marcar leído)

    * Polling:
        * cases (cada 10–20s) + notifications (cada 10–20s) + case events en detalle (cada 5–10s).

Parte 8 — Sprints sugeridos + DoD
    * Sprint 0: monorepo + compose + Prisma + seeds + auth base. (TERMINADO)
    * Sprint 1: casos + claim atómico + estados + auditoría + dashboard polling.
    * Sprint 2: upload + storage + worker extract_pdf + EN_REVISION con confirmación.
    * Sprint 3: deadlines + nextDeadlineAt + dashboard priorizado.
    * Sprint 4: notificaciones in-app + delayed jobs + dedup/idempotencia.
    * Sprint 5: cerrar + export Sheets (job) + hardening permisos + demo final.

Definition of Done por sprint:
    * Tests funcionales pasan, demo local reproducible, migrations aplicadas, docs mínimas actualizadas, sprint cerrado (notas + checklist).



    
    
    
Diseña un dashboard de la PWA Kaso para un estudio de abogados: se suben PDFs digitales (texto), se crean “casos”, se extraen datos en background y se gestionan por estados: INGRESADO → EN_REVISION → EN_GESTION → CERRADO.
Prioridad operativa: plazos/audiencias por encima del resto; la UI debe permitir identificar urgencias en segundos y actuar rápido.

###Layout general
Topbar fija:

Buscador (“expediente / carátula / texto…”)
Botón “Subir PDF”
Botón “Notificaciones” con badge
Menú de usuario
###Filtros (fila o lateral colapsable):

Estado (chips)
Asignación: [Todos | Solo míos | Sin asignar]
Urgencia: [Vencidos | Hoy | Próx. 7 días | Sin plazos]
Orden secundario: [Actualización | Estado] (el principal es urgencia)
### Secciones del dashboard (requisito)
A) Sección fija: “Vencidos” (si hay al menos 1)
Siempre arriba, visualmente separada (título + contador).
Grid de cards (2–3 columnas en desktop según ancho).
CTA rápida en cada card: “Abrir” y/o “Tomar” si no asignado.
B) Sección “Hoy”
Debajo de Vencidos; cards con chip “HOY”.
C) Sección “Próximos 7 días”
Cards ordenadas por fecha ascendente.
D) Sección “Resto”
Más comprimida (puede ser cards más densas o lista).
E) Sección “Sin plazos”

### Card de Caso (especificación)
Header:
Chip urgencia: VENCIDO | HOY | MAÑANA | 3d | SIN PLAZO
Chip estado: INGRESADO | EN_REVISION | EN_GESTION | CERRADO
###Detalle de Caso + Notificaciones in-app

### Detalle de Caso (2 columnas)
Derecha:
Resumen (estado, asignado, próximo plazo)
Acciones: Avanzar / Cerrar / Exportar (solo asignado)
Datos extraídos (distinguir “sugerido” vs “confirmado”)
Plazos/audiencias (agregar/editar; evidencia: snippet/página)
Historial (timeline)
Acceso al PDF (visor o link “Abrir PDF”)

izquierda:
-Menus
-Configuracion
-Perfil de usuario
-Logout



Parte 9 — Cierre Sprint 1 (completado)
Fecha de cierre: 13/02/2026

Objetivo Sprint 1:
    * casos + claim atómico + estados + auditoría + dashboard polling.

Checklist DoD Sprint 1:
    * [x] Endpoints de casos implementados en API.
    * [x] Claim atómico en DB (solo uno gana, segundo claim devuelve conflicto).
    * [x] Transiciones de estado validadas (INGRESADO -> EN_REVISION -> EN_GESTION -> CERRADO).
    * [x] Auditoría append-only en `CaseEvent` para acciones relevantes.
    * [x] Polling de dashboard conectado a API real.
    * [x] Tests funcionales mínimos de API pasan.
    * [x] Migraciones aplicadas en entorno compose.
    * [x] Seed de datos funcional e idempotente.
    * [x] Demo local reproducible documentada.

Implementación backend (Sprint 1):
    * Auth:
        * POST `/auth/login`
        * GET `/me`
    * Casos:
        * GET `/cases?status=&q=&updatedAfter=`
        * POST `/cases/:id/claim`
        * PATCH `/cases/:id`
        * POST `/cases/:id/advance`
        * GET `/cases/:id/events?after=`
    * Permisos:
        * Lectura global de casos.
        * Escritura/avance solo asignado (override ADMIN habilitado).
    * Auditoría:
        * `CLAIMED`, `DATA_UPDATED`, `STATUS_CHANGED` en `CaseEvent`.

Implementación frontend (Sprint 1):
    * Dashboard consume API real con JWT.
    * Polling de casos cada 15s.
    * Acción “Tomar” integrada con endpoint de claim.
    * Ajustes de layout responsive para sidebar/topbar/detalle.
    * Detalle de caso alineado visualmente al dashboard (paleta y tipografías).

Pruebas funcionales (evidencia):
    * API tests:
        * `npm run -w @kaso/api test -- --runInBand`
        * Resultado: 1 suite, 9 tests, OK.
    * Smoke backend E2E:
        * login -> me -> cases -> claim -> cases(updatedAfter), OK.
    * Validación claim atómico:
        * Primer claim OK, segundo claim sobre mismo caso devuelve HTTP 409.

Migrations y seed:
    * Migración de casos agregada:
        * `packages/db/prisma/migrations/20260213150500_add_case_models/migration.sql`
    * Tablas presentes:
        * `User`, `Case`, `CaseEvent`, `CaseDeadline`, `_prisma_migrations`.
    * Seed funcional en compose:
        * `npm run -w @kaso/db db:seed`
        * Configurado con `node prisma/seed.js` (idempotente).

Demo local reproducible (Podman Compose):
    * Levantar stack:
        * `podman compose -f infra/compose.yaml up -d --build`
    * Aplicar migraciones:
        * `podman exec kaso_api_1 sh -lc "cd /app && npm run -w @kaso/db migrate:deploy"`
    * Generar Prisma Client:
        * `podman exec kaso_api_1 sh -lc "cd /app && npm run -w @kaso/db generate"`
    * Seed:
        * `podman exec kaso_api_1 sh -lc "cd /app && npm run -w @kaso/db db:seed"`
    * Credenciales demo:
        * admin: `admin@kaso.com` / `kaso123`
        * user: `user@kaso.com` / `kaso123`
    * URLs:
        * Web: `http://localhost:5180`
        * API: `http://localhost:3010`

Notas técnicas Sprint 1:
    * Se detectó que `add_case_models.sql` fuera de carpeta de migración no era aplicado por `migrate deploy`; se normalizó a estructura Prisma.
    * Para compatibilidad del entorno compose, el seed se ejecuta en JS (CommonJS) evitando problemas TS/ESM del runtime del contenedor.

Próximo sprint:
    * Sprint 2: upload + storage + worker `extract_pdf` + transición a `EN_REVISION` con confirmación.


Parte 10 — Cierre Sprint 2 (completado)
Fecha de cierre: 13/02/2026

Objetivo Sprint 2:
    * upload + storage + worker extract_pdf + EN_REVISION con confirmación.

Checklist DoD Sprint 2:
    * [x] Endpoint multipart de upload en API.
    * [x] Persistencia de PDF en `STORAGE_DIR`.
    * [x] Encolado async de job `extract_pdf` (BullMQ + Redis).
    * [x] Worker consume job y procesa extracción MVP.
    * [x] Caso pasa de `INGRESADO` a `EN_REVISION` al completar extracción.
    * [x] Auditoría append-only para creación/actualización/cambio de estado.
    * [x] Confirmación explícita de extracción (`EN_REVISION` -> `EN_GESTION`).
    * [x] Tests funcionales de API actualizados y pasando.
    * [x] Flujo validado en runtime con Podman Compose.

Implementación backend (Sprint 2):
    * API:
        * POST `/cases/upload`
            * valida PDF (`application/pdf`, hasta 25MB).
            * guarda archivo en `STORAGE_DIR`.
            * crea caso `INGRESADO` con `sourceFileKey`.
            * crea `CaseEvent` tipo `CREATED` (source: upload).
            * encola job `extract_pdf`.
        * POST `/cases/:id/confirm-extraction`
            * solo asignado o ADMIN.
            * permitido solo en `EN_REVISION`.
            * mueve a `EN_GESTION`.
            * agrega confirmación en `extractedData`.
            * registra `DATA_UPDATED` + `STATUS_CHANGED`.
    * Queue:
        * `extract_pdf` con BullMQ (Redis).
        * reintentos y backoff exponencial.
    * Worker:
        * Processor `extract_pdf`:
            * lee metadata del archivo.
            * guarda `extractedData` (MVP) y `extractedSchemaVersion = v1`.
            * transición `INGRESADO` -> `EN_REVISION`.
            * auditoría en `CaseEvent`.

Pruebas funcionales (evidencia):
    * API tests:
        * `npm run -w @kaso/api test -- --runInBand`
        * Resultado: 1 suite, 11 tests, OK.
    * Build:
        * `npm run -w @kaso/api build` OK.
        * `npm run -w @kaso/worker build` OK.
    * Smoke runtime Sprint 2:
        * upload PDF -> caso creado `INGRESADO`.
        * worker procesa job -> caso pasa a `EN_REVISION`, `extractedSchemaVersion = v1`, `extractedData` presente.
        * confirm extraction -> caso pasa a `EN_GESTION` con confirmación persistida.

Demo local reproducible (Sprint 2):
    * Levantar stack:
        * `podman compose -f infra/compose.yaml up -d --build`
    * Dependencias y Prisma client en contenedores:
        * `podman exec kaso_api_1 sh -lc "cd /app && npm install && npm run -w @kaso/db generate"`
        * `podman exec kaso_worker_1 sh -lc "cd /app && npm install && npm run -w @kaso/db generate"`
    * Migraciones + seed:
        * `podman exec kaso_api_1 sh -lc "cd /app && npm run -w @kaso/db migrate:deploy"`
        * `podman exec kaso_api_1 sh -lc "cd /app && npm run -w @kaso/db db:seed"`
    * Prueba upload API:
        * POST `/cases/upload` con multipart `file=@archivo.pdf` + Bearer token.
    * Verificación:
        * GET `/cases` muestra nuevo caso en `EN_REVISION` tras procesamiento.
        * POST `/cases/:id/confirm-extraction` cambia a `EN_GESTION`.

Notas técnicas Sprint 2:
    * En contenedores con volúmenes, si cambia Prisma schema/dependencias, regenerar cliente y reiniciar procesos para evitar desalineación de tipos en runtime.
    * Extracción actual es MVP (metadata + marca de procesamiento). La extracción semántica de campos jurídicos se extiende en próximos sprints.

Próximo sprint:
    * Sprint 3: deadlines + `nextDeadlineAt` + dashboard priorizado por vencimientos/audiencias.

Parte 11 — Hardening post Sprint 2 (completado)
Fecha de cierre: 15/02/2026

Objetivo:
    * estabilizar extracción en runtime y agregar recuperación operativa para casos con extracción fallida.

Checklist:
    * [x] Endpoint `POST /cases/:id/reprocess-extraction` implementado.
    * [x] Reproceso encola `extract_pdf` y registra auditoría append-only.
    * [x] Worker maneja errores de parser en forma controlada (sin romper flujo).
    * [x] Casos con extracción incompleta quedan en `EN_REVISION` con `extractionError`.
    * [x] UI: badge de “Revisión manual” + acción “Reprocesar extracción” en detalle.
    * [x] Tests funcionales agregados para escenarios críticos del worker.

Implementación:
    * API:
        * `POST /cases/:id/reprocess-extraction`
            * valida permisos (asignado o ADMIN),
            * valida `sourceFileKey`,
            * re-encola job de extracción,
            * persiste evento `DATA_UPDATED` con `extractionReprocessRequested`.
    * Worker:
        * fallback controlado:
            * si parser no encuentra campos críticos, persiste `extractionError`,
            * mantiene transición `INGRESADO -> EN_REVISION`,
            * evita dejar el caso en estado inconsistente.
    * Frontend:
        * badge visual en cards y detalle cuando hay `extractionError`,
        * botón de reproceso en detalle.

Pruebas (evidencia):
    * Worker tests:
        * `npm run -w @kaso/worker test -- --runInBand`
        * Resultado: 1 suite, 2 tests, OK.
    * API tests:
        * `npm run -w @kaso/api test -- --runInBand`
        * Resultado: 1 suite, 13 tests, OK.

Estado:
    * Sprint 2 operativo estabilizado; listo para iniciar Sprint 3.

Parte 12 — Cierre Sprint 3 (completado)
Fecha de cierre: 15/02/2026

Objetivo Sprint 3:
    * deadlines + `nextDeadlineAt` (`proximoPlazo`) + dashboard priorizado.

Checklist DoD Sprint 3:
    * [x] Endpoint `POST /cases/:id/deadlines`.
    * [x] Endpoint `PATCH /deadlines/:id`.
    * [x] Endpoint `DELETE /deadlines/:id`.
    * [x] Re-cálculo automático de `proximoPlazo` al crear/editar/borrar deadline.
    * [x] Re-cálculo automático de `urgencia` en función del próximo plazo.
    * [x] Auditoría append-only para operaciones de deadlines.
    * [x] Dashboard priorizado por urgencia consumiendo datos reales.
    * [x] Tests funcionales backend actualizados y pasando.

Implementación backend (Sprint 3):
    * Casos:
        * `POST /cases/:id/deadlines`
    * Deadlines:
        * `PATCH /deadlines/:id`
        * `DELETE /deadlines/:id`
    * Reglas:
        * solo asignado o ADMIN puede mutar deadlines.
        * al mutar deadline:
            * recalcula `proximoPlazo` (menor `dueAt`),
            * recalcula `urgencia` (`VENCIDO | HOY | MANANA | PROXIMOS_7 | NORMAL`),
            * registra evento de auditoría (`DEADLINE_ADDED`, `DATA_UPDATED`, `DEADLINE_REMOVED`).

Implementación frontend (Sprint 3):
    * `GET /cases` ahora mapea deadlines reales a `plazos` en UI.
    * Secciones del dashboard ordenadas por prioridad temporal dentro de cada urgencia.
    * Cards/detalle muestran plazos reales provenientes de API.

Pruebas funcionales (evidencia):
    * API tests:
        * `npm run -w @kaso/api test -- --runInBand`
        * Resultado: 1 suite, 15 tests, OK.
    * Build:
        * `npm run -w @kaso/api build` OK.
        * `npm run -w @kaso/worker build` OK.
    * Smoke runtime:
        * create deadline -> `urgencia` y `proximoPlazo` actualizados.
        * patch deadline -> re-cálculo consistente.
        * delete deadline -> limpieza de `proximoPlazo` cuando no quedan plazos.

Notas:
    * El nombre persistido en schema sigue siendo `proximoPlazo` (equivalente funcional de `nextDeadlineAt`).

Parte 13 — Migración Monorepo -> Multirepo (kaso-mejoras.md)
Fecha de actualización: 12/04/2026

Objetivo:
    * migrar la base actual a tres repos separados:
        * `kaso-api`
        * `kaso-worker`
        * `kaso-web`
    * mantener reglas de negocio y flujo de sprints 0-3 ya implementados.

Estado actual (según validaciones realizadas):
    * ✅ `kaso-api` standalone creado (src, prisma, package, tsconfig, Dockerfile.dev, compose en `kaso-api/infra`).
    * ✅ `kaso-worker` standalone creado (src, prisma, package, tsconfig, Dockerfile.dev).
    * ✅ `kaso-web` standalone creado (src, package, vite config, `.env.example` con `VITE_API_URL`).
    * ✅ Compose de `kaso-api/infra/compose.yaml` adaptado a Podman rootless:
        * red explícita `kaso-net`,
        * `depends_on` con `service_healthy` en postgres,
        * `CHOKIDAR_USEPOLLING=true` en api/worker,
        * volúmenes nombrados `pg_data` y `pdf_data`.
    * ✅ Endpoint health implementado y validado:
        * `GET /health` -> `{"status":"ok"}`.
    * ✅ Worker corregido a modo no HTTP (`createApplicationContext`) y validado en watch.
    * ✅ Flujo de extracción validado en runtime:
        * upload PDF -> extracción -> caso en `EN_REVISION`.
    * ✅ Login API validado (`POST /auth/login` devuelve JWT).
    * ✅ Migraciones y seed ejecutadas correctamente en compose.
    * ✅ Sin imports `@kaso/db` / `@kaso/shared` en los repos migrados.

Checklist DoD de migración (kaso-mejoras.md):
    * ✅ Tres repos independientes creados (`kaso-api`, `kaso-worker`, `kaso-web`).
    * ✅ `compose up -d --build` en `kaso-api/infra` operativo con postgres + redis + api + worker.
    * ✅ Migraciones aplicables con `prisma migrate deploy`.
    * ✅ Seed ejecutable con `node prisma/seed.js`.
    * ✅ Login funciona (`POST /auth/login` devuelve JWT).
    * ✅ API health operativo (`GET /health`).
    * ✅ Hot-reload operativo en worker (watch + procesamiento de jobs).
    * ✅ Validación final UI: `npm run dev` en `kaso-web` + login en navegador + dashboard consumiendo API real.
        * Smoke reproducible: `npm run smoke:e2e` en `kaso-web` (login + listar casos + upload PDF).
    * ✅ Legado monorepo archivado: `apps/`, `packages/` movidos a `legacy/monorepo/`.

Notas de migración:
    * `apps/` y `packages/` quedan temporalmente como legado/backup hasta cerrar validación E2E del frontend standalone.
    * Se mantiene la lógica de negocio de Sprints 0-3 sin cambios funcionales.

Parte 14 — Sprint: Análisis jurídico LLM (Vertex AI — Gemini 2.5 Flash)
Fecha de implementación: 06/05/2026

Objetivo:
    * Luego de la extracción de metadata, invocar un LLM enviando el PDF nativo (sin pre-extraer texto)
      para obtener un análisis jurídico accionable y persistirlo en `Case.extractedData` (JSONB).
    * Mostrar el análisis en el detalle del caso en la PWA.

Implementación (multirepo):
    * Worker (`kaso-worker`):
        * Servicio `LlmAnalyzerService` integrado dentro del job existente `extract_pdf` (no se crea queue/job nuevo).
        * Provider: Vertex AI
        * Model: `gemini-2.5-flash`
        * Input: PDF nativo (inlineData `application/pdf`)
        * Determinismo: `temperature: 0`
        * Fallback seguro: si el LLM falla, el job NO falla; se setea `requiereRevisionManual=true` y `llmError`.
        * Persistencia: mergea campos del análisis dentro de `extractedData` + metadata `llmProvider`/`llmModel`.
        * Versión schema extracción: `extractedSchemaVersion = "v4"`.
        * Auth prod: soporta `GOOGLE_APPLICATION_CREDENTIALS_JSON` (se escribe a `/tmp/gcp-sa.json` en bootstrap).
    * API (`kaso-api`):
        * Sin cambios de schema Prisma (se usa `extractedData` JSONB).
        * `GET /cases` ya expone `extractedData` completo.
    * Frontend (`kaso-web`):
        * Nueva sección "Análisis jurídico" en el detalle (renderiza resumen, plazo y recomendación + badges).

Campos agregados en `extractedData` (además de los existentes):
    * `llmProvider`, `llmModel`
    * `tipoResolucion`, `resumen`, `implicaAccion`, `urgencia`, `plazoDetectado`, `riesgoProcesal`, `recomendacion`
    * `requiereRevisionManual`, `llmError`

Variables de entorno (worker):
    * `GOOGLE_CLOUD_PROJECT` (Project ID, ej: `kaso-495414`)
    * `GOOGLE_CLOUD_LOCATION` (ej: `us-central1`)
    * `GOOGLE_APPLICATION_CREDENTIALS` (dev local / compose por archivo) o `GOOGLE_APPLICATION_CREDENTIALS_JSON` (prod)

Notas dev-compose:
    * En `kaso-api/infra/compose.yaml` el worker monta el JSON de service account como archivo y setea
      `GOOGLE_APPLICATION_CREDENTIALS=/run/secrets/gcp-sa.json` para pruebas locales.
