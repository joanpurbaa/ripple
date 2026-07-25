export interface Entity {
	id: string;
	name: string;
	relationship: string;
	emotion: string;
	impact_score: number; // 0-100, higher = closer orbit
	delay: string; // e.g. "6 hours"
	reasoning: string; // why this entity became involved
	future_effect: string; // predicted next consequence
	confidence: number; // 0-100, model's confidence in this causal link
}

export interface Connection {
	from: string; // entity id, or "user"
	to: string; // entity id
	reason: string;
}

export interface SimResult {
	summary: string;
	timeline: string;
	entities: Entity[];
	connections: Connection[];
}

/**
 * Every AI provider (Ollama, Claude, or anything else) must implement this
 * interface. The simulator only ever talks to this shape, never to a
 * concrete provider directly — that's what makes providers swappable.
 */
export interface AiProvider {
	generate(systemPrompt: string, userPrompt: string): Promise<string>;
	generateStream?(
		systemPrompt: string,
		userPrompt: string,
		onChunk: (accumulated: string, delta: string) => void,
	): Promise<string>;
}
