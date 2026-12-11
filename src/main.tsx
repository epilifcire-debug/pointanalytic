import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { App } from "./App";
import { ErroBoundary } from "./components/ErrorScreen";

createRoot(document.getElementById("root")!).render(<StrictMode><ErroBoundary><App /></ErroBoundary></StrictMode>);

requestAnimationFrame(() => {
  const s = document.getElementById("splash");
  if (s) { s.classList.add("hide"); setTimeout(() => s.remove(), 300); }
});
