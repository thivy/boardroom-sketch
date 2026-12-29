import type { CalendarMeeting, Meeting, WorkIqSource } from "@app/contracts";
import { z } from "zod";
import { accountName, detect, signIn, tenantName, type Identity } from "@app/teams-workiq/auth";
import { connect, WorkIqError } from "@app/teams-workiq/mcp";
import { joinLinkDetails, transcript, type Details } from "@app/teams-workiq/transcript";

const profile = z.object({
  id: z.uuid(),
  userPrincipalName: z.string().nullish(),
  mail: z.string().nullish(),
});
const HOUR = 3_600_000;
const RECENT_LIMIT = 5;
// Graph calendarView defaults to UTC but omits the Z on dateTime values.
const calendarTime = z
  .object({ dateTime: z.string() })
  .transform(({ dateTime }) =>
    Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(dateTime) ? dateTime : `${dateTime}Z`),
  )
  .pipe(z.number().finite());
const calendar = z.object({
  value: z.array(
    z.object({
      id: z.string().optional(),
      subject: z.string().nullish(),
      organizer: z
        .object({ emailAddress: z.object({ name: z.string().nullish() }).nullish() })
        .nullish(),
      start: calendarTime,
      end: calendarTime,
      onlineMeeting: z.object({ joinUrl: z.string().nullish() }).nullish(),
      isCancelled: z.boolean().optional(),
    }),
  ),
});

function meetingDetails(input: string, passcode: string) {
  const link = joinLinkDetails(input.trim(), passcode);
  if (link) return link;
  const id = input.replace(/\s/g, "");
  if (!/^\d{6,32}$/.test(id) || !passcode.trim() || passcode.length > 128)
    throw new WorkIqError(
      "Enter the numeric meeting ID and passcode, or a Teams /meet/ link including its passcode.",
    );
  return { id, passcode: passcode.trim() };
}

export function teamsWorkIq(open = connect): WorkIqSource {
  const clientId = z.uuid().safeParse(process.env.WORKIQ_CLIENT_ID);
  const tenant = tenantName.safeParse(process.env.WORKIQ_TENANT_ID);
  const meetings = new Map<string, { meeting: Meeting; details: Details }>();
  let identity: Identity | undefined;
  let signing: ReturnType<typeof signIn> | undefined;
  let problem: string | undefined;
  let connecting: AbortController | undefined;
  const current = () => {
    if (!identity) throw new WorkIqError("Choose a Work IQ account first.");
    return identity;
  };
  const meetingKey = (details: Details) => `workiq:${current().id}:${details.id}`;
  const remember = (details: Details, title: string) => {
    const id = meetingKey(details);
    const meeting = { id, title };
    meetings.set(id, { meeting, details });
    return meeting;
  };
  return {
    detect,
    status: () => ({
      clientId: clientId.data ?? "",
      tenant: tenant.data ?? "organizations",
      account: identity?.account,
      mode: identity ? (identity.token ? "direct" : "cli") : undefined,
      pending: !!signing || !!connecting,
      problem,
    }),
    async connect(input, requestSignal) {
      if (connecting || signing || identity)
        throw new WorkIqError("Disconnect the current account before switching.");
      problem = undefined;
      const operation = new AbortController();
      connecting = operation;
      const signal = AbortSignal.any([requestSignal, operation.signal]);
      try {
        if (input.action === "cli") {
          const account = input.account?.trim() || undefined;
          if (account && !accountName.safeParse(account).success)
            throw new WorkIqError("Enter the email of a signed-in Work IQ account.");
          const client = await open({ account }, signal);
          try {
            const result = profile.safeParse(
              await client.call(
                "fetch",
                { entityUrls: ["/me?$select=id,userPrincipalName,mail"] },
                signal,
              ),
            );
            if (!result.success)
              throw new WorkIqError(
                "Work IQ could not confirm your identity. Check workiq auth login.",
              );
            const selected = result.data.userPrincipalName || result.data.mail;
            if (
              !selected ||
              !accountName.safeParse(selected).success ||
              (account &&
                ![result.data.mail, result.data.userPrincipalName].some(
                  (value) => value?.toLowerCase() === account.toLowerCase(),
                ))
            )
              throw new WorkIqError(
                "Work IQ returned a different account. Check your selected sign-in.",
              );
            signal.throwIfAborted();
            identity = { id: result.data.id, account: account ?? selected };
            return {};
          } finally {
            await client.close();
          }
        }
        const attempt = signIn(input.clientId, input.tenant);
        signing = attempt;
        void attempt.done.then(
          (user) => {
            if (signing === attempt) {
              identity = user;
              signing = undefined;
            }
          },
          () => {
            if (signing !== attempt) return;
            signing = undefined;
            problem =
              "Microsoft sign-in failed or expired. Check the app registration and admin consent.";
            attempt.challenge.reject(new WorkIqError(problem));
          },
        );
        return { code: await attempt.challenge.promise };
      } finally {
        if (connecting === operation) connecting = undefined;
      }
    },
    disconnect() {
      connecting?.abort();
      connecting = undefined;
      signing?.cancel();
      signing = undefined;
      identity = undefined;
      problem = undefined;
      meetings.clear();
    },
    async calendar(signal) {
      const user = current();
      const client = await open(user, signal);
      try {
        const now = Date.now();
        const since = now - 7 * 24 * HOUR;
        const today = new Date(now);
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        const until = Math.max(tomorrow.getTime(), now + 12 * HOUR);
        const read = async (from: number, to: number, descending = false) => {
          const select = "id,subject,start,end,isCancelled,isOnlineMeeting,onlineMeeting,organizer";
          const url = `/me/calendarView?startDateTime=${new Date(from).toISOString()}&endDateTime=${new Date(to).toISOString()}&$select=${select}&$orderby=start/dateTime${descending ? "%20desc" : ""}&$top=50`;
          const result = calendar.safeParse(
            await client.call("fetch", { entityUrls: [url] }, signal),
          );
          if (!result.success)
            throw new WorkIqError(
              "Could not read this calendar. Enter the meeting details instead.",
            );
          return result.data.value;
        };
        // Keep busy calendars from pushing current and upcoming meetings off the first page.
        const [past, scheduled] = await Promise.all([
          read(since, today.getTime(), true),
          read(today.getTime(), until),
        ]);
        if (identity !== user)
          throw new WorkIqError("Could not read this calendar. Enter the meeting details instead.");
        const found = new Map<
          string,
          { details: Details; title: string; startsAt: number; endsAt: number; organizer?: string }
        >();
        for (const event of [...past, ...scheduled]) {
          const url = event.onlineMeeting?.joinUrl;
          if (
            !url ||
            event.isCancelled ||
            event.end <= since ||
            event.start >= until ||
            event.end <= event.start
          )
            continue;
          let details: Details;
          try {
            details = meetingDetails(url, "");
          } catch (error) {
            if (!(error instanceof WorkIqError)) throw error;
            // Older Teams links need the invitation body, but only once a person selects one.
            if (!event.id) continue;
            details = { id: `event:${event.id}`, eventId: event.id, joinUrl: url };
          }
          found.set(`${details.id}:${event.start}`, {
            details,
            title: event.subject?.trim() || "Teams meeting",
            startsAt: event.start,
            endsAt: event.end,
            organizer: event.organizer?.emailAddress?.name?.trim() || undefined,
          });
        }
        const events = [...found.values()];
        const currentEvents = events
          .filter((e) => e.startsAt <= now && e.endsAt > now)
          .sort((a, b) => b.startsAt - a.startsAt);
        const recent = events
          .filter((e) => e.endsAt <= now)
          .sort((a, b) => b.endsAt - a.endsAt)
          .slice(0, RECENT_LIMIT);
        const future = events
          .filter((e) => e.startsAt > now)
          .sort((a, b) => a.startsAt - b.startsAt);
        const rows: CalendarMeeting[] = [];
        const registered = new Set<string>();
        for (const [period, group] of [
          ["current", currentEvents],
          ["recent", recent],
          ["upcoming", future],
        ] as const) {
          for (const { details, title, startsAt, endsAt, organizer } of group) {
            // Recurrences share a capture target. Prefer the active sitting's credentials.
            const id = meetingKey(details);
            if (!registered.has(id)) {
              remember(details, title);
              registered.add(id);
            }
            rows.push({ id, title, startsAt, endsAt, period, organizer });
          }
        }
        return rows;
      } finally {
        await client.close();
      }
    },
    manual(input, passcode) {
      const details = meetingDetails(input, passcode);
      return remember(details, "Teams meeting");
    },
    resolve(id) {
      const item = meetings.get(id);
      if (!item) throw new WorkIqError("Choose the meeting again or enter its ID and passcode.");
      return { meeting: item.meeting, watch: transcript(current(), item.details, open) };
    },
  };
}
