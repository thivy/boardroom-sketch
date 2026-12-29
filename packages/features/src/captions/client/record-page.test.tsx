import { expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { enterBrowser } from "@app/features/shared/client/test-browser";

test("Calendar shows start failures at the selected sitting and opens a successful retry before recordings refresh", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { RecordPage } = await import("@app/features/captions/client/record-page");
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const client = new QueryClient();
  const refresh = Promise.withResolvers<Response>();
  const firstStart = Promise.withResolvers<Response>();
  const started: number[] = [];
  const posts: object[] = [];
  const transport: { fetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> } =
    globalThis;
  const fetch = spyOn(transport, "fetch").mockImplementation(async (url, init) => {
    if (url === "/api/captions/recordings") {
      if (!init?.body) return posts.length === 0 ? Response.json([]) : refresh.promise;
      posts.push(JSON.parse(String(init.body)));
      if (posts.length === 1) return firstStart.promise;
      return Response.json({ meetingId: "shared", session: { occurrenceId: 27 } });
    }
    if (!init?.body) return Response.json({ account: "ada@example.org", mode: "cli" });
    return Response.json([
      { id: "shared", startsAt: 1000, endsAt: 2000, period: "current", title: "Selected" },
      { id: "shared", startsAt: 0, endsAt: 500, period: "recent", title: "Earlier" },
    ]);
  });
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <RecordPage onStarted={(id) => started.push(id)} openLink={() => <a href="/" />} />
        </QueryClientProvider>,
      ),
    );
    const button = () =>
      document.querySelector<HTMLButtonElement>('button[aria-label="Start capture for Selected"]');
    for (let i = 0; i < 10 && !button(); i++)
      await act(async () => {
        await Bun.sleep(15);
      });
    const click = () =>
      act(async () => {
        button()!.click();
        await Bun.sleep(30);
      });
    await click();
    expect(button()!.getAttribute("aria-busy")).toBe("true");
    expect(button()!.textContent).toContain("Connecting");
    // The UI SDK sizes a lone SVG with an aria-label as an icon-only button.
    expect(button()!.querySelector("svg:only-child")).toBeNull();
    await act(async () => {
      firstStart.resolve(Response.json({ error: "Join this call first." }, { status: 502 }));
      await Bun.sleep(30);
    });
    expect(started).toEqual([]);
    expect(
      document.querySelector('section[aria-label="Scheduled now"] [role=alert]')?.textContent,
    ).toBe("Join this call first.");
    expect(document.querySelector('section[aria-label="Recent meetings"] [role=alert]')).toBeNull();
    await click();
    expect(posts).toEqual([{ meetingId: "shared" }, { meetingId: "shared" }]);
    expect(started).toEqual([27]);
  } finally {
    await act(async () => {
      refresh.resolve(Response.json([]));
      root.unmount();
    });
    fetch.mockRestore();
    client.clear();
    leave();
  }
});

test("Calendar loads first and switching back and retrying preserves manual meeting details", async () => {
  const leave = enterBrowser();
  const controller = globalThis.AbortController;
  const formData = globalThis.FormData;
  globalThis.AbortController = window.AbortController;
  globalThis.FormData = window.FormData;
  const { createRoot } = await import("react-dom/client");
  const { RecordPage } = await import("@app/features/captions/client/record-page");
  const client = new QueryClient();
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const transport: { fetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> } =
    globalThis;
  const attempts: object[] = [];
  let calendarReads = 0;
  const fetch = spyOn(transport, "fetch").mockImplementation(async (url, init) => {
    if (url === "/api/captions/recordings") {
      return init?.body
        ? Response.json({ error: "Check transcription." }, { status: 502 })
        : Response.json([]);
    }
    if (!init?.body) return Response.json({ account: "ada@example.org", mode: "cli" });
    const input = JSON.parse(String(init.body));
    if (input.action === "calendar") {
      calendarReads++;
      const now = Date.now();
      return Response.json([
        {
          id: "workiq:example",
          title: "Previous planning",
          startsAt: now - 86_400_000,
          endsAt: now - 85_000_000,
          period: "recent",
        },
        {
          id: "workiq:example",
          title: "Weekly planning",
          startsAt: now + 60_000,
          endsAt: now + 3_600_000,
          period: "upcoming",
        },
      ]);
    }
    attempts.push(input);
    return Response.json({ id: "workiq:example" });
  });
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <RecordPage onStarted={() => {}} openLink={() => <a href="/" />} />
        </QueryClientProvider>,
      ),
    );
    await act(async () => {
      await Bun.sleep(30);
    });
    const methods = document.querySelectorAll<HTMLElement>(
      '[aria-label="Find a meeting"] [role="radio"]',
    );
    expect(methods[0].textContent).toContain("Calendar");
    expect(methods[0].getAttribute("aria-checked")).toBe("true");
    await act(async () => {
      await Bun.sleep(30);
    });
    expect(calendarReads).toBe(1);
    const recent = document.querySelector('section[aria-label="Recent meetings"]');
    expect(recent?.textContent).toContain("Previous planning");
    expect(recent?.textContent).toContain("Yesterday");
    expect(document.querySelector('section[aria-label="Upcoming"]')?.textContent).toContain(
      "Weekly planning",
    );
    expect(
      document.querySelector('button[aria-label="Start capture for Weekly planning"]'),
    ).not.toBeNull();
    expect(attempts).toEqual([]);
    await act(async () => methods[1].click());
    const meeting = document.querySelector<HTMLInputElement>('input[name="meeting"]')!;
    const passcode = document.querySelector<HTMLInputElement>('input[name="passcode"]')!;
    await act(async () => {
      meeting.value = "123 456 789";
      passcode.value = "example";
    });
    await act(async () => methods[0].click());
    expect(calendarReads).toBe(1);
    await act(async () => methods[1].click());
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        meeting.form!.requestSubmit();
        await Bun.sleep(30);
      });
      expect(document.querySelector('[role="alert"]')?.textContent).toBe("Check transcription.");
      expect(meeting.value).toBe("123 456 789");
      expect(passcode.value).toBe("example");
    }
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual(attempts[0]);
  } finally {
    await act(async () => root.unmount());
    fetch.mockRestore();
    client.clear();
    globalThis.FormData = formData;
    globalThis.AbortController = controller;
    leave();
  }
});

test("Use Work IQ CLI shows progress then loads the default account's calendar automatically", async () => {
  const leave = enterBrowser();
  const controller = globalThis.AbortController;
  globalThis.AbortController = window.AbortController;
  const { createRoot } = await import("react-dom/client");
  const { createAgent } = await import("@ui-sdk/react/agent");
  const { RecordPage } = await import("@app/features/captions/client/record-page");
  const client = new QueryClient();
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const clientId = crypto.randomUUID();
  const calls: object[] = [];
  const login = Promise.withResolvers<void>();
  const calendar = Promise.withResolvers<void>();
  let connected = false;
  const transport: { fetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> } =
    globalThis;
  const fetch = spyOn(transport, "fetch").mockImplementation(async (url, init) => {
    if (url === "/api/captions/recordings") return Response.json([]);
    if (!init?.body)
      return Response.json({
        clientId,
        tenant: "organizations",
        account: connected ? "ada@example.org" : undefined,
      });
    const input = JSON.parse(String(init.body));
    calls.push(input);
    if (input.action === "calendar") {
      await calendar.promise;
      return Response.json([]);
    }
    await login.promise;
    connected = true;
    return Response.json({});
  });
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <RecordPage onStarted={() => {}} openLink={() => <a href="/" />} />
        </QueryClientProvider>,
      ),
    );
    await act(async () => {
      await Bun.sleep(30);
    });
    expect(calls).toEqual([]);
    expect(document.body.textContent).not.toContain("Detect local Work IQ");
    expect(document.querySelector("input[type=email]")).toBeNull();
    expect(document.querySelector<HTMLInputElement>("input[name=clientId]")?.value).toBe(clientId);
    await act(async () => {
      const result = await createAgent().act({
        steps: [{ ref: "Use Work IQ CLI", action: "press" }],
      });
      expect(result.ok, result.error?.message).toBe(true);
      await Bun.sleep(30);
    });
    expect(calls).toEqual([{ action: "cli" }]);
    const connecting = document.querySelector<HTMLButtonElement>('button[aria-busy="true"]');
    expect(connecting?.disabled).toBe(true);
    expect(connecting?.textContent).toContain("Connecting to Work IQ");
    expect(connecting?.querySelector("svg")).not.toBeNull();
    await act(async () => {
      login.resolve();
      await Bun.sleep(40);
    });
    expect(calls).toEqual([{ action: "cli" }, { action: "calendar" }]);
    expect(document.body.textContent).toContain("Loading your calendar");
    await act(async () => {
      calendar.resolve();
      await Bun.sleep(30);
    });
    expect(document.body.textContent).toContain("No supported meetings found");
  } finally {
    login.resolve();
    calendar.resolve();
    await act(async () => root.unmount());
    fetch.mockRestore();
    client.clear();
    globalThis.AbortController = controller;
    leave();
  }
});
