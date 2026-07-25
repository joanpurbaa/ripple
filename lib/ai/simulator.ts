// @ts-ignore -- 'server-only' has no type declarations in this project
import "server-only";
import { buildSystemPrompt, buildUserPrompt } from "./prompt";
import { activeProvider } from "./provider";
import type { SimResult, Entity } from "./types";

function normalizeEntity(e: any, i: number): Entity {
	return {
		id: (e?.id ? String(e.id) : `e${i}-${hashStr(e?.name || String(i))}`).replace(
			/\s+/g,
			"-",
		),
		name: e?.name || "Tidak diketahui",
		relationship: e?.relationship || "terpengaruh",
		emotion: e?.emotion || "netral",
		impact_score: Math.max(0, Math.min(100, Number(e?.impact_score) || 0)),
		delay: e?.delay || "beberapa saat",
		reasoning: e?.reasoning || "terdampak oleh tindakan tersebut",
		future_effect: e?.future_effect || "akan merespons sesuai situasi",
		confidence: Math.max(0, Math.min(100, Number(e?.confidence) || 60)),
	};
}

// Memindai buffer JSON yang masih tumbuh, dan mengembalikan objek
// entitas baru yang SUDAH lengkap di dalam array "entities": [...]
// — meski sisa dokumen JSON belum selesai ditulis model.
function extractNewEntities(buffer: string, alreadyFound: number) {
	const arrStart = buffer.indexOf("[", buffer.indexOf('"entities"'));
	if (arrStart === -1) return { chunks: [] as string[], count: alreadyFound };

	let depth = 0,
		objStart = -1,
		count = 0,
		inString = false,
		escape = false;
	const chunks: string[] = [];

	for (let i = arrStart; i < buffer.length; i++) {
		const ch = buffer[i];
		if (inString) {
			if (escape) escape = false;
			else if (ch === "\\") escape = true;
			else if (ch === '"') inString = false;
			continue;
		}
		if (ch === '"') {
			inString = true;
			continue;
		}
		if (ch === "{") {
			if (depth === 0) objStart = i;
			depth++;
		} else if (ch === "}") {
			depth--;
			if (depth === 0 && objStart !== -1) {
				count++;
				if (count > alreadyFound) chunks.push(buffer.slice(objStart, i + 1));
				objStart = -1;
			}
		} else if (ch === "]" && depth === 0) break;
	}
	return { chunks, count };
}

export async function runSimulationStream(
	action: string,
	timelineLabel: string,
	existingNames: string[] = [],
	onEntity: (entity: Entity, index: number) => void,
): Promise<SimResult> {
	const system = buildSystemPrompt();
	const user = buildUserPrompt(action, timelineLabel, existingNames);

	if (!activeProvider.generateStream) {
		return runSimulation(action, timelineLabel, existingNames);
	}

	let foundCount = 0;
	const raw = await activeProvider.generateStream(
		system,
		user,
		(accumulated) => {
			const { chunks, count } = extractNewEntities(accumulated, foundCount);
			chunks.forEach((chunkStr, i) => {
				try {
					const entity = normalizeEntity(JSON.parse(chunkStr), foundCount + i);
					onEntity(entity, foundCount + i);
				} catch {
					// belum benar-benar valid, lewati
				}
			});
			foundCount = count;
		},
	);

	let parsed: any;
	try {
		parsed = JSON.parse(extractJson(raw));
	} catch {
		throw new Error(
			"Respons AI bukan JSON valid. Coba ulangi dengan kalimat berbeda.",
		);
	}
	return validate(parsed);
}

function hashStr(s: string): number {
	let h = 0;
	for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
	return Math.abs(h);
}

function extractJson(raw: string): string {
	let cleaned = raw
		.trim()
		.replace(/^```json/i, "")
		.replace(/^```/, "")
		.replace(/```$/, "")
		.trim();
	const start = cleaned.indexOf("{");
	const end = cleaned.lastIndexOf("}");
	if (start >= 0 && end > start) cleaned = cleaned.slice(start, end + 1);
	return cleaned;
}

function validate(parsed: any): SimResult {
	if (!parsed || !Array.isArray(parsed.entities)) {
		throw new Error("Respons AI tidak sesuai format (missing entities[])");
	}

	const entities: Entity[] = parsed.entities
		.slice(0, 10)
		.map((e: any, i: number) => ({
			id: (e?.id
				? String(e.id)
				: `e${i}-${hashStr(e?.name || String(i))}`
			).replace(/\s+/g, "-"),
			name: e?.name || "Tidak diketahui",
			relationship: e?.relationship || "terpengaruh",
			emotion: e?.emotion || "netral",
			impact_score: Math.max(0, Math.min(100, Number(e?.impact_score) || 0)),
			delay: e?.delay || "beberapa saat",
			reasoning: e?.reasoning || "terdampak oleh tindakan tersebut",
			future_effect: e?.future_effect || "akan merespons sesuai situasi",
			confidence: Math.max(0, Math.min(100, Number(e?.confidence) || 60)),
		}));

	const connections = Array.isArray(parsed.connections)
		? parsed.connections.map((c: any) => ({
				from: String(c?.from ?? "user"),
				to: String(c?.to ?? ""),
				reason: String(c?.reason ?? ""),
			}))
		: [];

	return {
		summary: parsed.summary || `Simulasi efek dari tindakan yang diberikan`,
		timeline: parsed.timeline || "",
		entities,
		connections,
	};
}

/**
 * The only export the rest of the app should use. Frontend never calls this
 * directly — it goes through /api/simulate, which calls this server-side.
 */
export async function runSimulation(
	action: string,
	timelineLabel: string,
	existingNames: string[] = [],
): Promise<SimResult> {
	const system = buildSystemPrompt();
	const user = buildUserPrompt(action, timelineLabel, existingNames);

	const raw = await activeProvider.generate(system, user);

	let parsed: any;
	try {
		parsed = JSON.parse(extractJson(raw));
	} catch (err) {
		throw new Error(
			"Respons AI bukan JSON valid. Coba ulangi dengan kalimat berbeda.",
		);
	}

	return validate(parsed);
}
