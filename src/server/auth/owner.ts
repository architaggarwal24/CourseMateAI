// Who the owner is. Kept apart from the Better Auth setup so that code which only asks this question (the request
// context, the admin screens) does not load the sign-in machinery.
/** The owner's address, lower-case ("" when OWNER_EMAIL isn't set). */
function ownerEmail(settings: { OWNER_EMAIL?: string }): string {
  return (settings.OWNER_EMAIL || "").trim().toLowerCase();
}

/** The owner: OWNER_EMAIL, and only once that address is verified (so nobody can claim it by signing up first). */
export function isOwner(user: { email: string; emailVerified?: boolean | null }, settings: { OWNER_EMAIL?: string }): boolean {
  const owner = ownerEmail(settings);
  return !!owner && !!user.emailVerified && user.email.toLowerCase() === owner;
}
