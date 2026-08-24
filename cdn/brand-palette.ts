// brand-palette: genera una paleta completa de is-webcomponents desde un solo
// color de marca. Módulo común del ecosistema (se sirve por /cdn/brand-palette.ts).
//
// Replica la receta de styles/palettes.css de is-webcomponents: la rampa sale
// del color con color-mix, y las superficies de un tinte desaturado con
// oklch(from … calc(c * 0.25) h). Así una marca nueva no escribe CSS a mano.
//
// Contrato: el CSS resultante se cuelga de [data-palette="<id>"] y de
// .theme-dark / .theme-light, exactamente como las paletas nativas del kit.

export interface BrandPalette {
  // id que va en <html data-palette="…">
  value: string;
  // nombre visible en el selector
  label: string;
  // color de marca; cualquier color CSS válido
  accent: string;
  // texto de marca en tema oscuro (en claro se deriva oscureciendo); opcional
  brandText?: string;
  // color del logo sobre el chip de marca; opcional
  logoFg?: string;
  // radio de esquinas de la marca; opcional
  radius?: string;
  // tinte de las superficies: 0 = grises puros, 1 = muy teñidas
  tint?: number;
  // familia tipográfica de la marca; opcional
  font?: string;
}

// Mezcla CSS: el navegador resuelve, aquí solo se compone la expresión.
const mix = (color: string, pct: number, con: string) =>
  `color-mix(in srgb, ${color} ${pct}%, ${con})`;

// Superficie teñida: el mismo tono de marca con la croma bajada.
const surfaceVar = (id: string) => `--is-${id}-surface`;

/**
 * CSS completo de una paleta: tokens de marca + superficies dark y light.
 * `scope` permite emitirla bajo :root además del atributo (paleta por defecto).
 */
export function paletteCss(p: BrandPalette, opts: { asDefault?: boolean } = {}): string {
  const id = p.value.replace(/[^a-z0-9-]/gi, "");
  const c = p.accent;
  const sv = surfaceVar(id);
  const tint = p.tint ?? 1;
  const t = (n: number) => +(n * tint).toFixed(2);
  const sel = opts.asDefault ? `:root,\n[data-palette="${id}"]` : `[data-palette="${id}"]`;
  const dark = opts.asDefault
    ? `.theme-dark:not([data-palette]),\n.theme-dark[data-palette="${id}"]`
    : `.theme-dark[data-palette="${id}"]`;
  const light = opts.asDefault
    ? `.theme-light:not([data-palette]),\n.theme-light[data-palette="${id}"]`
    : `.theme-light[data-palette="${id}"]`;

  return `${sel} {
  --is-color-brand-paler: ${mix(c, 12, "white")};
  --is-color-brand-pale: ${mix(c, 26, "white")};
  --is-color-brand: ${c};
  --is-color-brand-strong: ${c};
  --is-color-brand-stronger: ${mix(c, 86, "black")};
  --is-color-brand-strongest: ${mix(c, 74, "black")};
  --is-accent: ${c};
  --is-accent-bg: ${mix(c, 12, "transparent")};
  --is-brand-soft: ${mix(c, 18, "transparent")};
  --is-brand-soft-active: ${mix(c, 28, "transparent")};
  --is-focus: ${c};
  --is-logo-bg: ${c};
  --is-logo-fg: ${p.logoFg ?? "#fff"};
  --is-logo-accent: ${p.logoFg ?? "#fff"};
  --is-radius: ${p.radius ?? "0.5em"};
  --is-radius-sm: calc(${p.radius ?? "0.5em"} / 2);${p.font ? `\n  --is-sans: ${p.font};` : ""}
}

${dark} {
  ${sv}: oklch(from ${c} l calc(c * 0.25) h);
  /* Texto de marca aclarado: legible sobre fondo oscuro. */
  --is-brand-text: ${p.brandText ?? mix(c, 62, "white")};
  --is-bg: ${mix(`var(${sv})`, t(5), "#0a0e14")};
  --is-bg-soft: ${mix(`var(${sv})`, t(6), "#121820")};
  --is-bg-elev: ${mix(`var(${sv})`, t(7), "#18202a")};
  --is-border: ${mix(`var(${sv})`, t(10), "#273040")};
  --is-border-soft: ${mix(`var(${sv})`, t(8), "#1c2430")};
  --is-code-bg: ${mix(`var(${sv})`, t(4.5), "#0d1218")};
  --is-control-bg: ${mix(`var(${sv})`, t(5.5), "#1c2430")};
  --is-control-bg-hover: ${mix(`var(${sv})`, t(7), "#283242")};
  --is-control-bg-active: ${mix(`var(${sv})`, t(8), "#344054")};
  --is-control-border: ${mix(`var(${sv})`, t(12), "#59636e")};
  --is-shadow: 0 1px 0 rgb(255 255 255 / 3%), 0 8px 24px ${mix(`var(${sv})`, t(14), "rgb(0 0 0 / 25%)")};
}

${light} {
  ${sv}: oklch(from ${c} l calc(c * 0.25) h);
  /* En claro el texto de marca se OSCURECE; el tinte claro no contrasta. */
  --is-brand-text: ${mix(c, 82, "black")};
  --is-bg: #fff;
  --is-bg-soft: ${mix(`var(${sv})`, t(4), "#f6f8fa")};
  --is-bg-elev: #fff;
  --is-border: ${mix(`var(${sv})`, t(14), "#d6dae0")};
  --is-border-soft: ${mix(`var(${sv})`, t(8), "#e5e7eb")};
  --is-code-bg: ${mix(`var(${sv})`, t(3), "#f6f8fa")};
  --is-control-bg: ${mix(`var(${sv})`, t(3), "#f1f3f5")};
  --is-control-bg-hover: ${mix(`var(${sv})`, t(5), "#e9ecef")};
  --is-control-bg-active: ${mix(`var(${sv})`, t(7), "#dee2e6")};
  --is-control-border: #80808050;
  --is-text: #1b1f24;
  --is-text-soft: #334155;
  --is-text-dim: #64748b;
  --is-shadow: 0 1px 0 rgb(0 0 0 / 4%), 0 8px 24px ${mix(`var(${sv})`, t(8), "rgb(0 0 0 / 6%)")};
  --is-b-required: #888;
  --is-b-readonly: #8884;
  --is-bg-readonly: #f9f9f9;
}
`;
}

// Hoja con varias paletas: la primera manda como :root por defecto.
export function paletteSheet(paletas: BrandPalette[]): string {
  return paletas.map((p, i) => paletteCss(p, { asDefault: i === 0 })).join("\n");
}

// Forma que espera <is-palette-selector palettes='…'>.
export function selectorOptions(paletas: BrandPalette[], cssBase: string) {
  return paletas.map((p) => ({
    value: p.value,
    label: p.label,
    accent: p.accent,
    css: `${cssBase}/${p.value}.css`,
  }));
}
