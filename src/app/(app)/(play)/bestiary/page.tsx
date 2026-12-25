import { Suspense } from "react";
import PlayArea from "@/components/play/PlayArea";

export default function BestiaryPage() {
  return (
    <Suspense fallback={null}>
      <PlayArea page="bestiary" />
    </Suspense>
  );
}
