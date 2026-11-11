import { renderToString } from "react-dom/server";
import { App } from "./App.tsx";

export function renderInitialApp(): string {
  return renderToString(<App />);
}
