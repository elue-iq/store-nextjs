// ÉLUE's look in the app: the same colours, fonts and spacing as the website (app/globals.css).

export const colors = {
  cream: "#F5EFE6",
  paper: "#FBF8F3",
  sand: "#EBE1D2",
  sandDeep: "#D9C4A8",
  terracotta: "#A45A44",
  cocoa: "#5B3A2E",
  ink: "#3B2A23",
  muted: "#6E584C",
  olive: "#626A50",
  sage: "#E3E2D2",
  sageDeep: "#4F563F",
  error: "#8F2F1F",
  hero: "#CD4F27",
  white: "#FFFFFF",
  line: "rgba(59, 42, 35, 0.12)",
} as const;

// Cairo for Arabic text, Bodoni Moda for English display (names, kcal numbers).
export const fonts = {
  ar: "Cairo_400Regular",
  arMedium: "Cairo_500Medium",
  arSemi: "Cairo_600SemiBold",
  arBold: "Cairo_700Bold",
  display: "BodoniModa_400Regular",
  displayMedium: "BodoniModa_500Medium",
  displayItalic: "BodoniModa_400Regular_Italic",
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { label: 14, panel: 8, control: 999 } as const;

// Photos and labels come from the live website, so a new photo there shows in the app too.
export const SITE = "https://elue-iq.com";
export const siteImage = (path: string) => (path.startsWith("http") ? path : `${SITE}${path}`);
