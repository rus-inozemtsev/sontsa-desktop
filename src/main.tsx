import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { watchAppearance } from "./appearance";
import { loadCanvasFont } from "./canvasFont";

watchAppearance();
loadCanvasFont().catch((error) =>
  console.error("Failed to load the font of the canvas:", error),
);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
