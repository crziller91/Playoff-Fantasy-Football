import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { signSocketToken } from "@/lib/socketToken";

export const dynamic = "force-dynamic";

/**
 * GET /api/socket-token: a pass for the WebSocket server.
 * Admins and score editors get a token that lets them send updates.
 * Everyone else (including signed-out viewers) gets `{ token: null }` and can still
 * receive updates.
 */
export async function GET(): Promise<NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ token: null });

  const permission = await prisma.permission.findUnique({ where: { userId: session.user.id } });
  const role = permission?.isAdmin ? "admin" : permission?.editScores ? "editor" : null;
  if (!role) return NextResponse.json({ token: null });

  const token = signSocketToken(session.user.id, role);
  if (!token) {
    console.warn("API /socket-token: SOCKET_SECRET is not set, so real-time updates can't be sent");
  }
  return NextResponse.json({ token }, { headers: { "Cache-Control": "no-store" } });
}
