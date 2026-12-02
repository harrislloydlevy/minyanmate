import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { headers, cookies } from "next/headers";
import Link from "next/link";
import {
  CalendarDays,
  Clock,
  MapPin,
  Pencil,
  StickyNote,
  Tag,
  UserRound,
  Users,
} from "lucide-react";
import { events, groupMembers, groups, rsvps, guests, users } from "@minyanmate/db/schema";
import { relativeAge, formatPickupSlots, pickupStatus } from "@minyanmate/core";
import { ThemeToggle } from "@/components/theme-toggle";
import { CopyLinkButton } from "@/components/copy-link-button";
import { canManageEvent } from "@/lib/group-permissions";
import { CancelEventButton } from "@/components/cancel-event-button";
import { SiteLogo } from "@/components/site-logo";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { RsvpButtons } from "@/components/rsvp-buttons";
import { GuestBanner } from "@/components/guest-banner";
import { GuestRsvpButtons } from "@/components/guest-rsvp-buttons";
import { PromoteWaitlistButton } from "@/components/promote-waitlist-button";
import { ThisIsMeButton } from "@/components/this-is-me-button";
import type { RsvpStatus } from "@/lib/actions/rsvp";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { displayName } from "@/lib/display-name";

export const metadata: Metadata = {
  title: "Event details",
};

export const dynamic = "force-dynamic";

function formatDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function formatTime(startsAt: string): string {
  const time = startsAt.split("T")[1];
  if (!time) return startsAt;
  const [hours, minutes] = time.split(":").map(Number);
  if (hours === undefined || minutes === undefined) return time;
  const suffix = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

function relativeLabel(timestamp: Date): string {
  const bucket = relativeAge(timestamp);
  switch (bucket) {
    case "just now":
      return "just now";
    case "minutes":
      return "in the last hour";
    case "hours":
      return "earlier today";
    default:
      return "recently";
  }
}

export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  const isAuthenticated = !!session;

  const { id } = await params;

  const [event] = await db
    .select()
    .from(events)
    .where(eq(events.id, id))
    .limit(1);

  if (!event) {
    return (
      <div className="flex min-h-svh flex-col">
        <header className="flex h-16 items-center justify-between">
          <SiteLogo />
          <ThemeToggle />
        </header>
        <main className="flex flex-1 items-start justify-center py-10">
          <Card className="w-full max-w-lg">
            <CardHeader>
              <CardTitle>Event not found</CardTitle>
              <CardDescription>
                This event may have been deleted or never existed.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link href="/my">Back to my minyans</Link>
              </Button>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  const canManage = session
    ? await canManageEvent(event, session.user.id)
    : false;
  const isOwner = session?.user.id === event.ownerId;

  const [owner] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, event.ownerId))
    .limit(1);

  // RSVP counts from authenticated users
  const rsvpRows = await db
    .select({
      status: rsvps.status,
      userId: rsvps.userId,
      userName: users.name,
    })
    .from(rsvps)
    .leftJoin(users, eq(rsvps.userId, users.id))
    .where(eq(rsvps.eventId, event.id));

  // Group members (including the owner) who have not responded yet.
  let notRsvpdCount: number | null = null;
  let notRsvpdMembers: { userId: string; name: string }[] = [];
  const groupId = event.groupId;
  if (groupId) {
    const [[group], memberRows] = await Promise.all([
      db
        .select({ ownerId: groups.ownerId, ownerName: users.name })
        .from(groups)
        .leftJoin(users, eq(groups.ownerId, users.id))
        .where(eq(groups.id, groupId))
        .limit(1),
      db
        .select({ userId: groupMembers.userId, name: users.name })
        .from(groupMembers)
        .innerJoin(users, eq(groupMembers.userId, users.id))
        .where(eq(groupMembers.groupId, groupId)),
    ]);

    const memberNames = new Map<string, string>();
    for (const member of memberRows) {
      memberNames.set(member.userId, displayName(member.name));
    }
    if (group) memberNames.set(group.ownerId, displayName(group.ownerName));

    const respondedUserIds = new Set(rsvpRows.map((row) => row.userId));
    notRsvpdMembers = Array.from(memberNames.entries())
      .filter(([memberId]) => !respondedUserIds.has(memberId))
      .map(([userId, name]) => ({ userId, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    notRsvpdCount = notRsvpdMembers.length;
  }

  // Guest RSVPs
  const guestRows = await db
    .select()
    .from(guests)
    .where(eq(guests.eventId, event.id));

  // Returning guest's current response (cookie-based), if any.
  const cookieStoreForGuest = await cookies();
  const guestTokenCookie = cookieStoreForGuest.get("guest_token")?.value;
  const guestCurrentRow = guestTokenCookie
    ? guestRows.find((r) => r.token === guestTokenCookie)
    : null;
  const guestCurrentStatus = (guestCurrentRow?.status ?? null) as RsvpStatus | null;

  const confirmedCount =
    rsvpRows.filter((r) => r.status === "in").length +
    guestRows.filter((r) => r.status === "in").length;
  const maybeCount =
    rsvpRows.filter((r) => r.status === "maybe").length +
    guestRows.filter((r) => r.status === "maybe").length;
  const declinedCount =
    rsvpRows.filter((r) => r.status === "out").length +
    guestRows.filter((r) => r.status === "out").length;
  const userRsvp =
    (session ? rsvpRows.find((r) => r.userId === session.user.id)?.status : null) ??
    null;

  type RsvpDisplay = {
    name: string;
    status: RsvpStatus;
    isGuest: boolean;
  };

  const allRsvps: RsvpDisplay[] = [
    ...rsvpRows.map((r) => ({
      name: displayName(r.userName),
      status: r.status,
      isGuest: false,
    })),
    ...guestRows.map((r) => ({
      name: displayName(r.name, "Guest"),
      status: r.status,
      isGuest: true,
    })),
  ];

  // Nudge repeat guests (3+ RSVPs from this browser) to create an account.
  let showGuestBanner = false;
  if (!isAuthenticated) {
    const cookieStore = await cookies();
    const guestToken = cookieStore.get("guest_token")?.value;
    const dismissed = cookieStore.get("guest_banner_dismissed")?.value === "1";
    if (guestToken && !dismissed) {
      const guestRsvpRows = await db
        .select({ id: guests.id })
        .from(guests)
        .where(eq(guests.token, guestToken));
      showGuestBanner = guestRsvpRows.length >= 3;
    }
  }

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex h-16 items-center justify-between">
        <SiteLogo />
        <div className="flex items-center gap-2">
          <ThemeToggle />
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center py-10">
        <Card className="w-full max-w-lg">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <CardTitle className="text-xl">
                  {event.title ?? "Minyan"}
                </CardTitle>
                <div className="flex items-center gap-2">
                  <CardDescription>
                    {isOwner ? "My Event Details" : "Event details"}
                  </CardDescription>
                  {event.status === "cancelled" && (
                    <span className="bg-destructive/10 text-destructive rounded-full px-2 py-0.5 text-xs font-medium">
                      Cancelled
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <CopyLinkButton />
                {canManage && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/events/${event.id}/edit`}>
                      <Pencil className="size-4" />
                      Edit
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col gap-5">
            {showGuestBanner && <GuestBanner />}

            {event.lastEditedAt && (
              <p className="text-muted-foreground text-xs" data-testid="last-edited">
                Details updated {relativeLabel(event.lastEditedAt)}
              </p>
            )}

            <dl className="flex flex-col gap-3 text-sm">
              <div className="flex items-start gap-3">
                <CalendarDays className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                <div>
                  <dt className="text-muted-foreground text-xs">Date</dt>
                  <dd>{formatDate(event.date)}</dd>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Clock className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                <div>
                  <dt className="text-muted-foreground text-xs">Start time</dt>
                  <dd>{formatTime(event.startsAt)}</dd>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <MapPin className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                <div>
                  <dt className="text-muted-foreground text-xs">Location</dt>
                  <dd>{event.locationText ?? "Not set"}</dd>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <UserRound className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                <div>
                  <dt className="text-muted-foreground text-xs">Owner</dt>
                  <dd>
                    {displayName(owner?.name)}
                    {isOwner && " (Me)"}
                  </dd>
                </div>
              </div>

              {event.notes && (
                <div className="flex items-start gap-3">
                  <StickyNote className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                  <div>
                    <dt className="text-muted-foreground text-xs">Notes</dt>
                    <dd>{event.notes}</dd>
                  </div>
                </div>
              )}
              {event.serviceTag && (
                <div className="flex items-start gap-3">
                  <Tag className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                  <div>
                    <dt className="text-muted-foreground text-xs">Service</dt>
                    <dd className="capitalize">{event.serviceTag}</dd>
                  </div>
                </div>
              )}
            </dl>

            <div className="border-t pt-4 flex flex-col gap-3">
              <div className="text-muted-foreground flex items-center gap-2 text-xs">
                <Users className="size-4" />
                <span>
                  {confirmedCount} in · {maybeCount} maybe · {declinedCount} out
                  {notRsvpdCount !== null && (
                    <> · {notRsvpdCount} not RSVP&apos;d</>
                  )}
                </span>
              </div>

              {(event.minPlayers != null || event.maxPlayers != null) && (
                <div
                  className={
                    "text-xs font-medium " +
                    (pickupStatus(confirmedCount, event.minPlayers ?? null, event.maxPlayers ?? null) === "below_minimum"
                      ? "text-amber-600 dark:text-amber-400"
                      : pickupStatus(confirmedCount, event.minPlayers ?? null, event.maxPlayers ?? null) === "full"
                        ? "text-muted-foreground"
                        : "text-green-600 dark:text-green-400")
                  }
                  data-testid="slot-summary"
                >
                  {formatPickupSlots(confirmedCount, event.minPlayers ?? null, event.maxPlayers ?? null)}
                  {" · "}
                  {pickupStatus(confirmedCount, event.minPlayers ?? null, event.maxPlayers ?? null) === "below_minimum"
                    ? "not playing"
                    : pickupStatus(confirmedCount, event.minPlayers ?? null, event.maxPlayers ?? null) === "full"
                      ? "full"
                      : "game on"}
                </div>
              )}

              {event.status === "cancelled" ? (
                <p className="text-muted-foreground text-sm">
                  This event has been cancelled — RSVPs are closed.
                </p>
              ) : isAuthenticated ? (
                <RsvpButtons eventId={event.id} currentStatus={userRsvp as RsvpStatus | null} />
              ) : (
                <GuestRsvpButtons eventId={event.id} currentStatus={guestCurrentStatus} />
              )}
            </div>

            {allRsvps.length > 0 && (
              <div className="border-t pt-4 flex flex-col gap-3">
                <h3 className="text-sm font-semibold">RSVPs</h3>
                <ul className="list-inside list-disc text-sm text-muted-foreground">
                  {allRsvps.map((r, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <span
                        className={
                          r.status === "in"
                            ? "text-green-600 dark:text-green-400"
                            : r.status === "maybe"
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-muted-foreground"
                        }
                      >
                        {r.name}
                      </span>
                      {r.isGuest && (
                        <span className="text-muted-foreground text-xs">
                          (guest)
                        </span>
                      )}
                      {!isAuthenticated && r.isGuest && event.status !== "cancelled" && (
                        <ThisIsMeButton name={r.name} status={r.status} />
                      )}
                      <span className="text-xs">
                        ({r.status === "in" ? "coming" : r.status === "maybe" ? "maybe" : "not coming"})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {(rsvpRows.some((r) => ["waitlisted", "waitlist", "waiting"].includes(r.status)) ||
              guestRows.some((r) => ["waitlisted", "waitlist", "waiting"].includes(r.status))) && (
              <div className="border-t pt-4 flex flex-col gap-3">
                <h3 className="text-sm font-semibold">
                  Waitlist (
                  {rsvpRows.filter((r) => ["waitlisted", "waitlist", "waiting"].includes(r.status)).length +
                    guestRows.filter((r) => ["waitlisted", "waitlist", "waiting"].includes(r.status)).length}
                  )
                </h3>
                <ul className="list-inside list-disc text-sm text-muted-foreground">
                  {rsvpRows
                    .filter((r) => ["waitlisted", "waitlist", "waiting"].includes(r.status))
                    .map((r) => (
                      <li key={r.userId} className="flex items-center gap-2">
                        <span>{r.userName ?? "Unknown"}</span>
                        {isOwner && (
                          <PromoteWaitlistButton eventId={event.id} userId={r.userId} />
                        )}
                      </li>
                    ))}
                  {guestRows
                    .filter((r) => ["waitlisted", "waitlist", "waiting"].includes(r.status))
                    .map((r) => (
                      <li key={r.id} className="flex items-center gap-2">
                        <span>{r.name} (guest)</span>
                        {isOwner && (
                          <PromoteWaitlistButton eventId={event.id} guestId={r.id} />
                        )}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {notRsvpdMembers.length > 0 && (
              <div className="border-t pt-4 flex flex-col gap-3">
                <h3 className="text-sm font-semibold">
                  Not RSVP&apos;d ({notRsvpdMembers.length})
                </h3>
                <ul className="list-inside list-disc text-sm text-muted-foreground">
                  {notRsvpdMembers.map((member) => (
                    <li key={member.userId}>{displayName(member.name)}</li>
                  ))}
                </ul>
              </div>
            )}

            {canManage && event.status !== "cancelled" && (
              <div className="border-t pt-4">
                <CancelEventButton eventId={event.id} />
              </div>
            )}

            {isAuthenticated && (
              <Button asChild variant="outline" className="w-full">
                <Link href="/my">Back to my minyans</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
