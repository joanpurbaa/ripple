import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const sim = await prisma.simulation.findUnique({
      where: { id },
      include: { entities: true, connections: true },
    });
    if (!sim) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(sim);
  } catch (err: any) {
    console.error("[/api/simulations/[id] GET]", err);
    return NextResponse.json({ error: "Could not load simulation" }, { status: 500 });
  }
}

// Used by the "Grow to X" action: appends newly generated entities/connections
// and updates the simulation's timeline, without touching what's already there.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = await req.json();
    const { timelineKey, timeline, newEntities, newConnections } = body;

    const updated = await prisma.simulation.update({
      where: { id },
      data: {
        timelineKey,
        timeline,
        entities: {
          create: (newEntities || []).map((e: any) => ({
            entityKey: e.id,
            name: e.name,
            relationship: e.relationship,
            emotion: e.emotion,
            impactScore: e.impact_score,
            delay: e.delay,
            reasoning: e.reasoning,
            futureEffect: e.future_effect,
            confidence: e.confidence,
          })),
        },
        connections: {
          create: (newConnections || []).map((c: any) => ({
            fromKey: c.from,
            toKey: c.to,
            reason: c.reason,
          })),
        },
      },
      include: { entities: true, connections: true },
    });

    return NextResponse.json(updated);
  } catch (err: any) {
    console.error("[/api/simulations/[id] PATCH]", err);
    return NextResponse.json({ error: "Could not grow simulation" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    await prisma.simulation.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("[/api/simulations/[id] DELETE]", err);
    return NextResponse.json({ error: "Could not delete simulation" }, { status: 500 });
  }
}
