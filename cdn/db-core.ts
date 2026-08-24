// db-core: base del sistema src/db para APIs Deno/Workers sobre D1 (SQLite).
// Modelo por tabla: POJO (fila tipada) + Controller (acciones). TS tipado.
// Módulo CDN del ecosistema (RAG lo sirve en /cdn/db-core.ts).
import { parseListFilter, type PageMeta } from "./list-filter.ts";
import { buildListQuery, type ListQuerySpec, type SqlValue } from "./list-sql.ts";

// Filas y resultados D1 (tipos mínimos, sin depender de @cloudflare/workers-types).
export type Row = Record<string, unknown>;

export interface D1RunMeta {
  last_row_id?: number;
  changes?: number;
}

export interface D1PreparedLike {
  bind(...values: unknown[]): D1PreparedLike;
  first<T = Row>(): Promise<T | null>;
  all<T = Row>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: D1RunMeta }>;
}

export interface D1Like {
  prepare(sql: string): D1PreparedLike;
  batch?(stmts: D1PreparedLike[]): Promise<unknown>;
}

export interface DbEnv {
  DB: D1Like;
}

export interface ListResult<T = Row> {
  items: T[];
  page: PageMeta;
}

export interface DistinctResult {
  distinct: string;
  valores: unknown[];
  page: PageMeta;
}

// POJO base: envuelve la fila cruda en `f`. Las subclases declaran getters.
export class DbPojo {
  f: Row;
  constructor(f: Row = {}) {
    this.f = f;
  }
  toJSON(): Row {
    return this.f;
  }
}

// Controller base: acceso D1 + listado con filtro (distinct y paginación).
export class DbController {
  env: DbEnv;
  constructor(env: DbEnv) {
    this.env = env;
  }
  // Subclase: nombre de tabla.
  get table(): string {
    throw new Error("table no declarado");
  }
  // Subclase: clase pojo de la fila.
  get pojoClass(): new (f: Row) => DbPojo {
    return DbPojo;
  }

  q(sql: string, ...binds: unknown[]): D1PreparedLike {
    return this.env.DB.prepare(sql).bind(...binds);
  }
  async one<T = Row>(sql: string, ...binds: unknown[]): Promise<T | null> {
    return await this.q(sql, ...binds).first<T>();
  }
  async many<T = Row>(sql: string, ...binds: unknown[]): Promise<T[]> {
    return (await this.q(sql, ...binds).all<T>()).results;
  }
  async run(sql: string, ...binds: unknown[]): Promise<D1RunMeta> {
    return (await this.q(sql, ...binds).run()).meta;
  }

  pojo(fila: Row | null): DbPojo | null {
    return fila ? new this.pojoClass(fila) : null;
  }
  pojos(filas: Row[]): DbPojo[] {
    return (filas ?? []).map((f) => new this.pojoClass(f));
  }

  /**
   * Listado con body de filtro (QUERY). spec declara eq/sort/search/distinct.
   * from/select permiten joins y agregados; mapRow transforma cada fila.
   * baseBinds: valores de las cláusulas baseWhere del spec, en orden.
   */
  async list(
    body: unknown,
    spec: ListQuerySpec,
    from: string,
    select: string,
  ): Promise<ListResult<Row> | DistinctResult>;
  async list<T>(
    body: unknown,
    spec: ListQuerySpec,
    from: string,
    select: string,
    mapRow: (r: Row) => T,
    baseBinds?: SqlValue[],
  ): Promise<ListResult<T> | DistinctResult>;
  async list<T>(
    body: unknown,
    spec: ListQuerySpec,
    from: string,
    select: string,
    mapRow?: (r: Row) => T,
    baseBinds: SqlValue[] = [],
  ): Promise<ListResult<T | Row> | DistinctResult> {
    const filter = parseListFilter(body);
    const q = buildListQuery(filter, spec);
    if (q.distinct.length) {
      const col = spec.cols[q.distinct[0]];
      const rows = await this.many<{ valor: unknown }>(
        `SELECT DISTINCT ${col} AS valor ${from} ${q.whereSql} ORDER BY valor LIMIT ? OFFSET ?`,
        ...baseBinds, ...q.binds, q.limit, q.offset);
      const tot = await this.one<{ n: number }>(
        `SELECT count(*) n FROM (SELECT DISTINCT ${col} ${from} ${q.whereSql})`,
        ...baseBinds, ...q.binds);
      return { distinct: q.distinct[0], valores: rows.map((r) => r.valor), page: q.page(tot?.n ?? 0) };
    }
    const rows = await this.many<Row>(
      `SELECT ${select} ${from} ${q.whereSql} ${q.orderSql} LIMIT ? OFFSET ?`,
      ...baseBinds, ...q.binds, q.limit, q.offset);
    const tot = await this.one<{ n: number }>(
      `SELECT count(*) n ${from} ${q.whereSql}`, ...baseBinds, ...q.binds);
    const items = mapRow ? rows.map(mapRow) : rows;
    return { items, page: q.page(tot?.n ?? 0) };
  }
}

// sha-256 hex, Web Crypto (Workers y Deno).
export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text || ""));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Array de números → BLOB float32 little-endian (embeddings en D1).
export function float32Blob(arr: number[]): Uint8Array {
  const u = new Uint8Array(arr.length * 4);
  const v = new DataView(u.buffer);
  for (let i = 0; i < arr.length; i++) v.setFloat32(i * 4, Number(arr[i]), true);
  return u;
}

// ISO ahora.
export const nowIso = (): string => new Date().toISOString();

// Token hex aleatorio (sesiones, sales).
export function randomHex(bytes = 24): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// JSON defensivo de columna TEXT. Objeto ya parseado pasa tal cual.
export function parseJsonColumn<T>(text: unknown, fallback: T): T {
  if (text == null) return fallback;
  if (typeof text === "object") return text as T;
  try {
    return JSON.parse(String(text)) as T;
  } catch {
    return fallback;
  }
}
