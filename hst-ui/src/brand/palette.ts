/** Semantic color tokens. Change here to retheme the app. */

export type PaletteMode = "light" | "dark";

export type SemanticPalette = {
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  popover: string;
  popoverForeground: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  destructive: string;
  destructiveForeground: string;
  success: string;
  successForeground: string;
  warning: string;
  warningForeground: string;
  border: string;
  input: string;
  ring: string;
  pageWashFrom: string;
  pageWashVia: string;
  pageWashTo: string;
  imageStage: string;
  imageStageForeground: string;
  clusterRibbonBlue: string;
  clusterRibbonBlueFg: string;
  clusterRibbonYellow: string;
  clusterRibbonYellowFg: string;
  clusterRibbonExclude: string;
  clusterIconBackdrop: string;
};

/** Logo-derived teal → lime brand palette. */
export const lightPalette: SemanticPalette = {
  background: "#f4faf8",
  foreground: "#0f1f22",
  card: "#ffffff",
  cardForeground: "#0f1f22",
  popover: "#ffffff",
  popoverForeground: "#0f1f22",
  primary: "#105050",
  primaryForeground: "#f4faf8",
  secondary: "#e4f1eb",
  secondaryForeground: "#105050",
  muted: "#e8f2ee",
  mutedForeground: "#4a656c",
  accent: "#90c060",
  accentForeground: "#0f1f22",
  destructive: "#b42318",
  destructiveForeground: "#ffffff",
  success: "#d9f0df",
  successForeground: "#14532d",
  warning: "#fef3c7",
  warningForeground: "#92400e",
  border: "#c9ddd6",
  input: "#c9ddd6",
  ring: "#539782",
  pageWashFrom: "#e8f6f1",
  pageWashVia: "#f3faf4",
  pageWashTo: "#eef8e4",
  imageStage: "#0b1618",
  imageStageForeground: "#d1d5db",
  clusterRibbonBlue: "#0057b7",
  clusterRibbonBlueFg: "#f8f9fa",
  clusterRibbonYellow: "#ffdd00",
  clusterRibbonYellowFg: "#1a1a1a",
  clusterRibbonExclude: "#cc0000",
  clusterIconBackdrop: "#1a1a1a",
};

export const darkPalette: SemanticPalette = {
  background: "#0b1618",
  foreground: "#e8f2ee",
  card: "#122226",
  cardForeground: "#e8f2ee",
  popover: "#122226",
  popoverForeground: "#e8f2ee",
  primary: "#7ec98a",
  primaryForeground: "#0b1618",
  secondary: "#1a3034",
  secondaryForeground: "#d5ebe3",
  muted: "#1a3034",
  mutedForeground: "#9bb4ab",
  accent: "#a8d978",
  accentForeground: "#0b1618",
  destructive: "#f97066",
  destructiveForeground: "#0b1618",
  success: "#14532d",
  successForeground: "#bbf7d0",
  warning: "#78350f",
  warningForeground: "#fde68a",
  border: "#2a4248",
  input: "#2a4248",
  ring: "#7ec98a",
  pageWashFrom: "#0b1618",
  pageWashVia: "#102022",
  pageWashTo: "#0f1c18",
  imageStage: "#050a0b",
  imageStageForeground: "#d1d5db",
  clusterRibbonBlue: "#0057b7",
  clusterRibbonBlueFg: "#f8f9fa",
  clusterRibbonYellow: "#ffdd00",
  clusterRibbonYellowFg: "#1a1a1a",
  clusterRibbonExclude: "#cc0000",
  clusterIconBackdrop: "#1a1a1a",
};

export function paletteFor(mode: PaletteMode): SemanticPalette {
  return mode === "dark" ? darkPalette : lightPalette;
}
