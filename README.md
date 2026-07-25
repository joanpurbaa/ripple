# Ripple

A consequence-simulation visualizer. Type an action, get a calm orbiting map
of every stakeholder it realistically touches.

## Stack

- Next.js 15 (App Router)
- Prisma + Postgres (`@prisma/adapter-pg` + `pg.Pool`, `server-only` guard)
- Ollama running locally (`qwen2.5-coder:7b` in dev, swap to `qwen3:8b` later)

## Setup

```bash
npm install
cp .env.example .env   # fill in DATABASE_URL, and OLLAMA_HOST/OLLAMA_MODEL if not default
npx prisma migrate dev --name init
npm run dev
```

Make sure Ollama is running and has the model pulled:

```bash
ollama pull qwen2.5-coder:7b
```

Then open http://localhost:3000.

## How it's organized

```
lib/ai/
 ├── types.ts       # Entity, Connection, SimResult, AiProvider interface
 ├── prompt.ts       # system + user prompt builders (strict JSON schema)
 ├── ollama.ts        # real provider — calls local Ollama /api/chat
 ├── provider.ts       # activeProvider = ollamaProvider  <- swap here only
 └── simulator.ts       # runSimulation(): calls provider, parses + validates JSON

app/api/
 ├── simulate/route.ts               # POST -> runSimulation() (no DB write)
 ├── simulations/route.ts            # GET list / POST create
 └── simulations/[id]/route.ts       # GET one / PATCH grow / DELETE

components/Ripple.tsx   # all visualization + interaction, owns orbit math
```

The frontend never touches Ollama or Prisma directly — it only calls the
`/api/*` routes above. To swap models, change one line in `lib/ai/provider.ts`.

## Notes

- `format: "json"` is passed to Ollama's `/api/chat` to constrain output —
  `simulator.ts` still defensively re-validates and clamps every field, since
  smaller local models can still drift from the schema occasionally.
- Orbit radius, angle, and rotation speed are computed entirely in
  `components/Ripple.tsx` — the model only ever returns `impact_score` and
  the other data fields, never layout.
- "Grow to X" re-runs the simulator with the existing entity names excluded,
  asking only for new, later-order stakeholders, then `PATCH`es them onto the
  same simulation record instead of creating a new one.
