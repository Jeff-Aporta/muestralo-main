// list-filter: contrato de filtros de listado para el método QUERY (body JSON).
// Módulo CDN del ecosistema (RAG lo sirve en /cdn/list-filter.ts). TS tipado.

export const LIST_DEFAULT_LIMIT = 50;
export const LIST_MAX_LIMIT = 200;

// Error de contrato: `code` dice qué clave falló ("limit", "sort", "eq.x"...).
export class ListFilterError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
    this.name = "ListFilterError";
  }
}

export type EqValue = string | number | boolean;

export interface ListFilter {
  search?: string;
  searchColumn?: string;
  limit?: number;
  offset?: number;
  eq?: Record<string, EqValue>;
  sort?: string; // "campo" o "-campo" (DESC)
  distinct?: string[];
}

export interface ListFilterOptions {
  defaultLimit?: number;
  maxLimit?: number;
}

export interface SortSpec {
  field: string;
  desc: boolean;
}

export interface PageMeta {
  total: number;
  limit: number;
  offset: number;
  page: number;
  pages: number;
}

const FILTER_KEYS = new Set(["search", "searchColumn", "limit", "offset", "eq", "sort", "distinct"]);

// Body crudo (objeto o texto JSON) → filtro validado. Claves extra → error.
export function parseListFilter(raw: unknown, opts: ListFilterOptions = {}): ListFilter {
  if (raw == null || (typeof raw === "string" && !raw.trim())) return {};
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw.trim());
    } catch {
      throw new ListFilterError("body (JSON invalido)");
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw new ListFilterError("body (debe ser un objeto JSON)");
  }
  const src = obj as Record<string, unknown>;
  const extra = Object.keys(src).filter((k) => !FILTER_KEYS.has(k));
  if (extra.length) throw new ListFilterError(`body (${extra.join(", ")})`);

  const out: ListFilter = {};
  if (src.search !== undefined) {
    const s = String(src.search).trim();
    if (s) out.search = s.slice(0, 200);
  }
  if (src.limit !== undefined) out.limit = normalizeLimit(src.limit, opts);
  if (src.offset !== undefined) out.offset = normalizeOffset(src.offset);
  if (src.sort !== undefined) {
    const s = String(src.sort).trim();
    if (s) out.sort = s.slice(0, 64);
  }
  if (src.distinct !== undefined) {
    if (!Array.isArray(src.distinct) || !src.distinct.length) throw new ListFilterError("distinct");
    const d = src.distinct.map((x) => String(x).trim()).filter(Boolean);
    if (!d.length) throw new ListFilterError("distinct");
    out.distinct = d;
  }
  if (src.searchColumn !== undefined) {
    const s = String(src.searchColumn).trim();
    if (s) out.searchColumn = s.slice(0, 64);
  }
  if (src.eq !== undefined) {
    if (!src.eq || typeof src.eq !== "object" || Array.isArray(src.eq)) {
      throw new ListFilterError("eq");
    }
    const eq: Record<string, EqValue> = {};
    for (const [k, v] of Object.entries(src.eq as Record<string, unknown>)) {
      if (v == null) continue;
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") eq[k] = v;
      else throw new ListFilterError(`eq.${k}`);
    }
    if (Object.keys(eq).length) out.eq = eq;
  }
  return out;
}

export function normalizeLimit(value: unknown, opts: ListFilterOptions = {}): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) throw new ListFilterError("limit");
  return Math.min(opts.maxLimit ?? LIST_MAX_LIMIT, Math.max(1, Math.floor(n)));
}

export function normalizeOffset(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) throw new ListFilterError("offset");
  return Math.floor(n);
}

export function resolveLimit(filter?: ListFilter, opts: ListFilterOptions = {}): number {
  return filter?.limit ? normalizeLimit(filter.limit, opts) : opts.defaultLimit ?? LIST_DEFAULT_LIMIT;
}

export function resolveOffset(filter?: ListFilter): number {
  return filter?.offset ? normalizeOffset(filter.offset) : 0;
}

// Sin sort: campo por defecto descendente.
export function resolveSort(sort: string | undefined, allowed: Set<string>, defaultField: string): SortSpec {
  if (!sort) return { field: defaultField, desc: true };
  const desc = sort.startsWith("-");
  const field = desc ? sort.slice(1) : sort;
  if (!allowed.has(field)) throw new ListFilterError("sort");
  return { field, desc };
}

export function pickDistinct(distinct: string[] | undefined, allowed: Set<string>): string[] {
  if (!distinct?.length) return [];
  const out: string[] = [];
  for (const d of distinct) {
    if (!allowed.has(d)) throw new ListFilterError(`distinct.${d}`);
    out.push(d);
  }
  return out;
}

export function pickEq(eq: Record<string, EqValue> | undefined, allowed: Set<string>): Record<string, EqValue> {
  if (!eq) return {};
  const out: Record<string, EqValue> = {};
  for (const [k, v] of Object.entries(eq)) {
    if (!allowed.has(k)) throw new ListFilterError(`eq.${k}`);
    out[k] = v;
  }
  return out;
}

export function pageMeta(total: number, limit: number, offset: number): PageMeta {
  const page = limit > 0 ? Math.floor(offset / limit) + 1 : 1;
  const pages = total > 0 && limit > 0 ? Math.ceil(total / limit) : 0;
  return { total, limit, offset, page, pages };
}

// Fachada estática, mismo espíritu que el sqlFiltering de InSoft.
export const listFiltering = {
  DEFAULT_OPTS: { defaultLimit: LIST_DEFAULT_LIMIT, maxLimit: LIST_MAX_LIMIT } as ListFilterOptions,
  parseListFilter,
  normalizeLimit,
  normalizeOffset,
  resolveLimit,
  resolveOffset,
  resolveSort,
  pickDistinct,
  pickEq,
  pageMeta,
};
