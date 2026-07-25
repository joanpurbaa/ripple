import { NextRequest } from "next/server";
import { runSimulationStream } from "@/lib/ai/simulator";

// Next.js default serverless timeout terlalu pendek untuk generate LLM lokal
// yang bisa makan 1-3 menit. Ini menaikkan batas (berlaku di platform yang
// menghormatinya, mis. Vercel Pro; di dev lokal tidak berpengaruh apa-apa).
export const maxDuration = 300;

export async function POST(req: NextRequest) {
	let body: any;
	try {
		body = await req.json();
	} catch {
		return new Response(JSON.stringify({ error: "Body tidak valid" }), {
			status: 400,
		});
	}

	const action: string = body?.action;
	const timelineLabel: string = body?.timelineLabel || "1 week";
	const existingNames: string[] = Array.isArray(body?.existingNames)
		? body.existingNames
		: [];

	if (!action || typeof action !== "string" || !action.trim()) {
		return new Response(JSON.stringify({ error: "`action` is required" }), {
			status: 400,
		});
	}

	const encoder = new TextEncoder();

	const stream = new ReadableStream({
		async start(controller) {
			let closed = false;
			const send = (event: string, data: unknown) => {
				if (closed) return;
				controller.enqueue(
					encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
				);
			};

			try {
				const result = await runSimulationStream(
					action.trim(),
					timelineLabel,
					existingNames,
					(entity, index) => send("entity", { entity, index }),
				);
				send("done", result);
			} catch (err: any) {
				console.error("[/api/simulate]", err);
				send("error", { error: err?.message || "Simulation failed" });
			} finally {
				closed = true;
				controller.close();
			}
		},
		cancel() {
			// klien putus koneksi (mis. tutup tab) — tidak ada cleanup khusus
			// yang perlu dilakukan di sini karena runSimulationStream tidak
			// menerima AbortSignal eksternal.
		},
	});

	return new Response(stream, {
		headers: {
			"Content-Type": "text/event-stream",
			"Cache-Control": "no-cache, no-transform",
			Connection: "keep-alive",
			"X-Accel-Buffering": "no", // matikan buffering kalau ada reverse proxy (nginx dll)
		},
	});
}
