import "server-only";
import type { AiProvider } from "./types";

type OllamaProvider = AiProvider & {
	generateStream: (
		systemPrompt: string,
		userPrompt: string,
		onChunk: (accumulated: string, delta: string) => void,
	) => Promise<string>;
};

const OLLAMA_HOST = process.env.OLLAMA_HOST || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:7b";
const OLLAMA_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS) || 300_000; // 5 menit

// qwen3 punya mode "thinking" yang menghabiskan banyak waktu/token untuk
// penalaran internal — tidak dibutuhkan untuk output JSON terstruktur.
const IS_QWEN3 = /qwen3/i.test(OLLAMA_MODEL);

function buildBody(systemPrompt: string, userPrompt: string, stream: boolean) {
	return {
		model: OLLAMA_MODEL,
		messages: [
			{
				role: "system",
				content: IS_QWEN3 ? `${systemPrompt}\n/no_think` : systemPrompt,
			},
			{ role: "user", content: userPrompt },
		],
		format: "json",
		stream,
		...(IS_QWEN3 ? { think: false } : {}),
		options: { temperature: 0.7, num_predict: 2000 },
	};
}

export const ollamaProvider: AiProvider = {
	async generate(systemPrompt, userPrompt) {
		try {
			const res = await fetch(`${OLLAMA_HOST}/api/chat`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(buildBody(systemPrompt, userPrompt, false)),
				signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
			});

			if (!res.ok) {
				const text = await res.text().catch(() => "");
				throw new Error(
					`Ollama request failed (${res.status}): ${text.slice(0, 300)}`,
				);
			}
			const data = await res.json();
			const content: string | undefined = data?.message?.content;
			if (!content) throw new Error("Ollama returned an empty response");
			return content;
		} catch (err: any) {
			if (err.message?.includes("invalid model name")) {
				throw new Error(
					`Model "${OLLAMA_MODEL}" tidak ditemukan. Jalankan: ollama pull ${OLLAMA_MODEL}`,
				);
			}
			if (err.name === "TimeoutError") {
				throw new Error(
					`Ollama tidak merespons dalam ${OLLAMA_TIMEOUT_MS / 1000}s. Kemungkinan model masih loading pertama kali — coba lagi.`,
				);
			}
			throw err;
		}
	},

	// dipakai untuk streaming, lihat bagian bawah
	async generateStream(systemPrompt, userPrompt, onChunk) {
		const res = await fetch(`${OLLAMA_HOST}/api/chat`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(buildBody(systemPrompt, userPrompt, true)),
			signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
		});
		if (!res.ok || !res.body) {
			const text = await res.text().catch(() => "");
			throw new Error(
				`Ollama request failed (${res.status}): ${text.slice(0, 300)}`,
			);
		}

		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let accumulated = "";
		let leftover = "";

		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			const chunkText = leftover + decoder.decode(value, { stream: true });
			const lines = chunkText.split("\n");
			leftover = lines.pop() || "";
			for (const line of lines) {
				if (!line.trim()) continue;
				let json: any;
				try {
					json = JSON.parse(line);
				} catch {
					continue;
				}
				const delta: string = json?.message?.content || "";
				if (delta) {
					accumulated += delta;
					onChunk(accumulated, delta);
				}
			}
		}
		if (!accumulated) throw new Error("Ollama returned an empty response");
		return accumulated;
	},
};
