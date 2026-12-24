import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { loadAccount } from "./account";
import { watchAppearance } from "./appearance";
import { loadSettings } from "./settings";
import { loadCanvasFont } from "./canvasFont";
import { watchUpdates } from "./updates";

watchAppearance();
watchUpdates();
loadSettings().catch((error) =>
  console.error("Failed to load the settings:", error),
);
loadAccount().catch((error) =>
  console.error("Failed to load the account:", error),
);
loadCanvasFont().catch((error) =>
  console.error("Failed to load the font of the canvas:", error),
);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
