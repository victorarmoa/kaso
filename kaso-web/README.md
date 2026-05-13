# kaso-web

Frontend de Kaso (Vite + React + TypeScript).

## Requisitos

- Node.js 20+
- API levantada en `http://localhost:3010` (o ajustar `VITE_API_URL`)

## Variables

Crear `.env` a partir de `.env.example`:

```env
VITE_API_URL=http://localhost:3010
```

## Desarrollo

```bash
npm install
npm run dev
```

App disponible en `http://localhost:5180`.

## Desarrollo (frontend en contenedor)

Si preferís levantar el frontend dentro del mismo compose que API/worker:

```bash
cd ../kaso-api/infra
podman compose up -d --build
```

Esto levanta el servicio `web` y expone `http://localhost:5180`.

## Validación E2E (standalone)

Prereq: API + worker corriendo en compose (Podman) y seed aplicado (incluye `admin@kaso.com` / `kaso123`).

1) Levantar backend:

```bash
cd ../kaso-api/infra
podman compose up -d --build
```

2) (Si hace falta) aplicar migraciones/seed en el contenedor `api`:

```bash
podman exec -it kaso_api_1 sh -lc "cd /app && npx prisma migrate deploy"
podman exec -it kaso_api_1 sh -lc "cd /app && node prisma/seed.js"
```

3) Correr el smoke desde `kaso-web` (login + listar casos + upload PDF):

```bash
cd ../../kaso-web
npm run smoke:e2e
```

Variables opcionales:
- `VITE_API_URL` (default `http://localhost:3010`)
- `KASO_EMAIL` / `KASO_PASSWORD`
- `KASO_PDF_PATH` (default `../test-upload.pdf`)

## Login de prueba

- Email: `admin@kaso.com`
- Password: `kaso123`
