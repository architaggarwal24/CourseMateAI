// "Written by AI" (label AI-generated content). Quiet, one
// line, under what the AI wrote: answers, notes, flashcards. Printed with the notes too.
import { Info } from "@/components/ui/icons";

export default function AiLabel({ what = "answer" }: { what?: string }) {
  return (
    <p className="ai-label">
      <Info size={12} aria-hidden="true" />
      <span>AI-written {what}. Check anything important against your PDF.</span>
    </p>
  );
}
