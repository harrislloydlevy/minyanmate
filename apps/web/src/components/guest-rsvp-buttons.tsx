"use client";

import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { ThumbsUp, ThumbsDown, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setGuestRsvp, type RsvpStatus } from "@/lib/actions/rsvp";
import { getCookie } from "@/lib/cookies";
import {
  GUEST_NAME_SELECTED_EVENT,
  type GuestNameSelectedDetail,
} from "@/lib/guest-identity";

interface GuestRsvpButtonsProps {
  eventId: string;
  currentStatus?: RsvpStatus | null;
}

const options: { status: RsvpStatus; label: string; icon: React.ReactNode }[] =
  [
    { status: "in", label: "Coming", icon: <ThumbsUp className="size-4" /> },
    { status: "maybe", label: "Maybe", icon: <Minus className="size-4" /> },
    { status: "out", label: "Not Coming", icon: <ThumbsDown className="size-4" /> },
  ];

export function GuestRsvpButtons({ eventId, currentStatus: initialStatus }: GuestRsvpButtonsProps) {
  const router = useRouter();
  const [guestToken, setGuestToken] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [currentStatus, setCurrentStatus] = useState<RsvpStatus | null>(initialStatus ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setCurrentStatus(initialStatus ?? null);
  }, [initialStatus]);

  useEffect(() => {
    // Restore identity from cookies: the token finds this guest's RSVP row,
    // the name pre-fills the input so it stays the same on their next visit.
    setGuestToken(getCookie("guest_token"));
    const savedName = getCookie("guest_name");
    if (savedName) setName((current) => current || savedName);
  }, []);

  useEffect(() => {
    // A guest picked their name from the RSVP list ("This is me").
    function handleGuestNameSelected(event: Event) {
      const { detail } = event as CustomEvent<GuestNameSelectedDetail>;
      if (!detail?.name) return;
      setName(detail.name);
      setCurrentStatus(detail.status ?? null);
      setError(null);
    }

    window.addEventListener(GUEST_NAME_SELECTED_EVENT, handleGuestNameSelected);
    return () =>
      window.removeEventListener(
        GUEST_NAME_SELECTED_EVENT,
        handleGuestNameSelected,
      );
  }, []);

  async function handleClick(status: RsvpStatus) {
    if (!name.trim()) {
      setError("Please enter your name.");
      return;
    }
    setSubmitting(true);
    setError(null);

    const result = await setGuestRsvp(eventId, name.trim(), status, guestToken ?? undefined);
    if (result.success) {
      setCurrentStatus(result.status);
      setGuestToken(result.guestToken);
      setToast("Response updated");
      setTimeout(() => setToast(null), 2000);
      router.refresh();
    } else {
      setError(result.error);
    }
    setSubmitting(false);
  }

  return (
    <div className="flex flex-col gap-3">
      <Input
        placeholder="Your name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        disabled={submitting}
      />

      <div className="flex gap-2">
        {options.map((opt) => (
          <Button
            key={opt.status}
            variant={currentStatus === opt.status ? "default" : "outline"}
            size="sm"
            onClick={() => handleClick(opt.status)}
            disabled={submitting || !name.trim()}
            className="flex-1"
          >
            {opt.icon}
            {opt.label}
          </Button>
        ))}
      </div>

      {toast && (
        <p role="status" className="text-xs text-muted-foreground">
          {toast}
        </p>
      )}

      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  );
}