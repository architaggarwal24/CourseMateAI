// The account rules, checked by the forms before sending and enforced by the server (src/server/auth, Better Auth's
// username and password limits, src/server/account/profile.ts).
export const NAME_MAX = 100;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 32;
export const USERNAME_RE = /^[a-zA-Z0-9_.-]+$/;
const EMAIL_MAX = 254;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const emailOk = (email: string): boolean => email.length <= EMAIL_MAX && EMAIL_RE.test(email);

/** What is wrong with a username (already trimmed), in words a form can show. */
export function usernameProblem(name: string): string | null {
  if (name.length < USERNAME_MIN) return `Username must be at least ${USERNAME_MIN} characters`;
  if (name.length > USERNAME_MAX) return `Username must be at most ${USERNAME_MAX} characters`;
  if (!USERNAME_RE.test(name)) return "Username may only contain letters, numbers, underscores, hyphens and dots";
  return null;
}

/** The auth routes a bot check guards: where an anonymous caller makes an account, tries a password or asks for a
 *  reset code (the per-account sign-in pause and the reset-code budget could otherwise be
 *  used up by a script from many addresses). The form fetches a token before calling any of them. */
export const CAPTCHA_PATHS: readonly string[] = [
  "/sign-up/email", "/sign-in/email", "/sign-in/username",
  "/email-otp/request-password-reset", "/request-password-reset",
  // every other door that mails a code to an address an anonymous caller names
  "/email-otp/send-verification-otp", "/send-verification-email",
];
