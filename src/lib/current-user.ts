import { auth } from "@/lib/auth";
import { UnauthorizedError } from "@/lib/errors";

export interface SessionUser {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
}

/**
 * Returns the authenticated user from the Auth.js database session, or null if signed out.
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) {
    return null;
  }

  return {
    id: user.id,
    name: user.name ?? null,
    email: user.email ?? null,
    image: user.image ?? null,
  };
}

/**
 * Returns the authenticated user id for the current request.
 * Throws UnauthorizedError (mapped to 401 UNAUTHORIZED) when unauthenticated.
 */
export async function getCurrentUserId(): Promise<string> {
  const user = await getCurrentUser();
  if (!user) {
    throw new UnauthorizedError("Authentication required.");
  }
  return user.id;
}
