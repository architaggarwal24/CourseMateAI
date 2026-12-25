"use client";

// The Terms / Privacy Policy box inside the app: shown once to anyone whose account hasn't
// accepted the current version - a Google or GitHub sign-up, an account from before the box, or everyone after the
// documents change. Nothing else can be used until it is ticked; the server records the version and the time.
import { useState } from "react";
import { Button, Checkbox, Modal } from "@/components/ui";
import { toast } from "@/lib/toast";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api/client";
import { MIN_AGE, TERMS_VERSION, needsTerms } from "@/lib/legal";
import AgreeLabel from "./AgreeLabel";

export default function TermsGate() {
  const { user, refresh, logout } = useAuth();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!user || !needsTerms(user)) return null;
  const updated = !!user.terms_version;

  async function accept() {
    setBusy(true);
    try { await api.POST("/account/terms", { body: { version: TERMS_VERSION } }); await refresh(); }
    catch (e) { toast.apiError(e); }
    setBusy(false);
  }

  return (
    <Modal open onClose={() => {}} dismissible={false} title={updated ? "We've updated our Terms" : "Before you start"}
      actions={<>
        <Button variant="ghost" onClick={() => void logout()}>Sign out</Button>
        <Button variant="primary" disabled={!agreed} loading={busy} onClick={() => void accept()}>Accept and continue</Button>
      </>}>
      <p className="m-0 mb-3 text-fg-2">
        {updated
          ? "The Terms of Service or Privacy Policy changed. Please read them and accept to keep using CourseMateAI."
          : `CourseMateAI is for students aged ${MIN_AGE} and up. Please read the Terms of Service and Privacy Policy, then accept them to continue.`}
      </p>
      <Checkbox name="agree-terms" checked={agreed} onChange={(e) => setAgreed(e.currentTarget.checked)}
        label={<AgreeLabel />} />
    </Modal>
  );
}
