import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RealtimeProvider } from "@neon/realtime-react";
import "./index.css";
import App from "./App.tsx";
import { realtimeClient } from "./neon.ts";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {realtimeClient ? (
      <RealtimeProvider client={realtimeClient}>
        <App />
      </RealtimeProvider>
    ) : (
      <App />
    )}
  </StrictMode>
);
