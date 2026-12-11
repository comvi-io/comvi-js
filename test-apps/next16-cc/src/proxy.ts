import { createMiddleware } from "@comvi/next/proxy";
import { routing } from "@/i18n/routing";

export default createMiddleware(routing);

export const config = { matcher: ["/((?!api(?:/|$)|_next/|_vercel/|.*\\..*).*)"] };
