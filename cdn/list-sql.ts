// list-sql: cláusulas SQLite/D1 a partir del filtro de listado (QUERY body).
// Módulo CDN del ecosistema (RAG lo sirve en /cdn/list-sql.ts). TS tipado.
import {
  ListFilterError,
  resolveLimit,
  resolveOffset,
  resolveSort,
  pickEq,
  pickDistinct,
  pageMeta,
  type ListFilter,
  type ListFilterOptions,
  type PageMeta,
} from "./list-filter.ts";

export type SqlValue = string | number;

// Contrato del recurso listado: qué claves eq/sort/distinct son válidas,
// por qué columnas se busca con `search` y el mapeo clave → columna SQL.
export interface ListQuerySpec {
  eqKeys: string[];
  sortKeys: string[];
  searchKeys: string[];
  distinctKeys?: string[];
  defaultSort: string;
  defaultDesc?: boolean; // sin sort explícito: true (o ausente) = DESC
  cols: Record<string, string>;
  baseWhere?: string[]; // cláusulas fijas (tenant, activo=1...); sus binds los pone el caller
  opts?: ListFilterOptions;
}

export interface ListQuery {
  whereSql: string;
  binds: SqlValue[]; // solo los de eq/search; los de baseWhere van antes (caller)
  orderSql: string;
  limit: number;
  offset: number;
  distinct: string[];
  page: (total: number) => PageMeta;
}

export function escapeLike(search: string): string {
  return search.replace(/[%_]/g, (ch) => `\\${ch}`);
}

export function buildListQuery(filter: ListFilter, spec: ListQuerySpec): ListQuery {
  const allowedEq = new Set(spec.eqKeys);
  const allowedSort = new Set(spec.sortKeys);
  const cols = spec.cols;
  const limit = resolveLimit(filter, spec.opts);
  const offset = resolveOffset(filter);
  const { field, desc } = spec.defaultDesc === false && !filter.sort
    ? { field: spec.defaultSort, desc: false }
    : resolveSort(filter.sort, allowedSort, spec.defaultSort);
  const eq = pickEq(filter.eq, allowedEq);
  const where = [...(spec.baseWhere ?? [])];
  const binds: SqlValue[] = [];
  for (const [k, v] of Object.entries(eq)) {
    where.push(`${cols[k]} = ?`);
    binds.push(v === true ? 1 : v === false ? 0 : v);
  }
  if (filter.search) {
    const col = filter.searchColumn;
    if (col && !spec.searchKeys.includes(col)) throw new ListFilterError("searchColumn");
    const targets = col ? [col] : spec.searchKeys;
    const likes = targets.map((c) => `${cols[c]} LIKE ? ESCAPE '\\'`);
    where.push(`(${likes.join(" OR ")})`);
    const pat = `%${escapeLike(filter.search)}%`;
    for (let i = 0; i < targets.length; i++) binds.push(pat);
  }
  const distinct = pickDistinct(filter.distinct, new Set(spec.distinctKeys ?? []));
  return {
    whereSql: where.length ? `WHERE ${where.join(" AND ")}` : "",
    binds,
    orderSql: `ORDER BY ${cols[field]} ${desc ? "DESC" : "ASC"}`,
    limit,
    offset,
    distinct,
    page: (total: number) => pageMeta(total, limit, offset),
  };
}
