import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

/**
 * Permission a mutating API route can require.
 * - "admin": the caller must have `isAdmin`.
 * - "editScores": the caller must have `editScores` or `isAdmin`
 *   (admins can always edit scores, matching PermissionsContext).
 */
export type ApiPermission = "admin" | "editScores";

/**
 * Server-side authorization guard for API route handlers.
 *
 * Returns `null` when the caller is allowed, or a 401/403 response to return
 * as-is otherwise:
 *
 *     const denied = await requirePermission("admin");
 *     if (denied) return denied;
 */
export async function requirePermission(
  required: ApiPermission
): Promise<NextResponse | null> {
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Unauthorized: You must be logged in to perform this action" },
      { status: 401 }
    );
  }

  const permission = await prisma.permission.findUnique({
    where: { userId: session.user.id },
  });

  const allowed =
    required === "admin"
      ? !!permission?.isAdmin
      : !!(permission?.editScores || permission?.isAdmin);

  if (!allowed) {
    return NextResponse.json(
      { error: "Forbidden: You don't have permission to perform this action" },
      { status: 403 }
    );
  }

  return null;
}
