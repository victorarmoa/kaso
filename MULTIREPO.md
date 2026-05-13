# Kaso (multirepo) — levantar en local

Este repo raíz conserva documentación y utilidades. Los servicios “vivos” están en:

- `kaso-api/` (API NestJS + Prisma)
- `kaso-worker/` (worker BullMQ)
- `kaso-web/` (frontend Vite)

El legado del monorepo original fue archivado en `legacy/monorepo/`.

## Levantar backend + worker + frontend (todo con Podman)

```bash
cd kaso-api/infra
podman compose up -d --build
podman compose exec api npx prisma migrate deploy
podman compose exec api node prisma/seed.js
```

URLs:
- Frontend: `http://localhost:5180`
- API: `http://localhost:3010`
- Health: `http://localhost:3010/health`

Login:
- `admin@kaso.com` / `kaso123`

## Smoke E2E rápido (sin navegador)

```bash
cd kaso-web
npm run smoke:e2e
```

