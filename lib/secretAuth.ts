import { timingSafeEqual } from "crypto";

/** True when the request carries `Authorization: Bearer <value of envVar>`. */
export function hasBearerSecret(request: Request, envVar: string): boolean {
  const secret = process.env[envVar];
  const header = request.headers.get("authorization");
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
