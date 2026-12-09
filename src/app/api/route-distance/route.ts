import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { routeDistance } from "@/server/routing";

const point = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
const bodySchema = z.object({ from: point, to: point });

/**
 * POST { from: {lat, lon}, to: {lat, lon} } → { miles, hours, geometry, provider }.
 * Roda no servidor para evitar CORS e esconder a chave do OpenRouteService.
 */
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

  try {
    const leg = await routeDistance(parsed.data.from, parsed.data.to);
    return NextResponse.json(leg);
  } catch (e) {
    console.error("[route-distance]", (e as Error).message);
    return NextResponse.json({ error: "routing_unavailable" }, { status: 502 });
  }
}
