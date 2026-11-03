import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { startErrorReporting } from "./services/error-reporting.ts";

startErrorReporting();
createRoot(document.getElementById("root")!).render(<App />);
