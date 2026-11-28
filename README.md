> [!WARNING]
> **DEPRECADO.** Este repo ya no se mantiene. Usa [muestralo-v2](https://github.com/Jeff-Aporta/muestralo-v2).

# muestralo-main — consola matriz

Consola interna del equipo **Muéstralo**: vista global del ecosistema multi-tenant. Front 100% estático (vanilla JS + IS Web Components por CDN), publicable en GitHub Pages.

## Funcionalidades

- Tenants: tabla con semáforo de vigencia de suscripción, alta de tenants y edición de config por tenant (modo soporte con `x-app` conmutable).
- Métricas globales: ingresos, pedidos, usuarios, visitas, conversión por canal (WhatsApp vs Wompi), productos top del ecosistema.
- Cobros: vista de suscripciones ordenada por vigencia, con vencidos destacados.

## Uso

La sesión vive bajo el tenant reservado (`x-app: matriz`) y entra quien tenga el
permiso SEG `GET:/api/tenants`. No se comprueba ningún nombre de rol: manda el
mapa de permisos que devuelve `GET /api/permisos`. Sin carrito ni catálogo de
compra: es solo monitoreo y soporte.

## `cdn/` — módulos comunes del ecosistema

Este repo es la **fuente única** de los módulos que comparten todas las APIs
propias (Muéstralo, RAG y las que vengan). Son TypeScript tipado, sin build:

| Módulo | Qué resuelve |
|---|---|
| `list-filter.ts` | Contrato `ListFilter` del método `QUERY`: parseo y validación estricta. |
| `list-sql.ts` | `buildListQuery`: filtro → SQL seguro (where, orden, paginación, distinct). |
| `db-core.ts` | `DbPojo` + `DbController` (modelo pojo/controlador por tabla) y helpers. |
| `seg-core.ts` | `SegEngine`: roles y permisos agnósticos (nada quemado en código) + DDL SEG. |

Se publican en `https://muestralo-api.jeffaporta.workers.dev/cdn/{archivo}` con
`content-type: text/typescript`, para importarlos por URL desde cualquier API Deno.
Cada API mantiene un pin local en su `vendor/` (`deno task vendor`) porque
wrangler no resuelve imports `https:` al empaquetar.

**Al tocar un módulo:** commit aquí, luego `deno task vendor` + `deploy` en cada API.
