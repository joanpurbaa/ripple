import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const simulations = await prisma.simulation.findMany({
      orderBy: { createdAt: "desc" },
      include: { entities: true, connections: true },
    });
    return NextResponse.json(simulations);
  } catch (err: any) {
    console.error("[/api/simulations GET]", err);
    return NextResponse.json({ error: "Could not load simulations" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { title, action, timelineKey, timeline, summary, entities, connections } = body;

    if (!action || !Array.isArray(entities)) {
      return NextResponse.json({ error: "Invalid simulation payload" }, { status: 400 });
    }

    const created = await prisma.simulation.create({
      data: {
        title: title || action.slice(0, 60),
        action,
        timelineKey,
        timeline,
        summary: summary || "",
        entities: {
          create: entities.map((e: any) => ({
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
          create: (connections || []).map((c: any) => ({
            fromKey: c.from,
            toKey: c.to,
            reason: c.reason,
          })),
        },
      },
      include: { entities: true, connections: true },
    });

    return NextResponse.json(created);
  } catch (err: any) {
    console.error("[/api/simulations POST]", err);
    return NextResponse.json({ error: "Could not save simulation" }, { status: 500 });
  }
}
