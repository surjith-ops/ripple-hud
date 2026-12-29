import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import SettingsWindow from "./components/SettingsWindow";
import "./index.css";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

const searchParams = new URLSearchParams(window.location.search);
let isSettingsWindow =
  searchParams.get("window") === "settings" ||
  window.location.hash === "#settings";

try {
  const win = getCurrentWebviewWindow();
  if (win && win.label === "settings") {
    isSettingsWindow = true;
  }
} catch {}

if (isSettingsWindow) {
  document.documentElement.classList.add("settings-theme");
  document.documentElement.style.backgroundColor = "#111116";
  document.documentElement.style.background = "#111116";
  document.body.classList.add("settings-theme");
  document.body.style.backgroundColor = "#111116";
  document.body.style.background = "#111116";
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isSettingsWindow ? <SettingsWindow /> : <App />}
  </React.StrictMode>,
);
