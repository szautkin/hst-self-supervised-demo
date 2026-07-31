import { fontMonoStack, fontSansStack } from "./fonts";
import { darkPalette, lightPalette, paletteFor, type PaletteMode, type SemanticPalette } from "./palette";
import { radiusBase } from "./radius";

export * from "./copy";
export * from "./fonts";
export * from "./links";
export * from "./palette";
export * from "./radius";

const CSS_VAR_MAP: Record<keyof SemanticPalette, string> = {
  background: "--background",
  foreground: "--foreground",
  card: "--card",
  cardForeground: "--card-foreground",
  popover: "--popover",
  popoverForeground: "--popover-foreground",
  primary: "--primary",
  primaryForeground: "--primary-foreground",
  secondary: "--secondary",
  secondaryForeground: "--secondary-foreground",
  muted: "--muted",
  mutedForeground: "--muted-foreground",
  accent: "--accent",
  accentForeground: "--accent-foreground",
  destructive: "--destructive",
  destructiveForeground: "--destructive-foreground",
  success: "--success",
  successForeground: "--success-foreground",
  warning: "--warning",
  warningForeground: "--warning-foreground",
  border: "--border",
  input: "--input",
  ring: "--ring",
  pageWashFrom: "--page-wash-from",
  pageWashVia: "--page-wash-via",
  pageWashTo: "--page-wash-to",
  imageStage: "--image-stage",
  imageStageForeground: "--image-stage-foreground",
  clusterRibbonBlue: "--cluster-ribbon-blue",
  clusterRibbonBlueFg: "--cluster-ribbon-blue-fg",
  clusterRibbonYellow: "--cluster-ribbon-yellow",
  clusterRibbonYellowFg: "--cluster-ribbon-yellow-fg",
  clusterRibbonExclude: "--cluster-ribbon-exclude",
  clusterIconBackdrop: "--cluster-icon-backdrop",
};

/** Apply brand palette + fonts as CSS custom properties on a root element. */
export function applyBrandCssVars(
  mode: PaletteMode,
  root: HTMLElement = document.documentElement
): void {
  const palette = paletteFor(mode);
  for (const [key, cssVar] of Object.entries(CSS_VAR_MAP) as Array<
    [keyof SemanticPalette, string]
  >) {
    root.style.setProperty(cssVar, palette[key]);
  }
  root.style.setProperty("--brand-font-sans", fontSansStack);
  root.style.setProperty("--brand-font-mono", fontMonoStack);
  root.style.setProperty("--radius", radiusBase);
  root.style.setProperty("color-scheme", mode);
}

/** Serialize palette CSS for FOUC fallback / docs. */
export function paletteToCssBlock(mode: PaletteMode): string {
  const palette = mode === "dark" ? darkPalette : lightPalette;
  const lines = Object.entries(CSS_VAR_MAP).map(
    ([key, cssVar]) => `  ${cssVar}: ${palette[key as keyof SemanticPalette]};`
  );
  lines.push(`  --brand-font-sans: ${fontSansStack};`);
  lines.push(`  --brand-font-mono: ${fontMonoStack};`);
  lines.push(`  --radius: ${radiusBase};`);
  return lines.join("\n");
}
