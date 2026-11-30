import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { grokbot22zami, opensAccessRequest, requestView } from "./src/onepassword.ts";
import { composerPlaceholder, isMatrixPreview, issueForLink, messageAuthor } from "./src/chat.ts";
import { readLaunchWorkspace, saveLaunchWorkspace, withSavedRooms } from "./src/launch-cache.ts";
import { slackAccountAvatar } from "./src/slack-avatar.ts";
import {
  projectDay,
  projectDayEnd,
  projectLabel,
  readProjectVisibility,
  workspace,
  type BridgedRoom,
} from "./src/workspace.ts";
import type { MatrixLink } from "./src/zami.ts";

const day = "2026-11-21";

void test("Home matches the Slack avatar to the room's bridge login", () => {
  const avatar = (id: string) => ({ remote_profile: { avatar: `mxc://beeper.test/${id}` } });
  const accountData = {
    bridges: {
      discordgo: { remoteState: { "TWORK-UONE": avatar("discord") } },
      slackgo: {
        remoteState: {
          "TWORK-UONE": avatar("first"),
          "TWORK-UTWO": avatar("second"),
          "TOTHER-UONE": avatar("other"),
        },
      },
    },
  };
  const bridge = (team: string, receiver?: string) => [
    {
      content: {
        protocol: { id: "slackgo" },
        "com.beeper.bridge_name": "slackgo",
        channel: { "fi.mau.receiver": receiver },
        network: { id: team },
      },
    },
  ];
  assert.equal(
    slackAccountAvatar(accountData, bridge("TWORK", "TWORK-UTWO")),
    "mxc://beeper.test/second",
  );
  assert.equal(slackAccountAvatar(accountData, bridge("TOTHER")), "mxc://beeper.test/other");
  assert.equal(slackAccountAvatar(accountData, bridge("TWORK")), null);
  assert.equal(slackAccountAvatar(accountData, bridge("TOTHER", "TOTHER-UMISSING")), null);
  assert.equal(slackAccountAvatar(null, bridge("TWORK", "TWORK-UTWO")), null);
});

function room(name: string, protocol = "slack", extra: Record<string, unknown> = {}): BridgedRoom {
  return {
    roomId: "!" + name,
    name,
    bridges: [{ content: { protocol: { id: protocol }, ...extra } }],
  };
}

function issueRoom(name: string, metadata: Record<string, unknown> = {}): BridgedRoom {
  const identifier = /leon-\d+/i.exec(name)![0].toUpperCase();
  const channelId = "C" + identifier.replace("-", "");
  return {
    ...room(name, "slackgo", { channel: { id: `TWORK-${channelId}` } }),
    issueMetadata: {
      version: 1,
      identifier,
      channelId,
      title: "Example issue",
      statusName: "Awaiting Leon",
      statusType: "started",
      statusColor: "#f2c94c",
      priority: 0,
      url: `https://linear.app/team/issue/${identifier}`,
      ...metadata,
    },
  };
}

void test("Slack channel links use synced issue details and fall back to the channel slug", () => {
  const issue = issueRoom("##leon-440-reply-to", {
    title: "Reply to Farhan Shaikh",
    priority: 2,
  });
  const data = workspace([issue, room("general")], day);
  const matrixLink = "https://matrix.to/#/!issue:beeper.com";
  const targets = new Map<string, MatrixLink>([
    [matrixLink, { kind: "room", roomId: issue.roomId }],
    ["matrix:roomid/other:beeper.com", { kind: "room", roomId: "!other:beeper.com" }],
    ["matrix:roomid/general:beeper.com", { kind: "room", roomId: "!general" }],
    ["matrix:roomid/native:example.org", { kind: "room", roomId: "!native:example.org" }],
    [
      "matrix:roomid/issue:beeper.com/e/test",
      { kind: "room", roomId: issue.roomId, eventId: "$test" },
    ],
  ]);
  const resolve = (href: string, label = "leon-440-reply-to") =>
    issueForLink(
      href,
      label,
      data,
      (url) => targets.get(url),
      (id) => id === "!native:example.org",
    );

  const synced = {
    identifier: "LEON-440",
    title: "Reply to Farhan Shaikh",
    status: "Awaiting Leon",
    statusType: "started",
    statusColor: "#f2c94c",
  };
  assert.deepEqual(resolve(matrixLink), synced);
  assert.deepEqual(resolve("https://leon.slack.com/archives/CLEON440", ""), synced);
  assert.deepEqual(resolve("https://app.slack.com/client/TWORK/CLEON440"), synced);
  assert.equal(
    resolve("matrix:roomid/other:beeper.com", "#leon-443-recurring-sleep-task")?.title,
    "Recurring sleep task",
  );
  assert.equal(resolve("matrix:roomid/general:beeper.com"), undefined);
  assert.equal(resolve("matrix:roomid/native:example.org"), undefined);
  assert.equal(resolve("matrix:roomid/issue:beeper.com/e/test"), undefined);
  assert.equal(resolve("https://leon.slack.com/archives/CLEON440/p123"), undefined);
  assert.equal(resolve("https://leon.slack.com.example.org/archives/CLEON440"), undefined);
});

void test("Matrix web previews are suppressed without matching other sites", () => {
  assert.equal(isMatrixPreview("https://matrix.to/#/!room:beeper.com"), true);
  assert.equal(isMatrixPreview("https://matrix.to/"), true);
  assert.equal(isMatrixPreview("https://matrix.to.example.org/"), false);
  assert.equal(isMatrixPreview("https://example.org/matrix.to"), false);
});

void test("a 1Password request shows who asks, for which sites, until when", () => {
  const request = {
    key: "agent-1/t0s1",
    bot: "Task slack:C0TASK00001/1796010676.617399",
    title: "Sign in to Google Cloud Billing",
    logins: [{ website: "https://accounts.google.com", reason: "Billing" }],
    app_link: "onepassword://grant-brokered-access?access_request_reference=abc",
    web_link: "https://cursor.com/bot/1password/approve#access_request_reference=abc",
    asked_at: Date.UTC(2026, 10, 30, 15, 3),
    expires_at: Date.UTC(2026, 10, 30, 15, 13),
    state: "pending" as const,
    outcome: null,
  };
  assert.deepEqual(requestView(request), {
    heading: "A Grok task bot asks 1Password for a login",
    title: "Sign in to Google Cloud Billing",
    logins: ["accounts.google.com: Billing"],
    expires: "Expires 10:13 a.m.",
    ended: "",
  });
  assert.equal(requestView({ ...request, state: "done", outcome: "Approved" }).ended, "Approved");
  assert.equal(opensAccessRequest(request.app_link), true);
  assert.equal(opensAccessRequest("onepassword://view-item?v=1"), false);
  assert.equal(opensAccessRequest("https://evil.example/"), false);
});

void test("grokbot22zami is asked with this account's OpenID token, renewed once when refused", async () => {
  let issued = 0;
  const client = {
    getOpenIdToken: async () => ({
      access_token: `token-${++issued}`,
      expires_in: 3600,
      matrix_server_name: "beeper.com",
    }),
    getPushers: async () => ({
      pushers: [
        {
          pushkey: "ExponentPushToken[phone]",
          app_id: "com.leonsilicon.zami",
          device_display_name: "iOS (a)",
        },
        { pushkey: "ExponentPushToken[staging]", app_id: "com.leonsilicon.zami.staging" },
        { pushkey: "beeper-token", app_id: "com.beeper.ios" },
      ],
    }),
  };
  const calls: { path: string; auth: string | null; body: unknown }[] = [];
  let refuse = false;
  const service = grokbot22zami(
    () => client,
    async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const auth = new Headers(init?.headers).get("authorization");
      calls.push({ path: url.pathname, auth, body: JSON.parse(init?.body as string) as unknown });
      if (refuse && auth === "Bearer token-1")
        return Response.json({ error: "unauthorized" }, { status: 401 });
      return Response.json({ ok: true, requests: [], devices: 2 });
    },
  );
  await service.requests();
  await service.requests();
  assert.deepEqual(
    calls.map((call) => [call.path, call.auth]),
    [
      ["/zami/requests", "Bearer token-1"],
      ["/zami/requests", "Bearer token-1"],
    ],
  );
  refuse = true;
  await service.recheck("agent-1/t0s1");
  assert.deepEqual(
    calls.slice(2).map((call) => [call.path, call.auth, call.body]),
    [
      ["/zami/recheck", "Bearer token-1", { key: "agent-1/t0s1" }],
      ["/zami/recheck", "Bearer token-2", { key: "agent-1/t0s1" }],
    ],
  );
  // Only Zami's own pushers: Beeper's app has its own notifications.
  assert.equal(await service.register(), 2);
  assert.deepEqual(calls.at(-1)?.body, {
    devices: [
      { token: "ExponentPushToken[phone]", app_id: "com.leonsilicon.zami", name: "iOS (a)" },
      { token: "ExponentPushToken[staging]", app_id: "com.leonsilicon.zami.staging", name: "" },
    ],
  });
  // Signed out: nothing is asked.
  await assert.rejects(grokbot22zami(() => null).requests(), /isn't signed in/);
});

void test("composer removes extra room sigils using the translated template", () => {
  const normalize = composerPlaceholder("Message #ROOM", "ROOM");
  assert.equal(normalize("Message ##project-example"), "Message #project-example");
  assert.equal(normalize("Message #project-example"), "Message #project-example");
  assert.equal(normalize("Reply to ##matrix"), "Reply to ##matrix");
  const chinese = composerPlaceholder("给 #ROOM 发消息", "ROOM");
  assert.equal(chinese("给 ###project-example 发消息"), "给 #project-example 发消息");
});

void test("chat distinguishes Hermes, other Slack bots, and people", () => {
  const ownUserId = "@me:example.org";
  assert.equal(messageAuthor(ownUserId, ownUserId, "Me"), "own");
  assert.equal(messageAuthor("@hermes:example.org", ownUserId, "Hermes (bot)"), "hermes");
  assert.equal(messageAuthor("@hermes:example.org", ownUserId, "Captain Claude (Slack)"), "hermes");
  assert.equal(messageAuthor("@linear:example.org", ownUserId, "slack22linear (bot)"), "bot");
  assert.equal(messageAuthor("@person:example.org", ownUserId, "Someone (Slack)"), undefined);
});

void test("Home uses Matrix status for matching Slack issue rooms", () => {
  const data = workspace(
    [
      issueRoom("leon-12-review"),
      issueRoom("#leon-2-invoice"),
      issueRoom("leon-3-start", { statusName: "Awaiting Start" }),
      issueRoom("leon-4-clarify", { statusName: "Awaiting Leon Again" }),
      room("leon-5-no-metadata"),
      room("leon-6-sms", "sms"),
      room("leon-7-dm", "slack", { "com.beeper.room_type": "dm" }),
      issueRoom("leon-8-completed", { statusType: "completed" }),
      issueRoom("leon-9-canceled", { statusType: "canceled" }),
      issueRoom("leon-10-wrong-link", { url: "https://linear.app/team/issue/LEON-90" }),
      room("leon-lounge"),
      room("general"),
      room("project-demo"),
    ],
    day,
  );

  assert.deepEqual(
    data.awaiting.map(({ name }) => name),
    ["leon-2-invoice", "leon-12-review"],
  );
  assert.deepEqual(
    data.projects.map(({ name }) => name),
    ["project-demo"],
  );
  assert.equal(data.today, null);
  assert.equal(data.channels.has("!general"), true);
  assert.equal(data.channels.has("!leon-6-sms"), false);
  assert.equal(data.channels.has("!leon-9-canceled"), true);
});

void test("Issue rooms ignore Slack topics and update when Matrix account data arrives", () => {
  const task = {
    ...issueRoom("leon-12-review", { title: "Full title ".repeat(30).trim(), priority: 1 }),
    topic:
      "Awaiting Leon · linear:v1 started #f2c94c p2 · https://linear.app/team/issue/LEON-12 · Stale topic",
  };
  const details = task.issueMetadata!;

  for (const issueMetadata of [
    null,
    { ...details, channelId: "CWRONG" },
    { ...details, deleted: true },
  ]) {
    const data = workspace([{ ...task, issueMetadata }], day);
    assert.equal(data.channels.get(task.roomId)?.issue, undefined);
    assert.deepEqual(data.awaiting, []);
  }

  const data = workspace([task], day);
  assert.equal(data.awaiting[0]?.issue?.title, details.title);
  assert.equal(data.awaiting[0]?.issue?.priority, 1);
  const moved = workspace(
    [{ ...task, issueMetadata: { ...details, statusName: "Awaiting Hermes" } }],
    day,
  );
  assert.deepEqual(moved.awaiting, []);
});

void test("issue rows read the synced title, priority, and status appearance", () => {
  const data = workspace(
    [
      issueRoom("leon-4-cancel-fongo", { title: "Cancel Fongo Works · Montréal", priority: 2 }),
      issueRoom("leon-5-done", { title: "Done item", statusType: "completed", priority: 1 }),
      issueRoom("leon-6-unprioritized", {
        title: "Unprioritized item",
        statusType: "unstarted",
        priority: null,
      }),
      issueRoom("leon-7-no-priority", { title: "No priority yet" }),
      issueRoom("leon-8-invalid", { title: "Malformed priority", priority: 20 }),
    ],
    day,
  );
  assert.deepEqual(
    data.awaiting.map(({ issue }) => issue),
    [
      {
        title: "Cancel Fongo Works · Montréal",
        priority: 2,
        statusName: "Awaiting Leon",
        statusType: "started",
        statusColor: "#f2c94c",
      },
      {
        title: "Unprioritized item",
        priority: null,
        statusName: "Awaiting Leon",
        statusType: "unstarted",
        statusColor: "#f2c94c",
      },
      {
        title: "No priority yet",
        priority: 0,
        statusName: "Awaiting Leon",
        statusType: "started",
        statusColor: "#f2c94c",
      },
      {
        title: "Malformed priority",
        priority: null,
        statusName: "Awaiting Leon",
        statusType: "started",
        statusColor: "#f2c94c",
      },
    ],
  );
});

void test("awaiting issues sort by Linear priority, then issue number", () => {
  const issues = [
    { number: 1, priority: 4 },
    { number: 2, priority: 0 },
    { number: 3, priority: 3 },
    { number: 21, priority: 2 },
    { number: 5, priority: null },
    { number: 6, priority: 1 },
    { number: 7, priority: 2 },
  ];
  const { awaiting } = workspace(
    issues.map(({ number, priority }) => issueRoom(`leon-${number}-example`, { priority })),
    day,
  );

  assert.deepEqual(
    awaiting.map(({ name }) => name),
    [6, 7, 21, 3, 1, 2, 5].map((number) => `leon-${number}-example`),
  );
});

void test("today's project handles channel naming collisions and early dailylinear names", () => {
  const names = [
    room("project-2026-11-20"),
    room("project-2026-11-21-10"),
    room("#project-2026-11-21-2", "slackgo"),
    room("project-20261121"),
    room("project-2026-11-21", "slack"),
  ];
  assert.equal(workspace(names, day).today?.name, "project-2026-11-21");
  assert.equal(workspace(names.slice(0, -1), day).today?.name, "project-20261121");
  assert.equal(workspace(names.slice(0, -2), day).today?.name, "project-2026-11-21-2");
  assert.equal(workspace(names, "2026-11-22").today, null);
});

void test("the rail excludes Beeper archives and closed Slack projects for the matching workspace", () => {
  const slack = (name: string, id: string, team = "TWORK") =>
    room(name, "slackgo", { channel: { id: `${team}-${id}` } });
  const snapshot = readProjectVisibility({
    version: 1,
    teamId: "TWORK",
    closedChannelIds: ["CARCHIVED", "CDONE", "CTODAY"],
  });
  assert.ok(snapshot);
  const data = workspace(
    [
      slack("project-2026-11-21", "CTODAY"),
      slack("project-2026-11-21-2", "CTODAYSECOND"),
      slack("project-archived", "CARCHIVED"),
      slack("project-done", "CDONE"),
      slack("project-same-channel-id", "CDONE", "TOTHER"),
      slack("project-open", "COPEN"),
      slack("project-2026-11-19", "CREOPENED"),
      { ...slack("project-beeper-archive", "CBEEPER"), archived: true },
    ],
    day,
    snapshot,
  );
  assert.equal(data.today?.name, "project-2026-11-21-2");
  assert.deepEqual(
    data.projects.map(({ name }) => name),
    ["project-2026-11-21-2", "project-2026-11-19", "project-open", "project-same-channel-id"],
  );
  assert.equal(data.channels.has("!project-done"), true);
  const reopened = readProjectVisibility({ version: 1, teamId: "TWORK", closedChannelIds: [] });
  assert.ok(reopened);
  const reopenedProject = slack("project-done", "CDONE");
  assert.deepEqual(workspace([reopenedProject], day, snapshot).projects, []);
  assert.equal(workspace([reopenedProject], day, reopened).projects[0]?.name, "project-done");
  assert.equal(
    readProjectVisibility({ version: 1, teamId: "TWORK", closedChannelIds: ["invalid"] }),
    null,
  );
});

void test("past daily projects stay out of the rail while project visibility syncs", () => {
  const data = workspace(
    [
      room("project-2026-11-20"),
      room("project-20261119"),
      room("project-2026-11-20-2"),
      room("project-2026-11-21"),
      room("project-2026-11-22"),
      room("project-open"),
    ],
    day,
  );
  assert.deepEqual(
    data.projects.map(({ name }) => name),
    ["project-2026-11-21", "project-2026-11-22", "project-open"],
  );
});

void test("the project date rolls over at midnight in Toronto in both seasons", () => {
  assert.equal(projectDay(new Date("2026-11-22T04:59:59Z")), "2026-11-21");
  assert.equal(projectDay(new Date("2026-11-22T05:00:00Z")), "2026-11-22");
  assert.equal(projectDay(new Date("2026-07-02T03:59:59Z")), "2026-07-01");
  assert.equal(projectDay(new Date("2026-07-02T04:00:00Z")), "2026-07-02");
});

void test("a project day ends at the next midnight in Toronto, daylight saving changes included", () => {
  const end = (now: string) => new Date(projectDayEnd(new Date(now))).toISOString();
  assert.equal(end("2026-11-21T21:30:00Z"), "2026-11-22T05:00:00.000Z");
  assert.equal(end("2026-11-22T04:59:59.999Z"), "2026-11-22T05:00:00.000Z");
  assert.equal(end("2026-11-22T05:00:00Z"), "2026-11-23T05:00:00.000Z");
  // 2026-11-01 has 25 hours in Toronto, 2026-03-08 has 23.
  assert.equal(end("2026-11-01T04:00:00Z"), "2026-11-02T05:00:00.000Z");
  assert.equal(end("2026-03-08T05:00:00Z"), "2026-03-09T04:00:00.000Z");
});

void test("projects use matching Matrix room account data and ignore stale Slack topics", () => {
  const project = {
    ...room("project-2026-11-21", "slackgo", { channel: { id: "TWORK-CPROJECT" } }),
    topic: "[linear-project:v1 #eb5757 IconBook]",
  };
  const projectMetadata = {
    version: 1,
    teamId: "TWORK",
    channelId: "CPROJECT",
    color: "#5e6ad2",
    icon: ":runner:",
  };
  const appearance = (data?: Record<string, unknown>) =>
    workspace([{ ...project, projectMetadata: data }], day).today?.project;
  const defaults = { color: null, icon: null };
  assert.deepEqual(appearance(), defaults);
  assert.deepEqual(appearance({ ...projectMetadata, teamId: "TOTHER" }), defaults);
  assert.deepEqual(appearance({ ...projectMetadata, channelId: "COTHER" }), defaults);
  assert.deepEqual(appearance(projectMetadata), { color: "#5e6ad2", icon: ":runner:" });
  assert.deepEqual(appearance({ ...projectMetadata, color: null, icon: null }), defaults);
});

void test("project labels show full names and format dates without shifting the day", () => {
  assert.equal(projectLabel("project-universe-mobile-redesign"), "Universe Mobile Redesign");
  assert.equal(projectLabel("project-campus_app"), "Campus App");
  assert.equal(projectLabel("project-2026-11-20"), "Nov 20");
  assert.equal(projectLabel("project-20261109"), "Nov 09");
  assert.equal(projectLabel("project-2026-11-20-2"), "Nov 20 (2)");
  assert.equal(projectLabel("project-2026-02-30"), "2026 02 30");
});

void test("the workspace opens from the rooms an earlier launch saved", () => {
  const stored = new Map<string, unknown>();
  const storage = {
    get: (key: string) => stored.get(key),
    set: (key: string, value: unknown) => void stored.set(key, structuredClone(value)),
  };
  const account = "@leon:beeper.com";
  const today = room(`project-${day}`, "slackgo", {
    channel: { id: "TWORK-CTODAY", displayname: "today" },
    network: { id: "TWORK", displayname: "Work" },
    "com.beeper.room_type": "default",
  });
  const issue = issueRoom("leon-440-reply-to");
  const saved = saveLaunchWorkspace(storage, {
    account,
    rooms: [today, issue, room("whatsapp-chat", "whatsapp")],
    visibility: null,
  });
  // Unchanged rooms aren't written again.
  stored.clear();
  assert.equal(
    saveLaunchWorkspace(storage, { account, rooms: [today, issue], visibility: null }, saved),
    saved,
  );
  assert.equal(stored.size, 0);
  saveLaunchWorkspace(storage, { account, rooms: [today, issue], visibility: null });

  assert.equal(readLaunchWorkspace(storage, "@other:beeper.com"), null);
  const launch = readLaunchWorkspace(storage, account);
  assert.ok(launch);
  // Only what the workspace reads of a Slack channel's bridge is kept.
  assert.deepEqual(
    launch.rooms.map(({ roomId }) => roomId),
    [today.roomId, issue.roomId],
  );
  assert.deepEqual(launch.rooms[0]?.bridges[0]?.content.channel, { id: "TWORK-CTODAY" });

  // At launch the saved room list has no bridge state: sync has delivered no room yet.
  const done = { ...issue.issueMetadata, statusName: "Done", statusType: "completed" };
  const rooms = withSavedRooms([], launch.rooms, (roomId) =>
    roomId === issue.roomId ? { issueMetadata: done } : { issueMetadata: null },
  );
  const data = workspace(rooms, day);
  assert.equal(data.today?.id, today.roomId);
  // What the room list does hold (an issue's account data) is as it is now.
  assert.deepEqual(data.awaiting, []);

  // A room sync has delivered is read live, and one that's gone isn't shown.
  const live = { ...today, name: `project-${day}-2` };
  const merged = withSavedRooms([live], launch.rooms, (roomId) =>
    roomId === issue.roomId ? null : {},
  );
  assert.deepEqual(merged, [live]);

  stored.set("launchWorkspace", { version: 1, account, rooms: [{ roomId: 1 }] });
  assert.equal(readLaunchWorkspace(storage, account), null);
});

void test("the repo index points to a self-contained Zami plugin bundle", async () => {
  const index: { schema: number; plugins: ({ path: string } & Record<string, unknown>)[] } =
    JSON.parse(await readFile(new URL("./index.json", import.meta.url), "utf8"));
  assert.equal(index.schema, 1);
  const [entry] = index.plugins;
  assert.ok(entry);
  const { path, ...listing } = entry;
  const manifest: { entry: string } & Record<string, unknown> = JSON.parse(
    await readFile(new URL(`./${path}/manifest.json`, import.meta.url), "utf8"),
  );
  for (const [key, value] of Object.entries(listing)) assert.equal(manifest[key], value);
  // Zami imports the bundle from a blob URL. A data URL provides the same
  // standalone ESM check in Node, including rejection of relative imports.
  const code = await readFile(new URL(`./${path}/${manifest.entry}`, import.meta.url));
  const bundle = await import(`data:text/javascript;base64,${code.toString("base64")}`);
  assert.equal(typeof bundle.default?.onload, "function");
});
