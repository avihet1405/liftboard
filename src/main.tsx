import { createRoot } from "react-dom/client";
import "@fontsource-variable/instrument-sans/wght.css";
import "./style.css";
import { App } from "./App.tsx";
import { sample } from "./sample.ts";
import { start } from "./store.ts";

createRoot(document.getElementById("root")!).render(<App />);
void start(sample);
