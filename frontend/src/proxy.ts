import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/lib/csp";

/**
 * Gives every portal and sign-in page its own one-time script code (nonce). Next reads the code
 * from the request's policy header and puts it on the scripts it writes; see lib/csp.ts.
 *
 * This is NOT an access check: who may see what is decided by the backend on every API call.
 */
export function proxy(request: NextRequest) {
  const policy = contentSecurityPolicy({ nonce: btoa(crypto.randomUUID()) });
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

// Every other page keeps the policy from next.config.ts.
export const config = { matcher: ["/login", "/portal", "/portal/:path*"] };
