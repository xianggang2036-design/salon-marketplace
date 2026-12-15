import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type GmailAccount = "2036" | "2038";
type StoredToken = {
  client_id: string;
  client_secret: string;
  refresh_token: string;
  token_uri?: string;
  access_token?: string;
  expiry?: string;
};

const CONFIG_DIR = join(import.meta.dir, "..", "..", "config", "gmail");
const cache = new Map<string, { token: string; expiresAt: number }>();

/** 云端 VM 直连 Google 会被网络拦截，优先走本机 Gmail 中转（Cloudflare 隧道） */
const RELAY_URL = (process.env.GMAIL_RELAY_URL || "").replace(/\/$/, "");
const RELAY_TOKEN = process.env.GMAIL_RELAY_TOKEN || "";

export function gmailConfigured(account: GmailAccount) {
  if (RELAY_URL && RELAY_TOKEN) return true;
  return existsSync(tokenPath(account));
}

function tokenPath(account: GmailAccount) {
  return join(CONFIG_DIR, `google_token_${account}.json`);
}

function loadToken(account: GmailAccount): StoredToken {
  const raw = JSON.parse(readFileSync(tokenPath(account), "utf8")) as StoredToken;
  if (!raw.client_id || !raw.client_secret || !raw.refresh_token) {
    throw new Error(`Gmail ${account} 授权文件不完整`);
  }
  return raw;
}

async function relay(path: string, init?: RequestInit) {
  const res = await fetch(`${RELAY_URL}${path}`, {
    ...init,
    headers: {
      "x-mail-token": RELAY_TOKEN,
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Gmail 中转 ${res.status}：${text.slice(0, 300)}`);
  return JSON.parse(text);
}

export async function gmailAccessToken(account: GmailAccount) {
  if (RELAY_URL && RELAY_TOKEN) return "relay";
  const hit = cache.get(account);
  if (hit && hit.expiresAt > Date.now() + 60_000) return hit.token;
  const t = loadToken(account);
  const body = new URLSearchParams({
    client_id: t.client_id,
    client_secret: t.client_secret,
    refresh_token: t.refresh_token,
    grant_type: "refresh_token",
  });
  const res = await fetch(t.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gmail ${account} 刷新令牌失败：${res.status} ${text.slice(0, 200)}`);
  }
  const data = await res.json() as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error(`Gmail ${account} 未返回 access_token`);
  cache.set(account, {
    token: data.access_token,
    expiresAt: Date.now() + Math.max(60, (data.expires_in || 3600) - 120) * 1000,
  });
  return data.access_token;
}

async function gmailApi(account: GmailAccount, path: string, init?: RequestInit) {
  const token = await gmailAccessToken(account);
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init?.headers || {}) },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gmail ${account} API ${res.status}：${text.slice(0, 300)}`);
  }
  return res.json() as Promise<any>;
}

export async function gmailProfile(account: GmailAccount) {
  const data = RELAY_URL && RELAY_TOKEN
    ? await relay(`/profile?account=${account}`)
    : await gmailApi(account, "profile");
  return {
    email: String(data.emailAddress || data.email || ""),
    messagesTotal: Number(data.messagesTotal || 0),
    threadsTotal: Number(data.threadsTotal || 0),
  };
}

function encodeHeader(value: string) {
  if (/^[\x00-\x7F]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

export async function gmailSend(account: GmailAccount, opts: { to: string; subject: string; body: string; fromName?: string; replyToMessageId?: string; threadId?: string }) {
  if (RELAY_URL && RELAY_TOKEN) {
    const data = await relay("/send", {
      method: "POST",
      body: JSON.stringify({
        account,
        to: opts.to,
        subject: opts.subject,
        body: opts.body,
        fromName: opts.fromName || "Silk Road Sourcing",
      }),
    });
    return { id: String(data.id || ""), threadId: String(data.threadId || ""), from: String(data.from || ""), to: opts.to };
  }
  const profile = await gmailProfile(account);
  const fromName = opts.fromName || "Silk Road Sourcing";
  const boundary = "kefu_" + Date.now().toString(36);
  const bodyB64 = Buffer.from(opts.body, "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n");
  const raw = [
    `From: ${encodeHeader(fromName)} <${profile.email}>`,
    `To: ${opts.to}`,
    `Subject: ${encodeHeader(opts.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: text/plain; charset=UTF-8`,
    "Content-Transfer-Encoding: base64",
    "",
    bodyB64,
  ].join("\r\n");
  const encoded = Buffer.from(raw, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const data = await gmailApi(account, "messages/send", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ raw: encoded, ...(opts.threadId ? { threadId: opts.threadId } : {}) }),
  });
  return { id: String(data.id || ""), threadId: String(data.threadId || ""), from: profile.email, to: opts.to };
}

function headerMap(payload: any) {
  const out: Record<string, string> = {};
  for (const h of payload?.headers || []) out[String(h.name).toLowerCase()] = String(h.value);
  return out;
}

function bodyText(payload: any): string {
  if (!payload) return "";
  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return Buffer.from(String(payload.body.data).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  }
  let out = "";
  for (const part of payload.parts || []) out += bodyText(part);
  return out;
}

function parseFrom(value: string) {
  const m = value.match(/^(?:"?([^"<]*)"?)?\s*<([^>]+)>/);
  return { name: (m?.[1] || "").trim() || (m?.[2] || value).split("@")[0], email: (m?.[2] || value).trim().toLowerCase() };
}

export async function gmailInbox(account: GmailAccount, opts: { query?: string; max?: number } = {}) {
  const q = opts.query || "in:inbox newer_than:7d";
  const max = Math.min(Math.max(opts.max || 20, 1), 50);
  if (RELAY_URL && RELAY_TOKEN) {
    const data = await relay(`/inbox?account=${account}&query=${encodeURIComponent(q)}&max=${max}`);
    return (data.messages || []).map((m: any) => ({
      id: String(m.id || ""),
      threadId: String(m.threadId || ""),
      account,
      fromName: String(m.fromName || "").slice(0, 80),
      fromEmail: String(m.fromEmail || "").toLowerCase().slice(0, 160),
      to: String(m.to || ""),
      subject: String(m.subject || "(无主题)").slice(0, 300),
      body: String(m.body || "").slice(0, 6000),
      receivedAt: String(m.receivedAt || ""),
    }));
  }
  const list = await gmailApi(account, `messages?${new URLSearchParams({ q, maxResults: String(max) })}`);
  const ids: string[] = (list.messages || []).map((m: any) => String(m.id)).slice(0, max);
  const out = [];
  for (const id of ids) {
    const msg = await gmailApi(account, `messages/${id}?format=full`);
    const h = headerMap(msg.payload);
    const from = parseFrom(h.from || "");
    out.push({
      id,
      threadId: String(msg.threadId || ""),
      account,
      fromName: from.name.slice(0, 80),
      fromEmail: from.email.slice(0, 160),
      to: h.to || "",
      subject: (h.subject || "(无主题)").slice(0, 300),
      body: (bodyText(msg.payload) || msg.snippet || "").slice(0, 6000),
      receivedAt: new Date(Number(msg.internalDate || Date.now())).toISOString().slice(0, 16).replace("T", " "),
    });
  }
  return out;
}

export const GMAIL_ACCOUNTS: GmailAccount[] = ["2036", "2038"];
