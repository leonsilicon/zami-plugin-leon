// A Grok bot that needs one of Leon's logins asks 1Password, and 1Password alone can approve it.
// Hermes posts the request in Slack as a card with two link buttons (grok-bot-cards in
// leonsilicon/leonsilicon.ai), and Beeper's Slack bridge delivers those buttons as links in the
// message: one to grokbot-admin's page that hands the request to the 1Password app, one to Grok
// Bot's own web page for it. This finds those links, so chat.ts can draw them as buttons and open
// the first straight in the 1Password app, without the browser in between.

/** The page whose fragment carries the request (`#l=<onepassword:// link>`). */
const HANDOFF = "https://grokbot-admin.leonsilicon.ai/1password";
/** The only kind of link opened from here: an access request, which 1Password shows before sharing. */
const REQUEST = "onepassword://grant-brokered-access?";
const WEB = "https://cursor.com/bot/1password/approve";
const MAX_REQUEST = 2600;

export const APPROVAL_ATTRIBUTE = "data-leon-approval";
/** On the element that holds a card's approval links, so they sit side by side. */
export const APPROVAL_ROW_ATTRIBUTE = "data-leon-approvals";
export const APPROVAL_OPENING_ATTRIBUTE = "data-leon-opening";

export type Approval =
  /** `open` is the `onepassword://` link for the 1Password app. */
  { kind: "app"; open: string } | { kind: "web" };

/** What a link in a message approves, if it is one of a 1Password request card's two links. */
export function approvalLink(href: string): Approval | undefined {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return;
  }
  const page = `${url.origin}${url.pathname}`;
  if (page === WEB) return url.hash.length > 1 ? { kind: "web" } : undefined;
  if (page !== HANDOFF) return;
  const open = new URLSearchParams(url.hash.slice(1)).get("l") ?? "";
  if (!open.startsWith(REQUEST) || open.length > MAX_REQUEST) return;
  return { kind: "app", open };
}

const LINK = `[data-zam-region="app"] .message-body a[${APPROVAL_ATTRIBUTE}]`;

export const APPROVAL_STYLES = `
[data-zam-region="app"] .message-body [${APPROVAL_ROW_ATTRIBUTE}] {
  display: flex;
  flex-wrap: wrap;
  gap: .5rem;
  margin-block: .4rem;
  /* The bridge joins the two links with " - ". */
  font-size: 0;
}
${LINK} {
  display: inline-flex;
  align-items: center;
  min-block-size: 2.25rem;
  padding: .4rem .9rem;
  border-radius: .6rem;
  background: var(--zam-bg-tertiary);
  color: var(--zam-text-primary);
  font-size: .875rem;
  font-weight: 600;
  line-height: 1.2;
  text-decoration: none;
}
${LINK}[${APPROVAL_ATTRIBUTE}="app"] {
  background: var(--zam-accent-fill);
  color: white;
}
${LINK}[${APPROVAL_OPENING_ATTRIBUTE}] { opacity: .6; }
`;
