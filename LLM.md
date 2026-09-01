# LLM.md — muestralo-main

Consola matriz del equipo Muéstralo **y fuente única de los módulos comunes**
a todas las APIs propias. Si vas a escribir código para cualquier app del
ecosistema, empieza por aquí: lo que ya existe no se reimplementa.

## Qué vive en este repo

| Ruta | Qué es | Quién lo consume |
|---|---|---|
| `cdn/list-filter.ts` | Contrato `ListFilter` del método `QUERY`: parseo y validación estricta (claves extra → error). | Toda API propia |
| `cdn/list-sql.ts` | `buildListQuery`: filtro → SQL seguro (where, orden, paginación, distinct). | Toda API propia |
| `cdn/db-core.ts` | `DbPojo` + `DbController` (modelo pojo/controlador por tabla) y helpers `sha256Hex`, `nowIso`, `randomHex`, `parseJsonColumn`. | Toda API propia |
| `cdn/seg-core.ts` | `SegEngine`: roles y permisos agnósticos + DDL de las tablas `seg_*`. | Toda API con seguridad |
| `cdn/brand-palette.ts` | Genera una paleta completa de is-webcomponents desde un color de marca. | Molde / paletas locales |
| `cdn/errores-core.ts` | Prefijo `app` de is-errores (`web-` / `android-`), normalizar. | is-errores y quien reporte |
| `index.html`, `js/main.js`, `css/main.css` | La consola matriz (tenants, métricas globales, cobros, soporte). | — |

## Cómo se consumen los módulos comunes

No hay build ni npm. Son TypeScript servido tal cual:

```
https://muestralo-api.jeffaporta.workers.dev/cdn/db-core.ts
https://muestralo-api.jeffaporta.workers.dev/cdn/seg-core.ts
```

El worker de Muéstralo los publica con `content-type: text/typescript` desde
`api/dist/cdn/` (`GET /cdn/{file}`). Cada API mantiene además un **pin local** en
su `vendor/` porque wrangler no resuelve imports `https:` al empaquetar:

```jsonc
// deno.json de la API consumidora
"imports": { "@iss/db-core": "./vendor/db-core.ts" }
```

```toml
# wrangler.toml de la API consumidora
[alias]
"@iss/db-core" = "./vendor/db-core.ts"
```

**Al tocar un módulo de `cdn/`:** commit aquí → `deno task vendor` en cada API
consumidora → `deploy`. No editar el `vendor/` de una API: se sobrescribe.

## Reglas para agentes

- **No dupliques.** Antes de escribir un helper de listados, permisos o acceso
  a D1, mira si ya está en `cdn/`. Si falta algo general, se añade **aquí**, no
  en la API que lo necesitó primero.
- **Nomenclatura en inglés** en los módulos de `cdn/` (son del ecosistema);
  los comentarios van en español, una línea, sin bloques `/* */`.
- **Tipado fuerte, sin `as`.** Estos módulos son la base de todo: un tipo flojo
  aquí se propaga a todas las APIs.
- La consola matriz **no comprueba nombres de rol**: entra quien tenga el
  permiso SEG `GET:/api/tenants`, según `GET /api/permisos`. El rol
  `DESARROLLADOR` (`*` en `matriz`) abre esta consola y cualquier admin de
  tienda. No crear cuentas espejo.

## Errores (is-errores)

`cdn/errores-core.ts` valida `app`. Muéstralo reporta como `web-muestralo`
(fronts, tenant en contexto) y `web-muestralo-api` (Worker). El cliente JS
vive en `GET https://is-errores.jeffaporta.workers.dev/v1/cliente.js`. El
Worker is-errores **debe** mandar CORS (`Access-Control-Allow-Origin: *`) en
GET del cliente y POST `/v1/errores`; si no, el kit no importa el módulo.

## Consola matriz

Sesión bajo el tenant reservado (`x-app: matriz`). Funciones: alta y edición de
tenants con semáforo de vigencia, métricas globales (ingresos, pedidos,
usuarios, conversión WhatsApp vs Wompi), cobros, y soporte por tenant
conmutando `x-app`. Front estático, vanilla JS, componentes por CDN.

## Gobernanza (aplica a los cuatro repos)

- **Commits: autor único `Jeff-Aporta`.** Prohibidos los trailers de coautoría
  (`Co-authored-by:`). El historial refleja autoría individual.
- **Índice de propiedad:** `tests/_propiedad.json` (ignorado por git) lleva
  `author` / `notTouched`. `author` vacío = todo el repo es de Jeff-Aporta.
  Nunca modificar lo listado en `notTouched` sin preguntar primero.
- **Comentarios caveman en español**, una línea, `//`. Prohibidos `/* */` y
  `/** */` multilínea. En CSS los `/* */` también van cortos y sin relleno
  (`/* margen safe-area iOS */`, no una frase explicativa). Regla del corpus
  InSoft `comments-caveman-es`: obligatoria y universal, incluye JSDoc.
- **Cero vestigios legacy:** nada de código comentado ni capas antiguas.
- **Higiene:** lo temporal y de operación vive en carpetas ignoradas
  (`scripts/`, `tests/`, `logs/`).
- **Antes de decidir cómo se hace algo en InSoft, consultar el RAG**
  (`python C:\ContaPyme\RAG\rag.py preguntar "..."`), incluido el dominio
  `guideagents-jeffrey` para preferencias del desarrollador. Citar la ruta que
  devuelva. "No está indexado" es respuesta válida; inventar no lo es.

## SYS_VALUES (roadmap en API, no aquí)

KV multi-tenant `sys_values` (PK `app` + `isystemkey`) vive en **muestralo-api**,
espejo de PatyIA `api/src/utils/system/sync/`. Este repo solo aporta módulos
`cdn/` compartidos; no montes sync de knobs en la consola matriz sin el DAO
de la API. Contrato: `muestralo-api/LLM.md` § SYS_VALUES.

## Ver también

- [`../specs/`](../specs/README.md) — contrato SDD (CDN, repos, gobernanza). Canónico en workspace.
- `muestralo-api/LLM.md` — endpoints, permisos SEG, temas, `sys_values`.
- `muestralo-app/LLM.md` — kit `msl-*`, molde de sitios y temización.
- `GET /api/LLM.md` — documentación viva de la API, generada del OpenAPI.
