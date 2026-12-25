import { MIN_AGE } from "@/lib/legal";

/** What the box says, word for word, at sign-up and when asking again. */
export default function AgreeLabel() {
  return (
    <>
      I&apos;m {MIN_AGE} or older, and I agree to the{" "}
      <a href="/legal/terms" target="_blank" rel="noopener" className="underline">Terms of Service</a> and{" "}
      <a href="/legal/privacy" target="_blank" rel="noopener" className="underline">Privacy Policy</a>
    </>
  );
}
