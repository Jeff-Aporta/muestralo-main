// errores-core — reglas comunes del registro de errores del ecosistema.
//
// Vive en main/cdn porque lo usan tanto el registro (is-errores) como las APIs
// que reportan. Sin estado y sin red: solo texto entra, texto sale.
//
// No hay huella ni embeddings a proposito. Agrupar errores parecidos y sacar
// conclusiones lo hace el agente con MiniMax, que lee el lote entero de una vez.

// Prefijo de plataforma obligatorio: android-contador, web-tkts. De ahi sale la
// plataforma sin tener que listar apps una por una.
export const APP_VALIDA = /^(android|web)-[a-z0-9][a-z0-9-]{0,40}$/;

export function normalizarApp(app: unknown): string {
  return String(app ?? "").trim().toLowerCase();
}

export function plataformaDe(app: string): string {
  return app.split("-")[0];
}
