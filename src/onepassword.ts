// Grok Bot's 1Password requests, straight from grokbot22zami.leonsilicon.ai (leonsilicon/leonsilicon.ai).
//
// A Grok bot that needs one of Leon's logins asks 1Password for it, and only 1Password can approve
// the request. grokbot22zami watches Grok Bot for these requests, notifies this device through Zami's
// push token, and lists them here. Each shows at the top of the app with a button that opens it in
// the 1Password app. grokbot22zami knows it is Leon from a Matrix OpenID token of the account Zami is
// signed in to, which it checks with his homeserver: nothing secret is kept here.

import type { MatrixClient } from "./zami.ts";

export const SERVICE = "https://grokbot22zami.leonsilicon.ai";
/** The only link opened in 1Password: an access request, which 1Password shows before it shares anything. */
const ACCESS_REQUEST = "onepassword://grant-brokered-access?";
const ZAMI_APP_ID = /^com\.leonsilicon\.zami(\.[a-z]+)?$/;
/** Between reads while a request waits on screen, and otherwise. */
const WAITING_MS = 15_000;
const IDLE_MS = 60_000;
/** Zami's push tokens are registered again this often, so grokbot22zami keeps them. */
const REGISTER_MS = 6 * 3_600_000;
/** How long an ended request stays on screen, saying how it ended. */
const ENDED_MS = 6000;

export interface OnePasswordRequest {
  key: string;
  bot: string;
  title: string;
  logins: { website: string; reason: string }[];
  app_link: string;
  web_link: string | null;
  asked_at: number | null;
  expires_at: number | null;
  state: "pending" | "done";
  outcome: string | null;
}

type Client = Pick<MatrixClient, "getOpenIdToken" | "getPushers">;

/** grokbot22zami, with this account's OpenID token. */
export function grokbot22zami(
  client: () => Client | null,
  fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  now: () => number = Date.now,
) {
  let token: { value: string; until: number } | undefined;

  async function openId(fresh = false) {
    if (!fresh && token && token.until > now()) return token.value;
    const matrix = client();
    if (!matrix?.getOpenIdToken) throw new Error("Zami isn't signed in yet");
    const issued = await matrix.getOpenIdToken();
    token = {
      value: issued.access_token,
      until: now() + Math.max(0, issued.expires_in - 120) * 1000,
    };
    return token.value;
  }

  async function post<T>(path: string, body: unknown): Promise<T> {
    for (const fresh of [false, true]) {
      const response = await fetchImpl(`${SERVICE}${path}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${await openId(fresh)}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
      // A token the homeserver no longer knows: ask for another once.
      if (response.status === 401 && !fresh) continue;
      const answer = (await response.json().catch(() => ({}))) as T & {
        ok?: boolean;
        error?: string;
      };
      if (!response.ok || answer.ok === false)
        throw new Error(answer.error ?? `grokbot22zami answered HTTP ${response.status}`);
      return answer;
    }
    throw new Error("grokbot22zami didn't let this account in");
  }

  const requests = async (path = "/zami/requests", body: unknown = {}) =>
    (await post<{ requests?: OnePasswordRequest[] }>(path, body)).requests ?? [];

  return {
    requests: () => requests(),
    recheck: (key: string) => requests("/zami/recheck", { key }),
    /** Registers this account's Zami push tokens, from its Matrix pushers. */
    async register() {
      const matrix = client();
      if (!matrix?.getPushers) return 0;
      const { pushers = [] } = await matrix.getPushers();
      const devices = pushers
        .filter((pusher) => ZAMI_APP_ID.test(pusher.app_id) && pusher.pushkey)
        .map((pusher) => ({
          token: pusher.pushkey,
          app_id: pusher.app_id,
          name: pusher.device_display_name ?? "",
        }));
      if (!devices.length) return 0;
      return (await post<{ devices?: number }>("/zami/devices", { devices })).devices ?? 0;
    },
  };
}

/** Whether a request's link may be opened in 1Password. */
export function opensAccessRequest(link: string) {
  return link.startsWith(ACCESS_REQUEST) && link.length < 2600;
}

const TORONTO_TIME = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function host(website: string) {
  try {
    return new URL(website).hostname;
  } catch {
    return website;
  }
}

/** One request as the banner shows it. */
export function requestView(request: OnePasswordRequest) {
  const bot = request.bot.startsWith("Task slack:") ? "A Grok task bot" : request.bot || "Grok Bot";
  return {
    heading: `${bot} asks 1Password for a login`,
    title: request.title,
    logins: request.logins.map((login) =>
      [host(login.website), login.reason].filter(Boolean).join(": "),
    ),
    expires: request.expires_at ? `Expires ${TORONTO_TIME.format(request.expires_at)}` : "",
    ended: request.state === "done" ? request.outcome || "No longer waiting" : "",
  };
}

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = "") => {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
};

interface InstallOptions {
  client: () => Client | null;
  /** Opens a link outside Zami (React Native's Linking). Without it, links open as web pages do. */
  open?: (link: string) => Promise<unknown>;
  notify: (message: string) => void;
  fetch?: typeof fetch;
}

/**
 * Shows the waiting 1Password requests at the top of the app, and keeps them current: when Zami
 * opens, when it comes back to the front (asking grokbot22zami to have Grok Bot check the request
 * again, since 1Password tells Grok Bot nothing by itself), and every so often in between.
 */
export function installOnePassword(options: InstallOptions) {
  const service = grokbot22zami(options.client, options.fetch);
  const root = element("div", "leon-1p");
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", "1Password requests");
  document.body.append(root);

  let shown = new Map<string, OnePasswordRequest>();
  const ended = new Map<string, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let registeredAt = 0;
  let stopped = false;
  let reading: Promise<void> | undefined;

  function open(link: string) {
    const opener = options.open;
    if (opener) return opener(link);
    window.open(link, "_blank", "noopener");
    return Promise.resolve();
  }

  function render() {
    root.replaceChildren();
    for (const request of shown.values()) {
      const view = requestView(request);
      const card = element("section", "leon-1p-card");
      card.dataset.state = request.state;
      card.append(element("p", "leon-1p-heading", `🔐 ${view.heading}`));
      card.append(element("p", "leon-1p-title", view.title));
      for (const login of view.logins) card.append(element("p", "leon-1p-login", login));
      if (view.ended) {
        card.append(element("p", "leon-1p-ended", view.ended));
      } else {
        const actions = element("div", "leon-1p-actions");
        if (opensAccessRequest(request.app_link)) {
          const approve = element("button", "leon-1p-approve", "Approve in 1Password");
          approve.type = "button";
          approve.addEventListener("click", () => {
            approve.disabled = true;
            void open(request.app_link)
              .catch(() =>
                options.notify("1Password didn't open on this device. Use “In a browser” instead."),
              )
              .finally(() => {
                approve.disabled = false;
              });
          });
          actions.append(approve);
        }
        if (request.web_link?.startsWith("https://")) {
          const web = element("button", "leon-1p-web", "In a browser");
          web.type = "button";
          web.addEventListener("click", () => void open(request.web_link!).catch(() => {}));
          actions.append(web);
        }
        card.append(actions);
        if (view.expires) card.append(element("p", "leon-1p-expires", view.expires));
      }
      root.append(card);
    }
    root.hidden = shown.size === 0;
  }

  function apply(requests: OnePasswordRequest[]) {
    const next = new Map<string, OnePasswordRequest>();
    const now = Date.now();
    for (const request of requests) {
      if (request.state === "pending") {
        next.set(request.key, request);
        continue;
      }
      // An ended request is shown only if it was on screen, for a few seconds, to say how it ended.
      if (!shown.has(request.key)) continue;
      const since = ended.get(request.key) ?? now;
      ended.set(request.key, since);
      if (now - since < ENDED_MS) next.set(request.key, request);
    }
    for (const key of ended.keys()) if (!next.has(key)) ended.delete(key);
    shown = next;
    render();
  }

  async function read(recheck: boolean) {
    try {
      if (Date.now() - registeredAt > REGISTER_MS) {
        await service.register();
        registeredAt = Date.now();
      }
      const waiting = [...shown.values()].filter((request) => request.state === "pending");
      if (recheck && waiting.length) {
        let latest: OnePasswordRequest[] = [];
        for (const request of waiting) latest = await service.recheck(request.key);
        apply(latest);
      } else {
        apply(await service.requests());
      }
    } catch {
      // Signed out, offline, or grokbot22zami is down: the next read tries again.
    }
  }

  function schedule() {
    clearTimeout(timer);
    if (stopped) return;
    const waiting = [...shown.values()].some((request) => request.state === "pending");
    timer = setTimeout(
      () => void refresh(false),
      ended.size ? ENDED_MS : waiting ? WAITING_MS : IDLE_MS,
    );
  }

  function refresh(recheck: boolean) {
    if (document.visibilityState === "hidden") {
      schedule();
      return Promise.resolve();
    }
    reading ??= read(recheck).finally(() => {
      reading = undefined;
      schedule();
    });
    return reading;
  }

  // Back from 1Password, or anywhere else: ask Grok Bot to check the requests on screen.
  const onVisible = () => {
    if (document.visibilityState === "visible") void refresh(true);
  };
  document.addEventListener("visibilitychange", onVisible);
  void refresh(false);

  return {
    refresh: () => refresh(false),
    dispose() {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      root.remove();
    },
  };
}

export const ONE_PASSWORD_STYLES = `
.leon-1p {
  position: fixed;
  z-index: 2147483000;
  inset: calc(env(safe-area-inset-top, 0px) + .5rem) .5rem auto;
  display: flex;
  flex-direction: column;
  gap: .5rem;
  margin-inline: auto;
  max-inline-size: 32rem;
  pointer-events: none;
}
.leon-1p[hidden] { display: none; }
.leon-1p-card {
  padding: .75rem .9rem;
  border: 1px solid var(--zam-divider);
  border-radius: .9rem;
  background: var(--zam-bg-secondary, var(--zam-bg-tertiary));
  box-shadow: 0 6px 24px rgb(0 0 0 / .18);
  color: var(--zam-text-primary);
  pointer-events: auto;
}
.leon-1p-card p { margin: 0; }
.leon-1p-heading { color: var(--zam-text-secondary); font-size: .75rem; font-weight: 600; }
.leon-1p-title { margin-block-start: .15rem !important; font-size: .95rem; font-weight: 650; }
.leon-1p-login { color: var(--zam-text-secondary); font-size: .8rem; overflow-wrap: anywhere; }
.leon-1p-actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-block-start: .6rem; }
.leon-1p-actions button {
  min-block-size: 2.25rem;
  padding: .4rem .9rem;
  border: 0;
  border-radius: .6rem;
  background: var(--zam-bg-tertiary);
  color: var(--zam-text-primary);
  font: inherit;
  font-size: .875rem;
  font-weight: 600;
}
.leon-1p-actions .leon-1p-approve { background: var(--zam-accent-fill); color: white; }
.leon-1p-actions button:disabled { opacity: .6; }
.leon-1p-expires { margin-block-start: .4rem !important; color: var(--zam-text-muted); font-size: .75rem; }
.leon-1p-ended { margin-block-start: .4rem !important; color: var(--zam-text-secondary); font-size: .85rem; font-weight: 600; }
`;
