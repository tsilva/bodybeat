import { createRoot, hydrateRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { startErrorReporting } from "./services/error-reporting.ts";

startErrorReporting();
const root = document.getElementById("root")!;
if (root.childElementCount) hydrateRoot(root, <App />);
else createRoot(root).render(<App />);
