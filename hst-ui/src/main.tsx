import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { applyBrandCssVars } from "@/brand";
import { ThemeProvider } from "@/theme";
import "./index.css";
import App from "./App.tsx";

const initialDark = document.documentElement.classList.contains("dark");
applyBrandCssVars(initialDark ? "dark" : "light");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>
);
