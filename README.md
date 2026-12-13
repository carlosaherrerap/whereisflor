# Minimarket Donde Flor — Sistema POS e Inventario Local

Sistema de punto de venta al contado (`PEN / S/`) y catalogo multimedida disenado para operar en **2 PCs con Windows 10** en red local con costo `$0`.

## Arquitectura de Despliegue Local (2 PCs)

- **PC 1 (Servidor Local + Caja 1):** Ejecuta Docker Compose (`postgres` 16 + `api` Node/Fastify que tambien sirve el build web React en el puerto `3000`).
- **PC 2 (Caja 2):** No instala base de datos ni Docker; abre directamente en el navegador `http://<IP-LOCAL-PC1>:3000` y selecciona `PC 2` como terminal al iniciar sesion.

## Puesta en Marcha con Docker Compose (PC 1)

1. Revisa o ajusta las variables en `.env` (copiado desde `.env.example`).
2. Levanta PostgreSQL y la aplicacion:
   ```powershell
   docker compose up -d --build
   ```
3. Abre en el navegador de PC 1: `http://localhost:3000`
4. En **Windows 10** de PC 1, asegura que la red este en perfil **Privado** y habilita entrada TCP al puerto **3000** en el Firewall para que PC 2 acceda via `http://<IP-PC1>:3000`.

## Cuentas Iniciales (Semilla Idempotente)

Al arrancar por primera vez con la base de datos vacia se crean estos usuarios de prueba (cambia las claves mediante `SEED_ADMIN_PASSWORD` / `SEED_STAFF_PASSWORD` en `.env` o en gestion de usuarios):

- `admin` (`Administradora`) — clave inicial: `FlorAdmin2026`
- `jefe1` (`Jefe de Tienda`) — clave inicial: `FlorCaja2026`
- `caja1` (`Vendedor / Caja`) — clave inicial: `FlorCaja2026`
- `caja2` (`Vendedor / Caja`) — clave inicial: `FlorCaja2026`

> Toda sesion expira automaticamente cada dia al cruzar las **00:00** (zona horaria `America/Lima`).

## Comandos Utiles de Desarrollo

```powershell
npm install
npm run build:shared
npm run db:generate --workspace=@donde-flor/api
npm run test
npm run typecheck
npm run build
```

## Estructura del Monorepo

- `packages/shared/`: Aritmetica decimal exacta (`decimal.js`), validaciones Zod, roles y calculo de expiracion `00:00`.
- `apps/api/`: Backend Fastify + TypeScript + Prisma ORM + seguridad HTTP (cookies `HttpOnly`, rate-limit, Helmet, RBAC, bloqueos `FOR UPDATE OF p`, `idempotency_key`).
- `apps/web/`: Frontend React + Vite + Tailwind + Motion (`ease-linear` en `keydown` y `scrolldown` parallax plano) en paleta mate 60-30-10 (`#FAF8F4`, `#F1EDE4`, acento `#FF714E`).
- `docs/`: Analisis completo de requerimientos, arquitectura offline/backups, tecnologia, riesgos y hoja de ruta.
