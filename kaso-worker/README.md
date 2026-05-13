# kaso-worker

Worker de Kaso (NestJS + BullMQ + Prisma).

Procesa jobs de extraccion PDF en la cola `extract_pdf`.

## Requisitos

- Redis accesible
- Postgres accesible

## Variables principales

- `DATABASE_URL`
- `REDIS_URL`
- `STORAGE_DIR`

Referencia: `.env.example`.

## Desarrollo local

```bash
npm install
npm run start:dev
```

En flujo normal, se levanta desde `kaso-api/infra/compose.yaml`.

