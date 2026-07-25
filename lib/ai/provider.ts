// @ts-ignore -- 'server-only' has no type declarations in this project
import "server-only";
import type { AiProvider } from "./types";
import { ollamaProvider } from "./ollama";

/**
 * The rest of the app (simulator.ts, and everything above it) only ever
 * imports `activeProvider` from this file. To swap models or backends —
 * a different Ollama model, a hosted API, a different local runtime —
 * change what's assigned here. Nothing else needs to change.
 */
export const activeProvider: AiProvider = ollamaProvider;
