"use client";

import { useState, useRef, useEffect, useCallback } from "react";

interface UiEntity {
	id: string;
	name: string;
	relationship: string;
	emotion: string;
	impactScore: number;
	delay: string;
	reasoning: string;
	futureEffect: string;
	confidence: number;
}

interface UiConnection {
	from: string;
	to: string;
	reason: string;
}

interface UiSimulation {
	id: string;
	title: string;
	action: string;
	createdAt: number;
	timelineKey: string;
	timeline: string;
	summary: string;
	entities: UiEntity[];
	connections: UiConnection[];
}

const TIMELINE_OPTIONS = [
	{ key: "1h", label: "1 jam" },
	{ key: "1d", label: "1 hari" },
	{ key: "1w", label: "1 minggu" },
	{ key: "2w", label: "2 minggu" },
	{ key: "1mo", label: "1 bulan" },
];

const ACCENTS = ["#3F6E5F", "#4A5E7A", "#9C6B3B", "#8C4F49"];
const LOADING_MESSAGES = [
	"Menghubungkan ke AI lokal...",
	"Menganalisis efek tindakan...",
	"Memetakan konsekuensi...",
	"Menentukan pihak yang terdampak...",
	"Menyusun narasi dampak...",
	"Hampir selesai...",
];

const EMOJI_KEYWORDS: [RegExp, string][] = [
	[/keluarga/i, "👪"],
	[/anak/i, "🧒"],
	[/orang\s*tua|ayah|ibu/i, "🧑‍🍼"],
	[/polisi|berwajib|penyidik/i, "👮"],
	[/pemerintah|pejabat/i, "🏛️"],
	[/hakim|pengadilan/i, "⚖️"],
	[/pengacara/i, "🧑‍⚖️"],
	[/dokter|medis|rumah\s*sakit/i, "🩺"],
	[/guru|sekolah/i, "🍎"],
	[/media|wartawan|pers/i, "📰"],
	[/tetangga/i, "🏘️"],
	[/warga|masyarakat|komunitas/i, "🧑‍🤝‍🧑"],
	[/tokoh/i, "🎙️"],
	[/pengusaha|usaha|bisnis|toko/i, "💼"],
	[/pelaku|penjahat|pencuri/i, "🕵️"],
	[/korban/i, "😢"],
	[/hewan|ayam|kucing|anjing/i, "🐔"],
	[/teman|sahabat/i, "🤝"],
	[/online|internet|sosial\s*media/i, "📱"],
	[/bank|uang|keuangan/i, "💰"],
	[/kesehatan/i, "🏥"],
];

const FALLBACK_EMOJIS = ["🙂", "🧑", "👤", "🗣️", "🌀"];

function emojiFor(entity: UiEntity): string {
	const haystack = `${entity.name} ${entity.relationship}`;
	for (const [pattern, emoji] of EMOJI_KEYWORDS) {
		if (pattern.test(haystack)) return emoji;
	}
	return FALLBACK_EMOJIS[hashStr(entity.id) % FALLBACK_EMOJIS.length];
}

function hashStr(s: string): number {
	let h = 0;
	for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
	return Math.abs(h);
}

function parseDelayHours(delay = ""): number {
	const m = String(delay).match(/([\d.]+)\s*(menit|jam|hari|minggu|bulan)/i);
	if (!m) return 999;
	const n = parseFloat(m[1]);
	const unit = m[2].toLowerCase();
	const mult: Record<string, number> = {
		menit: 1 / 60,
		jam: 1,
		hari: 24,
		minggu: 168,
		bulan: 720,
	};
	return n * (mult[unit] || 1);
}

function hoursForKey(key: string): number {
	return (
		(
			{ "1h": 1, "1d": 24, "1w": 168, "2w": 336, "1mo": 720 } as Record<
				string,
				number
			>
		)[key] || 0
	);
}

function fromAiEntities(raw: any[]): UiEntity[] {
	return (raw || []).map((e) => ({
		id: e.id,
		name: e.name,
		relationship: e.relationship,
		emotion: e.emotion,
		impactScore: e.impact_score,
		delay: e.delay,
		reasoning: e.reasoning,
		futureEffect: e.future_effect,
		confidence: e.confidence,
	}));
}

function fromDbSimulation(db: any): UiSimulation {
	return {
		id: db.id,
		title: db.title,
		action: db.action,
		createdAt: new Date(db.createdAt).getTime(),
		timelineKey: db.timelineKey,
		timeline: db.timeline,
		summary: db.summary,
		entities: (db.entities || []).map((e: any) => ({
			id: e.entityKey,
			name: e.name,
			relationship: e.relationship,
			emotion: e.emotion,
			impactScore: e.impactScore,
			delay: e.delay,
			reasoning: e.reasoning,
			futureEffect: e.futureEffect,
			confidence: e.confidence,
		})),
		connections: (db.connections || []).map((c: any) => ({
			from: c.fromKey,
			to: c.toKey,
			reason: c.reason,
		})),
	};
}

export default function Ripple() {
	const [action, setAction] = useState("");
	const [timelineKey, setTimelineKey] = useState("1w");
	const [simulation, setSimulation] = useState<UiSimulation | null>(null);
	const [status, setStatus] = useState<"idle" | "loading" | "growing" | "error">(
		"idle",
	);
	const [errorMsg, setErrorMsg] = useState("");
	const [hoveredId, setHoveredId] = useState<string | null>(null);
	const [revealed, setRevealed] = useState<Set<string>>(new Set());
	const [historyOpen, setHistoryOpen] = useState(false);
	const [history, setHistory] = useState<UiSimulation[]>([]);
	const [loadingProgress, setLoadingProgress] = useState(0);
	const [loadingMessage, setLoadingMessage] = useState(LOADING_MESSAGES[0]);
	const [dims, setDims] = useState({
		w: 640,
		h: 640,
		cx: 320,
		cy: 320,
		minR: 110,
		maxR: 260,
	});

	const canvasRef = useRef<HTMLDivElement>(null);
	const nodeRefs = useRef<Record<string, HTMLDivElement | null>>({});
	const lineRefs = useRef<Record<string, SVGLineElement | null>>({});
	// `angle` = posisi yang benar-benar ditampilkan saat ini (dianimasikan tiap frame).
	// `targetAngle` = slot yang "seharusnya" ditempati node ini berdasarkan jumlah
	// entitas SEKARANG. Keduanya dipisah supaya saat entitas baru muncul (streaming)
	// dan slot dihitung ulang, node lama tidak meloncat — dia mengalir pelan-pelan
	// dari `angle` menuju `targetAngle` yang baru.
	const anglesRef = useRef<
		Record<
			string,
			{
				angle: number;
				targetAngle: number;
				speed: number;
				phase: number;
				radiusOffset: number;
			}
		>
	>({});
	const hoveredIdRef = useRef<string | null>(null);
	const simulationRef = useRef<UiSimulation | null>(null);
	const revealTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
	const loadingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

	const [reducedMotion, setReducedMotion] = useState(false);
	useEffect(() => {
		setReducedMotion(
			window.matchMedia("(prefers-reduced-motion: reduce)").matches,
		);
	}, []);

	useEffect(() => {
		hoveredIdRef.current = hoveredId;
	}, [hoveredId]);

	useEffect(() => {
		simulationRef.current = simulation;
	}, [simulation]);

	useEffect(() => {
		fetch("/api/simulations")
			.then((r) => r.json())
			.then((rows) => setHistory((rows || []).map(fromDbSimulation)))
			.catch((err) => console.error("Gagal memuat riwayat", err));
	}, []);

	useEffect(() => {
		if (!canvasRef.current) return;
		const measure = () => {
			const rect = canvasRef.current!.getBoundingClientRect();
			const w = rect.width;
			const h = rect.height;
			setDims({
				w,
				h,
				cx: w / 2,
				cy: h / 2,
				minR: Math.max(100, w * 0.2),
				maxR: Math.max(220, w * 0.44),
			});
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(canvasRef.current);
		return () => ro.disconnect();
	}, []);

	const radiusFor = useCallback(
		(impactScore: number) =>
			dims.maxR - (impactScore / 100) * (dims.maxR - dims.minR),
		[dims],
	);

	// Menata ulang SEMUA node (bukan cuma yang baru) setiap kali jumlah entitas
	// berubah — inilah yang menghilangkan tabrakan/tumpang-tindih saat streaming.
	// Node yang sudah ada di kanvas hanya diberi target slot baru (lewat jalur
	// sudut terpendek); posisi tampilannya akan mengejar target itu secara halus
	// di dalam loop animasi di bawah, bukan meloncat instan.
	useEffect(() => {
		if (!simulation) return;
		const total = Math.max(simulation.entities.length, 1);
		const step = (Math.PI * 2) / total;
		simulation.entities.forEach((e, i) => {
			const h = hashStr(e.id);
			const ringOffset = ((i % 3) - 1) * 35 + ((h % 5) - 2) * 8;
			const slotAngle = i * step;
			const existing = anglesRef.current[e.id];

			if (existing) {
				const diff = slotAngle - existing.targetAngle;
				const wrapped = Math.atan2(Math.sin(diff), Math.cos(diff));
				existing.targetAngle += wrapped;
				existing.radiusOffset = ringOffset;
			} else {
				anglesRef.current[e.id] = {
					angle: slotAngle,
					targetAngle: slotAngle,
					speed: (0.15 + ((h >> 3) % 10) * 0.03) * (h % 2 === 0 ? 1 : -1),
					phase: ((h % 1000) / 1000) * Math.PI * 2,
					radiusOffset: ringOffset,
				};
			}
		});
	}, [simulation?.entities.length, simulation?.id]);

	useEffect(() => {
		let raf: number;
		const loop = (timestamp: number) => {
			const sim = simulationRef.current;
			if (sim) {
				const speedMul = reducedMotion ? 0.08 : 1;
				const breatheAmp = reducedMotion ? 1.2 : 3.5;
				const bobAmp = reducedMotion ? 0.8 : 2.5;

				sim.entities.forEach((e) => {
					const a = anglesRef.current[e.id];
					if (!a) return;

					if (hoveredIdRef.current !== e.id) {
						// Rotasi lambat & terus-menerus diterapkan ke target, bukan ke
						// posisi tampilan — supaya tetap mulus walau target baru saja
						// dihitung ulang karena ada entitas baru masuk.
						a.targetAngle += 0.00016 * a.speed * speedMul;
					}

					// Easing menuju target lewat jalur sudut terpendek — ini yang
					// membuat node "mengalir" rapi ke slot barunya, bukan bertabrakan.
					const diff = a.targetAngle - a.angle;
					const wrapped = Math.atan2(Math.sin(diff), Math.cos(diff));
					a.angle += wrapped * 0.07;

					const breathe = Math.sin(timestamp / 1400 + a.phase) * breatheAmp;
					const r = radiusFor(e.impactScore) + breathe + (a.radiusOffset || 0);
					const bob = Math.sin(timestamp / 1900 + a.phase * 1.3) * bobAmp;

					const x = dims.cx + r * Math.cos(a.angle);
					const y = dims.cy + r * Math.sin(a.angle) + bob;

					const node = nodeRefs.current[e.id];
					if (node) node.style.transform = `translate(${x}px, ${y}px)`;
					const line = lineRefs.current[e.id];
					if (line) {
						line.setAttribute("x2", String(x));
						line.setAttribute("y2", String(y));
					}
				});
			}
			raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(raf);
	}, [dims, radiusFor, reducedMotion]);

	function scheduleReveal(entities: UiEntity[]) {
		revealTimersRef.current.forEach(clearTimeout);
		revealTimersRef.current = [];
		const ordered = [...entities].sort(
			(a, b) => parseDelayHours(a.delay) - parseDelayHours(b.delay),
		);
		ordered.forEach((e, i) => {
			const t = setTimeout(
				() => {
					setRevealed((prev) => new Set(prev).add(e.id));
				},
				260 + i * 420,
			);
			revealTimersRef.current.push(t);
		});
	}

	function startLoadingAnimation() {
		setLoadingProgress(0);
		setLoadingMessage(LOADING_MESSAGES[0]);

		if (loadingIntervalRef.current) {
			clearInterval(loadingIntervalRef.current);
		}

		let progress = 0;
		let messageIndex = 0;

		loadingIntervalRef.current = setInterval(() => {
			const increment = Math.random() * 6 + 2;
			progress = Math.min(progress + increment, 95);
			setLoadingProgress(progress);

			const newMessageIndex = Math.min(
				Math.floor(progress / 15),
				LOADING_MESSAGES.length - 1,
			);
			if (newMessageIndex !== messageIndex) {
				messageIndex = newMessageIndex;
				setLoadingMessage(LOADING_MESSAGES[messageIndex]);
			}
		}, 300);
	}

	function stopLoadingAnimation() {
		if (loadingIntervalRef.current) {
			clearInterval(loadingIntervalRef.current);
			loadingIntervalRef.current = null;
		}
		setLoadingProgress(100);
		setLoadingMessage("Selesai!");
	}

	async function runSimulation(e?: React.FormEvent) {
		e?.preventDefault();
		const trimmed = action.trim();
		if (!trimmed || status === "loading" || status === "growing") return;
		setStatus("loading");
		setErrorMsg("");
		setHoveredId(null);
		setRevealed(new Set());
		anglesRef.current = {};

		const timelineLabel =
			TIMELINE_OPTIONS.find((t) => t.key === timelineKey)?.label || timelineKey;
		const streamEntities: UiEntity[] = [];

		setSimulation({
			id: "streaming",
			title: trimmed.slice(0, 60),
			action: trimmed,
			createdAt: Date.now(),
			timelineKey,
			timeline: timelineLabel,
			summary: "",
			entities: [],
			connections: [],
		});

		try {
			const controller = new AbortController();
			const timeoutId = setTimeout(() => controller.abort(), 300000);

			const res = await fetch("/api/simulate", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: trimmed, timelineLabel, stream: true }),
				signal: controller.signal,
			});
			clearTimeout(timeoutId);
			if (!res.ok || !res.body) throw new Error("Simulasi gagal dimulai");

			const reader = res.body.getReader();
			const decoder = new TextDecoder();
			let buffer = "";
			let finalResult: any = null;
			let streamError: string | null = null;

			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				const events = buffer.split("\n\n");
				buffer = events.pop() || "";

				for (const evt of events) {
					const lines = evt.split("\n");
					const eventLine = lines.find((l) => l.startsWith("event:"));
					const dataLine = lines.find((l) => l.startsWith("data:"));
					if (!eventLine || !dataLine) continue;
					const eventName = eventLine.replace("event:", "").trim();
					const data = JSON.parse(dataLine.replace("data:", "").trim());

					if (eventName === "entity") {
						const e = data.entity;
						const uiEntity: UiEntity = {
							id: e.id,
							name: e.name,
							relationship: e.relationship,
							emotion: e.emotion,
							impactScore: e.impact_score,
							delay: e.delay,
							reasoning: e.reasoning,
							futureEffect: e.future_effect,
							confidence: e.confidence,
						};
						streamEntities.push(uiEntity);
						setSimulation((prev) =>
							prev ? { ...prev, entities: [...streamEntities] } : prev,
						);
						setTimeout(
							() => setRevealed((prev) => new Set(prev).add(uiEntity.id)),
							120,
						);
					} else if (eventName === "done") {
						finalResult = data;
					} else if (eventName === "error") {
						streamError = data.error;
					}
				}
			}

			if (streamError) throw new Error(streamError);
			if (!finalResult) throw new Error("Simulasi tidak menghasilkan data");

			const saveRes = await fetch("/api/simulations", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					title: finalResult.summary || trimmed.slice(0, 60),
					action: trimmed,
					timelineKey,
					timeline: finalResult.timeline || timelineLabel,
					summary: finalResult.summary,
					entities: finalResult.entities,
					connections: finalResult.connections,
				}),
			});
			const saved = await saveRes.json();
			if (!saveRes.ok)
				throw new Error(saved.error || "Simulasi tidak dapat disimpan");

			const sim = fromDbSimulation(saved);
			setSimulation(sim);
			setRevealed(new Set(sim.entities.map((en) => en.id)));
			setHistory((prev) => [sim, ...prev.filter((s) => s.id !== sim.id)]);
			setStatus("idle");
		} catch (err: any) {
			console.error(err);
			setErrorMsg(
				err?.message ||
					"Simulasi tidak dapat diselesaikan. Coba ubah kalimat tindakannya.",
			);
			setStatus("error");
		}
	}

	async function growSimulation(newKey: string) {
		if (!simulation || status === "loading" || status === "growing") return;
		const newLabel =
			TIMELINE_OPTIONS.find((t) => t.key === newKey)?.label || newKey;
		setStatus("growing");
		setErrorMsg("");
		startLoadingAnimation();
		setLoadingMessage("Memperluas simulasi...");

		try {
			const existingNames = simulation.entities.map((e) => e.name);

			const simRes = await fetch("/api/simulate", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: simulation.action,
					timelineLabel: newLabel,
					existingNames,
				}),
			});
			const aiResult = await simRes.json();
			if (!simRes.ok)
				throw new Error(aiResult.error || "Tidak dapat memperluas simulasi");

			const newAiEntities = (aiResult.entities || []).filter(
				(ne: any) =>
					!simulation.entities.some(
						(oe) => oe.name.toLowerCase() === ne.name.toLowerCase(),
					),
			);

			setLoadingProgress(90);
			setLoadingMessage("Menyimpan perluasan...");

			const patchRes = await fetch(`/api/simulations/${simulation.id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					timelineKey: newKey,
					timeline: newLabel,
					newEntities: newAiEntities,
					newConnections: aiResult.connections || [],
				}),
			});
			const updated = await patchRes.json();
			if (!patchRes.ok)
				throw new Error(updated.error || "Tidak dapat memperluas simulasi");

			stopLoadingAnimation();
			const sim = fromDbSimulation(updated);
			const newlyAdded = sim.entities.filter((e) => !revealed.has(e.id));
			setSimulation(sim);
			scheduleReveal(newlyAdded);
			setHistory((prev) => [sim, ...prev.filter((s) => s.id !== sim.id)]);
			setStatus("idle");
		} catch (err: any) {
			console.error(err);
			stopLoadingAnimation();
			setErrorMsg(
				err?.message || "Tidak dapat memperluas simulasi ini. Coba lagi.",
			);
			setStatus("idle");
		}
	}

	const canGrow =
		!!simulation &&
		hoursForKey(timelineKey) > hoursForKey(simulation.timelineKey);

	function loadFromHistory(sim: UiSimulation) {
		anglesRef.current = {};
		setSimulation(sim);
		setTimelineKey(sim.timelineKey);
		setRevealed(new Set(sim.entities.map((e) => e.id)));
		setHistoryOpen(false);
		setAction("");
		setStatus("idle");
		setErrorMsg("");
	}

	function newSimulation() {
		anglesRef.current = {};
		setSimulation(null);
		setRevealed(new Set());
		setAction("");
		setErrorMsg("");
		setStatus("idle");
		setHistoryOpen(false);
		if (loadingIntervalRef.current) {
			clearInterval(loadingIntervalRef.current);
			loadingIntervalRef.current = null;
		}
	}

	const isLoading = status === "loading" || status === "growing";

	return (
		<div className="relative min-h-screen w-full font-sans antialiased flex flex-col items-center overflow-hidden bg-[#e9e8e2] text-[#23241f]">
			{/* Background pattern */}
			<div className="absolute inset-0 bg-[radial-gradient(85%_60%_at_50%_0%,rgba(63,110,95,0.05),transparent_62%)] [background-image:repeating-linear-gradient(180deg,rgba(35,36,31,0.015)_0px,rgba(35,36,31,0.015)_1px,transparent_1px,transparent_3px)] pointer-events-none" />

			{/* Header */}
			<header className="w-full max-w-[1100px] flex items-center justify-between px-6 sm:px-8 pt-5 sm:pt-8 pb-1 relative z-10">
				<div className="text-[15px] font-bold tracking-[0.24em] uppercase flex items-center gap-2 text-[#23241f]">
					Ripple
				</div>
				<div className="flex gap-2">
					{simulation && (
						<button
							className="bg-transparent border border-[rgba(35,36,31,0.12)] text-[#6c6b62] text-[11.5px] font-semibold tracking-[0.04em] uppercase px-3.5 py-2 rounded-md cursor-pointer transition-all hover:border-[#9a988c] hover:text-[#23241f] hover:bg-[rgba(35,36,31,0.03)]"
							onClick={newSimulation}>
							Baru
						</button>
					)}
					<button
						className="bg-transparent border border-[rgba(35,36,31,0.12)] text-[#6c6b62] text-[11.5px] font-semibold tracking-[0.04em] uppercase px-3.5 py-2 rounded-md cursor-pointer transition-all hover:border-[#9a988c] hover:text-[#23241f] hover:bg-[rgba(35,36,31,0.03)]"
						onClick={() => setHistoryOpen(true)}>
						Riwayat
					</button>
				</div>
			</header>

			{/* Stage */}
			<div className="flex-1 w-full flex flex-col items-center justify-center min-h-0 px-4 relative z-10">
				<div
					className="relative w-[min(78vw,66vh,620px)] aspect-square mx-auto"
					ref={canvasRef}>
					{/* SVG lines */}
					<svg
						className="absolute inset-0 overflow-visible pointer-events-none"
						width="100%"
						height="100%">
						{simulation &&
							simulation.entities.map((e) => (
								<line
									key={e.id}
									ref={(el) => {
										lineRefs.current[e.id] = el;
									}}
									x1={dims.cx}
									y1={dims.cy}
									x2={dims.cx}
									y2={dims.cy}
									className={`stroke-[#23241f] stroke-opacity-[0.14] stroke-[1px] transition-opacity duration-[250ms] ${
										hoveredId === e.id ? "stroke-[#3F6E5F] stroke-opacity-[0.55]" : ""
									}`}
								/>
							))}
					</svg>

					{/* Ripple rings */}
					<div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[rgba(63,110,95,0.28)] pointer-events-none animate-[expand_4.2s_ease-out_infinite]" />
					<div
						className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[rgba(63,110,95,0.28)] pointer-events-none animate-[expand_4.2s_ease-out_infinite]"
						style={{ animationDelay: "1.4s" }}
					/>
					<div
						className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[rgba(63,110,95,0.28)] pointer-events-none animate-[expand_4.2s_ease-out_infinite]"
						style={{ animationDelay: "2.8s" }}
					/>

					{/* Center node */}
					<div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[72px] h-[72px] rounded-full bg-[#23241f] flex items-center justify-center shadow-[0_0_0_1px_#e9e8e2,0_0_0_3px_rgba(35,36,31,0.12),0_10px_24px_rgba(35,36,31,0.22)] z-[3]">
						<span className="text-[#e9e8e2] text-[11px] font-bold tracking-[0.14em] uppercase">
							kamu
						</span>
					</div>

					{/* Empty hint */}
					{!simulation && !isLoading && (
						<div className="absolute left-1/2 top-[calc(50%+66px)] -translate-x-1/2 text-[12.5px] font-medium text-[#9a988c] whitespace-nowrap">
							jelaskan sebuah tindakan di bawah untuk memulai
						</div>
					)}

					{/* Loading overlay */}
					<div
						className={`absolute inset-0 bg-[rgba(233,232,226,0.85)] backdrop-blur-sm flex flex-col items-center justify-center z-[5] rounded-[inherit] transition-opacity duration-[400ms] ${
							isLoading && (!simulation || simulation.entities.length === 0)
								? "opacity-100 pointer-events-auto"
								: "opacity-0 pointer-events-none"
						}`}>
						<div className="flex flex-col items-center gap-4 max-w-[280px] text-center">
							<div className="w-10 h-10 border-[3px] border-[rgba(35,36,31,0.12)] border-t-[3px] border-t-[#3F6E5F] rounded-full animate-[spin_0.9s_cubic-bezier(0.4,0,0.2,1)_infinite]" />
							<div className="text-[13px] font-semibold text-[#23241f] tracking-[0.02em] min-h-[20px]">
								{loadingMessage}
							</div>
							<div className="w-full h-1 bg-[rgba(35,36,31,0.12)] rounded overflow-hidden">
								<div
									className="h-full bg-[#3F6E5F] rounded transition-[width] duration-300"
									style={{ width: `${loadingProgress}%` }}
								/>
							</div>
						</div>
					</div>

					{/* Entity nodes */}
					{simulation &&
						simulation.entities.map((e) => {
							const isRevealed = revealed.has(e.id);
							const isHovered = hoveredId === e.id;
							const isDim = !!hoveredId && !isHovered;
							const color = ACCENTS[hashStr(e.id) % ACCENTS.length];
							return (
								<div
									key={e.id}
									ref={(el) => {
										nodeRefs.current[e.id] = el;
									}}
									className={`absolute left-0 top-0 cursor-pointer transition-opacity duration-[900ms] z-[4] ${
										isRevealed ? "opacity-100" : "opacity-0"
									} ${isDim ? "opacity-30" : ""}`}
									onMouseEnter={() => setHoveredId(e.id)}
									onMouseLeave={() => setHoveredId(null)}
									tabIndex={0}
									onFocus={() => setHoveredId(e.id)}
									onBlur={() => setHoveredId(null)}>
									<div className="relative w-10 h-10 -translate-x-1/2 -translate-y-1/2">
										<div
											className="w-full h-full rounded-full flex items-center justify-center text-[17px] leading-none border-[1.5px] border-solid bg-[#f5f4ee] shadow-[0_2px_8px_rgba(35,36,31,0.08)] transition-all duration-200 hover:scale-110 hover:shadow-[0_6px_16px_rgba(35,36,31,0.16)]"
											style={{ borderColor: color }}>
											{emojiFor(e)}
										</div>
									</div>
									<div className="absolute top-[26px] left-0 w-24 -ml-12 text-[11px] font-medium text-[#6c6b62] text-center leading-tight pointer-events-none">
										<b className="text-[#23241f] font-bold">{e.name}</b>
										<br />
										{e.emotion}
									</div>

									{isHovered && (
										<div className="absolute left-8 -top-16 w-[244px] bg-[#f5f4ee] border border-[rgba(35,36,31,0.12)] rounded-lg p-4 shadow-[0_16px_36px_rgba(35,36,31,0.16)] z-[10] pointer-events-none animate-[card-in_0.18s_ease]">
											<h4 className="m-0 mb-0.5 text-[14.5px] font-bold">{e.name}</h4>
											<div className="text-[10.5px] font-semibold tracking-[0.02em] uppercase text-[#9a988c] mb-2.5">
												{e.relationship} · terdampak dalam {e.delay}
											</div>
											<div className="text-xs text-[#6c6b62] mb-2 leading-relaxed">
												<b className="text-[#23241f] font-bold">Alasan:</b> {e.reasoning}
											</div>
											<div className="text-xs text-[#6c6b62] mb-2 leading-relaxed">
												<b className="text-[#23241f] font-bold">Selanjutnya:</b>{" "}
												{e.futureEffect}
											</div>
											<div className="flex items-center gap-2 mt-2.5">
												<div className="flex-1 h-1 rounded bg-[rgba(35,36,31,0.08)] overflow-hidden">
													<div
														className="h-full rounded bg-[#3F6E5F]"
														style={{ width: `${e.confidence}%` }}
													/>
												</div>
												<span className="text-[10px] font-bold tabular-nums text-[#9a988c]">
													{e.confidence}% keyakinan
												</span>
											</div>
										</div>
									)}
								</div>
							);
						})}
				</div>
			</div>

			{/* Footer */}
			<div className="w-full max-w-[640px] px-5 pb-9 pt-2 flex flex-col items-center gap-3.5 relative z-10">
				{simulation?.summary && !isLoading && (
					<div className="text-[12.5px] font-medium text-[#6c6b62] text-center max-w-[440px] -mb-0.5">
						{simulation.summary}
					</div>
				)}

				<div className="flex items-center gap-2 flex-wrap justify-center">
					<span className="text-[10.5px] font-bold text-[#23241f] mr-0.5 tracking-[0.08em] uppercase">
						Simulasikan selama
					</span>
					{TIMELINE_OPTIONS.map((t) => (
						<button
							key={t.key}
							className={`text-xs font-semibold px-3.5 py-1.5 rounded-md cursor-pointer transition-all border ${
								timelineKey === t.key
									? "bg-[#23241f] text-white border-[#23241f] shadow-sm"
									: "bg-white text-[#23241f] border-[rgba(35,36,31,0.2)] hover:border-[#23241f] hover:bg-[rgba(35,36,31,0.05)]"
							} ${isLoading ? "opacity-50 cursor-default" : ""}`}
							onClick={() => !isLoading && setTimelineKey(t.key)}
							disabled={isLoading}>
							{t.label}
						</button>
					))}
					{canGrow && !isLoading && (
						<button
							className="text-xs font-bold text-[#3F6E5F] bg-[rgba(63,110,95,0.14)] border border-[rgba(63,110,95,0.35)] px-3.5 py-1.5 rounded-md cursor-pointer transition-all hover:bg-[rgba(63,110,95,0.22)] disabled:opacity-50 disabled:cursor-default"
							onClick={() => growSimulation(timelineKey)}
							disabled={isLoading}>
							{isLoading
								? "Memperluas…"
								: `Perluas ke ${TIMELINE_OPTIONS.find((t) => t.key === timelineKey)?.label}`}
						</button>
					)}
				</div>

				{errorMsg && (
					<div className="text-xs font-semibold text-[#8c4f49]">{errorMsg}</div>
				)}

				<form
					className="w-full flex items-end gap-2.5 bg-[#f5f4ee] border border-[rgba(35,36,31,0.12)] rounded-[14px] px-5 py-2.5 shadow-[0_8px_24px_rgba(35,36,31,0.07)]"
					onSubmit={runSimulation}>
					<textarea
						aria-label="Jelaskan tindakan"
						placeholder="Apa yang kamu lakukan?"
						rows={1}
						value={action}
						onChange={(e) => setAction(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter" && !e.shiftKey && !isLoading) runSimulation(e);
						}}
						disabled={isLoading}
						className="flex-1 border-none bg-transparent resize-none text-sm font-medium text-[#23241f] leading-relaxed max-h-[90px] py-2 placeholder:text-[#9a988c] disabled:opacity-50 outline-none"
					/>
					<button
						className={`w-[38px] h-[38px] rounded-[10px] border-none bg-[#23241f] text-[#e9e8e2] flex items-center justify-center cursor-pointer flex-shrink-0 transition-all hover:bg-[#3F6E5F] disabled:opacity-35 disabled:cursor-default disabled:hover:bg-[#23241f] ${
							isLoading ? "animate-[spin_0.9s_linear_infinite]" : ""
						}`}
						type="submit"
						disabled={!action.trim() || isLoading}
						aria-label="Jalankan simulasi">
						{isLoading ? (
							<svg width="16" height="16" viewBox="0 0 24 24" fill="none">
								<circle
									cx="12"
									cy="12"
									r="9"
									stroke="currentColor"
									strokeWidth="2"
									strokeDasharray="40"
									strokeDashoffset="10"
									strokeLinecap="round"
								/>
							</svg>
						) : (
							<svg width="15" height="15" viewBox="0 0 24 24" fill="none">
								<path
									d="M5 12h13M13 6l6 6-6 6"
									stroke="currentColor"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
							</svg>
						)}
					</button>
				</form>
			</div>

			{/* History backdrop */}
			<div
				className={`fixed inset-0 bg-[rgba(23,24,20,0.24)] z-20 transition-opacity duration-[250ms] ${
					historyOpen
						? "opacity-100 pointer-events-auto"
						: "opacity-0 pointer-events-none"
				}`}
				onClick={() => setHistoryOpen(false)}
			/>

			{/* History panel */}
			<div
				className={`fixed left-0 top-0 bottom-0 w-[300px] bg-[#f5f4ee] border-r border-[rgba(35,36,31,0.12)] transition-transform duration-300 ease-[cubic-bezier(.4,0,.2,1)] z-[21] p-6 overflow-y-auto ${
					historyOpen ? "translate-x-0" : "-translate-x-full"
				}`}>
				<h3 className="text-[11px] font-bold tracking-[0.14em] uppercase mt-1 mb-4 text-[#9a988c]">
					Simulasi sebelumnya
				</h3>
				{simulation && (
					<button
						className="text-xs font-bold text-[#3F6E5F] bg-none border-none cursor-pointer p-0 mb-4 text-left"
						onClick={newSimulation}>
						+ Mulai simulasi baru
					</button>
				)}
				{history.map((item) => (
					<div
						key={item.id}
						className={`p-3 rounded-lg border border-[rgba(35,36,31,0.1)] bg-white mb-2.5 cursor-pointer transition-all hover:border-[#3F6E5F] ${
							simulation?.id === item.id ? "border-[#3F6E5F] bg-[#f0f4f2]" : ""
						}`}
						onClick={() => loadFromHistory(item)}>
						<div className="text-xs font-bold text-[#23241f] mb-1 line-clamp-2">
							{item.title}
						</div>
						<div className="text-[10.5px] font-semibold text-[#9a988c]">
							{item.timeline} · {item.entities.length} terdampak
						</div>
					</div>
				))}
			</div>
		</div>
	);
}
