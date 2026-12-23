import { DrizzleAdapter } from "@auth/drizzle-adapter";
import NextAuth, { type NextAuthConfig, type NextAuthResult } from "next-auth";
import Google from "next-auth/providers/google";
import { getDb } from "@/db/client";
import { accounts, sessions, users, verificationTokens } from "@/db/schema";

let cachedAuth: NextAuthResult | null = null;

function createAuthConfig(): NextAuthConfig {
  return {
    trustHost: true,
    adapter: DrizzleAdapter(getDb(), {
      usersTable: users,
      accountsTable: accounts,
      sessionsTable: sessions,
      verificationTokensTable: verificationTokens,
    }),
    providers: [
      Google({
        clientId: process.env.AUTH_GOOGLE_ID,
        clientSecret: process.env.AUTH_GOOGLE_SECRET,
      }),
    ],
    session: {
      strategy: "database",
    },
    pages: {
      signIn: "/login",
      error: "/login",
    },
    callbacks: {
      session({ session, user }) {
        if (session.user) {
          session.user.id = user.id;
        }
        return session;
      },
    },
  };
}

function getAuthInstance(): NextAuthResult {
  if (!cachedAuth) {
    cachedAuth = NextAuth(createAuthConfig());
  }
  return cachedAuth;
}

export const auth: NextAuthResult["auth"] = ((...args: unknown[]) =>
  (getAuthInstance().auth as (...params: unknown[]) => unknown)(...args)) as NextAuthResult["auth"];

export const signIn: NextAuthResult["signIn"] = ((...args: unknown[]) =>
  (getAuthInstance().signIn as (...params: unknown[]) => unknown)(
    ...args,
  )) as NextAuthResult["signIn"];

export const signOut: NextAuthResult["signOut"] = ((...args: unknown[]) =>
  (getAuthInstance().signOut as (...params: unknown[]) => unknown)(
    ...args,
  )) as NextAuthResult["signOut"];

export function getAuthHandlers(): NextAuthResult["handlers"] {
  return getAuthInstance().handlers;
}
