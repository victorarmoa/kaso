# kaso-api

Backend HTTP de Kaso (NestJS + Prisma).

## Requisitos

- Podman + compose funcionando
- Node.js 20+

## Desarrollo (infra completa)

```bash
cd infra
podman compose -f compose.yaml up -d --build
podman compose -f compose.yaml exec api npx prisma migrate deploy
podman compose -f compose.yaml exec api node prisma/seed.js
```

Servicios:

- API: `http://localhost:3010`
- Health: `http://localhost:3010/health`
- Postgres: `localhost:5432`
- Redis: `localhost:6379`

## Smoke test

```bash
curl http://localhost:3010/health
curl -X POST http://localhost:3010/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@kaso.com","password":"kaso123"}'
```

