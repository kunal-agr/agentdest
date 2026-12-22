const LOCAL_USER_ID = "local-user";

/**
 * Returns the authenticated user id for the current request.
 * Phases 0-1 stub returning a fixed local user.
 * Replaced by Auth.js database session lookup in Phase 1.5.
 */
export async function getCurrentUserId(): Promise<string> {
  return LOCAL_USER_ID;
}
