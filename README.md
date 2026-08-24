# muestralo-main — consola matriz

Consola interna del equipo **Muéstralo**: vista global del ecosistema multi-tenant. Front 100% estático (vanilla JS + IS Web Components por CDN), publicable en GitHub Pages.

## Funcionalidades

- Tenants: tabla con semáforo de vigencia de suscripción, alta de tenants y edición de config por tenant (modo soporte con `x-app` conmutable).
- Métricas globales: ingresos, pedidos, usuarios, visitas, conversión por canal (WhatsApp vs Wompi), productos top del ecosistema.
- Cobros: vista de suscripciones ordenada por vigencia, con vencidos destacados.

## Uso

Requiere sesión con rol `matriz` (tenant reservado `x-app: matriz`). Sin carrito ni catálogo de compra: es solo monitoreo y soporte.
