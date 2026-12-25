// The Terms of Service and Privacy Policy everyone accepts. Change TERMS_VERSION when either document changes in a
// way people should agree to again: everyone who accepted an older version is asked once more, and the date and version are recorded.
/** The date of the current Terms of Service and Privacy Policy: the version accepted, and the date the pages show. */
export const TERMS_VERSION = "2026-11-14";
/** That date as the policy pages print it ("14 November 2026"). */
export const TERMS_UPDATED = new Date(`${TERMS_VERSION}T00:00:00Z`)
  .toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** The youngest age that can make an account. */
export const MIN_AGE = 12;

/** An account the server reports as not having accepted the current version (never a user object without the field). */
export const needsTerms = (user: { terms_version?: string | null } | null | undefined): boolean =>
  !!user && user.terms_version !== undefined && user.terms_version !== TERMS_VERSION;
