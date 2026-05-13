# Legado monorepo (`apps/`, `packages/`) — decisión y limpieza

Contexto: el repo raíz todavía conserva el monorepo original (workspaces) en `apps/` y `packages/`, pero ya existe la migración a repos standalone:

- `kaso-api/`
- `kaso-worker/`
- `kaso-web/`

## Recomendación (segura)

1) Primero cerrar la validación E2E del frontend standalone (ver `kaso-web/README.md`).
2) Luego mover `apps/` y `packages/` a una carpeta de archivo dentro del repo (no borrar todavía).
3) Cuando esté todo estable, recién ahí borrar el archivo/backup si se decide.

## Script sugerido (no destructivo)

Usar `scripts/move-legacy-monorepo.ps1` para mover `apps/` y `packages/` a `legacy/monorepo/` preservando contenido.

