import { type NextRequest, NextResponse } from "next/server";

import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
const clerkSignInUrl = process.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL?.trim();
const clerkSignUpUrl = process.env.NEXT_PUBLIC_CLERK_SIGN_UP_URL?.trim();

const clerkEnabled = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
);
const clerkPartiallyConfigured = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || process.env.CLERK_SECRET_KEY,
) && !clerkEnabled;

const isProtectedRoute = createRouteMatcher(["/app(.*)"]);

const guardedProxy = clerkMiddleware(async (auth, req) => {
  if (isProtectedRoute(req)) {
    await auth.protect();
  }
}, {
  authorizedParties: appUrl ? [appUrl] : undefined,
  signInUrl: clerkSignInUrl || undefined,
  signUpUrl: clerkSignUpUrl || undefined,
});

export default clerkEnabled
  ? guardedProxy
  : (req: NextRequest) => {
      if (isProtectedRoute(req)) {
        const reason = clerkPartiallyConfigured ? "clerk-misconfigured" : "auth-unavailable";
        return NextResponse.redirect(new URL(`/sign-in?reason=${reason}`, req.url));
      }

      return NextResponse.next();
    };

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|png|gif|svg|ttf|woff2?|ico)).*)"],
};
