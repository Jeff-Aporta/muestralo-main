// seg-core: motor de permisos SEG reusable por cualquier API del ecosistema.
// Módulo CDN (RAG lo sirve en /cdn/seg-core.ts). Modelo InSoft: rol × accion.
//
// Agnóstico total: aquí NO se quema ni un rol ni una accion. Todo vive en BD.
// La accion es el id del endpoint ("METHOD:/path"); la app la declara en su
// JSON de definiciones y la siembra con seed(). El comodín "*" da paso libre.
import { DbController, DbPojo, nowIso, type DbEnv, type Row } from "./db-core.ts";

// Valor del permiso: true total, objeto = alcance fino, false/ausente = no.
export type SegValue = boolean | Record<string, unknown>;
export type SegPermissions = Record<string, SegValue>;

// Comodín: un rol con esta accion pasa cualquier guard.
export const SEG_WILDCARD = "*";

// DDL del subsistema. Cada API lo aplica tal cual a su D1: mismas 3 tablas.
export const SEG_DDL = `
CREATE TABLE IF NOT EXISTS seg_rol (
  app TEXT NOT NULL,
  rol TEXT NOT NULL,
  creado_en TEXT,
  PRIMARY KEY (app, rol)
);
CREATE TABLE IF NOT EXISTS seg_accion_rol (
  app TEXT NOT NULL,
  rol TEXT NOT NULL,
  accion TEXT NOT NULL,
  valor TEXT NOT NULL DEFAULT 'true',
  PRIMARY KEY (app, rol, accion)
);
CREATE TABLE IF NOT EXISTS seg_rol_usuario (
  app TEXT NOT NULL,
  nickname TEXT NOT NULL,
  rol TEXT NOT NULL,
  principal INTEGER NOT NULL DEFAULT 0,
  vigente_desde TEXT,
  vigente_hasta TEXT,
  PRIMARY KEY (app, nickname, rol)
);
CREATE INDEX IF NOT EXISTS ix_seg_accion_rol_app ON seg_accion_rol (app, rol);
CREATE INDEX IF NOT EXISTS ix_seg_rol_usuario_app ON seg_rol_usuario (app, nickname);
`;

// Parseo del valor guardado: bool directo, JSON objeto, o false.
export function parseSegValue(raw: unknown): SegValue {
  const s = String(raw ?? "").trim();
  if (!s) return false;
  try {
    const v: unknown = JSON.parse(s);
    if (typeof v === "boolean") return v;
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    return false;
  } catch {
    return s === "true";
  }
}

// Serializa a la columna TEXT: objeto → JSON, bool → "true"/"false".
export function segValueToText(v: SegValue): string {
  return typeof v === "object" ? JSON.stringify(v) : String(!!v);
}

// Grant declarativo: "ID" (true) o {"ID": valor} para alcance fino.
export type SegGrant = string | Record<string, SegValue>;
export type SegSeed = Record<string, SegGrant[]>;

// ------------------------------------------------------------------ pojos

export class SegRole extends DbPojo {
  get app(): string { return String(this.f.app); }
  get rol(): string { return String(this.f.rol).toUpperCase(); }
}

export class SegActionRole extends SegRole {
  get accion(): string { return String(this.f.accion); }
  get valor(): SegValue { return parseSegValue(this.f.valor); }
}

export class SegUserRole extends SegRole {
  get nickname(): string { return String(this.f.nickname); }
  get principal(): boolean { return Number(this.f.principal) === 1; }
}

// ------------------------------------------------------------ controllers

// Controller SEG: todo se acota por `app` (tenant o scope del sistema).
class SegController extends DbController {
  app: string;
  constructor(env: DbEnv, app: string) {
    super(env);
    this.app = app;
  }
}

export class SegRolesController extends SegController {
  override get table(): string { return "seg_rol"; }
  override get pojoClass(): new (f: Row) => DbPojo { return SegRole; }

  // Alta idempotente del rol en el scope.
  async ensure(rol: string): Promise<void> {
    await this.run("INSERT OR IGNORE INTO seg_rol (app, rol, creado_en) VALUES (?, ?, ?)",
      this.app, rol.toUpperCase(), nowIso());
  }

  async all(): Promise<string[]> {
    const rows = await this.many<Row>("SELECT rol FROM seg_rol WHERE app = ? ORDER BY rol", this.app);
    return rows.map((r) => String(r.rol).toUpperCase());
  }
}

export class SegActionsController extends SegController {
  override get table(): string { return "seg_accion_rol"; }
  override get pojoClass(): new (f: Row) => DbPojo { return SegActionRole; }

  // UPSERT del permiso (updateOrInsert de InSoft).
  async grant(rol: string, accion: string, valor: SegValue = true): Promise<void> {
    await this.run(
      `INSERT INTO seg_accion_rol (app, rol, accion, valor) VALUES (?, ?, ?, ?)
       ON CONFLICT (app, rol, accion) DO UPDATE SET valor = excluded.valor`,
      this.app, rol.toUpperCase(), accion.trim(), segValueToText(valor));
  }

  async revoke(rol: string, accion: string): Promise<void> {
    await this.run("DELETE FROM seg_accion_rol WHERE app = ? AND rol = ? AND accion = ?",
      this.app, rol.toUpperCase(), accion.trim());
  }

  // Mapa accion → valor de todos los roles dados (LoadPermisoMap de InSoft).
  async permissions(roles: string[]): Promise<SegPermissions> {
    if (!roles.length) return {};
    const marcas = roles.map(() => "?").join(",");
    const rows = await this.many<Row>(
      `SELECT accion, valor FROM seg_accion_rol WHERE app = ? AND rol IN (${marcas})`,
      this.app, ...roles.map((r) => r.toUpperCase()));
    const mapa: SegPermissions = {};
    for (const r of rows) {
      const clave = String(r.accion ?? "").trim();
      if (!clave) continue;
      const valor = parseSegValue(r.valor);
      // Gana el permiso más amplio: true pisa cualquier alcance fino.
      if (mapa[clave] === true) continue;
      mapa[clave] = valor;
    }
    return mapa;
  }
}

export class SegUserRolesController extends SegController {
  override get table(): string { return "seg_rol_usuario"; }
  override get pojoClass(): new (f: Row) => DbPojo { return SegUserRole; }

  // Asigna (o reactiva) el rol. principal=true baja los demás.
  async assign(nickname: string, rol: string, principal = true): Promise<void> {
    if (principal) {
      await this.run("UPDATE seg_rol_usuario SET principal = 0 WHERE app = ? AND nickname = ?",
        this.app, nickname);
    }
    await this.run(
      `INSERT INTO seg_rol_usuario (app, nickname, rol, principal, vigente_desde)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (app, nickname, rol)
       DO UPDATE SET principal = excluded.principal, vigente_hasta = NULL`,
      this.app, nickname, rol.toUpperCase(), principal ? 1 : 0, nowIso());
  }

  // Cierra la vigencia del rol sin borrar el histórico.
  async revoke(nickname: string, rol: string): Promise<void> {
    await this.run(
      "UPDATE seg_rol_usuario SET vigente_hasta = ? WHERE app = ? AND nickname = ? AND rol = ?",
      nowIso(), this.app, nickname, rol.toUpperCase());
  }

  async rolesOf(nickname: string): Promise<string[]> {
    const rows = await this.many<Row>(
      `SELECT rol FROM seg_rol_usuario
        WHERE app = ? AND nickname = ?
          AND (vigente_hasta IS NULL OR vigente_hasta > ?)`,
      this.app, nickname, nowIso());
    return rows.map((r) => String(r.rol).toUpperCase());
  }

  // Rol principal vigente (GetIrolPrincipal de InSoft). null si no tiene.
  async mainRole(nickname: string): Promise<string | null> {
    const row = await this.one<Row>(
      `SELECT rol FROM seg_rol_usuario
        WHERE app = ? AND nickname = ? AND principal = 1
          AND (vigente_hasta IS NULL OR vigente_hasta > ?)`,
      this.app, nickname, nowIso());
    const rol = String(row?.rol ?? "").trim().toUpperCase();
    return rol || null;
  }
}

// ------------------------------------------------------------------ motor

export interface SegEngineOptions {
  // Scope raíz: sus roles valen en TODAS las apps (consola interna del dueño).
  // Es un id de scope, no un rol: el motor sigue sin conocer nombres de rol.
  rootApp?: string;
}

// Motor SEG: única puerta de permisos. Las APIs solo preguntan can()/scope().
export class SegEngine {
  env: DbEnv;
  rootApp: string | null;
  constructor(env: DbEnv, opts: SegEngineOptions = {}) {
    this.env = env;
    this.rootApp = opts.rootApp ?? null;
  }

  roles(app: string): SegRolesController { return new SegRolesController(this.env, app); }
  actions(app: string): SegActionsController { return new SegActionsController(this.env, app); }
  users(app: string): SegUserRolesController { return new SegUserRolesController(this.env, app); }

  // Roles efectivos: los del scope + los del scope raíz (pase global).
  async rolesOf(app: string, nickname: string): Promise<string[]> {
    const propios = await this.users(app).rolesOf(nickname);
    if (!this.rootApp || app === this.rootApp) return propios;
    const globales = await this.users(this.rootApp).rolesOf(nickname);
    return [...new Set([...propios, ...globales])];
  }

  // Mapa de permisos efectivo: los del scope + los heredados del raíz.
  async permissionsOf(app: string, roles: string[]): Promise<SegPermissions> {
    const propios = await this.actions(app).permissions(roles);
    if (!this.rootApp || app === this.rootApp) return propios;
    const globales = await this.actions(this.rootApp).permissions(roles);
    return { ...propios, ...globales };
  }

  // ¿El mapa concede la accion? El comodín "*" pasa cualquier guard.
  static allows(perms: SegPermissions, accion: string): boolean {
    if (perms[SEG_WILDCARD]) return true;
    return !!perms[accion];
  }

  // Alcance fino: objeto si el permiso lo acota, true si es total.
  static scope(perms: SegPermissions, accion: string): SegValue {
    if (perms[SEG_WILDCARD]) return true;
    return perms[accion] ?? false;
  }

  async can(app: string, roles: string[], accion: string): Promise<boolean> {
    return SegEngine.allows(await this.permissionsOf(app, roles), accion);
  }

  // Siembra declarativa de roles y permisos de un scope nuevo.
  async seed(app: string, semilla: SegSeed): Promise<void> {
    const roles = this.roles(app);
    const acciones = this.actions(app);
    for (const [rol, grants] of Object.entries(semilla)) {
      await roles.ensure(rol);
      for (const g of grants) {
        if (typeof g === "string") await acciones.grant(rol, g);
        else for (const [accion, valor] of Object.entries(g)) await acciones.grant(rol, accion, valor);
      }
    }
  }

  // Crea las tablas SEG si faltan (bootstrap de una API nueva).
  async migrate(): Promise<void> {
    for (const stmt of SEG_DDL.split(";").map((s) => s.trim()).filter(Boolean)) {
      await this.env.DB.prepare(stmt).bind().run();
    }
  }
}
