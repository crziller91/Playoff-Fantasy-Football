import { createHmac } from "crypto";

/**
 * Short-lived signed pass that lets a signed-in admin or score editor send
 * real-time updates through the WebSocket server (websocket-server.js).
 *
 * Format: base64url(JSON payload) + "." + base64url(HMAC-SHA256 of that part),
 * signed with SOCKET_SECRET. websocket-server.js checks it with the same secret;
 * keep the two in sync if the format changes.
 */
export type SocketRole = "admin" | "editor";

const TOKEN_LIFETIME_SECONDS = 12 * 60 * 60;

export function signSocketToken(userId: string, role: SocketRole): string | null {
  const secret = process.env.SOCKET_SECRET;
  if (!secret) return null;

  const payload = Buffer.from(
    JSON.stringify({ uid: userId, role, exp: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS })
  ).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}
