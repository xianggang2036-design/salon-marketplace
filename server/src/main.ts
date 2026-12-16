import { Database } from "bun:sqlite";
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { join, extname, resolve } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { Actions, PLATFORM_CATALOG } from "./actions";
import * as schema from "./schema";

const ROOT = resolve(import.meta.dir, "..");
const DATA_DIR = process.env.KEFU_DATA_DIR || join(ROOT, "data");
const DIST_DIR = join(ROOT, "client", "dist");
mkdirSync(DATA_DIR, { recursive: true });

const sqlite = new Database(join(DATA_DIR, "kefu.db"), { create: true });
sqlite.exec("PRAGMA journal_mode = WAL;");
sqlite.exec("PRAGMA foreign_keys = ON;");
const db = drizzle(sqlite, { schema });

function applyMigrations() {
  const dir = join(ROOT, "drizzle");
  const files = readdirSync(dir)
    .filter((f) => /^\d+.*\.sql$/.test(f))
    .sort();
  for (const file of files) {
    const sql = readFileSync(join(dir, file), "utf8");
    try {
      sqlite.exec(sql);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/already exists|duplicate column/i.test(message)) throw error;
    }
  }
}

applyMigrations();

async function seedDemo() {
  const existing = await db.select().from(schema.categories).limit(1);
  if (existing.length) return;

  const cats = await db.insert(schema.categories).values([
    { name: "鞋类", keywords: "鞋,运动鞋,sneaker,shoes", status: "启用" },
    { name: "纹身器材", keywords: "纹身,纹身针,tattoo,needle", status: "启用" },
    { name: "美妆", keywords: "面霜,护肤,cream,skincare", status: "启用" },
  ]).returning();

  const products = await db.insert(schema.products).values([
    { name: "Air Max 运动鞋", categoryId: cats[0].id, categoryName: "鞋类", sku: "SH-001", price: 89, floorPrice: 62, currency: "USD", specs: "36-45码", stock: 120, sellingPoints: "轻量缓震、透气网面、日常通勤", description: "经典百搭运动鞋，适合日常与轻运动。", status: "在售" },
    { name: "一次性纹身针套装", categoryId: cats[1].id, categoryName: "纹身器材", sku: "TT-010", price: 35, floorPrice: 24, currency: "USD", specs: "10支/盒", stock: 60, sellingPoints: "环氧乙烷灭菌、独立包装、多规格", description: "专业纹身耗材，独立灭菌包装。", status: "在售" },
    { name: "保湿修护面霜", categoryId: cats[2].id, categoryName: "美妆", sku: "BE-020", price: 28, floorPrice: 18, currency: "USD", specs: "50ml", stock: 200, sellingPoints: "温和保湿、不黏腻、适合干皮", description: "日常保湿面霜，清爽易吸收。", status: "在售" },
  ]).returning();

  const customers = await db.insert(schema.customers).values([
    { name: "Amina Trading", platform: "WhatsApp", handle: "+968 9123 4567", categoryName: "鞋类", country: "阿曼", language: "English", notes: "马斯喀特批发客户，关注运动鞋", status: "跟进中" },
    { name: "Desert Style", platform: "Instagram", handle: "@desertstyle", categoryName: "美妆", country: "阿联酋", language: "English", notes: "美妆零售，先要样品", status: "跟进中" },
    { name: "Noor Beauty", platform: "TikTok", handle: "@noorbeauty", categoryName: "美妆", country: "沙特", language: "Arabic", notes: "达人带货，询价面霜", status: "跟进中" },
  ]).returning();

  await db.insert(schema.leads).values([
    { company: "Gulf Retail LLC", contactName: "Ahmed", roleTitle: "采购经理", categoryName: "鞋类", country: "阿曼", language: "English", email: "ahmed@gulfretail.example", source: "公开商务邮箱", platformName: "LinkedIn", status: "待联系", decisionScore: 80, credibilityScore: 75, intentScore: 60, verdict: "决策人" },
    { company: "Desert Beauty Supply", contactName: "Mariam", roleTitle: "Owner", categoryName: "美妆", country: "阿联酋", language: "English", email: "mariam@desertbeauty.example", source: "官网", platformName: "Instagram", status: "待联系", decisionScore: 90, credibilityScore: 80, intentScore: 70, verdict: "决策人" },
    { company: "Ink Pro Trading", contactName: "Sami", roleTitle: "采购", categoryName: "纹身器材", country: "卡塔尔", language: "English", email: "sami@inkpro.example", source: "公开商务邮箱", platformName: "LinkedIn", status: "待核实", decisionScore: 60, credibilityScore: 65, intentScore: 50, verdict: "待核实" },
  ]);

  await db.insert(schema.orders).values([
    { orderNo: "ORD-20261215-001", customerId: customers[0].id, customerName: customers[0].name, productId: products[0].id, productName: products[0].name, categoryName: "鞋类", platformName: "WhatsApp", spec: "42码", qty: 10, unitPrice: 89, total: 890, currency: "USD", status: "已付款", payMethod: "银行转账", stockDeducted: 1 },
    { orderNo: "ORD-20261215-002", customerId: customers[1].id, customerName: customers[1].name, productId: products[2].id, productName: products[2].name, categoryName: "美妆", platformName: "Instagram", spec: "50ml", qty: 20, unitPrice: 28, total: 560, currency: "USD", status: "待付款" },
  ]);

  await db.insert(schema.notifications).values({
    kind: "系统", title: "欢迎使用专业客服系统", body: "这是演示数据，可直接在商品、客户、线索、订单模块继续操作。",
    viewKey: "summary", dedupeKey: "welcome-demo",
  });
}

await seedDemo();

// 补齐内置平台目录：之前只种了 Instagram，导致渠道页没有平台可选、以为是「无法绑定平台」。
async function seedPlatformCatalog() {
  const rows = await db.select().from(schema.platforms);
  const names = new Set(rows.map((r) => r.name));
  const missing = PLATFORM_CATALOG.filter((c) => !names.has(c.name));
  if (!missing.length) return;
  await db.insert(schema.platforms).values(missing.map((c) => ({
    name: c.name,
    region: c.region,
    contentTypes: c.contentTypes,
    apiCapability: c.apiCapability,
    reviewReq: c.reviewReq,
    safetyRules: c.safetyRules,
    defaultSize: c.defaultSize,
    recommendedMode: c.recommendedMode,
    status: "启用",
    isCustom: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  })));
  console.log(`已补齐内置平台 ${missing.length} 个：${missing.map((c) => c.name).join("、")}`);
}
await seedPlatformCatalog();

function textResponse(body: string, status = 200, contentType = "text/plain; charset=utf-8") {
  return new Response(body, { status, headers: { "content-type": contentType } });
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

function messageOf(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("；");
  if (error instanceof Error) return error.message;
  return String(error);
}

function contentTypeFor(file: string): string {
  switch (extname(file).toLowerCase()) {
    case ".html": return "text/html; charset=utf-8";
    case ".js": return "text/javascript; charset=utf-8";
    case ".css": return "text/css; charset=utf-8";
    case ".json": return "application/json; charset=utf-8";
    case ".svg": return "image/svg+xml";
    case ".png": return "image/png";
    case ".jpg":
    case ".jpeg": return "image/jpeg";
    case ".webp": return "image/webp";
    case ".ico": return "image/x-icon";
    default: return "application/octet-stream";
  }
}

function serveStatic(pathname: string): Response {
  let file = resolve(DIST_DIR, "." + pathname);
  if (!file.startsWith(DIST_DIR)) return textResponse("Not found", 404);
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST_DIR, "index.html");
  if (!existsSync(file)) return textResponse("Frontend not built", 503);
  const body = readFileSync(file);
  return new Response(body, { headers: { "content-type": contentTypeFor(file), "cache-control": file.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable" } });
}

const inferenceBase = (process.env.AI_API_BASE || "").replace(/\/+$/, "");
const inferenceKey = process.env.AI_API_KEY || "";
const inferenceModel = process.env.AI_MODEL || "gpt-4o-mini";

async function complete(prompt: string | string[], options?: any) {
  if (!inferenceBase || !inferenceKey) {
    throw new Error("AI 接口未配置：请设置 AI_API_BASE、AI_API_KEY、AI_MODEL 后重启");
  }
  const content = Array.isArray(prompt) ? prompt.join("\n\n") : prompt;
  const body: Record<string, unknown> = {
    model: inferenceModel,
    messages: [{ role: "user", content }],
    temperature: 0.3,
  };
  if (options?.schema) body.response_format = { type: "json_object" };
  const res = await fetch(`${inferenceBase}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${inferenceKey}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout((options?.timeout_secs || 45) * 1000),
  });
  if (!res.ok) throw new Error(`AI 接口返回 ${res.status}`);
  const json: any = await res.json();
  const text = json?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new Error("AI 接口没有返回内容");
  if (options?.schema) {
    const parsed = JSON.parse(text);
    return options.schema.parse(parsed);
  }
  return text;
}

const ctx = {
  db: () => db,
  inference: { complete },
  tool: {
    web_search: async () => { throw new Error("联网搜索未配置：需要接入搜索 API"); },
    generate_media: async () => { throw new Error("生图未配置：需要接入图片生成服务"); },
  },
  invalidateQueries: () => {},
};

const port = Number(process.env.PORT || 3020);
Bun.serve({
  port,
  hostname: "0.0.0.0",
  async fetch(req) {
    const url = new URL(req.url);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === "/api/health") {
      return jsonResponse({ ok: true, service: "kefu", time: new Date().toISOString(), aiConfigured: Boolean(inferenceBase && inferenceKey), aiModel: inferenceModel, channelConfigured: Boolean(process.env.CHANNEL_GATEWAY_TOKEN) });
    }

    if (pathname === "/api/internal/gmail-import") {
      if (req.method !== "POST") return jsonResponse({ error: "只支持 POST" }, 405);
      const expected = process.env.GMAIL_IMPORT_TOKEN || "";
      if (!expected || req.headers.get("x-import-token") !== expected) return jsonResponse({ error: "未授权" }, 401);
      try {
        const body = await req.json() as { account?: string; token?: Record<string, unknown> };
        const account = String(body.account || "");
        if (!["2036", "2038"].includes(account) || !body.token) throw new Error("account/token 无效");
        const dir = join(ROOT, "config", "gmail");
        mkdirSync(dir, { recursive: true });
        const file = join(dir, `google_token_${account}.json`);
        writeFileSync(file, JSON.stringify(body.token, null, 2), { mode: 0o600 });
        return jsonResponse({ ok: true, account, file });
      } catch (error) {
        return jsonResponse({ error: messageOf(error) }, 400);
      }
    }

    if (pathname === "/api/internal/channel-incoming") {
      if (req.method !== "POST") return jsonResponse({ error: "只支持 POST" }, 405);
      const expected = process.env.CHANNEL_GATEWAY_TOKEN || "";
      if (!expected || req.headers.get("x-channel-token") !== expected) return jsonResponse({ error: "未授权" }, 401);
      try {
        const body = await req.json() as {
          platform?: string; from?: string; fromName?: string; text?: string;
          accountId?: string; accountLabel?: string; accountHandle?: string; messageId?: string; timestamp?: number;
        };
        const platform = String(body.platform || "WhatsApp").trim();
        const handle = String(body.from || "").trim();
        const text = String(body.text || "").trim();
        if (!handle || !text) throw new Error("from/text 不能为空");
        let customer = (await db.select().from(schema.customers)
          .where(and(eq(schema.customers.platform, platform), eq(schema.customers.handle, handle))
          ).limit(1))[0];
        let created = false;
        if (!customer) {
          customer = (await db.insert(schema.customers).values({
            name: String(body.fromName || handle).trim() || handle,
            platform,
            handle,
            language: "",
            notes: `自动接入：${body.accountLabel || body.accountHandle || ""}`,
            status: "跟进中",
          }).returning())[0];
          created = true;
        }
        await db.insert(schema.messages).values({
          customerId: customer.id,
          direction: "in",
          body: text,
          status: "已记录",
          reason: `来源 ${platform} · ${body.accountLabel || body.accountHandle || ""}${body.messageId ? ` · ${body.messageId}` : ""}`,
        });
        await db.insert(schema.notifications).values({
          kind: "消息",
          title: `${platform} 新消息 · ${customer.name}`,
          body: text.slice(0, 200),
          viewKey: "inbox",
          dedupeKey: body.messageId ? `msg-${body.messageId}` : "",
        });
        return jsonResponse({ ok: true, customerId: customer.id, created });
      } catch (error) {
        return jsonResponse({ error: messageOf(error) }, 400);
      }
    }

    if (pathname === "/api/internal/comment-incoming") {
      if (req.method !== "POST") return jsonResponse({ error: "只支持 POST" }, 405);
      const expected = process.env.CHANNEL_GATEWAY_TOKEN || "";
      if (!expected || req.headers.get("x-channel-token") !== expected) return jsonResponse({ error: "未授权" }, 401);
      try {
        const body = await req.json() as any;
        const items: any[] = Array.isArray(body) ? body : (Array.isArray(body?.items) ? body.items : [body]);
        let inserted = 0;
        let skipped = 0;
        for (const item of items) {
          const platform = String(item.platform || "小红书").trim();
          const content = String(item.content || "").trim();
          if (!content) { skipped++; continue; }
          const externalId = String(item.externalId || `${platform}|${item.accountLabel || ""}|${item.authorHandle || item.authorName || ""}|${content}|${item.commentedAt || ""}`).slice(0, 500);
          const exists = (await db.select().from(schema.comments).where(eq(schema.comments.externalId, externalId)).limit(1))[0];
          if (exists) { skipped++; continue; }
          await db.insert(schema.comments).values({
            platform,
            accountLabel: String(item.accountLabel || ""),
            postTitle: String(item.postTitle || ""),
            authorName: String(item.authorName || ""),
            authorHandle: String(item.authorHandle || ""),
            content,
            externalId,
            commentedAt: String(item.commentedAt || ""),
            status: "待回复",
            reason: String(item.reason || ""),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          inserted++;
        }
        return jsonResponse({ ok: true, inserted, skipped });
      } catch (error) {
        return jsonResponse({ error: messageOf(error) }, 400);
      }
    }

    if (pathname === "/api/internal/comments") {
      const expected = process.env.CHANNEL_GATEWAY_TOKEN || "";
      if (!expected || req.headers.get("x-channel-token") !== expected) return jsonResponse({ error: "未授权" }, 401);
      const status = url.searchParams.get("status") || "";
      let rows = await db.select().from(schema.comments);
      if (status) rows = rows.filter((r) => r.status === status);
      rows = rows.sort((a, b) => b.id - a.id).slice(0, 200);
      return jsonResponse({ ok: true, comments: rows });
    }

    if (pathname === "/api/internal/comment-update") {
      if (req.method !== "POST") return jsonResponse({ error: "只支持 POST" }, 405);
      const expected = process.env.CHANNEL_GATEWAY_TOKEN || "";
      if (!expected || req.headers.get("x-channel-token") !== expected) return jsonResponse({ error: "未授权" }, 401);
      try {
        const body = await req.json() as any;
        const id = Number(body.id);
        if (!id) throw new Error("id 无效");
        const patch: Record<string, string> = { updatedAt: new Date().toISOString() };
        for (const key of ["status", "draft", "replyText", "replyStatus", "reason"]) {
          if (typeof body[key] === "string") patch[key] = body[key];
        }
        await db.update(schema.comments).set(patch as any).where(eq(schema.comments.id, id));
        return jsonResponse({ ok: true });
      } catch (error) {
        return jsonResponse({ error: messageOf(error) }, 400);
      }
    }

    if (pathname === "/api/internal/comment-draft") {
      if (req.method !== "POST") return jsonResponse({ error: "只支持 POST" }, 405);
      const expected = process.env.CHANNEL_GATEWAY_TOKEN || "";
      if (!expected || req.headers.get("x-channel-token") !== expected) return jsonResponse({ error: "未授权" }, 401);
      try {
        const body = await req.json() as any;
        const id = Number(body.id);
        const row = (await db.select().from(schema.comments).where(eq(schema.comments.id, id)).limit(1))[0];
        if (!row) throw new Error("评论不存在");
        const products = (await db.select().from(schema.products)).filter((p) => p.status === "在售").slice(0, 8);
        const productLines = products.map((p) => `- ${p.name}（${p.specs}，卖点：${p.sellingPoints}）`).join("\n") || "（暂无商品资料）";
        const prompt = [
          "你是小红书店铺的公开评论回复助手。",
          "硬规则：公开评论里绝不报价、绝不承诺发货时效、绝不引导站外交易；只回应她的问题并用一句话引导私信「价格」。",
          "语气自然、口语化、像店主本人，1-2 句以内，不超过 60 字。",
          `评论内容：${row.content}`,
          `作品：${row.postTitle || "（未知）"}`,
          `商品资料（仅供理解，不要在评论里报价格）：\n${productLines}`,
          "只输出 JSON 对象，格式必须严格为 {\"reply\":\"这里放评论回复\"}；不要输出 Markdown 代码块、解释或其他字段。",
        ].join("\n");
        const result = await complete(prompt, { schema: z.object({ reply: z.string() }) });
        await db.update(schema.comments).set({ draft: result.reply, updatedAt: new Date().toISOString() }).where(eq(schema.comments.id, id));
        return jsonResponse({ ok: true, draft: result.reply });
      } catch (error) {
        return jsonResponse({ error: messageOf(error) }, 400);
      }
    }

    if (pathname === "/comments") {
      const file = join(ROOT, "public", "comments.html");
      if (!existsSync(file)) return textResponse("Not found", 404);
      return new Response(readFileSync(file), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
    }

    if (pathname === "/gateway") {
      const target = process.env.CHANNEL_GATEWAY_URL || "";
      if (!target) return textResponse("渠道网关未配置：请设置 CHANNEL_GATEWAY_URL", 503);
      return Response.redirect(target, 302);
    }

    if (pathname.startsWith("/api/action/")) {
      if (req.method !== "POST") return jsonResponse({ error: "只支持 POST" }, 405);
      const name = pathname.slice("/api/action/".length);
      const action = (Actions as Record<string, any>)[name];
      if (!action) return jsonResponse({ error: `未知操作：${name}` }, 404);
      try {
        const args = await req.json().catch(() => ({}));
        const input = action.request.parse(args);
        const result = await action.handler(ctx, input);
        const data = action.response ? action.response.parse(result) : result;
        return jsonResponse({ ok: true, data });
      } catch (error) {
        const status = messageOf(error).includes("请先登录") ? 401 : 400;
        return jsonResponse({ error: messageOf(error) }, status);
      }
    }

    if (pathname.startsWith("/api/blob/")) {
      const key = pathname.slice("/api/blob/".length).replace(/[^a-zA-Z0-9._-]/g, "");
      const file = join(DATA_DIR, "blobs", key);
      if (!existsSync(file)) return textResponse("Not found", 404);
      return new Response(readFileSync(file), { headers: { "content-type": "application/octet-stream" } });
    }

    if (pathname.startsWith("/api/")) return jsonResponse({ error: "Not found" }, 404);

    if (req.method !== "GET" && req.method !== "HEAD") return textResponse("Method not allowed", 405);
    return serveStatic(pathname === "/" ? "/index.html" : pathname);
  },
});

console.log(`kefu standalone listening on http://0.0.0.0:${port}`);
console.log(`data: ${DATA_DIR}`);
