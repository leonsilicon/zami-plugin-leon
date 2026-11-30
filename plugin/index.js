// Generated from src/index.ts by vp build.
// src/workspace.ts
var AWAITING = "Awaiting Leon";
var LINEAR_ISSUE_ACCOUNT_DATA = "ai.leonsilicon.linear.issue";
var PROJECT_APPEARANCE_ACCOUNT_DATA = "ai.leonsilicon.linear.project";
var PROJECT_VISIBILITY_ACCOUNT_DATA = "ai.leonsilicon.linear.project_visibility";
var TASK = /^(leon-\d+)(?:-([a-z0-9_-]+))?$/;
var LINEAR_ISSUE = /^https:\/\/linear\.app\/[^/<>\s]+\/issue\/(leon-\d+)(?:[/?#][^<>\s]*)?$/i;
var CLOSED_STATUS_TYPES = /* @__PURE__ */ new Set([
	"completed",
	"canceled",
	"duplicate"
]);
var PROJECT = /^project-[a-z0-9_-]+$/;
var TORONTO = new Intl.DateTimeFormat("en-CA", {
	timeZone: "America/Toronto",
	year: "numeric",
	month: "2-digit",
	day: "2-digit"
});
var PROJECT_DATE_LABEL = new Intl.DateTimeFormat("en-US", {
	timeZone: "UTC",
	month: "short",
	day: "2-digit"
});
function projectDay(now = /* @__PURE__ */ new Date()) {
	const fields = Object.fromEntries(TORONTO.formatToParts(now).map(({ type, value }) => [type, value]));
	return `${fields.year}-${fields.month}-${fields.day}`;
}
/** The first instant after `now` that belongs to another project day: midnight in Toronto. */
function projectDayEnd(now = /* @__PURE__ */ new Date()) {
	const day = projectDay(now);
	let same = now.getTime();
	let next = same + 936e5;
	while (next - same > 1) {
		const middle = Math.floor((same + next) / 2);
		if (projectDay(new Date(middle)) === day) same = middle;
		else next = middle;
	}
	return next;
}
function projectLabel(name) {
	const slug = name.slice(8);
	const dated = datedProject(name);
	if (dated) {
		const label = PROJECT_DATE_LABEL.format(dated.date);
		return dated.suffix ? `${label} (${dated.suffix})` : label;
	}
	return slug.replace(/[-_]+/g, " ").trim().replace(/\b[a-z]/g, (letter) => letter.toUpperCase()) || slug;
}
function datedProject(name) {
	const [, datePart, suffix] = /^project-(\d{4}-\d{2}-\d{2}|\d{8})(?:-([2-9]|[1-9][0-9]+))?$/.exec(name) ?? [];
	if (!datePart) return null;
	const iso = datePart.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
	const date = /* @__PURE__ */ new Date(`${iso}T00:00:00Z`);
	if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== iso) return null;
	return {
		date,
		iso,
		suffix
	};
}
function channelName(name) {
	return typeof name === "string" ? name.trim().replace(/^#+/, "").toLowerCase() : "";
}
function issueChannel(name) {
	const [, identifier, slug] = TASK.exec(channelName(name)) ?? [];
	if (identifier) return {
		identifier,
		slug
	};
}
function linearIssueIdentifier(url) {
	return url.match(LINEAR_ISSUE)?.[1]?.toLowerCase();
}
function isSlackProtocol(id) {
	return typeof id === "string" && ["slack", "slackgo"].includes(id.toLowerCase());
}
function slackBridges(room) {
	if (room.isSpace) return [];
	return room.bridges.filter(({ content }) => {
		const info = content.protocol;
		const protocol = info && typeof info === "object" && "id" in info ? info.id : void 0;
		const roomType = content["com.beeper.room_type.v2"];
		return isSlackProtocol(protocol) && content["com.beeper.room_type"] !== "dm" && roomType !== "dm" && roomType !== "group_dm" && roomType !== "space";
	});
}
/**
* The Slack channels among `rooms`, with only what `workspace` reads of their bridge state:
* small enough to keep between launches.
*/
function slackChannelRooms(rooms) {
	const pick = (value, key) => value && typeof value === "object" && key in value ? { [key]: value[key] } : void 0;
	return rooms.flatMap((room) => {
		const bridges = slackBridges(room).map(({ content }) => ({ content: {
			protocol: pick(content.protocol, "id"),
			channel: pick(content.channel, "id"),
			network: pick(content.network, "id"),
			"com.beeper.room_type": content["com.beeper.room_type"],
			"com.beeper.room_type.v2": content["com.beeper.room_type.v2"]
		} }));
		return bridges.length ? [{
			...room,
			bridges
		}] : [];
	});
}
function slackAddress(bridges) {
	for (const { content } of bridges) {
		const channel = content.channel;
		const id = channel && typeof channel === "object" && "id" in channel && channel.id;
		if (typeof id !== "string") continue;
		const [, team, channelId] = /^(T[A-Z0-9]+)-([CG][A-Z0-9]+)$/.exec(id) ?? [];
		if (team && channelId) return {
			team,
			channelId
		};
		const network = content.network;
		const networkId = network && typeof network === "object" && "id" in network && network.id;
		if (typeof networkId === "string" && /^[CG][A-Z0-9]+$/.test(id)) return {
			team: networkId,
			channelId: id
		};
	}
	return null;
}
function readProjectVisibility(data) {
	if (!data || data.version !== 1) return null;
	const { teamId, closedChannelIds } = data;
	if (typeof teamId !== "string" || !/^T[A-Z0-9]+$/.test(teamId) || !Array.isArray(closedChannelIds) || !closedChannelIds.every((id) => typeof id === "string" && /^[CG][A-Z0-9]+$/.test(id))) return null;
	return {
		teamId,
		closed: new Set(closedChannelIds)
	};
}
function issueFromAccountData(name, address, metadata) {
	const identifier = issueChannel(name)?.identifier;
	if (!address || !identifier || metadata?.version !== 1 || metadata.channelId !== address.channelId || typeof metadata.identifier !== "string" || metadata.identifier.toLowerCase() !== identifier) return null;
	if (metadata.deleted === true) return null;
	const { title, priority, statusName, statusType, statusColor, url } = metadata;
	if (typeof title !== "string" || !title.trim() || typeof statusName !== "string" || !statusName.trim() || typeof statusType !== "string" || !/^[a-z_]+$/i.test(statusType) || typeof url !== "string" || linearIssueIdentifier(url) !== identifier) return null;
	return {
		title,
		priority: typeof priority === "number" && /^[0-4]$/.test(String(priority)) ? priority : null,
		statusName,
		statusType: statusType.toLowerCase(),
		statusColor: typeof statusColor === "string" && /^#[a-f0-9]{6}$/i.test(statusColor) ? statusColor : null
	};
}
function projectAppearance(address, metadata) {
	if (!address || metadata?.version !== 1 || metadata.teamId !== address.team || metadata.channelId !== address.channelId) return {
		color: null,
		icon: null
	};
	const { color, icon } = metadata;
	return {
		color: typeof color === "string" && /^#[a-f0-9]{6}$/i.test(color) ? color : null,
		icon: typeof icon === "string" ? icon.trim() || null : null
	};
}
function workspace(rooms, day, visibility = null) {
	const channels = /* @__PURE__ */ new Map();
	const slackIssues = /* @__PURE__ */ new Map();
	const awaiting = [];
	const projects = [];
	for (const room of rooms) {
		const bridges = slackBridges(room);
		if (!bridges.length) continue;
		const name = channelName(room.name);
		const address = slackAddress(bridges);
		const issue = issueFromAccountData(name, address, room.issueMetadata);
		const project = PROJECT.test(name) ? projectAppearance(address, room.projectMetadata) : null;
		const channel = {
			id: room.roomId,
			name,
			...issue && { issue },
			...project && { project }
		};
		channels.set(channel.id, channel);
		if (TASK.test(name)) {
			if (address) {
				const matches = slackIssues.get(address.channelId) ?? [];
				matches.push({
					team: address.team,
					channel
				});
				slackIssues.set(address.channelId, matches);
			}
		}
		if (project && !room.archived) {
			if (!(visibility && address?.team === visibility.teamId ? visibility.closed.has(address.channelId) : (datedProject(name)?.iso ?? day) < day)) projects.push(channel);
		}
		if (issue?.statusName === "Awaiting Leon" && !CLOSED_STATUS_TYPES.has(issue.statusType)) awaiting.push(channel);
	}
	awaiting.sort((a, b) => (a.issue?.priority || 5) - (b.issue?.priority || 5) || a.name.localeCompare(b.name, "en", { numeric: true }));
	const canonical = `project-${day}`;
	const undashed = canonical.replace(day, day.replaceAll("-", ""));
	const suffixed = new RegExp(`^${canonical}-([2-9]|[1-9][0-9]+)$`);
	const sameDay = (name) => {
		if (name === canonical) return 0;
		if (name === undashed) return 1;
		const suffix = suffixed.exec(name);
		return suffix ? Number(suffix[1]) : Infinity;
	};
	projects.sort((a, b) => sameDay(a.name) - sameDay(b.name) || a.name.localeCompare(b.name));
	return {
		channels,
		slackIssues,
		awaiting,
		projects,
		today: projects.find(({ name }) => Number.isFinite(sameDay(name))) ?? null
	};
}
// src/chat.ts
function issueTitle(issue, slug) {
	const words = slug?.replace(/[-_]+/g, " ").trim();
	return issue?.title.replace(/\s+`\{[^`]*\}`$/, "") || (words ? words.charAt(0).toUpperCase() + words.slice(1) : "");
}
function webUrl(href) {
	if (!/^https?:\/\//i.test(href)) return;
	try {
		return new URL(href);
	} catch {
		return;
	}
}
function isMatrixPreview(href) {
	return webUrl(href)?.hostname === "matrix.to";
}
function issueForLink(href, label, { channels, slackIssues }, parseMatrixLink, hasRoom) {
	let channel;
	const url = webUrl(href);
	if (url?.hostname === "slack.com" || url?.hostname.endsWith(".slack.com")) {
		const [, team, clientChannel] = /^\/client\/(T[A-Z0-9]+)\/([CG][A-Z0-9]+)\/?$/.exec(url.pathname) ?? [];
		const [, webChannel] = /^\/(?:archives|messages)\/([CG][A-Z0-9]+)\/?$/.exec(url.pathname) ?? [];
		const id = clientChannel ?? webChannel;
		if (!id) return;
		const matches = slackIssues.get(id) ?? [];
		channel = team ? matches.find((match) => match.team === team)?.channel : matches.length === 1 ? matches[0]?.channel : void 0;
	} else if (url?.hostname === "matrix.to" || href.startsWith("matrix:")) {
		const target = parseMatrixLink(href);
		if (!target || target.kind === "user" || target.eventId) return;
		if (target.kind === "room") {
			channel = channels.get(target.roomId);
			if (!channel && hasRoom(target.roomId)) return;
		}
	} else return;
	const issue = issueChannel(channel?.name ?? label);
	if (!issue) return;
	return {
		identifier: issue.identifier.toUpperCase(),
		title: issueTitle(channel?.issue, issue.slug),
		status: channel?.issue?.statusName,
		statusType: channel?.issue?.statusType,
		statusColor: channel?.issue?.statusColor
	};
}
function composerPlaceholder(template, token) {
	const [prefix, suffix, extra] = template.split(token);
	return (value) => {
		if (!prefix?.endsWith("#") || suffix === void 0 || extra !== void 0 || !value.startsWith(prefix) || !value.endsWith(suffix)) return value;
		return prefix + value.slice(prefix.length).replace(/^#+/, "");
	};
}
var LINK = "[data-zam-region=\"app\"] .message-body a[href]";
var EDITOR = "[data-zam-region=\"composer\"] [role=\"textbox\"][placeholder]";
var EDITOR_ATTRIBUTES = ["placeholder", "aria-label"];
var MESSAGE = "[data-zam-region=\"app\"] > main [data-event-id][data-sender]";
var AUTHOR_ATTRIBUTE = "data-leon-author";
var HERMES_NAME = /^(?:hermes|captain claude)(?: \((?:slack|bot)\))*$/i;
var BOT_NAME = / \(bot\)(?: \(slack\))?$/i;
var MESSAGE_CONTENT = "> .swipe-shift > .min-w-0";
var MESSAGE_BODY = "> :is(.contents, .forward-block)";
var TEXT_BUBBLE = "> :is(.contents, .own-bubble, .other-bubble):has(> .message-body)";
var BOT_AVATAR = "leon-bot-avatar";
var BOT_AVATAR_SIZE = 18;
var BOT_ROW = `[${AUTHOR_ATTRIBUTE}="bot"]`;
function messageAuthor(sender, ownUserId, displayName) {
	if (sender === ownUserId) return "own";
	if (HERMES_NAME.test(displayName)) return "hermes";
	if (BOT_NAME.test(displayName)) return "bot";
}
function issueStatusIcon(statusType = "unknown", statusColor) {
	const icon = document.createElement("span");
	icon.className = "leon-issue-status";
	icon.dataset.status = statusType;
	icon.setAttribute("aria-hidden", "true");
	if (statusColor) icon.style.color = statusColor;
	return icon;
}
function issueChip(issue) {
	const chip = document.createElement("span");
	chip.className = "leon-inline-issue";
	const id = document.createElement("span");
	id.className = "leon-inline-issue-id";
	id.append(issueStatusIcon(issue.statusType, issue.statusColor), issue.identifier);
	chip.append(id);
	if (issue.title) chip.append(` ${issue.title}`);
	if (issue.status) {
		const status = document.createElement("span");
		status.className = "leon-inline-issue-status-label";
		status.textContent = `, ${issue.status}`;
		chip.append(status);
	}
	return chip;
}
function installChatPresentation(resolveIssue, normalizePlaceholder, getMemberAvatar, renderAvatar) {
	const links = /* @__PURE__ */ new WeakMap();
	const editors = /* @__PURE__ */ new WeakMap();
	const avatars = /* @__PURE__ */ new Map();
	let messageRoom = null;
	let ownUserId = null;
	let roomsTick;
	function removeAvatar(row) {
		const avatar = avatars.get(row);
		if (!avatar) return;
		avatars.delete(row);
		avatar.view.dispose();
		avatar.target.remove();
	}
	function updateBotAvatar(row, room, sender, name) {
		const body = row.querySelector(`:scope ${MESSAGE_CONTENT} ${MESSAGE_BODY}`);
		const bubble = body?.querySelector(`:scope ${TEXT_BUBBLE}`) ?? body;
		if (!bubble) {
			removeAvatar(row);
			return;
		}
		const src = getMemberAvatar(room, sender);
		const key = JSON.stringify([
			sender,
			name,
			src
		]);
		const current = avatars.get(row);
		if (current?.target.parentElement === bubble && current.key === key) return;
		removeAvatar(row);
		const target = document.createElement("div");
		target.className = BOT_AVATAR;
		target.title = name;
		target.setAttribute("role", "img");
		target.setAttribute("aria-label", name);
		const view = renderAvatar(target, {
			id: sender,
			name,
			src,
			size: BOT_AVATAR_SIZE
		});
		bubble.append(target);
		avatars.set(row, {
			target,
			key,
			view
		});
	}
	function updateMessage(row) {
		const sender = row.getAttribute("data-sender");
		const room = messageRoom;
		const member = room && sender ? room.getMember(sender) : null;
		const name = (member?.rawDisplayName || member?.name || "").trim();
		const author = room && sender ? messageAuthor(sender, ownUserId, name) : void 0;
		if (row.getAttribute(AUTHOR_ATTRIBUTE) !== (author ?? null)) {
			if (author) row.setAttribute(AUTHOR_ATTRIBUTE, author);
			else row.removeAttribute(AUTHOR_ATTRIBUTE);
		}
		if (author === "bot" && room && sender) updateBotAvatar(row, room, sender, name);
		else removeAvatar(row);
	}
	function refreshMessages() {
		document.querySelectorAll(MESSAGE).forEach(updateMessage);
	}
	function updateLink(link) {
		const saved = links.get(link);
		const decorated = saved && link.childNodes.length === 1 && link.firstChild === saved.chip;
		const original = decorated ? saved.original : Array.from(link.childNodes);
		const label = original.map((node) => node.textContent).join("");
		const issue = resolveIssue(link.getAttribute("href") ?? "", label);
		if (!issue) {
			links.delete(link);
			if (decorated) link.replaceChildren(...original);
			return;
		}
		const key = JSON.stringify(issue);
		if (decorated && key === saved.key) return;
		const chip = issueChip(issue);
		links.set(link, {
			original,
			chip,
			key
		});
		link.replaceChildren(chip);
	}
	function updateEditor(editor) {
		const saved = editors.get(editor) ?? /* @__PURE__ */ new Map();
		for (const name of EDITOR_ATTRIBUTES) {
			const original = editor.getAttribute(name);
			if (original === saved.get(name)?.normalized) continue;
			saved.delete(name);
			if (original === null) continue;
			const normalized = normalizePlaceholder(original);
			if (normalized === original) continue;
			saved.set(name, {
				original,
				normalized
			});
			editor.setAttribute(name, normalized);
		}
		if (saved.size) editors.set(editor, saved);
	}
	function scan(root) {
		if (root instanceof Element) {
			if (root.matches(LINK)) updateLink(root);
			if (root.matches(EDITOR)) updateEditor(root);
			if (messageRoom && root.matches(MESSAGE)) updateMessage(root);
		}
		root.querySelectorAll(LINK).forEach(updateLink);
		root.querySelectorAll(EDITOR).forEach(updateEditor);
		if (messageRoom) root.querySelectorAll(MESSAGE).forEach(updateMessage);
	}
	const observer = new MutationObserver((mutations) => {
		let removedNodes = false;
		for (const mutation of mutations) {
			removedNodes ||= mutation.removedNodes.length > 0;
			const { target } = mutation;
			if (!(target instanceof Element) || !target.isConnected) continue;
			if (target.closest(`.${BOT_AVATAR}`)) continue;
			if (target.matches(EDITOR)) updateEditor(target);
			if (target.matches(LINK)) updateLink(target);
			if (mutation.attributeName === "data-sender" && (target.matches(MESSAGE) || target.hasAttribute(AUTHOR_ATTRIBUTE))) updateMessage(target);
			if (mutation.type === "childList") {
				const row = target.closest(BOT_ROW);
				if (row) updateMessage(row);
			}
			for (const node of mutation.addedNodes) if (node instanceof Element && node.isConnected) scan(node);
		}
		if (removedNodes) for (const row of avatars.keys()) {
			if (row.isConnected && row.matches(MESSAGE)) continue;
			removeAvatar(row);
			row.removeAttribute(AUTHOR_ATTRIBUTE);
		}
	});
	observer.observe(document.body, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: [
			"href",
			"data-sender",
			...EDITOR_ATTRIBUTES
		]
	});
	scan(document);
	return {
		refreshIssues: () => document.querySelectorAll(LINK).forEach(updateLink),
		setMessageRoom(room, userId, tick) {
			if (messageRoom === room && (!room || ownUserId === userId && roomsTick === tick)) return;
			messageRoom = room;
			ownUserId = userId;
			roomsTick = tick;
			refreshMessages();
		},
		refreshMessages,
		dispose() {
			observer.disconnect();
			avatars.forEach((_, row) => removeAvatar(row));
			document.querySelectorAll(`[${AUTHOR_ATTRIBUTE}]`).forEach((row) => {
				row.removeAttribute(AUTHOR_ATTRIBUTE);
			});
			document.querySelectorAll(LINK).forEach((link) => {
				const saved = links.get(link);
				if (saved && link.childNodes.length === 1 && link.firstChild === saved.chip) link.replaceChildren(...saved.original);
			});
			document.querySelectorAll(EDITOR).forEach((editor) => {
				for (const [name, { original, normalized }] of editors.get(editor) ?? []) if (editor.getAttribute(name) === normalized) editor.setAttribute(name, original);
			});
		}
	};
}
var LEON_CHAT = "[data-leon-mounted][data-leon-ready]";
var AUTHORS = `${LEON_CHAT} [${AUTHOR_ATTRIBUTE}]`;
var OWN_CONTENT = `${LEON_CHAT} [${AUTHOR_ATTRIBUTE}="own"] ${MESSAGE_CONTENT}`;
var HERMES_CONTENT = `${LEON_CHAT} [${AUTHOR_ATTRIBUTE}="hermes"] ${MESSAGE_CONTENT}`;
var BOT_CONTENT = `${LEON_CHAT} ${BOT_ROW}:not([data-leon-task-summary]) ${MESSAGE_CONTENT}`;
var OWN_BUBBLE = `${OWN_CONTENT} ${MESSAGE_BODY} ${TEXT_BUBBLE}`;
var BOT_BUBBLE = `${BOT_CONTENT} div:has(> .${BOT_AVATAR})`;
var MESSAGE_STYLES = `
${AUTHORS} > .swipe-shift > .w-10 { display: none; }
${AUTHORS} > .swipe-shift > .min-w-0 > span.absolute.pointer-events-none { display: none; }
${OWN_CONTENT} {
  display: flex;
  flex-direction: column;
  align-items: end;
}
${OWN_CONTENT} > .items-baseline > button.font-semibold { display: none; }
${OWN_CONTENT} > button.w-full { max-inline-size: 80%; }
${OWN_CONTENT} > .forward-block { max-inline-size: 100%; }
${OWN_CONTENT} > :is(.contents, .forward-block) > .w-fit.max-w-full {
  max-inline-size: min(80%, 42rem);
}
${OWN_BUBBLE},
${BOT_BUBBLE} {
  display: block;
  inline-size: fit-content;
  max-inline-size: min(80%, 42rem);
  padding: .5rem .85rem;
  border-radius: 1rem;
  background: var(--zam-bg-selected);
}
${OWN_BUBBLE} { margin-inline-start: auto; }
${BOT_BUBBLE} {
  position: relative;
  min-block-size: calc(${BOT_AVATAR_SIZE}px + 1rem);
  margin-inline-end: auto;
  padding-inline-end: calc(${BOT_AVATAR_SIZE}px + 1.1rem);
  border-start-start-radius: .25rem;
}
.${BOT_AVATAR} { display: none; }
${BOT_CONTENT} .${BOT_AVATAR} {
  position: absolute;
  inset-block-start: .5rem;
  inset-inline-end: .5rem;
  display: block;
  border-radius: 50%;
}
${OWN_BUBBLE}::after { display: none; }
${OWN_BUBBLE} > .message-body,
${BOT_BUBBLE} > .message-body {
  color: var(--zam-text-primary);
  overflow-wrap: anywhere;
}
${OWN_BUBBLE} .message-body :is(a, .room-mention) {
  color: var(--zam-link, var(--zam-accent-text));
}
${HERMES_CONTENT} ${MESSAGE_BODY} > .other-bubble { display: contents; }
`;
// src/launch-cache.ts
var KEY = "launchWorkspace";
var VERSION = 1;
function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isRoom(value) {
	return isRecord(value) && typeof value.roomId === "string" && typeof value.name === "string" && Array.isArray(value.bridges) && value.bridges.every((bridge) => isRecord(bridge) && isRecord(bridge.content));
}
function readLaunchWorkspace(storage, account) {
	const saved = storage.get(KEY);
	if (!isRecord(saved) || saved.version !== VERSION || saved.account !== account) return null;
	if (!Array.isArray(saved.rooms) || !saved.rooms.every(isRoom)) return null;
	return {
		account,
		rooms: saved.rooms,
		visibility: isRecord(saved.visibility) ? saved.visibility : null
	};
}
/** Saves the workspace's rooms when they changed; returns the saved text. */
function saveLaunchWorkspace(storage, { account, rooms, visibility }, previous) {
	const saved = {
		version: VERSION,
		account,
		rooms: slackChannelRooms(rooms),
		visibility
	};
	const text = JSON.stringify(saved);
	if (text !== previous) storage.set(KEY, saved);
	return text;
}
/**
* The rooms to build the workspace from while the room list is still Zami's saved one: the
* rooms sync has delivered, and for the rest what was saved of them. `current` gives what
* the saved room list does hold of a room (its name and account data), or null for a room
* that's gone.
*/
function withSavedRooms(live, saved, current) {
	const known = new Set(live.map(({ roomId }) => roomId));
	const rooms = [...live];
	for (const room of saved) {
		if (known.has(room.roomId)) continue;
		const now = current(room.roomId);
		if (!now) continue;
		const fresh = Object.fromEntries(Object.entries(now).filter(([, value]) => value !== void 0 && value !== null));
		rooms.push({
			...room,
			...fresh,
			bridges: room.bridges
		});
	}
	return rooms;
}
// src/onepassword.ts
var SERVICE = "https://grokbot22zami.leonsilicon.ai";
/** The only link opened in 1Password: an access request, which 1Password shows before it shares anything. */
var ACCESS_REQUEST = "onepassword://grant-brokered-access?";
var ZAMI_APP_ID = /^com\.leonsilicon\.zami(\.[a-z]+)?$/;
/** Between reads while a request waits on screen, and otherwise. */
var WAITING_MS = 15e3;
var IDLE_MS = 6e4;
/** Zami's push tokens are registered again this often, so grokbot22zami keeps them. */
var REGISTER_MS = 216e5;
/** How long an ended request stays on screen, saying how it ended. */
var ENDED_MS = 6e3;
/** grokbot22zami, with this account's OpenID token. */
function grokbot22zami(client, fetchImpl = (input, init) => fetch(input, init), now = Date.now) {
	let token;
	async function openId(fresh = false) {
		if (!fresh && token && token.until > now()) return token.value;
		const matrix = client();
		if (!matrix?.getOpenIdToken) throw new Error("Zami isn't signed in yet");
		const issued = await matrix.getOpenIdToken();
		token = {
			value: issued.access_token,
			until: now() + Math.max(0, issued.expires_in - 120) * 1e3
		};
		return token.value;
	}
	async function post(path, body) {
		for (const fresh of [false, true]) {
			const response = await fetchImpl(`${SERVICE}${path}`, {
				method: "POST",
				headers: {
					authorization: `Bearer ${await openId(fresh)}`,
					"content-type": "application/json"
				},
				body: JSON.stringify(body)
			});
			if (response.status === 401 && !fresh) continue;
			const answer = await response.json().catch(() => ({}));
			if (!response.ok || answer.ok === false) throw new Error(answer.error ?? `grokbot22zami answered HTTP ${response.status}`);
			return answer;
		}
		throw new Error("grokbot22zami didn't let this account in");
	}
	const requests = async (path = "/zami/requests", body = {}) => (await post(path, body)).requests ?? [];
	return {
		requests: () => requests(),
		recheck: (key) => requests("/zami/recheck", { key }),
		/** Registers this account's Zami push tokens, from its Matrix pushers. */
		async register() {
			const matrix = client();
			if (!matrix?.getPushers) return 0;
			const { pushers = [] } = await matrix.getPushers();
			const devices = pushers.filter((pusher) => ZAMI_APP_ID.test(pusher.app_id) && pusher.pushkey).map((pusher) => ({
				token: pusher.pushkey,
				app_id: pusher.app_id,
				name: pusher.device_display_name ?? ""
			}));
			if (!devices.length) return 0;
			return (await post("/zami/devices", { devices })).devices ?? 0;
		}
	};
}
/** Whether a request's link may be opened in 1Password. */
function opensAccessRequest(link) {
	return link.startsWith(ACCESS_REQUEST) && link.length < 2600;
}
var TORONTO_TIME = new Intl.DateTimeFormat("en-CA", {
	timeZone: "America/Toronto",
	hour: "numeric",
	minute: "2-digit",
	hour12: true
});
function host(website) {
	try {
		return new URL(website).hostname;
	} catch {
		return website;
	}
}
/** One request as the banner shows it. */
function requestView(request) {
	return {
		heading: `${request.bot.startsWith("Task slack:") ? "A Grok task bot" : request.bot || "Grok Bot"} asks 1Password for a login`,
		title: request.title,
		logins: request.logins.map((login) => [host(login.website), login.reason].filter(Boolean).join(": ")),
		expires: request.expires_at ? `Expires ${TORONTO_TIME.format(request.expires_at)}` : "",
		ended: request.state === "done" ? request.outcome || "No longer waiting" : ""
	};
}
var element$1 = (tag, className, text = "") => {
	const node = document.createElement(tag);
	node.className = className;
	if (text) node.textContent = text;
	return node;
};
/**
* Shows the waiting 1Password requests at the top of the app, and keeps them current: when Zami
* opens, when it comes back to the front (asking grokbot22zami to have Grok Bot check the request
* again, since 1Password tells Grok Bot nothing by itself), and every so often in between.
*/
function installOnePassword(options) {
	const service = grokbot22zami(options.client, options.fetch);
	const root = element$1("div", "leon-1p");
	root.setAttribute("role", "region");
	root.setAttribute("aria-label", "1Password requests");
	document.body.append(root);
	let shown = /* @__PURE__ */ new Map();
	const ended = /* @__PURE__ */ new Map();
	let timer;
	let registeredAt = 0;
	let stopped = false;
	let reading;
	function open(link) {
		const opener = options.open;
		if (opener) return opener(link);
		window.open(link, "_blank", "noopener");
		return Promise.resolve();
	}
	function render() {
		root.replaceChildren();
		for (const request of shown.values()) {
			const view = requestView(request);
			const card = element$1("section", "leon-1p-card");
			card.dataset.state = request.state;
			card.append(element$1("p", "leon-1p-heading", `🔐 ${view.heading}`));
			card.append(element$1("p", "leon-1p-title", view.title));
			for (const login of view.logins) card.append(element$1("p", "leon-1p-login", login));
			if (view.ended) card.append(element$1("p", "leon-1p-ended", view.ended));
			else {
				const actions = element$1("div", "leon-1p-actions");
				if (opensAccessRequest(request.app_link)) {
					const approve = element$1("button", "leon-1p-approve", "Approve in 1Password");
					approve.type = "button";
					approve.addEventListener("click", () => {
						approve.disabled = true;
						open(request.app_link).catch(() => options.notify("1Password didn't open on this device. Use “In a browser” instead.")).finally(() => {
							approve.disabled = false;
						});
					});
					actions.append(approve);
				}
				if (request.web_link?.startsWith("https://")) {
					const web = element$1("button", "leon-1p-web", "In a browser");
					web.type = "button";
					web.addEventListener("click", () => void open(request.web_link).catch(() => {}));
					actions.append(web);
				}
				card.append(actions);
				if (view.expires) card.append(element$1("p", "leon-1p-expires", view.expires));
			}
			root.append(card);
		}
		root.hidden = shown.size === 0;
	}
	function apply(requests) {
		const next = /* @__PURE__ */ new Map();
		const now = Date.now();
		for (const request of requests) {
			if (request.state === "pending") {
				next.set(request.key, request);
				continue;
			}
			if (!shown.has(request.key)) continue;
			const since = ended.get(request.key) ?? now;
			ended.set(request.key, since);
			if (now - since < ENDED_MS) next.set(request.key, request);
		}
		for (const key of ended.keys()) if (!next.has(key)) ended.delete(key);
		shown = next;
		render();
	}
	async function read(recheck) {
		try {
			if (Date.now() - registeredAt > REGISTER_MS) {
				await service.register();
				registeredAt = Date.now();
			}
			const waiting = [...shown.values()].filter((request) => request.state === "pending");
			if (recheck && waiting.length) {
				let latest = [];
				for (const request of waiting) latest = await service.recheck(request.key);
				apply(latest);
			} else apply(await service.requests());
		} catch {}
	}
	function schedule() {
		clearTimeout(timer);
		if (stopped) return;
		const waiting = [...shown.values()].some((request) => request.state === "pending");
		timer = setTimeout(() => void refresh(false), ended.size ? ENDED_MS : waiting ? WAITING_MS : IDLE_MS);
	}
	function refresh(recheck) {
		if (document.visibilityState === "hidden") {
			schedule();
			return Promise.resolve();
		}
		reading ??= read(recheck).finally(() => {
			reading = void 0;
			schedule();
		});
		return reading;
	}
	const onVisible = () => {
		if (document.visibilityState === "visible") refresh(true);
	};
	document.addEventListener("visibilitychange", onVisible);
	refresh(false);
	return {
		refresh: () => refresh(false),
		dispose() {
			stopped = true;
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", onVisible);
			root.remove();
		}
	};
}
var ONE_PASSWORD_STYLES = `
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
// src/project-icon.ts
var SVG_NS = "http://www.w3.org/2000/svg";
var CUBE = "M12 3 3.5 7.75v8.5L12 21l8.5-4.75v-8.5L12 3Z M3.5 7.75 12 12.5l8.5-4.75 M12 12.5V21";
var ICON_PATHS = {
	book: "M4 5c3-1.5 5.5-1 8 1v14c-2.5-2-5-2.5-8-1V5Zm16 0c-3-1.5-5.5-1-8 1v14c2.5-2 5-2.5 8-1V5Z",
	briefcase: "M3 8h18v12H3z M8 8V4h8v4 M3 13h18 M10 13v2h4v-2",
	calendar: "M4 6h16v14H4z M8 4v4 M16 4v4 M4 10h16 M8 14h2 M14 14h2",
	code: "m8 7-5 5 5 5m8-10 5 5-5 5m-2-13-4 16",
	flag: "M5 21V4m0 1c5-4 9 4 14 0v9c-5 4-9-4-14 0",
	globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0c-4 3.5-4 14.5 0 18 4-3.5 4-14.5 0-18ZM3 12h18",
	home: "m3 10 9-7 9 7 M5 9v12h14V9 M9 21v-7h6v7",
	rocket: "M9 16c-1-1-2-2-3-2 1-3 2-5 5-7 4-3 8-3 9-3 0 1 0 5-3 9-2 3-4 4-7 5 0-1-1-2-1-2Zm0-6H5l-2 4 3 1m8 0v4l-4 2-1-3m6-8h.01M7 18l-3 2 1-3",
	star: "m12 3 2.75 5.5 6.25.9-4.5 4.35 1.05 6.15L12 17l-5.55 2.9 1.05-6.15L3 9.4l6.25-.9L12 3Z",
	target: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 5h.01"
};
function projectIcon(appearance, emojiForShortcode) {
	const icon = appearance?.icon ?? "";
	const shortcode = /^:([\w+-]+):$/.exec(icon)?.[1];
	const emoji = shortcode ? emojiForShortcode?.(shortcode) : /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(icon) ? icon : void 0;
	if (emoji) {
		const element = document.createElement("span");
		element.className = "leon-project-icon leon-project-emoji";
		element.setAttribute("aria-hidden", "true");
		element.textContent = emoji;
		return element;
	}
	const svg = document.createElementNS(SVG_NS, "svg");
	svg.classList.add("leon-project-icon");
	svg.setAttribute("aria-hidden", "true");
	svg.setAttribute("viewBox", "0 0 24 24");
	svg.setAttribute("fill", "none");
	svg.setAttribute("stroke", "currentColor");
	svg.setAttribute("stroke-width", "2");
	svg.setAttribute("stroke-linecap", "round");
	svg.setAttribute("stroke-linejoin", "round");
	const shape = icon.replace(/^icon[-_]?/i, "").toLowerCase();
	if ((!icon || shape === "cube") && appearance?.color) svg.style.setProperty("--leon-project-color", appearance.color);
	const path = document.createElementNS(SVG_NS, "path");
	path.setAttribute("d", Object.hasOwn(ICON_PATHS, shape) ? ICON_PATHS[shape] : CUBE);
	svg.append(path);
	return svg;
}
// src/slack-avatar.ts
var BRIDGE_ACCOUNT_DATA = "com.beeper.bridge_state";
function record(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value) ? value : void 0;
}
function slackAccountAvatar(accountData, roomBridges) {
	const room = roomBridges.find(({ content }) => isSlackProtocol(record(content.protocol)?.id));
	const bridgeName = room?.content["com.beeper.bridge_name"];
	const receiver = record(room?.content.channel)?.["fi.mau.receiver"];
	const network = record(room?.content.network)?.id;
	const accounts = Object.entries(record(record(accountData)?.bridges) ?? {}).flatMap(([name, value]) => {
		const bridge = record(value);
		if (typeof bridgeName === "string" && name !== bridgeName) return [];
		if (!isSlackProtocol(name) && !isSlackProtocol(record(bridge?.bridgeState)?.bridgeType)) return [];
		return Object.entries(record(bridge?.remoteState) ?? {}).flatMap(([id, value]) => {
			const account = record(value);
			if (!account || account.state_event === "LOGGED_OUT" || account.state_event === "UNCONFIGURED") return [];
			return [{
				id,
				avatar: record(account.remote_profile)?.avatar
			}];
		});
	});
	const exact = accounts.filter(({ id }) => id === receiver);
	const workspace = typeof network === "string" ? network.toUpperCase() : null;
	const matches = exact.length || typeof receiver === "string" && /^T[A-Z0-9]+-/i.test(receiver) ? exact : accounts.filter(({ id }) => !workspace || id.toUpperCase().split("-")[0] === workspace);
	const avatar = matches.length === 1 ? matches[0]?.avatar : void 0;
	return typeof avatar === "string" && avatar.startsWith("mxc://") ? avatar : null;
}
// src/task-summary.ts
var ROOM = "data-leon-task";
var SUMMARY = "data-leon-task-summary";
var TITLE = "data-leon-task-title";
var SYNC_BOT = /^(?:slack22linear|Linear Sync)(?: \(bot\))?$/i;
function findIntro({ timeline, channel, identifier }, rooms) {
	const room = rooms.getRoom(channel.id);
	if (!room) return;
	const label = `${identifier.toUpperCase()}:`;
	for (const row of timeline.querySelectorAll(":scope > [data-row-index] > [data-sender]")) {
		const body = row.querySelector(".message-body");
		const title = body?.querySelector("a[href]");
		if (!title?.textContent?.trimStart().startsWith(label) || !body?.textContent?.trimStart().startsWith(label) || linearIssueIdentifier(title.getAttribute("href") ?? "") !== identifier) continue;
		const member = room.getMember(row.getAttribute("data-sender") ?? "");
		if (SYNC_BOT.test((member?.rawDisplayName || member?.name || "").trim())) return {
			row,
			title
		};
	}
}
function installTaskSummary(rooms) {
	let active;
	let intro;
	function refresh() {
		const next = active && findIntro(active, rooms);
		if (intro?.row !== next?.row || intro?.title !== next?.title) {
			intro?.row.removeAttribute(SUMMARY);
			intro?.title.removeAttribute(TITLE);
			next?.row.setAttribute(SUMMARY, "");
			next?.title.setAttribute(TITLE, "");
			intro = next;
		}
		active?.timeline.toggleAttribute(ROOM, Boolean(active.channel.issue || next));
	}
	const observer = new MutationObserver(refresh);
	return {
		refresh,
		setRoom(timeline, channel) {
			const identifier = channel && issueChannel(channel.name)?.identifier;
			const next = timeline && channel && identifier ? {
				timeline,
				channel,
				identifier
			} : void 0;
			if (active?.timeline !== next?.timeline) {
				observer.disconnect();
				active?.timeline.removeAttribute(ROOM);
				if (next) observer.observe(next.timeline, {
					childList: true,
					subtree: true,
					attributes: true,
					attributeFilter: ["href", "data-sender"]
				});
			}
			active = next;
			refresh();
		}
	};
}
var SUMMARY_ROW = `[${ROOM}] [${SUMMARY}]`;
var SUMMARY_CONTENT = `${SUMMARY_ROW} > .swipe-shift > .min-w-0`;
var TASK_SUMMARY_STYLES = `
[${ROOM}] > .px-4.pb-4:has(> .rounded-full + h3 + p),
[${ROOM}] > [data-row-index]:has(> [${SUMMARY}]) > .my-4:first-child,
${SUMMARY_ROW} > .swipe-shift > .w-10,
${SUMMARY_CONTENT} > .items-baseline,
${SUMMARY_CONTENT} > span.absolute.pointer-events-none {
  display: none;
}
${SUMMARY_ROW} {
  padding-block: .75rem 1.125rem;
}
${SUMMARY_CONTENT} > .contents > .other-bubble {
  display: contents;
}
${SUMMARY_CONTENT} .message-body {
  max-inline-size: 72ch;
  color: var(--zam-text-primary);
  font-size: 1rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
${SUMMARY_CONTENT} [${TITLE}] {
  color: var(--zam-text-primary);
  font-size: 1.25em;
  font-weight: 650;
}
`;
// src/index.ts
var BRIDGE_EVENTS = ["m.bridge", "uk.half-shot.bridge"];
var ROOM_METADATA = /* @__PURE__ */ new Set([...BRIDGE_EVENTS, "m.room.name"]);
var REGION = (name) => `[data-zam-region="${name}"]`;
var NATIVE_TIMELINE = `${REGION("timeline")}:not(.leon-home)`;
var NATIVE_MORE = ":scope > button[aria-haspopup=\"menu\"][aria-expanded]:not(.leon-menu)";
var PRIORITIES = [
	"No priority",
	"Urgent priority",
	"High priority",
	"Medium priority",
	"Low priority"
];
function readBridges(matrix, roomId) {
	return BRIDGE_EVENTS.flatMap((type) => matrix.listState(roomId, type));
}
function readRooms(matrix, clientModule) {
	return clientModule.getRooms().flatMap((room) => {
		if (room.isSpaceRoom()) return [];
		const bridges = readBridges(matrix, room.roomId);
		if (!bridges.length) return [];
		return [{
			roomId: room.roomId,
			name: room.name,
			issueMetadata: matrix.getAccountData(LINEAR_ISSUE_ACCOUNT_DATA, room.roomId),
			projectMetadata: matrix.getAccountData(PROJECT_APPEARANCE_ACCOUNT_DATA, room.roomId),
			bridges,
			archived: Object.hasOwn(room.tags ?? {}, "m.lowpriority")
		}];
	});
}
function element(tag, className, label) {
	const node = document.createElement(tag);
	node.className = className;
	if (label) node.textContent = label;
	return node;
}
function button(className, label, action) {
	const node = element("button", className, label);
	node.type = "button";
	node.addEventListener("click", action);
	return node;
}
function issuePriorityIcon(priority) {
	const icon = element("span", "leon-issue-priority", priority === 1 ? "!" : void 0);
	icon.dataset.priority = priority === null ? "unknown" : String(priority);
	if (priority !== 1) icon.append(element("span", ""), element("span", ""), element("span", ""));
	return icon;
}
function makeSwitcher(currentMode, setMode) {
	let anchor = null;
	let popup = null;
	let press = null;
	let suppressClickUntil = 0;
	const listeners = new AbortController();
	const options = {
		capture: true,
		signal: listeners.signal
	};
	function cancelPress() {
		clearTimeout(press?.timer);
		press = null;
	}
	function close(restoreFocus = false) {
		if (!popup) return;
		popup.remove();
		popup = null;
		anchor?.setAttribute("aria-expanded", "false");
		if (restoreFocus) anchor?.focus();
	}
	function show() {
		if (!anchor?.isConnected || popup) return;
		popup = element("div", "leon-switcher");
		popup.setAttribute("role", "menu");
		popup.setAttribute("aria-label", "Interface");
		for (const [mode, label] of [["leon", "Leon workspace"], ["zami", "Original Zami"]]) {
			const item = button("leon-menu-item", label, () => {
				close();
				setMode(mode);
				anchor?.focus();
			});
			item.setAttribute("role", "menuitemradio");
			item.setAttribute("aria-checked", String(currentMode() === mode));
			popup.append(item);
		}
		document.body.append(popup);
		const rect = anchor.getBoundingClientRect();
		popup.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - popup.offsetWidth - 8))}px`;
		popup.style.top = `${Math.max(8, Math.min(rect.bottom + 6, innerHeight - popup.offsetHeight - 8))}px`;
		anchor.setAttribute("aria-expanded", "true");
		popup.querySelector("[aria-checked=\"true\"]")?.focus();
	}
	document.addEventListener("pointerdown", (event) => {
		cancelPress();
		const target = event.target instanceof Node ? event.target : null;
		if (popup && !popup.contains(target)) close();
		if (!anchor?.contains(target) || event.button !== 0) return;
		suppressClickUntil = 0;
		press = {
			x: event.clientX,
			y: event.clientY,
			id: event.pointerId,
			timer: setTimeout(() => {
				suppressClickUntil = performance.now() + 1e3;
				show();
			}, 500)
		};
	}, options);
	document.addEventListener("pointermove", (event) => {
		if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) cancelPress();
	}, options);
	document.addEventListener("pointerup", (event) => {
		if (press?.id !== event.pointerId) return;
		if (popup) suppressClickUntil = performance.now() + 1e3;
		cancelPress();
	}, options);
	document.addEventListener("pointercancel", cancelPress, options);
	document.addEventListener("click", (event) => {
		if (!(event.target instanceof Node) || !anchor?.contains(event.target) || performance.now() >= suppressClickUntil) return;
		event.preventDefault();
		event.stopImmediatePropagation();
	}, options);
	document.addEventListener("contextmenu", (event) => {
		if (!(event.target instanceof Node) || !anchor?.contains(event.target)) return;
		event.preventDefault();
		cancelPress();
		suppressClickUntil = performance.now() + 1e3;
		show();
	}, options);
	document.addEventListener("keydown", (event) => {
		if (event.shiftKey && event.key === "F10" && event.target instanceof Node && anchor?.contains(event.target)) {
			event.preventDefault();
			show();
		} else if (popup && event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			close(true);
		} else if (popup && ["ArrowDown", "ArrowUp"].includes(event.key)) {
			const items = [...popup.querySelectorAll("button")];
			const step = event.key === "ArrowDown" ? 1 : -1;
			items[(items.findIndex((item) => item === document.activeElement) + step + items.length) % items.length]?.focus();
			event.preventDefault();
		} else if (popup && event.key === "Tab") close(true);
	}, options);
	return {
		show,
		attach(next) {
			if (next === anchor) return;
			cancelPress();
			close();
			anchor?.removeAttribute("data-leon-switch-anchor");
			anchor?.removeAttribute("aria-haspopup");
			anchor?.removeAttribute("aria-expanded");
			anchor = next;
			anchor?.setAttribute("data-leon-switch-anchor", "");
			anchor?.setAttribute("aria-haspopup", "menu");
			anchor?.setAttribute("aria-expanded", "false");
		},
		dispose() {
			this.attach(null);
			listeners.abort();
		}
	};
}
function install(zam, zami, { rooms, ui, closeSidebar, auth, clientModule, avatar, messageModule, mxcToHttp, notifications, t, parseMatrixLink, emojiForShortcode }) {
	const state = rooms.roomsState;
	let mode = zam.storage.get("view") === "zami" ? "zami" : "leon";
	let day = projectDay();
	let data = workspace([], day);
	let activeAccount = null;
	let registeredHome = null;
	let dayEnd;
	let client;
	let homeProfile;
	let followToday = true;
	let homeVisit = 0;
	let previousRoom = null;
	let selectedProject = null;
	let projectsExpanded = zam.storage.get("projectsExpanded") === true;
	let collapsed = false;
	let stopped = false;
	let queued = false;
	let refresh = true;
	let savedRooms;
	let roomsToSave;
	let saveTimer;
	let savedText;
	let app = null;
	let main = null;
	let nativeRail = null;
	let nativeList = null;
	let sidebar = null;
	let header = null;
	let timeline = null;
	let composer = null;
	let hiddenMenu = null;
	let mobile = ui.isMobile;
	let lastRail;
	let lastLists;
	let lastHomeTasks;
	let lastChatHeading;
	let markedReady = false;
	const accountAvatar = zami.patch.after(clientModule, "getOwnAvatarUrl", () => {
		if (homeProfile && homeProfile.userId === auth.userId) return homeProfile.avatarUrl ?? void 0;
	});
	const messageAvatar = zami.patch.after(clientModule, "getMemberAvatar", (_, [room, userId]) => {
		if (homeProfile?.roomId === room.roomId && homeProfile.userId === userId && userId === auth.userId) return homeProfile.avatarUrl ?? void 0;
	});
	const resolveIssue = (url, label) => issueForLink(url, label, data, (href) => parseMatrixLink?.(href), (id) => Boolean(clientModule.getRoom(id)));
	const preview = typeof clientModule.getUrlPreview === "function" ? zami.patch.instead(clientModule, "getUrlPreview", ([url], original) => isMatrixPreview(url) || resolveIssue(url, "") ? Promise.resolve(null) : original(url)) : void 0;
	const roomNameToken = "LEON_ROOM_NAME";
	const chatPresentation = installChatPresentation(resolveIssue, composerPlaceholder(t("messageInput.message", { roomName: roomNameToken }), roomNameToken), (room, userId) => clientModule.getMemberAvatar(room, userId), (target, props) => zami.ui.render(target, avatar, props));
	const onePassword = installOnePassword({
		client: () => zam.unsafe.getClient() ?? null,
		open: zami.native?.available() ? (link) => zami.native.reactNative("Linking", "openURL", link) : void 0,
		notify: (message) => zami.ui.toast?.(message)
	});
	const taskSummary = installTaskSummary(clientModule);
	const rail = element("nav", "leon-rail");
	rail.setAttribute("aria-label", "Linear projects");
	const projectRows = element("div", "leon-project-rows");
	projectRows.id = "leon-project-rows";
	const railToggle = button("leon-rail-toggle", "", () => {
		projectsExpanded = !projectsExpanded;
		updateRailExpansion();
		zam.storage.set("projectsExpanded", projectsExpanded);
	});
	railToggle.setAttribute("aria-controls", projectRows.id);
	const chevrons = element("span", "leon-rail-chevrons");
	chevrons.setAttribute("aria-hidden", "true");
	railToggle.append(chevrons);
	rail.append(railToggle, projectRows);
	updateRailExpansion();
	const list = element("section", "leon-list");
	const placeholder = element("section", "leon-placeholder");
	const fallbackHeader = element("div", "leon-placeholder-header");
	fallbackHeader.append(element("h2", "", "Home"));
	const chatHeading = element("h2", "leon-chat-heading");
	const status = element("p", "leon-status");
	status.setAttribute("role", "status");
	placeholder.append(fallbackHeader, status);
	const home = element("section", "leon-home");
	home.setAttribute("aria-label", AWAITING);
	const homeTasks = element("div", "leon-home-tasks");
	const taskList = element("ul", "leon-home-task-list");
	const emptyTasks = element("p", "leon-empty", "No issues awaiting Leon");
	homeTasks.append(element("h3", "leon-home-title", AWAITING), taskList, emptyTasks);
	home.append(homeTasks);
	const moreOptions = element("div", "leon-home-more-options");
	moreOptions.id = "leon-home-more-options";
	moreOptions.popover = "auto";
	const more = button("leon-home-more", "…", () => {
		if (!header || moreOptions.matches(":popover-open")) return;
		const options = [...header.querySelectorAll(":scope > button[title]")].filter((action) => action !== menu && action !== hiddenMenu && action !== more && action.title !== t("messageArea.searchMessages") && !action.querySelector(":is(.lucide-phone, .lucide-maximize-2)")).map((action) => {
			const option = button("leon-menu-item", action.title, () => {
				moreOptions.hidePopover();
				action.click();
			});
			option.disabled = action.disabled;
			return option;
		});
		moreOptions.replaceChildren(...options);
		const { right, bottom } = more.getBoundingClientRect();
		moreOptions.style.left = `${Math.max(8, right - 220)}px`;
		moreOptions.style.top = `${bottom + 6}px`;
	});
	more.title = t("messageArea.moreRoomOptions");
	more.setAttribute("aria-label", more.title);
	more.setAttribute("popovertarget", moreOptions.id);
	const menu = button("leon-menu", "", () => {
		if (ui.isMobile) ui.leftOpen = !ui.leftOpen;
		else if (mode === "leon") {
			collapsed = !collapsed;
			render();
		} else switcher.show();
	});
	menu.title = "Open room list. Hold to switch interface.";
	const menuIcon = element("span", "leon-menu-icon");
	menuIcon.setAttribute("aria-hidden", "true");
	const badge = element("span", "leon-badge");
	badge.hidden = true;
	badge.setAttribute("aria-hidden", "true");
	menu.append(menuIcon, badge);
	function selectMode(next) {
		if (next === mode) return;
		mode = next;
		zam.storage.set("view", mode);
		if (mode === "leon") {
			resetLanding();
			schedule(true);
		}
		registerHome();
		render();
	}
	const switcher = makeSwitcher(() => mode, selectMode);
	function sidebarNeedsHistory() {
		return ui.sidebar === "pinned" || ui.sidebar === "notifications";
	}
	function resetLanding() {
		if (mode === "leon" && sidebarNeedsHistory()) closeSidebar?.();
		previousRoom = state.activeRoomId;
		followToday = true;
		homeVisit++;
		selectedProject = null;
		collapsed = false;
	}
	function openRoom(id) {
		if (state.activeSpaceId !== null) rooms.setActiveSpace(null);
		if (state.activeRoomId !== id || state.showInbox || state.showSpaceHome || state.draftDm || ui.callViewRoomId === id) rooms.setActiveRoom(id);
		else if (ui.isMobile) ui.leftOpen = false;
		previousRoom = id;
	}
	function openHome() {
		resetLanding();
		if (data.today) openRoom(data.today.id);
		else if (ui.isMobile) ui.leftOpen = false;
		render();
	}
	function choose(channel, isProject) {
		selectedProject = isProject ? channel.id : null;
		followToday = false;
		openRoom(channel.id);
		render();
	}
	function projectOpenInHome(roomId) {
		const project = data.today;
		if (project?.id === roomId && state.activeRoomId === roomId && !state.showInbox && !state.showSpaceHome && !state.draftDm && mode === "leon" && followToday && composer?.isConnected && !stopped) return project;
	}
	function followHomeSend(roomId, content, sent) {
		if (!projectOpenInHome(roomId) || content.msgtype !== "m.text") return;
		const relation = content["m.relates_to"];
		if (relation?.rel_type === "m.thread" || relation?.rel_type === "m.replace") return;
		const visit = homeVisit;
		const sendingAccount = auth.userId;
		const sendingClient = zam.unsafe.getClient();
		sent.then(() => {
			if (homeVisit !== visit || auth.userId !== sendingAccount || zam.unsafe.getClient() !== sendingClient) return;
			const project = projectOpenInHome(roomId);
			if (!project) return;
			const history = timeline;
			choose(project, true);
			if (history?.isConnected) history.scrollTop = history.scrollHeight;
		}, () => {}).catch((error) => console.error("[leon] Failed to open today's chat after send", error));
	}
	const homeSend = messageModule && typeof messageModule.sendEventContent === "function" ? zami.patch.after(messageModule, "sendEventContent", (sent, [roomId, content]) => followHomeSend(roomId, content, sent)) : void 0;
	const queuedHomeSend = typeof clientModule.sendOutboxMessage === "function" ? zami.patch.after(clientModule, "sendOutboxMessage", (sent, [roomId, content]) => followHomeSend(roomId, content, sent)) : void 0;
	function registerHome() {
		const home = zami.app.home;
		if (!home) return;
		if (mode !== "leon") {
			if (registeredHome !== "") home.clear();
			registeredHome = "";
			return;
		}
		if (!data.today || projectDay() !== day) return;
		if (dayEnd?.day !== day) dayEnd = {
			day,
			at: projectDayEnd()
		};
		const until = dayEnd.at;
		const key = `${activeAccount} ${data.today.id} ${until}`;
		if (key !== registeredHome && home.set({
			roomId: data.today.id,
			until
		})) registeredHome = key;
	}
	function updateNavigation() {
		const id = state.activeRoomId;
		if (id !== null && id !== previousRoom && data.channels.has(id) && (!followToday || data.today?.id === previousRoom)) {
			followToday = false;
			selectedProject = data.projects.some((project) => project.id === id) ? id : null;
		}
		if (followToday && id !== null && id === data.today?.id && sidebarNeedsHistory()) {
			followToday = false;
			selectedProject = id;
		}
		const activeSlack = id !== null && data.channels.has(id) && !state.showInbox && !state.draftDm;
		if (data.today && (followToday || !activeSlack)) {
			if (!followToday) resetLanding();
			if (id !== data.today.id || !activeSlack || state.activeSpaceId !== null) openRoom(data.today.id);
		}
		previousRoom = state.activeRoomId;
	}
	function projectTitle(channel) {
		return channel.id === data.today?.id ? "Today" : projectLabel(channel.name);
	}
	function updateRailExpansion() {
		const label = projectsExpanded ? "Collapse project names" : "Expand project names";
		rail.toggleAttribute("data-expanded", projectsExpanded);
		railToggle.setAttribute("aria-expanded", String(projectsExpanded));
		railToggle.setAttribute("aria-label", label);
		railToggle.title = label;
	}
	function renderRail(project) {
		const signature = JSON.stringify([
			followToday,
			project?.id,
			data.projects,
			data.today?.id
		]);
		if (signature === lastRail) return;
		const home = button("leon-project", "", openHome);
		home.append(projectIcon({
			icon: "home",
			color: null
		}, emojiForShortcode), element("span", "leon-project-name", "Home"));
		home.setAttribute("aria-label", "Home");
		home.title = "Home";
		home.setAttribute("aria-pressed", String(followToday));
		const rows = [home];
		for (const entry of data.projects) {
			const title = projectTitle(entry);
			const item = button("leon-project", "", () => choose(entry, true));
			item.append(projectIcon(entry.project, emojiForShortcode), element("span", "leon-project-name", title));
			item.setAttribute("aria-label", title);
			item.title = title;
			item.setAttribute("aria-pressed", String(project?.id === entry.id));
			rows.push(item);
		}
		projectRows.replaceChildren(...rows);
		lastRail = signature;
	}
	function channelButton(row, isProject) {
		const item = button("leon-channel", "", () => choose(row, isProject));
		if (row.issue) {
			const { title, priority, statusName, statusType, statusColor } = row.issue;
			const priorityLabel = PRIORITIES[priority ?? -1] ?? "Priority unavailable";
			item.classList.add("leon-issue");
			item.title = title;
			item.setAttribute("aria-label", `${title}, ${priorityLabel}, ${statusName}`);
			const priorityIcon = issuePriorityIcon(priority);
			priorityIcon.setAttribute("aria-hidden", "true");
			item.append(priorityIcon, issueStatusIcon(statusType, statusColor), element("span", "leon-issue-title", title));
		} else item.textContent = `#${row.name}`;
		if (state.activeRoomId === row.id) item.setAttribute("aria-current", "true");
		return item;
	}
	function isUnread(roomId) {
		const room = clientModule.getRoom(roomId);
		if (!room) return false;
		const { unread, highlight } = clientModule.getRoomUnreadInfo(room);
		return unread || highlight > 0 || notifications.hasLoudInRoom(roomId) || clientModule.roomHasThreadUnread(room);
	}
	function renderLists(project) {
		const unread = [];
		const read = [];
		if (!project) for (const row of data.awaiting) (isUnread(row.id) ? unread : read).push(row);
		const signature = JSON.stringify([
			project,
			unread,
			read,
			state.activeRoomId
		]);
		if (signature === lastLists) return;
		const title = element("h2", "leon-list-title", project ? "Project channel" : AWAITING);
		const scroll = element("div", "leon-list-scroll");
		if (project) scroll.append(channelButton(project, true));
		else for (const [label, rows] of [["Unread", unread], ["Read", read]]) {
			const group = element("section", "leon-list-group");
			group.setAttribute("aria-label", label);
			group.append(element("h3", "leon-list-group-title", label));
			for (const row of rows) group.append(channelButton(row, false));
			if (!rows.length) group.append(element("p", "leon-empty", `No ${label.toLowerCase()} issues`));
			scroll.append(group);
		}
		const scrollTop = list.lastElementChild?.scrollTop ?? 0;
		list.replaceChildren(title, scroll);
		scroll.scrollTop = scrollTop;
		lastLists = signature;
	}
	function renderHomeTasks() {
		const signature = JSON.stringify(data.awaiting);
		if (lastHomeTasks === signature) return;
		taskList.replaceChildren(...data.awaiting.map((entry) => {
			const item = element("li", "");
			item.append(channelButton(entry, false));
			return item;
		}));
		taskList.hidden = data.awaiting.length === 0;
		emptyTasks.hidden = data.awaiting.length > 0;
		lastHomeTasks = signature;
	}
	function renderChatHeader(chat, atHome) {
		const task = !atHome && chat ? issueChannel(chat.name) : void 0;
		const identifier = task?.identifier.toUpperCase();
		const details = task ? chat?.issue : void 0;
		const roomTitle = atHome ? "Home" : chat?.project ? projectTitle(chat) : void 0;
		const title = task ? issueTitle(details, task.slug) || identifier : roomTitle;
		if (!header || !title) {
			chatHeading.remove();
			return;
		}
		const appearance = atHome ? void 0 : chat?.project;
		const signature = JSON.stringify([
			title,
			appearance,
			identifier,
			details
		]);
		if (signature !== lastChatHeading) {
			chatHeading.title = title;
			chatHeading.toggleAttribute("data-leon-issue", Boolean(identifier));
			chatHeading.replaceChildren(element("span", "leon-issue-title", title));
			if (identifier) {
				const priority = details?.priority ?? null;
				const priorityIcon = issuePriorityIcon(priority);
				priorityIcon.title = PRIORITIES[priority ?? -1] ?? "Priority unavailable";
				priorityIcon.setAttribute("role", "img");
				priorityIcon.setAttribute("aria-label", priorityIcon.title);
				const statusName = details?.statusName ?? "Status unavailable";
				const status = element("span", "leon-issue-title", statusName);
				status.title = statusName;
				const metadata = element("span", "leon-chat-issue-meta");
				metadata.append(element("span", "leon-chat-issue-id", identifier), priorityIcon, issueStatusIcon(details?.statusType, details?.statusColor), status);
				chatHeading.prepend(metadata);
			} else if (appearance) chatHeading.prepend(projectIcon(appearance, emojiForShortcode));
			lastChatHeading = signature;
		}
		if (chatHeading.previousElementSibling !== menu) menu.after(chatHeading);
	}
	function bindApp() {
		const next = document.querySelector(REGION("app"));
		if (next !== app) {
			resetApp();
			app = next;
		}
		main = app?.querySelector(":scope > main") ?? null;
		nativeRail = app?.querySelector(REGION("space-sidebar")) ?? null;
		nativeList = app?.querySelector(REGION("room-list")) ?? null;
		const nextSidebar = nativeRail?.parentElement?.parentElement ?? null;
		if (sidebar !== nextSidebar) sidebar?.removeAttribute("data-leon-sidebar");
		sidebar = nextSidebar;
		mobile = ui.isMobile;
	}
	function resetApp() {
		taskSummary.setRoom(null);
		chatPresentation.setMessageRoom(null, null, state.roomsTick);
		app?.removeAttribute("data-leon-mounted");
		app?.removeAttribute("data-leon-ready");
		app?.removeAttribute("data-leon-home");
		app?.removeAttribute("data-leon-collapsed");
		app?.removeAttribute("data-zami-launch-skip");
		sidebar?.removeAttribute("data-leon-sidebar");
		hiddenMenu?.removeAttribute("data-leon-hidden");
		hiddenMenu = null;
		rail.remove();
		list.remove();
		placeholder.remove();
		home.remove();
		more.remove();
		moreOptions.remove();
		menu.remove();
		chatHeading.remove();
		switcher.attach(null);
	}
	function render() {
		const custom = mode === "leon";
		const atHome = custom && followToday;
		const activeRoomId = state.activeRoomId;
		const chat = custom && activeRoomId !== null && !state.showInbox && !state.draftDm && (!followToday || data.today?.id === activeRoomId) ? data.channels.get(activeRoomId) : void 0;
		updateHomeProfile(custom && selectedProject === null ? auth.userId : null, chat?.id ?? null);
		bindApp();
		if (!app || !main || !nativeRail || !nativeList) {
			resetApp();
			return;
		}
		header = main.querySelector(REGION("room-header"));
		timeline = main.querySelector(NATIVE_TIMELINE);
		composer = atHome ? timeline?.parentElement?.querySelector(REGION("composer")) ?? null : null;
		if (atHome && ui.sidebar === "search") closeSidebar?.();
		const originalLabel = t("common.openRoomList");
		const escapedLabel = CSS.escape(originalLabel);
		const nativeMenu = mobile ? (header ?? main).querySelector(`button[title="${escapedLabel}"], button[aria-label="${escapedLabel}"]:not(.leon-menu)`) : null;
		const hasChat = Boolean(chat && (!atHome || header && timeline));
		const nativeToHide = custom && nativeMenu ? nativeMenu : null;
		if (hiddenMenu !== nativeToHide) {
			hiddenMenu?.removeAttribute("data-leon-hidden");
			hiddenMenu = nativeToHide;
			hiddenMenu?.setAttribute("data-leon-hidden", "");
		}
		if (custom) {
			if (rail.nextElementSibling !== nativeRail) nativeRail.before(rail);
			if (list.nextElementSibling !== nativeList) nativeList.before(list);
			const project = data.projects.find(({ id }) => id === selectedProject);
			renderRail(project);
			renderLists(project);
			if (!hasChat) {
				if (placeholder.parentNode !== main) main.append(placeholder);
				const message = data.today ? "Opening Today…" : auth.syncState === "SYNCING" ? `Waiting for #project-${day} to appear in Beeper.` : `Looking for #project-${day} in Beeper…`;
				if (status.textContent !== message) status.textContent = message;
			} else placeholder.remove();
			const chatHeader = header ?? nativeMenu?.parentElement;
			const mount = hasChat ? chatHeader ?? main : fallbackHeader;
			if (menu.parentNode !== mount) mount.prepend(menu);
			menu.classList.toggle("leon-menu-overlay", hasChat && !chatHeader);
			switcher.attach(menu);
			const count = data.awaiting.length;
			const badgeText = count > 0 ? String(count) : "";
			if (badge.textContent !== badgeText) badge.textContent = badgeText;
			badge.hidden = count === 0;
			menu.setAttribute("aria-label", count > 0 ? `Open room list, ${count} ${AWAITING}` : originalLabel);
		} else {
			rail.remove();
			list.remove();
			placeholder.remove();
			badge.hidden = true;
			if (nativeMenu) {
				menu.remove();
				switcher.attach(nativeMenu);
			} else {
				const mount = mobile ? main : nativeRail;
				if (menu.parentNode !== mount) mount.prepend(menu);
				menu.classList.toggle("leon-menu-overlay", mobile);
				menu.setAttribute("aria-label", mobile ? originalLabel : "Switch interface");
				switcher.attach(menu);
			}
		}
		if (atHome) {
			renderHomeTasks();
			const next = hasChat ? timeline : status;
			if (next && home.nextElementSibling !== next) next.before(home);
			if (hasChat && composer) home.dataset.zamRegion = "timeline";
			else home.removeAttribute("data-zam-region");
		} else home.remove();
		if (atHome && hasChat && header && !header.querySelector(NATIVE_MORE)) {
			if (more.parentNode !== header) header.append(more, moreOptions);
		} else {
			more.remove();
			moreOptions.remove();
		}
		renderChatHeader(hasChat ? chat : void 0, atHome && hasChat);
		taskSummary.setRoom(timeline, atHome ? void 0 : chat);
		chatPresentation.setMessageRoom(hasChat && chat ? clientModule.getRoom(chat.id) : null, auth.userId, state.roomsTick);
		if (sidebar?.parentElement === app) sidebar.dataset.leonSidebar = "";
		app.toggleAttribute("data-leon-ready", hasChat);
		app.toggleAttribute("data-zami-launch-skip", custom && !(atHome && hasChat && composer));
		if (!markedReady && hasChat && (!atHome || composer)) {
			markedReady = true;
			try {
				performance.mark("leon:ready");
			} catch {}
		}
		app.toggleAttribute("data-leon-home", atHome);
		app.toggleAttribute("data-leon-collapsed", custom && !mobile && collapsed);
		app.toggleAttribute("data-leon-mounted", custom);
	}
	function updateHomeProfile(userId, roomId) {
		if (!userId) {
			if (homeProfile) {
				homeProfile = void 0;
				state.roomsTick++;
			}
			return;
		}
		const bridgeRoomId = roomId ?? data.today?.id;
		const avatarMxc = client?.getUserId() === userId ? slackAccountAvatar(zam.matrix.getAccountData(BRIDGE_ACCOUNT_DATA), bridgeRoomId ? readBridges(zam.matrix, bridgeRoomId) : []) : null;
		const avatarUrl = avatarMxc ? mxcToHttp?.(avatarMxc) ?? null : null;
		if (homeProfile?.userId === userId && homeProfile.roomId === roomId && homeProfile.avatarUrl === avatarUrl) return;
		homeProfile = {
			userId,
			roomId,
			avatarUrl
		};
		state.roomsTick++;
	}
	function onAccountData(event) {
		const type = event.getType();
		if (type === "ai.leonsilicon.linear.issue" || type === "ai.leonsilicon.linear.project" || type === "ai.leonsilicon.linear.project_visibility") schedule(true);
		else if (type === "com.beeper.bridge_state") schedule();
	}
	function onState(event) {
		const type = event.getType();
		if (ROOM_METADATA.has(type)) schedule(true);
		if (type === "m.room.member" && event.getRoomId() === state.activeRoomId) queueMicrotask(() => {
			if (stopped) return;
			chatPresentation.refreshMessages();
			taskSummary.refresh();
		});
	}
	function onTags() {
		schedule(true);
	}
	function update() {
		queued = false;
		if (stopped) return;
		const currentClient = zam.unsafe.getClient();
		if (currentClient !== client) {
			client?.off("RoomState.events", onState);
			client?.off("Room.tags", onTags);
			client?.off("accountData", onAccountData);
			client?.off("Room.accountData", onAccountData);
			client = currentClient;
			client?.on("RoomState.events", onState);
			client?.on("Room.tags", onTags);
			client?.on("accountData", onAccountData);
			client?.on("Room.accountData", onAccountData);
			refresh = true;
		}
		if (auth.userId !== activeAccount) {
			activeAccount = auth.userId;
			data = workspace([], day);
			resetLanding();
			refresh = true;
		}
		if (refresh) {
			let bridgedRooms = activeAccount ? readRooms(zam.matrix, clientModule) : [];
			let visibilityData = activeAccount ? zam.matrix.getAccountData(PROJECT_VISIBILITY_ACCOUNT_DATA) : null;
			if (activeAccount && clientModule.isRoomListFromCache?.()) {
				if (savedRooms?.account !== activeAccount) savedRooms = readLaunchWorkspace(zam.storage, activeAccount);
				if (savedRooms) {
					bridgedRooms = withSavedRooms(bridgedRooms, savedRooms.rooms, savedRoomNow);
					visibilityData ??= savedRooms.visibility;
				}
			} else if (activeAccount && (auth.syncState === "SYNCING" || auth.syncState === "PREPARED")) saveRoomsSoon({
				account: activeAccount,
				rooms: bridgedRooms,
				visibility: visibilityData
			});
			data = workspace(bridgedRooms, day, readProjectVisibility(visibilityData));
			chatPresentation.refreshIssues();
			if (selectedProject && !data.projects.some(({ id }) => id === selectedProject)) selectedProject = null;
			refresh = false;
		}
		if (mode === "leon") updateNavigation();
		registerHome();
		render();
	}
	/** What Zami's saved room list holds of a room the workspace was saved with. */
	function savedRoomNow(roomId) {
		if (!clientModule.getRoom(roomId)) return null;
		return {
			issueMetadata: zam.matrix.getAccountData(LINEAR_ISSUE_ACCOUNT_DATA, roomId),
			projectMetadata: zam.matrix.getAccountData(PROJECT_APPEARANCE_ACCOUNT_DATA, roomId)
		};
	}
	function saveRooms() {
		clearTimeout(saveTimer);
		saveTimer = void 0;
		if (!roomsToSave) return;
		try {
			savedText = saveLaunchWorkspace(zam.storage, roomsToSave, savedText);
		} catch (error) {
			console.error("[leon] Failed to save the workspace for the next launch", error);
		}
		roomsToSave = void 0;
	}
	function saveRoomsSoon(rooms) {
		roomsToSave = rooms;
		saveTimer ??= setTimeout(saveRooms, 2e3);
	}
	function schedule(invalidateRooms = false) {
		refresh ||= invalidateRooms;
		if (queued || stopped) return;
		queued = true;
		queueMicrotask(() => {
			try {
				update();
			} catch (error) {
				resetApp();
				throw error;
			}
		});
	}
	function checkDay() {
		if (document.visibilityState === "hidden") saveRooms();
		const next = projectDay();
		if (next === day) return;
		day = next;
		schedule(true);
	}
	const style = zami.styles.add(STYLES);
	const roomWatch = zami.runes.watch(() => [
		auth.userId,
		auth.syncState,
		state.roomsTick
	], () => schedule(true));
	const viewWatch = zami.runes.watch(() => [
		state.activeRoomId,
		state.activeSpaceId,
		state.showInbox,
		state.showSpaceHome,
		state.draftDm,
		state.unreadTick,
		notifications.notificationsState.tick,
		ui.isMobile,
		ui.sidebar
	], () => schedule());
	const observer = new MutationObserver(() => {
		if (!app?.isConnected || !main?.isConnected || !nativeRail?.isConnected || !nativeList?.isConnected || header && !header.isConnected || !header && main?.querySelector(REGION("room-header")) || (timeline ? !timeline.isConnected : main.querySelector(NATIVE_TIMELINE)) || app.hasAttribute("data-leon-home") && (composer && !composer.isConnected || !composer && timeline?.parentElement?.querySelector(REGION("composer"))) || mobile !== ui.isMobile) schedule();
	});
	observer.observe(document.body, {
		childList: true,
		subtree: true
	});
	const timer = setInterval(checkDay, 15e3);
	document.addEventListener("visibilitychange", checkDay);
	schedule(true);
	return () => {
		stopped = true;
		observer.disconnect();
		clearInterval(timer);
		document.removeEventListener("visibilitychange", checkDay);
		client?.off("RoomState.events", onState);
		client?.off("Room.tags", onTags);
		client?.off("accountData", onAccountData);
		client?.off("Room.accountData", onAccountData);
		roomWatch.dispose();
		viewWatch.dispose();
		accountAvatar.dispose();
		messageAvatar.dispose();
		homeSend?.dispose();
		queuedHomeSend?.dispose();
		saveRooms();
		preview?.dispose();
		chatPresentation.dispose();
		onePassword.dispose();
		if (homeProfile) state.roomsTick++;
		resetApp();
		switcher.dispose();
		style.dispose();
	};
}
var dispose;
var src_default = {
	async onload(zam) {
		const zami = zam.zami;
		if (!zami) throw new Error("Leon requires the Zami plugin API.");
		const [rooms, { interfaceState: ui, closeSidebar }, { auth }, clientModule, avatar, messageModule, media, notifications, { t }, matrixLinks, emoji] = await Promise.all([
			zami.import("$lib/stores/rooms.svelte"),
			zami.import("$lib/stores/interface.svelte"),
			zami.import("$lib/stores/auth.svelte"),
			zami.import("$lib/matrix/client"),
			zami.components.get("Avatar"),
			zami.import("$lib/matrix/pluginHost").catch(() => void 0),
			zami.import("$lib/matrix/media").catch(() => void 0),
			zami.import("$lib/stores/notifications.svelte"),
			zami.import("$lib/i18n/index"),
			zami.import("$lib/utils/matrixLinks").catch(() => void 0),
			zami.import("$lib/data/emojiShortcodes").catch(() => void 0)
		]);
		dispose = install(zam, zami, {
			rooms,
			ui,
			closeSidebar,
			auth,
			clientModule,
			avatar,
			messageModule,
			mxcToHttp: media?.mxcToHttp ?? clientModule.mxcToHttp,
			notifications,
			t,
			parseMatrixLink: matrixLinks?.parseMatrixLink,
			emojiForShortcode: emoji?.emojiForShortcode
		});
		zami.app.loadEarly();
	},
	onunload() {
		dispose?.();
		dispose = void 0;
	}
};
var STYLES = `
${TASK_SUMMARY_STYLES}
${MESSAGE_STYLES}
${ONE_PASSWORD_STYLES}
/* Cards mounted before the plugin loaded, including the saved launch page. */
:is([data-zam-region="app"], [data-zami-launch-region="app"]) [data-event-id] div.mt-2:has(> a.no-underline:is(
  [href="https://matrix.to" i], [href="http://matrix.to" i],
  [href^="https://matrix.to/" i], [href^="http://matrix.to/" i]
) > div.bg-zam-accent) {
  display: none;
}
.leon-inline-issue {
  padding: .14em .4em;
  border-radius: 4px;
  background: var(--zam-bg-tertiary);
  color: var(--zam-text-primary);
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}
.message-body a:has(> .leon-inline-issue) { text-decoration: none; }
.message-body a:is(:hover, :focus-visible) > .leon-inline-issue {
  background: var(--zam-bg-selected);
}
.leon-inline-issue-id {
  white-space: nowrap;
  color: var(--zam-text-secondary);
  font-size: .9em;
  font-weight: 650;
}
.leon-inline-issue-id > .leon-issue-status {
  display: inline-block;
  width: .95em;
  height: .95em;
  margin-inline-end: .35em;
  vertical-align: -.08em;
}
.leon-inline-issue-status-label {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

[data-leon-mounted] :is([data-zam-region="space-sidebar"], [data-zam-region="room-list"], [data-leon-hidden]),
[data-leon-mounted][data-leon-collapsed] > [data-leon-sidebar],
[data-leon-mounted]:not([data-leon-ready]) > main > :not(.leon-placeholder) {
  display: none !important;
}

.leon-rail, .leon-list, .leon-switcher, .leon-placeholder {
  color: var(--zam-text-primary);
}
.leon-rail {
  /* Match Zami's 32px footer avatar and its 0.5rem padding on each side. */
  --leon-rail-compact-width: calc(32px + 1rem);
  --leon-rail-inset: 6px;
  inline-size: var(--leon-rail-compact-width);
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-block: 6px;
  background: var(--zam-bg-tertiary);
}
.leon-rail[data-expanded] {
  inline-size: min(10rem, 54%);
}
.leon-project-rows {
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow: hidden auto;
  scrollbar-width: thin;
  padding-inline: var(--leon-rail-inset);
}
.leon-rail-toggle, .leon-project {
  flex: none;
  border-radius: 6px;
}
.leon-rail-toggle {
  align-self: start;
  display: grid;
  place-items: center;
  inline-size: calc(var(--leon-rail-compact-width) - 2 * var(--leon-rail-inset));
  max-inline-size: calc(100% - 2 * var(--leon-rail-inset));
  margin-inline: var(--leon-rail-inset);
  color: var(--zam-text-secondary);
}
.leon-rail-chevrons {
  position: relative;
  inline-size: 18px;
  block-size: 18px;
}
.leon-rail-chevrons::before, .leon-rail-chevrons::after {
  content: "";
  position: absolute;
  top: 5px;
  left: 3px;
  width: 8px;
  height: 8px;
  border: solid currentColor;
  border-width: 2px 2px 0 0;
  transform: rotate(45deg);
}
.leon-rail-chevrons::after {
  left: 8px;
}
.leon-rail-toggle[aria-expanded="true"] .leon-rail-chevrons {
  transform: scaleX(-1);
}
.leon-project {
  display: flex;
  align-items: center;
  gap: 8px;
  min-inline-size: 0;
  min-block-size: 42px;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.25;
  text-align: start;
}
.leon-rail-toggle, .leon-rail:not([data-expanded]) .leon-project {
  box-sizing: border-box;
  aspect-ratio: 1;
  min-block-size: 0;
  padding: 0;
}
.leon-rail:not([data-expanded]) .leon-project {
  inline-size: 100%;
  justify-content: center;
}
.leon-rail:not([data-expanded]) .leon-project-name {
  display: none;
}
.leon-rail-toggle:hover, .leon-project:hover, .leon-project[aria-pressed="true"] {
  background: var(--zam-bg-selected);
  color: var(--zam-text-primary);
}
.leon-project[aria-pressed="true"] {
  box-shadow: inset 2px 0 var(--zam-accent-text);
}
.leon-project-icon {
  display: inline-grid;
  place-items: center;
  flex: none;
  inline-size: 24px;
  block-size: 24px;
  color: var(--leon-project-color, currentColor);
}
.leon-project-emoji {
  font-size: 15px;
  line-height: 1;
}
.leon-project-name {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}
[data-leon-mounted][data-leon-ready] [data-zam-region="room-header"] > :is(
  span:has(> .lucide-lock),
  button:has(> :is(.lucide-phone, .lucide-maximize-2))
),
[data-zam-region="room-header"]:has(> .leon-chat-heading) > :is(
  h2:not(.leon-chat-heading),
  :is(span, svg):has(+ h2:not(.leon-chat-heading))
),
[data-zam-region="room-header"]:has(> .leon-chat-heading[data-leon-issue]) > :is(
  div.w-px.bg-zam-divider,
  div.w-px.bg-zam-divider + :is(p, button),
  div.flex-1
) {
  display: none !important;
}
.leon-chat-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--zam-text-primary);
  font-weight: 650;
}
.leon-chat-heading .leon-project-icon {
  inline-size: 20px;
  block-size: 20px;
  font-size: 18px;
  line-height: 20px;
}
[data-zam-region="room-header"]:has(> .leon-chat-heading[data-leon-issue]) {
  height: auto;
  min-height: 3rem;
  padding-block: 6px;
}
.leon-chat-heading[data-leon-issue] {
  display: grid;
  flex: 1;
  gap: 2px;
  font-size: 14px;
  line-height: 18px;
}
.leon-chat-heading[data-leon-issue] > .leon-issue-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
  white-space: normal;
}
.leon-chat-issue-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--zam-text-secondary);
  font-size: 11px;
  font-weight: 500;
  line-height: 14px;
}
.leon-chat-issue-id {
  flex: none;
  font-weight: 650;
  white-space: nowrap;
}
@media (max-width: 360px) {
  [data-zam-region="room-header"]:has(> .leon-chat-heading[data-leon-issue]) {
    padding-inline: 10px;
    column-gap: 8px;
  }
  .leon-chat-issue-meta { gap: 5px; }
}
[data-leon-home] [data-zam-region="room-header"] > :not(
  .leon-menu, .leon-chat-heading, .leon-home-more, .leon-home-more-options,
  button[aria-haspopup="menu"][aria-expanded]
) {
  display: none !important;
}
[data-leon-home] .leon-chat-heading { flex: 1; }
[data-leon-home] [data-zam-region="timeline"]:not(.leon-home),
[data-leon-home] [data-zam-region="timeline"]:not(.leon-home) ~ .absolute {
  display: none !important;
}
.leon-home {
  flex: 1 1 0;
  min-block-size: 0;
  min-inline-size: 0;
  padding-inline: 16px;
  color: var(--zam-text-primary);
}
.leon-home-tasks {
  display: flex;
  flex-direction: column;
  block-size: 50%;
  min-block-size: min(100%, 7rem);
  max-inline-size: 48rem;
  margin-inline: auto;
}
.leon-home-title {
  flex: none;
  padding: 16px 8px 8px;
  font-size: 14px;
  font-weight: 650;
}
.leon-home-task-list {
  overflow-y: auto;
  overscroll-behavior-y: contain;
  list-style: none;
  margin: 0;
  padding: 0;
}
.leon-home-task-list .leon-channel { min-block-size: 42px; }
.leon-home-more {
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 6px;
  color: var(--zam-text-muted);
  font-size: 20px;
  line-height: 1;
}
.leon-home-more-options {
  width: min(220px, calc(100vw - 16px));
  max-block-size: calc(100dvh - 72px);
  overflow-y: auto;
  inset: auto;
  margin: 0;
}
.leon-list {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  background: var(--zam-bg-secondary);
}
.leon-list-title, .leon-placeholder-header {
  height: 3rem;
  display: flex;
  flex: none;
  align-items: center;
  gap: 12px;
  padding: 0 14px;
  border-bottom: 1px solid var(--zam-divider);
  font-weight: 650;
}
.leon-list-scroll {
  overflow-y: auto;
  padding: 8px;
}
.leon-list-group + .leon-list-group {
  margin-top: 12px;
  padding-top: 4px;
  border-top: 1px solid var(--zam-divider);
}
.leon-list-group-title {
  padding: 6px 8px;
  color: var(--zam-text-secondary);
  font-size: 12px;
  font-weight: 650;
}
.leon-channel {
  display: block;
  width: 100%;
  text-align: start;
  padding: 9px 8px;
  border-radius: 7px;
  overflow-wrap: anywhere;
  font-size: 13px;
  color: var(--zam-text-secondary);
}
.leon-issue {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  padding-block: 6px;
  color: var(--zam-text-primary);
}
.leon-issue-priority {
  flex: none;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 2px;
  width: 14px;
  height: 13px;
  color: var(--zam-text-secondary);
}
.leon-issue-priority > span {
  width: 3px;
  height: 5px;
  border-radius: 1px;
  background: currentColor;
}
.leon-issue-priority > :nth-child(2) { height: 8px; }
.leon-issue-priority > :nth-child(3) { height: 11px; }
.leon-issue-priority[data-priority="3"] > :nth-child(3),
.leon-issue-priority[data-priority="4"] > :nth-child(n+2) { opacity: .3; }
.leon-issue-priority:is([data-priority="0"], [data-priority="unknown"]) {
  align-items: center;
  color: var(--zam-text-muted);
  opacity: .7;
}
.leon-issue-priority:is([data-priority="0"], [data-priority="unknown"]) > span { height: 2px; }
.leon-issue-priority[data-priority="1"] {
  align-items: center;
  border-radius: 3px;
  background: #b73449;
  color: white;
  font-size: 11px;
  font-weight: 750;
  line-height: 1;
}
.leon-issue-status {
  position: relative;
  flex: none;
  box-sizing: border-box;
  width: 14px;
  height: 14px;
  border: 1.5px solid currentColor;
  border-radius: 50%;
  color: #e8b510;
}
.leon-issue-status[data-status="backlog"] { border-style: dashed; }
.leon-issue-status[data-status="unknown"] { color: var(--zam-text-muted); }
.leon-issue-status[data-status="started"]::after {
  content: "";
  position: absolute;
  inset: 1.5px;
  border-radius: 50%;
  background: conic-gradient(currentColor 50%, transparent 0);
}
.leon-issue-status:is([data-status="completed"], [data-status="canceled"], [data-status="duplicate"])::after {
  content: "";
  position: absolute;
  inset: 38% 20% auto;
  border-bottom: 1px solid currentColor;
}
.leon-issue-status[data-status="completed"]::after {
  height: 35%;
  inset-block-start: 23%;
  border-inline-start: 1px solid currentColor;
  transform: rotate(-45deg);
}
.leon-issue-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.leon-channel:hover, .leon-channel[aria-current], .leon-menu:hover, .leon-menu-item:hover,
.leon-home-more:hover {
  background: var(--zam-bg-selected);
  color: var(--zam-text-primary);
}
.leon-empty, .leon-status {
  color: var(--zam-text-muted);
  font-size: 13px;
  padding: 8px;
}
.leon-placeholder {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}
.leon-status {
  padding: 24px;
}
.leon-menu {
  position: relative;
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  color: var(--zam-text-muted);
  border-radius: 6px;
}
.leon-menu-overlay {
  position: absolute;
  inset: 8px auto auto 8px;
  z-index: 2;
}
.leon-menu-icon {
  width: 17px;
  height: 2px;
  background: currentColor;
  border-radius: 1px;
  box-shadow: 0 -5px currentColor, 0 5px currentColor;
}
[data-leon-switch-anchor] {
  -webkit-touch-callout: none;
  touch-action: manipulation;
  user-select: none;
}
.leon-badge {
  position: absolute;
  z-index: 1;
  inset: -4px -6px auto auto;
  min-width: 16px;
  padding: 0 4px;
  border-radius: 999px;
  color: white;
  background: var(--zam-accent-fill);
  font-size: 10px;
  font-weight: 750;
  line-height: 16px;
  text-align: center;
  pointer-events: none;
}
.leon-switcher, .leon-home-more-options {
  position: fixed;
  padding: 5px;
  border: 1px solid var(--zam-divider);
  border-radius: 10px;
  background: var(--zam-bg-tertiary);
  color: var(--zam-text-primary);
  box-shadow: 0 8px 24px #0005;
}
.leon-switcher {
  z-index: 2147483000;
  min-width: 175px;
}
.leon-menu-item {
  display: block;
  width: 100%;
  text-align: start;
  padding: 9px 12px;
  border-radius: 6px;
  font-size: 13px;
}
.leon-menu-item[aria-checked="true"] {
  color: var(--zam-accent-text);
  font-weight: 650;
}
.leon-menu:focus-visible, .leon-rail-toggle:focus-visible, .leon-project:focus-visible,
.leon-channel:focus-visible, .leon-menu-item:focus-visible, .leon-home-more:focus-visible {
  outline: 2px solid var(--zam-accent-text);
  outline-offset: -2px;
}
`;
export { src_default as default };
