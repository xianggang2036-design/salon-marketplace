import { defineAction, z, type ActionsModule, type Ctx } from "./sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";
import { GMAIL_ACCOUNTS, gmailConfigured, gmailInbox, gmailProfile, gmailSend } from "./gmail";

const s = (max = 500) => z.string().trim().max(max).default("");
const ok = z.object({ ok: z.literal(true), id: z.number().default(0), message: z.string().default("") });

async function audit(ctx: Ctx, action: string, detail = "") {
  await ctx.db<typeof schema>().insert(schema.auditLog).values({ action, detail });
}
function done(id = 0, message = ""): z.infer<typeof ok> {
  return { ok: true, id, message };
}

// ---------- 真登录与服务端权限校验 ----------
// 会话令牌由客户端保存在本机浏览器，服务端只存令牌哈希；角色一律以数据库成员记录为准，
// 绝不信任客户端传来的 role 字符串。停用、删除、改密、改角色都会删除该成员全部会话。
const tokenField = z.string().max(200).optional();
type AuthUser = { id: number; name: string; username: string; role: string };
const ctxUsers = new WeakMap<object, AuthUser>();
const PUBLIC_ACTIONS = new Set(["authStatus", "setupOwner", "login"]);
const OWNER_ONLY = new Set(["saveMember", "deleteMember", "saveProvider", "deleteProvider", "saveSettings"]);
const SERVICE_ALLOWED = new Set(["getState", "saveCustomer", "addMessage", "generateReply", "confirmReply", "saveEmailInbox", "updateEmailInbox", "aiDraftEmailReply", "saveOrder", "updateOrderStatus", "saveAfterSale", "markNotificationRead", "advanceWorkflowRun", "logout", "changePassword"]);
const FINANCE_ALLOWED = new Set(["getState", "saveOrder", "updateOrderStatus", "deleteOrder", "saveAfterSale", "deleteAfterSale", "saveFinanceEntry", "deleteFinanceEntry", "markNotificationRead", "advanceWorkflowRun", "logout", "changePassword"]);
const READ_ONLY_ACTIONS = new Set(["getState", "logout", "changePassword"]);

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
async function sha256Hex(text: string): Promise<string> {
  return bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 120000 }, key, 256);
  return `pbkdf2$120000$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}
async function verifyPassword(password: string, stored: string, username: string): Promise<boolean> {
  if (!stored) return false;
  if (stored.startsWith("pbkdf2$")) {
    const [, iterRaw, saltHex, hashHex] = stored.split("$");
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: hexToBytes(saltHex ?? ""), iterations: Number(iterRaw) || 120000 }, key, 256);
    return bytesToHex(new Uint8Array(bits)) === hashHex;
  }
  // 兼容旧版哈希，登录成功后自动升级为带盐 PBKDF2
  return (await sha256Hex(`${username}:${password}`)) === stored;
}
async function createSession(ctx: Ctx, memberId: number): Promise<string> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...raw)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  const now = new Date();
  await ctx.db<typeof schema>().insert(schema.sessions).values({
    tokenHash: await sha256Hex(token), memberId,
    expiresAt: new Date(now.getTime() + 30 * 24 * 3600 * 1000), createdAt: now, lastSeenAt: now,
  });
  return token;
}
async function revokeSessions(ctx: Ctx, memberId: number) {
  await ctx.db<typeof schema>().delete(schema.sessions).where(eq(schema.sessions.memberId, memberId));
}
async function resolveUser(ctx: Ctx, token: string | undefined): Promise<AuthUser | null> {
  if (!token) return null;
  const db = ctx.db<typeof schema>();
  const tokenHash = await sha256Hex(token);
  const [session] = await db.select().from(schema.sessions).where(eq(schema.sessions.tokenHash, tokenHash));
  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, tokenHash));
    return null;
  }
  const [member] = await db.select().from(schema.members).where(eq(schema.members.id, session.memberId));
  if (!member || member.status !== "启用" || !member.passwordHash) {
    await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, tokenHash));
    return null;
  }
  if (Date.now() - session.lastSeenAt.getTime() > 3600 * 1000) {
    await db.update(schema.sessions).set({ lastSeenAt: new Date() }).where(eq(schema.sessions.tokenHash, tokenHash));
  }
  return { id: member.id, name: member.name, username: member.username, role: member.role };
}
async function guard(ctx: Ctx, args: { sessionToken?: string }, action: string): Promise<AuthUser | null> {
  if (PUBLIC_ACTIONS.has(action)) return null;
  const user = await resolveUser(ctx, args.sessionToken);
  if (!user) throw new Error("请先登录：登录已过期或账号已被停用");
  ctxUsers.set(ctx, user);
  if (OWNER_ONLY.has(action) && user.role !== "老板") throw new Error("只有老板可以操作这一项");
  if (user.role === "只读" && !READ_ONLY_ACTIONS.has(action)) {
    throw new Error("「只读」角色只能查看，不能修改数据");
  }
  if (user.role === "财务" && !FINANCE_ALLOWED.has(action)) {
    throw new Error("「财务」角色只能处理订单、售后与财务对账，不能操作这一项");
  }
  if (user.role === "客服" && !SERVICE_ALLOWED.has(action)) {
    throw new Error("「客服」角色只能处理客户对话、订单与售后，不能操作这一项");
  }
  return user;
}
function currentUser(ctx: Ctx): AuthUser {
  const user = ctxUsers.get(ctx);
  if (!user) throw new Error("请先登录");
  return user;
}
const authUserOut = z.object({ id: z.number(), name: z.string(), username: z.string(), role: z.string() });

// ---------- 线索评分：决策人优先，业务员/前台排除 ----------
const DECISION_WORDS = ["老板", "负责人", "采购", "店长", "创始人", "总经理", "主管", "owner", "founder", "buyer", "purchasing", "manager", "director", "ceo", "president", "principal"];
const EXCLUDE_WORDS = ["业务员", "销售代表", "前台", "客服", "助理", "实习", "sales rep", "salesperson", "receptionist", "assistant", "clerk", "intern"];
const INTENT_WORDS = ["批发", "报价", "采购", "进货", "代理", "合作", "wholesale", "bulk", "quote", "order", "distributor", "reseller", "price list"];

function scoreLead(l: {
  company: string; roleTitle: string; categoryName: string; country: string; language: string;
  email: string; phone: string; website: string; source: string; notes: string; status: string;
}) {
  const role = l.roleTitle.toLowerCase();
  const excluded = EXCLUDE_WORDS.some((w) => role.includes(w));
  const decision = excluded ? 5 : DECISION_WORDS.some((w) => role.includes(w)) ? 90 : l.roleTitle.trim() ? 45 : 20;
  let credibility = 0;
  if (l.website.trim()) credibility += 30;
  if (l.email.trim()) credibility += /@(gmail|yahoo|hotmail|outlook|qq|163)\./i.test(l.email) ? 10 : 25;
  if (l.phone.trim()) credibility += 20;
  if (l.source.trim()) credibility += 15;
  if (l.company.trim()) credibility += 10;
  const notes = l.notes.toLowerCase();
  let intent = 20 + INTENT_WORDS.filter((w) => notes.includes(w)).length * 15;
  if (l.status === "已联系") intent += 10;
  if (l.status === "有意向") intent += 30;
  if (l.status === "已拒绝" || l.status === "勿联系") intent = 0;
  intent = Math.min(100, intent);
  const total = decision * 0.4 + credibility * 0.35 + intent * 0.25;
  const tier = excluded || l.status === "勿联系" || l.status === "已拒绝"
    ? "不联系"
    : total >= 65 ? "第一批·优先联系" : total >= 42 ? "第二批·培育跟进" : "第三批·先核实";
  const batch = [l.categoryName || "未分品类", l.country || "未填国家", l.language || "未填语言", tier].join(" · ");
  const verdict = excluded
    ? "疑似业务员/前台等非决策人，已排除出联系批次"
    : decision >= 90
      ? credibility >= 60 ? "决策人且信息较完整，可优先联系" : "决策人，但信息不完整，先补官网/企业邮箱核实"
      : "职位决策权不明确，先核实是否为负责人";
  return { decisionScore: decision, credibilityScore: credibility, intentScore: intent, batch, verdict };
}

// ---------- 回复引擎：先读历史，按品类与自定义属性，用真实商品资料 ----------
function splitWords(text: string): string[] {
  return text.split(/[,，、;；\n]/).map((w) => w.trim().toLowerCase()).filter(Boolean);
}
function parseAttrs(json: string): { key: string; value: string }[] {
  try {
    const v = JSON.parse(json) as unknown;
    if (Array.isArray(v)) return v.filter((a): a is { key: string; value: string } =>
      !!a && typeof a === "object" && typeof (a as { key?: unknown }).key === "string");
  } catch { /* ignore */ }
  return [];
}

// ---------- AI 创作中心：创作智能体用真实商品资料生成文案/脚本/提示词 ----------
// 分工：创作智能体负责提取卖点、写文案与脚本、出分镜和生图/生视频提示词、做防错检查；
// 老板只需提供真实商品资料与图片，并确认敏感内容。文案/脚本/提示词由本地规则引擎真实生成并保存；
// 图片/视频首选走「Muse 创作通道（本人制作）」：任务指派给 Muse，状态流转
// 待 Muse 制作→制作中→待上传结果→已完成。用户在 Muse 对话里发商品图和要求，Muse 本人制作后
// 把文件发回，用户上传回素材库或填结果链接，系统自动关联商品/文案话题并送发布队列。
// 诚实标注：当前没有可供商家软件自动调用的 Muse 官方接口，此通道是 Hu 个人使用时由 Muse
// 本人制作交付，不是自动 API；以后卖给商家需官方接口或替换为其他生成服务商（降级可选）。
// 其他生成服务商仍可选：未配置时停在「待配置接口」，配置后进入「待生成→生成中」。
// 只有上传/回填真实结果才标记「已完成」，绝不冒充已生成。
type ProductRow = typeof schema.products.$inferSelect;
type CategoryRow = typeof schema.categories.$inferSelect;
type CreativeCheck = { level: "通过" | "提醒" | "高风险"; label: string; detail: string };

const MUSE_PROVIDER = "Muse 创作通道（本人制作）";
const MUSE_MODEL = "Muse 本人（对话制作交付）";
const MUSE_STATUSES = ["待 Muse 制作", "制作中", "待上传结果"];
const isMuseAsset = (a: { provider: string; status: string }) =>
  a.provider === MUSE_PROVIDER || MUSE_STATUSES.includes(a.status);
const CREATIVE_STYLES = ["测评式", "开箱", "对比", "教程", "种草", "批发询盘"];
const SENSITIVE_WORDS = [
  "最好", "最佳", "第一", "顶级", "国家级", "100%", "百分之百", "保证", "包治", "治愈", "疗效",
  "永久", "零风险", "无副作用", "秒杀全网", "全网最低", "史上最", "绝对", "神器",
  "best", "guaranteed", "cure", "miracle", "100% safe", "no side effects", "lowest price",
];

function splitPoints(text: string): string[] {
  return text.split(/[\n;；。·•|]/).map((x) => x.trim().replace(/^[-*、,，\s]+/, "")).filter((x) => x.length >= 2);
}
function extractCorePoints(p: ProductRow): string[] {
  const pts: string[] = [];
  const push = (x: string) => {
    const t = x.trim();
    if (t && !pts.some((y) => y.toLowerCase() === t.toLowerCase())) pts.push(t);
  };
  splitPoints(p.sellingPoints).forEach(push);
  for (const a of parseAttrs(p.attributesJson)) if (a.value) push(`${a.key}：${a.value}`);
  if (pts.length < 3) splitPoints(p.description).slice(0, 3).forEach(push);
  if (p.specs) push(`规格：${p.specs}`);
  return pts.slice(0, 5);
}
function priceText(p: ProductRow): string {
  if (!p.price) return "";
  const cur = p.currency || "USD";
  const amt = Number.isInteger(p.price) ? String(p.price) : p.price.toFixed(2);
  return cur === "CNY" || cur === "RMB" ? `${amt} 元` : `${cur} ${amt}`;
}
function productImageKeys(p: ProductRow): string[] {
  try {
    const v = JSON.parse(p.imagesJson) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : [];
  } catch { return []; }
}

function creativeChecks(args: {
  product: ProductRow | null; category: CategoryRow | null; allCategories: CategoryRow[];
  otherProducts: ProductRow[]; text: string; includePrice: boolean;
}): CreativeCheck[] {
  const { product: p, text } = args;
  const checks: CreativeCheck[] = [];
  const lower = text.toLowerCase();
  if (!p) {
    checks.push({ level: "提醒", label: "商品资料", detail: "关联商品已被删除或未关联，价格/规格无法自动核对，发布前请人工确认。" });
    return checks;
  }
  // 价格一致：文案里出现的金额必须等于商品售价；底价绝不能出现在文案里
  const amounts = [...text.matchAll(/(?:USD|CNY|RMB|¥|\$)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*元/g)]
    .map((m) => Number(m[1] ?? m[2])).filter((n) => Number.isFinite(n));
  if (p.floorPrice > 0 && amounts.some((n) => Math.abs(n - p.floorPrice) < 0.001 && Math.abs(n - p.price) >= 0.001)) {
    checks.push({ level: "高风险", label: "底价泄露", detail: "文案中出现了疑似底价金额，已拦截：底价只能老板看，绝不能写进对外文案。" });
  }
  const wrongAmounts = amounts.filter((n) => p.price > 0 && Math.abs(n - p.price) >= 0.001);
  if (wrongAmounts.length) {
    checks.push({ level: "高风险", label: "价格不一致", detail: `文案金额 ${[...new Set(wrongAmounts)].join("、")} 与商品售价 ${priceText(p)} 不一致，请改回售价或删掉金额。` });
  } else if (amounts.length) {
    checks.push({ level: "通过", label: "价格一致", detail: `文案金额与商品售价 ${priceText(p)} 一致，未出现底价。` });
  } else if (args.includePrice && !p.price) {
    checks.push({ level: "提醒", label: "价格缺失", detail: "商品还没填售价，文案未写价格；补售价后重新生成或手动补上。" });
  } else {
    checks.push({ level: "通过", label: "价格", detail: args.includePrice ? "文案未出现与售价冲突的金额。" : "按你的选择文案不写价格，引导客户咨询。" });
  }
  // 尺码/规格一致：文案里「X码 / size X」必须能在商品规格里找到
  const sizeMentions = [...text.matchAll(/(\d{2}(?:\.\d)?)\s*码|size\s*(\d{2}(?:\.\d)?)/gi)]
    .map((m) => m[1] ?? m[2] ?? "").filter(Boolean);
  const badSizes = sizeMentions.filter((sz) => p.specs && !p.specs.includes(sz));
  if (badSizes.length) {
    checks.push({ level: "高风险", label: "尺码不一致", detail: `文案提到 ${[...new Set(badSizes)].join("、")} 码，但商品规格「${p.specs}」里没有，谨防把尺码写错或当成价格。` });
  } else if (sizeMentions.length) {
    checks.push({ level: "通过", label: "尺码一致", detail: `文案尺码与商品规格「${p.specs}」一致。` });
  }
  if (!p.specs) checks.push({ level: "提醒", label: "规格缺失", detail: "商品还没填规格/尺码，文案无法写清可选规格，建议补上后重新生成。" });
  if (!p.sellingPoints && !p.description) {
    checks.push({ level: "提醒", label: "卖点缺失", detail: "商品还没填卖点和描述，创作只能用名称/规格/属性，不会编造材质与功效；补卖点后文案会更具体。" });
  }
  if (!productImageKeys(p).length && !p.imageUrl) {
    checks.push({ level: "提醒", label: "缺少商品图", detail: "商品还没有图片，生图/图生视频没有真实参考图，生成结果可能与实物不符；请先上传真实商品图。" });
  }
  // 敏感词与夸大宣称
  const hitSensitive = SENSITIVE_WORDS.filter((w) => lower.includes(w.toLowerCase()));
  if (hitSensitive.length) {
    checks.push({ level: "高风险", label: "敏感/夸大宣称", detail: `出现「${hitSensitive.join("、")}」等敏感或夸大词，平台审核与广告法风险高，请删改后再发布。` });
  } else {
    checks.push({ level: "通过", label: "敏感词", detail: "未发现常见敏感词与夸大宣称。" });
  }
  // 商品禁忌
  const taboos = splitPoints(p.taboos).concat(splitWords(p.taboos)).filter((x) => x.length >= 2);
  const hitTaboo = [...new Set(taboos)].filter((w) => lower.includes(w.toLowerCase()));
  if (hitTaboo.length) {
    checks.push({ level: "高风险", label: "触碰商品禁忌", detail: `文案触碰你为该商品设定的禁忌「${hitTaboo.join("、")}」，请删改。` });
  }
  // 品类不串：出现其他品类名称/关键词，或其他商品名称
  const otherCats = args.allCategories.filter((c) => c.name !== p.categoryName);
  const catHits = otherCats.filter((c) =>
    (c.name && text.includes(c.name)) || splitWords(c.keywords).some((w) => w.length >= 2 && lower.includes(w)));
  if (catHits.length) {
    checks.push({ level: "提醒", label: "疑似品类串话", detail: `文案出现其他品类「${catHits.map((c) => c.name).join("、")}」的词，请确认不是把别的品类话术串进来。` });
  } else if (p.categoryName) {
    checks.push({ level: "通过", label: "品类不串", detail: `文案只围绕「${p.categoryName}」品类，未串入其他品类话术。` });
  }
  const otherProdHits = args.otherProducts.filter((x) => x.id !== p.id && x.name.length >= 3 && text.includes(x.name));
  if (otherProdHits.length) {
    checks.push({ level: "提醒", label: "疑似串商品", detail: `文案出现其他商品「${otherProdHits.map((x) => x.name).join("、")}」的名称，请确认对比对象写对。` });
  }
  if (p.stock === 0 && p.status === "在售") {
    checks.push({ level: "提醒", label: "库存为 0", detail: "该商品在售但库存为 0，发布前请确认库存，避免客户下单无货。" });
  }
  return checks;
}

function hashtagsFor(p: ProductRow, goal: string, lang: string): string {
  const clean = (x: string) => x.replace(/[\s#，。、/\\|]+/g, "");
  const tags = [p.categoryName, p.name, goal].map(clean).filter(Boolean).map((x) => `#${x}`);
  if (lang === "English" || lang === "中英双语") tags.push("#wholesale", "#newarrival", "#musthave");
  else tags.push("#好物推荐", "#新品上架");
  if (goal.includes("批发")) tags.push(lang === "English" ? "#bulkorder" : "#批发采购");
  return [...new Set(tags)].slice(0, 8).join(" ");
}

type CreativeDraft = {
  kind: string; style: string; title: string; body: string; hashtags: string; coverText: string;
  voiceover: string; script: string; storyboard: string; promptText: string; negativePrompt: string;
  ratio: string; durationSecs: number; notes: string;
};

function storyboardFor(style: string, p: ProductRow, points: string[], duration: number): string {
  const seg = (a: number, b: number, x: string) => `${a}-${b}秒：${x}`;
  const d = Math.max(10, duration || 30);
  const q = Math.round(d / 5);
  const pt = points[0] ?? p.name;
  const pt2 = points[1] ?? (p.specs ? `规格 ${p.specs}` : "细节特写");
  const hooks: Record<string, string> = {
    "测评式": `钩子特写：把「${p.name}」推到镜头前，抛问题「${pt}，到底怎么样？」`,
    "开箱": `钩子：快递盒/包装入镜，手撕开封条，露出「${p.name}」`,
    "对比": `钩子：左右分屏，左边常见痛点场景，右边「${p.name}」登场`,
    "教程": `钩子：成品效果先行 2 秒，再倒回「三步就能搞定」`,
    "种草": `钩子：使用场景氛围镜头，「${p.name}」自然入画`,
    "批发询盘": `钩子：仓库/货架全景，整排「${p.name}」整齐陈列`,
  };
  return [
    seg(0, Math.min(3, q), hooks[style] ?? hooks["种草"] ?? ""),
    seg(Math.min(3, q), q * 2, `主体展示：360° 慢转 + 细节特写，字幕点出「${pt}」`),
    seg(q * 2, q * 3, `卖点实证：实际使用/上身/上手演示，字幕「${pt2}」`),
    seg(q * 3, q * 4, `规格信息：规格${p.specs ? `「${p.specs}」` : ""}与可选款式逐个过镜`),
    seg(q * 4, d, `收尾转化：商品定格 + 封面字，引导在平台内留言/私信咨询`),
  ].join("\n");
}

function copyDraft(style: string, p: ProductRow, points: string[], opts: {
  goal: string; audience: string; language: string; tone: string; includePrice: boolean; extra: string; duration: number; ratio: string;
}): CreativeDraft {
  const en = opts.language === "English";
  const price = opts.includePrice ? priceText(p) : "";
  const pt = points.slice(0, 3);
  const ptText = pt.join("；") || p.name;
  const specText = p.specs ? `可选规格：${p.specs}。` : "";
  const priceLine = price ? `现在 ${price}。` : "价格和库存可以留言或私信咨询。";
  const audience = opts.audience ? `适合${opts.audience}。` : "";
  const extra = opts.extra ? `${opts.extra}。` : "";
  const cta = opts.goal.includes("批发")
    ? "批发/合作请在平台内私信，告诉我你的国家和需要的数量，我按你的情况报价。"
    : "想要的在评论区留言或私信我，我帮你确认规格和库存。";
  const zh: Record<string, { title: string; body: string; cover: string; voice: string; script: string }> = {
    "测评式": {
      title: `${p.name}实测：${pt[0] ?? "到底值不值得入"}？`,
      body: `这次认真测了「${p.name}」。\n核心感受：${ptText}。\n${specText}${audience}${extra}${priceLine}\n${cta}`,
      cover: `${p.name}实测`,
      voice: `这款${p.name}我替你们测过了。${ptText}。${specText}${priceLine}${cta}`,
      script: `【测评式脚本】\n1. 钩子：提出问题「${pt[0] ?? p.name}，是真的吗？」\n2. 近景展示商品与细节，逐项验证：${ptText}\n3. 说明规格与适用人群：${specText}${audience}\n4. 结论+转化：${priceLine}${cta}\n注意：只讲商品资料里有的卖点，不编造材质、功效和测评数据。`,
    },
    "开箱": {
      title: `开箱${p.name}，第一眼就被种草`,
      body: `刚收到「${p.name}」，开箱给大家看。\n${ptText}。\n${specText}${audience}${extra}${priceLine}\n${cta}`,
      cover: `开箱 ${p.name}`,
      voice: `开箱啦，这是${p.name}。${ptText}。${specText}${priceLine}${cta}`,
      script: `【开箱脚本】\n1. 钩子：包装入镜，制造期待\n2. 拆封全过程，商品第一次完整露出\n3. 上手/上身展示细节：${ptText}\n4. 规格与价格信息：${specText}${priceLine}\n5. 收尾：${cta}`,
    },
    "对比": {
      title: `选${p.categoryName || "这类产品"}别乱买，先看这几点`,
      body: `很多人选${p.categoryName || "这类产品"}只看价格，其实要看这几点：${ptText}。\n「${p.name}」在这几项上的表现都在视频里。\n${specText}${audience}${extra}${priceLine}\n${cta}`,
      cover: `选购对比看这里`,
      voice: `选${p.categoryName || "这类产品"}，先看这几点：${ptText}。这款${p.name}，${specText}${priceLine}${cta}`,
      script: `【对比脚本】\n1. 钩子：常见选购误区/痛点场景\n2. 逐项对比选购标准：${ptText}（只对比标准与自家商品，不贬低、不点名具体竞品，不编造竞品参数）\n3. 商品实拍验证每一项\n4. 规格价格与转化：${specText}${priceLine}${cta}`,
    },
    "教程": {
      title: `${p.name}这样用，效果翻倍（新手教程）`,
      body: `「${p.name}」新手教程来了，按步骤来不翻车。\n要点：${ptText}。\n${specText}${audience}${extra}${priceLine}\n${cta}`,
      cover: `${p.name}教程`,
      voice: `${p.name}这样用效果更好。记住这几点：${ptText}。${specText}${priceLine}${cta}`,
      script: `【教程脚本】\n1. 钩子：成品效果先行\n2. 准备环节：展示商品与所需物品（按商品说明，不编造用法）\n3. 分步演示，每步一个字幕要点：${ptText}\n4. 完成效果对比 + 常见错误提醒\n5. 规格价格与转化：${specText}${priceLine}${cta}`,
    },
    "种草": {
      title: `被问爆的${p.name}，终于补货了`,
      body: `最近被问很多次的「${p.name}」。\n${ptText}。\n${specText}${audience}${extra}${priceLine}\n${cta}`,
      cover: `${p.name}种草`,
      voice: `这款${p.name}最近问的人很多。${ptText}。${specText}${priceLine}${cta}`,
      script: `【种草脚本】\n1. 钩子：使用场景氛围镜头\n2. 商品自然入画，细节特写：${ptText}\n3. 真实使用片段 + 感受口播\n4. 规格价格与转化：${specText}${priceLine}${cta}`,
    },
    "批发询盘": {
      title: `${p.name}批发合作：${p.categoryName || "源头"}供货`,
      body: `「${p.name}」开放批发合作。\n产品要点：${ptText}。\n${specText}${audience}${extra}${price ? `参考价 ${price}，批量价格按数量谈。` : "批量价格按数量和目的地报价。"}\n${cta}`,
      cover: `${p.name}批发`,
      voice: `做${p.categoryName || "这类产品"}生意的看过来，${p.name}开放批发。${ptText}。${specText}${cta}`,
      script: `【批发询盘脚本】\n1. 钩子：仓库/货架/打包发货全景，显示供货能力\n2. 产品近景与要点：${ptText}\n3. 规格与包装展示：${specText}（起订量、交期、运费未在资料中确认前不要口播具体数字，引导私信按单报价）\n4. 转化：${cta}`,
    },
  };
  const base = zh[style] ?? zh["种草"];
  if (!base) throw new Error("创作风格不存在");
  let { title, body, cover, voice, script } = base;
  if (en) {
    title = `${p.name} — ${pt[0] ?? "see it in action"}`;
    body = `Meet ${p.name}.\nHighlights: ${ptText}.\n${p.specs ? `Options: ${p.specs}. ` : ""}${price ? `Now ${price}. ` : "Message us for price and stock. "}\nComment or DM us and we will confirm the right option for you.`;
    cover = p.name;
    voice = `This is ${p.name}. ${ptText}. ${p.specs ? `Options: ${p.specs}. ` : ""}${price ? `Now ${price}. ` : ""}Comment or DM us to order.`;
    script = `【${style} script】\n1. Hook close-up of ${p.name}\n2. Show highlights: ${ptText}\n3. Options and price: ${p.specs || "see caption"} ${price}\n4. CTA: comment or DM. Only claim what the product info states.`;
  } else if (opts.language === "中英双语") {
    body = `${body}\n—\n${p.name}: ${ptText}. ${price ? `Now ${price}. ` : ""}DM us for details.`;
  }
  if (opts.tone) body = body; // 语气记录在素材上，模板已按风格区分；接 AI 模型后按语气润色
  return {
    kind: "文案方案", style, title, body, hashtags: hashtagsFor(p, opts.goal, opts.language),
    coverText: cover, voiceover: voice, script,
    storyboard: storyboardFor(style, p, points, opts.duration),
    promptText: "", negativePrompt: "", ratio: opts.ratio, durationSecs: opts.duration,
    notes: `创作智能体按「${style}」风格生成；目标：${opts.goal}${opts.audience ? `；人群：${opts.audience}` : ""}${opts.tone ? `；语气：${opts.tone}` : ""}。发布前请确认敏感内容。`,
  };
}

function mediaDrafts(p: ProductRow, points: string[], opts: { ratio: string; duration: number; goal: string }): CreativeDraft[] {
  const attrs = parseAttrs(p.attributesJson).filter((a) => a.value).map((a) => `${a.key}: ${a.value}`).join(", ");
  const known = [p.name, p.categoryName, ...points, attrs].filter(Boolean).join("; ");
  const hasRef = productImageKeys(p).length > 0 || !!p.imageUrl;
  const refNote = hasRef
    ? "已关联真实商品图：生成时请把商品图作为参考图上传，严格保持实物外观、颜色和形状。"
    : "⚠️ 商品还没有图片：没有真实参考图时生成结果可能与实物不符，请先在商品中心上传真实商品图再生成。";
  const neg = "no text, no watermark, no logo, no distorted shape, no extra parts, no deformed hands, no blurry, no low quality";
  const imgScenes: [string, string][] = [
    ["白底电商图", `Professional e-commerce product photo of ${known}. Clean white background, soft studio lighting, centered composition, ultra sharp details, commercial advertising quality, aspect ratio ${opts.ratio}. Keep the product exactly as in the reference image: same shape, color and details.`],
    ["生活场景图", `Lifestyle advertising photo featuring ${known} in a bright, premium real-life scene, natural window light, shallow depth of field, product in sharp focus as the hero, aspect ratio ${opts.ratio}. Keep the product exactly as in the reference image.`],
    ["细节特写图", `Extreme close-up macro advertising photo of ${known}, showing texture and craftsmanship details, dramatic soft light, premium commercial look, aspect ratio ${opts.ratio}. Keep the product exactly as in the reference image.`],
  ];
  const drafts: CreativeDraft[] = imgScenes.map(([style, prompt]) => ({
    kind: "图片生成任务", style, title: `${p.name} · ${style}`, body: `文生图提示词（${style}，${opts.ratio}）。${refNote}`,
    hashtags: "", coverText: "", voiceover: "", script: "", storyboard: "",
    promptText: prompt, negativePrompt: neg, ratio: opts.ratio, durationSecs: 0, notes: refNote,
  }));
  drafts.push({
    kind: "视频生成任务", style: "文生视频", title: `${p.name} · 广告短视频（文生视频）`,
    body: `文生视频提示词（${opts.duration}秒，${opts.ratio}）。${refNote}`,
    hashtags: "", coverText: "", voiceover: "", script: "", storyboard: storyboardFor("种草", p, points, opts.duration),
    promptText: `Cinematic product advertisement video of ${known}. Opening hook close-up, slow push-in camera, then smooth orbit shot showing details, then lifestyle usage scene, ending hero shot with soft light flare. Photorealistic, premium commercial style, ${opts.duration} seconds, aspect ratio ${opts.ratio}, no on-screen text. Keep the product exactly as in the reference image.`,
    negativePrompt: neg + ", no morphing, no flicker, no warped product",
    ratio: opts.ratio, durationSecs: opts.duration, notes: refNote,
  });
  drafts.push({
    kind: "视频生成任务", style: "图生视频", title: `${p.name} · 广告短视频（图生视频）`,
    body: `图生视频提示词：用商品封面图作首帧（${opts.duration}秒，${opts.ratio}）。${refNote}`,
    hashtags: "", coverText: "", voiceover: "", script: "", storyboard: storyboardFor("开箱", p, points, opts.duration),
    promptText: `Animate the product photo into a premium advertisement clip: gentle slow zoom-in, subtle light sweep across the product surface, slight parallax background movement, product stays perfectly still and unchanged in shape and color, photorealistic, ${opts.duration} seconds, aspect ratio ${opts.ratio}, no text overlay.`,
    negativePrompt: neg + ", no morphing, no product deformation, no flicker",
    ratio: opts.ratio, durationSecs: opts.duration, notes: refNote,
  });
  return drafts;
}

async function providerFor(ctx: Ctx, purpose: string) {
  const provs = await ctx.db<typeof schema>().select().from(schema.aiProviders).orderBy(asc(schema.aiProviders.priority));
  return provs.find((x) => x.purpose === purpose && x.status === "已配置（环境变量）" && x.provider !== MUSE_PROVIDER) ?? null;
}


// ---------- 系统内置 AI（不用填 Key 就能用；规则引擎先定事实，AI 只负责表达）----------
// 顺序：本地规则先识别品类/匹配商品/判转人工/算报价，AI 只能用给定事实写草稿；
// 草稿含底价、错价格或敏感夸大时自动退回规则草稿。AI 不可用时也退回，绝不中断客服流程。
async function agentMemoryText(ctx: Ctx, categoryName: string): Promise<string> {
  try {
    const notes = await ctx.db<typeof schema>().select().from(schema.agentNotes);
    const usable = notes.filter((n) => n.status === "启用" && (!n.categoryName || n.categoryName === categoryName));
    if (!usable.length) return "";
    return usable.slice(0, 12).map((n) => `- [${n.kind}] ${n.title}：${n.content}`).join("\n").slice(0, 3000);
  } catch { return ""; }
}

async function aiWriteReply(ctx: Ctx, input: {
  customerName: string; platform: string; language: string; categoryName: string;
  incoming: string; history: { direction: string; body: string }[];
  ruleDraft: string; facts: string; scriptTemplate: string; promptTemplate: string;
  floorPrice: number; allowedPrices: number[];
}): Promise<string | null> {
  try {
    const memory = await agentMemoryText(ctx, input.categoryName);
    const historyText = input.history.slice(-12)
      .map((m) => `${m.direction === "in" ? "客户" : "我们"}：${m.body}`).join("\n").slice(0, 4000);
    const out = await ctx.inference.complete(
      [
        `你是专业客服，正在 ${input.platform || "社交平台"} 回复客户「${input.customerName}」。`,
        `客户语言：${input.language || "跟随客户最新消息的语言"}。品类：${input.categoryName || "未确定"}。`,
        historyText ? `该客户之前的咨询历史（必须读完，不要把不同产品混淆）：\n${historyText}` : "该客户没有之前的咨询历史。",
        `客户最新消息：${input.incoming}`,
        `只能使用的真实商品事实（价格、规格、库存、卖点一律以此为准，不得编造）：\n${input.facts}`,
        input.scriptTemplate ? `商家话术模板（参考语气与结构，变量已替换在参考草稿里）：${input.scriptTemplate}` : "",
        input.promptTemplate ? `商家提示词要求：${input.promptTemplate}` : "",
        memory ? `商家长期记忆与规则（必须遵守）：\n${memory}` : "",
        `规则引擎参考草稿：${input.ruleDraft}`,
        "要求：写一条可直接发送的回复，语气自然专业、简短有推进感；只回答客户问的，结尾引导下一步（确认规格/留货/下单）；不要提底价、成本、内部规则；不要夸大承诺；不要出现参考草稿之外的价格数字。",
        '只输出 JSON 对象，格式必须严格为 {"reply":"这里放回复正文"}；不要输出 Markdown 代码块、解释或其他字段。',
      ].filter(Boolean).join("\n\n"),
      { schema: z.object({ reply: z.string().min(2).max(1500) }), timeout_secs: 45 },
    );
    const reply = out.reply.trim();
    if (!reply) return null;
    if (input.floorPrice > 0 && reply.includes(String(input.floorPrice))) return null;
    const nums = reply.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    const priceLike = nums.filter((n) => n >= 5);
    const bad = priceLike.some((n) => !input.allowedPrices.some((p) => Math.abs(p - n) < 0.01)
      && !input.facts.includes(String(n)) && !input.ruleDraft.includes(String(n))
      && !input.incoming.includes(String(n)));
    if (bad) return null;
    if (SENSITIVE_WORDS.some((w) => reply.includes(w) && !input.ruleDraft.includes(w))) return null;
    return reply;
  } catch (error) {
    console.error("[aiWriteReply] failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

async function notifyOnce(ctx: Ctx, kind: string, title: string, body: string, viewKey: string, dedupeKey: string): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const existing = await db.select().from(schema.notifications);
  if (existing.some((n) => n.dedupeKey === dedupeKey)) return false;
  await db.insert(schema.notifications).values({ kind, title, body, viewKey, dedupeKey });
  return true;
}

const money = (n: number) => Math.round(n * 100) / 100;

// 按平台适配发布文案（长度与风格），不改动价格/规格等事实信息
function adaptForPlatform(platform: string, title: string, body: string, hashtags: string): { title: string; caption: string; hashtags: string } {
  const short = body.replace(/\n+/g, " ").slice(0, 220);
  switch (platform) {
    case "X": return { title: title.slice(0, 80), caption: `${title}\n${short}`.slice(0, 260), hashtags: hashtags.split(" ").slice(0, 3).join(" ") };
    case "小红书": return { title: title.slice(0, 20), caption: `${body}\n\n${hashtags}`, hashtags };
    case "LinkedIn": return { title, caption: body.replace(/私信我|留言/g, "私信联系"), hashtags: hashtags.split(" ").slice(0, 5).join(" ") };
    case "WhatsApp": return { title, caption: `${title}\n${short}`, hashtags: "" };
    case "YouTube": return { title: title.slice(0, 100), caption: `${body}\n\n${hashtags}`, hashtags };
    case "Pinterest": return { title: title.slice(0, 100), caption: short, hashtags: hashtags.split(" ").slice(0, 6).join(" ") };
    case "微信": return { title: title.slice(0, 64), caption: body, hashtags: "" };
    default: return { title, caption: body, hashtags };
  }
}

// ---------- 邮件中心 / 信息采集 / 机器人引流销售：合规优先 ----------
// 合规红线：只联系已订阅/主动触发/公开商务联系方式且可退订的人；不买名单、不批量骚扰、不刷量。
// 未接发送/数据服务时状态如实停在「待配置/待接入」，绝不冒充已发送或已采集。
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SPAM_WORDS = ["免费赚钱", "日入过万", "稳赚", "点击领取大奖", "中奖", "博彩", "贷款秒批", "free money", "you won", "lottery", "crypto giveaway"];
function emailCompliance(subject: string, body: string, audienceCount: number, unsubscribedSkipped: number): CreativeCheck[] {
  const checks: CreativeCheck[] = [];
  if (!subject.trim()) checks.push({ level: "高风险", label: "缺少主题", detail: "邮件主题不能为空。" });
  else if (/[!！]{3,}|\${2,}/.test(subject)) checks.push({ level: "提醒", label: "主题夸张", detail: "主题含过多感叹号/金钱符号，容易进垃圾箱，建议改平实。" });
  else checks.push({ level: "通过", label: "主题", detail: "主题正常。" });
  if (!body.includes("{{退订链接}}") && !/(unsubscribe|退订)\s*[:：]?\s*https?:\/\//i.test(body)) {
    checks.push({ level: "高风险", label: "缺少退订链接", detail: "正文必须包含 {{退订链接}}（发送服务会自动替换为真实退订地址），没有退订入口的群发不合规，已拦截入队。" });
  } else checks.push({ level: "通过", label: "退订链接", detail: "正文包含退订入口，收件人可随时退订。" });
  if (!/\{\{公司名\}\}|\{\{发件人\}\}|公司|团队|store|shop|company/i.test(body)) {
    checks.push({ level: "提醒", label: "发件人身份", detail: "正文建议写明公司/店铺身份（可用 {{公司名}} 占位），让收件人知道是谁发的。" });
  }
  const spamHit = SPAM_WORDS.filter((w) => `${subject} ${body}`.toLowerCase().includes(w.toLowerCase()));
  if (spamHit.length) checks.push({ level: "高风险", label: "垃圾邮件词", detail: `出现「${spamHit.join("、")}」，极易被判垃圾邮件并伤域名信誉，请删改。` });
  else checks.push({ level: "通过", label: "垃圾邮件词", detail: "未发现常见垃圾邮件词。" });
  const sensitiveHit = SENSITIVE_WORDS.filter((w) => `${subject} ${body}`.toLowerCase().includes(w.toLowerCase()));
  if (sensitiveHit.length) checks.push({ level: "提醒", label: "夸大宣称", detail: `出现「${sensitiveHit.join("、")}」，建议删改后再发。` });
  checks.push({
    level: audienceCount ? "通过" : "提醒", label: "收件人群",
    detail: audienceCount
      ? `只发给已订阅联系人 ${audienceCount} 人；已退订/勿联系/未确认自动跳过 ${unsubscribedSkipped} 人。`
      : "当前分组没有已订阅联系人，群发队列为空；请先导入并确认订阅状态（不买名单）。",
  });
  return checks;
}
function classifyEmail(subject: string, body: string): { category: string; draft: string } {
  const t = `${subject} ${body}`.toLowerCase();
  const has = (ws: string[]) => ws.some((w) => t.includes(w));
  if (has(["退款", "退货", "损坏", "破损", "投诉", "refund", "return", "damaged", "complaint"])) {
    return { category: "售后", draft: "您好，非常抱歉给您带来不便。您的问题我们已记录并转专人处理，请提供订单号和照片，我们会尽快给您解决方案。\n\nHello, sorry for the inconvenience. Please share your order number and photos, and our team will follow up shortly." };
  }
  if (has(["批发", "报价", "采购", "起订", "代理", "wholesale", "bulk", "quote", "moq", "distributor", "price list"])) {
    return { category: "批发询价", draft: "您好，感谢询价。为了给您准确报价，请告诉我：需要的产品和规格、数量、收货国家/城市。我们确认后马上回复价格和交期。\n\nHello, thanks for your inquiry. Please share the product, quantity and destination country/city so we can quote accurately." };
  }
  if (has(["订单", "发货", "物流", "快递", "order", "shipping", "tracking", "delivery"])) {
    return { category: "订单物流", draft: "您好，感谢您的订单。请提供订单号，我们马上帮您查询发货和物流状态。\n\nHello, please share your order number and we will check the shipping status for you." };
  }
  if (has(["合作", "加盟", "经销", "partner", "cooperation", "reseller"])) {
    return { category: "合作", draft: "您好，感谢您对合作的兴趣。请简单介绍您的公司、所在国家和销售渠道，我们评估后回复合作方式。\n\nHello, thanks for your interest in partnering with us. Please tell us about your company, country and sales channels." };
  }
  if (has(["价格", "多少钱", "price", "how much", "cost"])) {
    return { category: "询价", draft: "您好，感谢咨询。请告诉我您看中的产品和规格，我马上确认价格和库存。\n\nHello, thanks for asking. Please tell me which product and option you like, and I will confirm price and stock." };
  }
  if (has(["中奖", "博彩", "贷款", "lottery", "casino", "viagra"])) {
    return { category: "疑似垃圾", draft: "" };
  }
  return { category: "其他", draft: "您好，感谢您的来信，我们已收到并会尽快回复。如是询价，请补充产品、数量和收货国家。\n\nHello, thanks for your email. We will reply shortly." };
}

// ---------- 全平台目录（参考资料；用户编辑/自定义平台与账号状态真实存数据库） ----------
export const EXECUTION_MODES = ["官方接口", "Ego浏览器", "Chrome/Edge浏览器", "云端浏览器", "内置真机", "云手机", "人工操作"];
export const CONNECTION_STATUSES = ["待授权", "待审核", "待设备", "人工确认", "已配置"];
const SAFE = "一账号一固定设备/浏览器环境；严格限频，不群发陌生人、不刷粉刷赞；出现验证码、警告或限流立即停下转人工；登录与验证码由你本人完成。";
export const PLATFORM_CATALOG = [
  { name: "TikTok", region: "海外", contentTypes: "短视频、直播、图文", defaultSize: "9:16 · 1080×1920", recommendedMode: "官方接口",
    apiCapability: "官方 Content Posting API 可发布视频/图文；企业消息与评论能力需企业账号与对应权限。未审核应用发布内容可能仅自己可见。",
    reviewReq: "需注册开发者应用并通过审核，填写应用用途、隐私政策等；企业消息另需资质与地区资格。",
    safetyRules: SAFE + " 新号先正常养号，发布与互动保持真人节奏。" },
  { name: "抖音", region: "国内", contentTypes: "短视频、直播、图文", defaultSize: "9:16 · 1080×1920", recommendedMode: "官方接口",
    apiCapability: "抖音开放平台提供视频发布、数据等能力，按应用类目授权；私信/评论能力对普通商家开放有限，多走企业号后台。",
    reviewReq: "需开发者/企业资质认证与应用审核，能力逐项申请；个人号可用能力很少。",
    safetyRules: SAFE + " 注意国内广告与电商合规，功效类话术先审。" },
  { name: "快手", region: "国内", contentTypes: "短视频、直播、图文", defaultSize: "9:16 · 1080×1920", recommendedMode: "官方接口",
    apiCapability: "快手开放平台提供发布、数据等接口，按应用类目授权；私信自动化能力有限。",
    reviewReq: "需开发者资质与应用审核，企业号/商家号能力更完整。",
    safetyRules: SAFE },
  { name: "小红书", region: "国内", contentTypes: "图文笔记、视频笔记、直播", defaultSize: "图文 3:4 · 1080×1440；视频 9:16", recommendedMode: "人工操作",
    apiCapability: "没有面向普通商家的通用自动发布/私信官方接口；商家走商家后台、蒲公英等官方工具，发布与回复以人工或浏览器辅助为主。",
    reviewReq: "企业号需营业执照认证；聚光/蒲公英等投放与达人合作另需开通资质。",
    safetyRules: SAFE + " 严防站外引流违规话术，不批量私信。" },
  { name: "微信", region: "国内", contentTypes: "公众号图文、视频号、社群、企业微信", defaultSize: "公众号封面 2.35:1；视频号 9:16", recommendedMode: "官方接口",
    apiCapability: "公众号/小程序/企业微信有官方接口（菜单、模板/客服消息、素材等）；个人微信没有自动营销接口，任何外挂都有封号风险，禁止使用。",
    reviewReq: "公众号/企业微信需主体认证；客服消息有时间窗口与模板限制。",
    safetyRules: SAFE + " 个人微信只人工使用，不用外挂、不批量加好友群发。" },
  { name: "Instagram", region: "海外", contentTypes: "Reels、帖子、Story、直播", defaultSize: "Reels 9:16；帖子 4:5 · 1080×1350", recommendedMode: "官方接口",
    apiCapability: "Graph API 可为专业账号发布帖子/Reels、读评论与私信（Messaging），需绑定 Facebook 主页。",
    reviewReq: "需 Meta 应用审核逐项申请权限；私信有 24 小时回复窗口等规则。",
    safetyRules: SAFE + " 不用第三方自动点赞/关注工具。" },
  { name: "Facebook", region: "海外", contentTypes: "主页帖子、Reels、直播、Messenger", defaultSize: "4:5 或 9:16 · 1080×1350/1920", recommendedMode: "官方接口",
    apiCapability: "Graph API 可发布主页内容、管理评论，Messenger 平台可接客服消息（需页面权限）。",
    reviewReq: "需 Meta 应用审核与主页管理员授权；消息类权限审核较严。",
    safetyRules: SAFE },
  { name: "WhatsApp", region: "海外", contentTypes: "客服消息、模板消息、商品目录", defaultSize: "图文 1:1 · 1080×1080", recommendedMode: "官方接口",
    apiCapability: "WhatsApp Business Platform（Cloud API）可发客服/模板消息与商品消息；个人版没有合规自动群发接口。",
    reviewReq: "需企业验证、专用号码、模板逐条审核；营销消息需用户同意，24 小时窗口外只能用模板。",
    safetyRules: SAFE + " 只联系已同意的客户，投诉率过高会降级甚至封号。" },
  { name: "YouTube", region: "海外", contentTypes: "长视频、Shorts、直播、社区帖", defaultSize: "长视频 16:9 · 1920×1080；Shorts 9:16", recommendedMode: "官方接口",
    apiCapability: "Data API 可上传视频、管理评论与播放列表；有每日配额。",
    reviewReq: "需 Google 开发者项目与 OAuth 授权；未通过审核的应用上传视频可能被设为私密，配额提升需申请。",
    safetyRules: SAFE + " 注意版权与重复内容政策。" },
  { name: "Pinterest", region: "海外", contentTypes: "Pin 图文、视频 Pin、商品 Pin", defaultSize: "2:3 · 1000×1500", recommendedMode: "官方接口",
    apiCapability: "Pinterest API 可创建 Pin、管理画板与读取数据（需相应权限）。",
    reviewReq: "需开发者应用审核，商业账号更适合商家使用。",
    safetyRules: SAFE },
  { name: "X", region: "海外", contentTypes: "帖子、视频、直播、Spaces", defaultSize: "16:9 或 1:1 · 1600×900", recommendedMode: "官方接口",
    apiCapability: "X API 可发帖、读数据；私信与高频能力受付费套餐与限额限制。",
    reviewReq: "需开发者账号与付费层级，额度按套餐计费，规则变动较频繁，以官方最新为准。",
    safetyRules: SAFE + " 避免重复发帖与批量关注。" },
  { name: "Telegram", region: "海外", contentTypes: "频道、群组、机器人客服", defaultSize: "16:9 · 1280×720", recommendedMode: "官方接口",
    apiCapability: "Bot API 官方免费：机器人可发频道/群消息、做客服菜单；用户需先与机器人互动。",
    reviewReq: "无需审核，找 BotFather 建机器人即可；个人账号自动化（非 Bot）风险高，不推荐。",
    safetyRules: SAFE + " 只用 Bot 与频道管理员身份运营，不用个人号批量拉人。" },
  { name: "LinkedIn", region: "海外", contentTypes: "公司主页帖子、文章、InMail", defaultSize: "1.91:1 或 1:1 · 1200×627", recommendedMode: "人工操作",
    apiCapability: "公司主页发布有 Marketing/Community API；个人发帖、加好友、私信的官方自动化能力非常有限，需合作伙伴资质。",
    reviewReq: "API 需申请合作伙伴权限并审核，周期较长；先人工运营公司主页。",
    safetyRules: SAFE + " 不批量加好友/发 InMail 骚扰，领英对自动化封号很严。" },
  { name: "微博", region: "国内", contentTypes: "图文、视频、直播", defaultSize: "16:9 或 1:1", recommendedMode: "官方接口",
    apiCapability: "微博开放平台提供发博、数据等接口，按应用等级授权；私信能力受限。",
    reviewReq: "需开发者认证与应用审核，企业蓝V能力更完整。",
    safetyRules: SAFE },
  { name: "B站", region: "国内", contentTypes: "长视频、动态、直播", defaultSize: "16:9 · 1920×1080", recommendedMode: "人工操作",
    apiCapability: "开放平台与创作中心提供投稿等能力，面向机构/合作方为主；普通 UP 主以人工投稿为主。",
    reviewReq: "企业/机构认证后能力更完整，接口需资质审核。",
    safetyRules: SAFE + " 注意搬运与版权审核。" },
  { name: "Threads", region: "海外", contentTypes: "图文帖子、短视频", defaultSize: "4:5 · 1080×1350", recommendedMode: "官方接口",
    apiCapability: "Meta Threads API 可发布帖子、回复与读数据（需相应权限）。",
    reviewReq: "需 Meta 应用审核并绑定 Instagram 账号授权。",
    safetyRules: SAFE },
];

const categoryIn = z.object({
  sessionToken: tokenField,
  id: z.number().int().optional(),
  name: s(60), keywords: s(500), scriptTemplate: s(2000), promptTemplate: s(2000),
  handoffKeywords: s(500), status: s(20),
});
const productIn = z.object({
  sessionToken: tokenField,
  id: z.number().int().optional(),
  name: s(120), categoryName: s(60), sku: s(60),
  price: z.number().min(0).max(10000000).default(0),
  floorPrice: z.number().min(0).max(10000000).default(0),
  currency: s(10), specs: s(300), stock: z.number().int().min(0).max(100000000).default(0),
  sellingPoints: s(1000), taboos: s(1000), description: s(2000), imageUrl: s(1000),
  attributes: z.array(z.object({ key: s(60), value: s(300) })).max(30).default([]),
  imageKeys: z.array(z.string().max(200)).max(8).default([]),
  keepFloor: z.boolean().default(false),
  status: s(20),
});
const customerIn = z.object({
  sessionToken: tokenField,
  id: z.number().int().optional(),
  name: s(80), platform: s(40), handle: s(120), categoryName: s(60),
  country: s(60), language: s(40), notes: s(1000), status: s(30),
});
const leadIn = z.object({
  sessionToken: tokenField,
  id: z.number().int().optional(),
  company: s(120), contactName: s(80), roleTitle: s(80), categoryName: s(60),
  country: s(60), language: s(40), email: s(120), phone: s(60), website: s(300),
  source: s(200), platformName: s(60), notes: s(1000), status: s(30), nextDate: s(20),
});
const publishIn = z.object({
  sessionToken: tokenField,
  id: z.number().int().optional(),
  platformName: s(60), groupId: s(60), coverUrl: s(1000), sizeSpec: s(80),
  contentType: s(30), publishUrl: s(1000),
  title: s(200), caption: s(2000), hashtags: s(500), categoryName: s(60),
  productName: s(120), account: s(120), scheduledAt: s(30), status: s(30), notes: s(1000),
});
const platformIn = z.object({
  sessionToken: tokenField,
  id: z.number().int().optional(),
  name: s(60), region: s(30), contentTypes: s(200), apiCapability: s(1000),
  reviewReq: s(1000), safetyRules: s(1000), defaultSize: s(80),
  recommendedMode: s(40), status: s(20),
});
const platformAccountIn = z.object({
  sessionToken: tokenField,
  id: z.number().int().optional(),
  platformName: s(60), accountName: s(120), handle: s(120), profileUrl: s(500),
  country: s(60), language: s(40), categoryName: s(60), owner: s(60),
  executionMode: s(40), connectionStatus: s(30),
  dailyLimit: z.number().int().min(0).max(10000).default(0), notes: s(1000),
});

// ---------- Agent 任务模板：创建时按模板自动拆解子任务（{scope} 替换为品类/商品/平台/账号） ----------
const TASK_TEMPLATE_SUBTASKS: Record<string, string[]> = {
  "每日获客": [
    "确认获客范围：{scope}，明确国家、语言与目标客户类型",
    "扫描公开渠道（官网/商家目录/展会/企业主页）收集候选公司",
    "核实决策人，排除业务员/前台/助理等非决策人",
    "验真评分并分批，生成首触话术草稿",
    "人工确认名单与话术后进入机器人跟进（不批量骚扰）",
    "复盘今日新增线索、回复与下一步跟进日期",
  ],
  "内容创作发布": [
    "确认商品资料齐全：{scope}（图片、价格、规格、卖点、禁忌）",
    "生成标题、文案、话题、口播稿、脚本与图片/视频提示词",
    "防错检查：价格、规格、品类不串、敏感词与夸大宣称",
    "人工确认敏感内容与成品素材",
    "适配各平台尺寸与文案，送入统一发布队列",
    "记录发布链接，复盘播放、互动与询盘数据",
  ],
  "客服跟进": [
    "读取客户历史对话与所属品类：{scope}，避免产品混淆",
    "筛选待回复、转人工与长时间未跟进的对话",
    "用真实商品资料生成回复草稿，核对价格、规格与库存",
    "人工确认报价、承诺与敏感回复后再发送",
    "记录客户意向、异议与下一步跟进时间",
    "汇总未解决事项并更新每日汇总",
  ],
  "决策人扫描": [
    "确认扫描范围：{scope}（品类、国家、公司类型）",
    "从公开来源收集公司与联系人信息并标注来源链接",
    "识别老板/负责人/采购等决策人，排除业务员与前台",
    "核实官网、企业邮箱与电话真实性，去重",
    "按决策权、可信度、意向评分分批",
    "人工确认第一批名单后进入线索跟进",
  ],
  "邮件群发": [
    "确认发送分组与订阅状态：{scope}，只发订阅/老客户/公开商务联系人",
    "检查退订、黑名单与合规要求，准备退订链接",
    "准备邮件模板与个性化变量，核对价格与链接",
    "人工审批发送名单、主题与正文",
    "进入发送队列，跟踪退信、打开、点击与回复",
    "复盘效果，处理退订与回复，转入客服跟进",
  ],
  "数据复盘": [
    "汇总周期数据：{scope}（发布、询盘、线索、成交、退款）",
    "对比各平台/品类/账号表现，找出异常",
    "分析高转化内容与话术，沉淀可复用模板",
    "列出问题清单：未回复、未发布、库存与价格异常",
    "人工确认下周期重点与资源分配",
    "生成复盘结论并更新每日汇总",
  ],
  "自定义": [
    "确认目标与资料是否齐全：{scope}",
    "收集所需数据（商品/客户/线索/发布队列）",
    "生成执行方案与话术/内容草稿",
    "人工确认后执行并记录结果",
    "复盘结果，更新每日汇总",
  ],
};

// ---------- 自动回复与引流总控：开关、模式、评论分级、引流方式、邮件合规、安全熔断 ----------
const AUTOMATION_MODES = ["关闭", "只生成草稿", "人工确认后发", "全自动发送"];
const AUTOMATION_SCOPES = ["总控", "平台", "账号", "品类"];
const COMMENT_GRADES = ["询价", "尺码规格", "夸赞", "质疑", "负面敏感", "垃圾广告"];
const COMMENT_ACTIONS = ["回复草稿", "人工确认回复", "引流到私信", "转人工", "隐藏建议", "忽略"];
const LEAD_METHODS = ["评论关键词", "置顶评论", "主页链接", "简介钩子", "直播口播", "广告点击", "独立站弃购", "邮件订阅", "公开商务邮箱"];
const DEFAULT_COMMENT_POLICY: Record<string, string> = {
  "询价": "引流到私信", "尺码规格": "人工确认回复", "夸赞": "回复草稿",
  "质疑": "转人工", "负面敏感": "转人工", "垃圾广告": "隐藏建议",
};
const DEFAULT_LEAD_POLICY: Record<string, boolean> = Object.fromEntries(LEAD_METHODS.map((m) => [m, true]));
const DEFAULT_EMAIL_POLICY = {
  onlySubscribedOrPublic: true, firstMailLowFreq: true, unsubscribeLink: true,
  dailyCap: 50, stopOnUnsubscribe: true, requireApprovalFirstBatch: true,
};
const DEFAULT_SAFETY_POLICY = {
  perHourLimit: 20, dailyLimit: 100, randomDelayMinSecs: 30, randomDelayMaxSecs: 180,
  nightPauseStart: "23:00", nightPauseEnd: "08:00",
  circuitOnCaptcha: true, circuitOnWarning: true, anomalyToHuman: true, stopOnReject: true,
};
function parsePolicy<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const v = JSON.parse(raw) as unknown;
    if (v && typeof v === "object" && !Array.isArray(v)) return { ...fallback, ...(v as Record<string, unknown>) } as T;
  } catch { /* ignore */ }
  return fallback;
}

async function buildRobotDaily(ctx: Ctx): Promise<number> {
  const db = ctx.db<typeof schema>();
  const today = new Date().toISOString().slice(0, 10);
  const [leads, msgs, custs, inbox, rules, seqs, existing] = await Promise.all([
    db.select().from(schema.leads), db.select().from(schema.messages), db.select().from(schema.customers),
    db.select().from(schema.emailInbox), db.select().from(schema.robotRules),
    db.select().from(schema.salesSequences), db.select().from(schema.robotWorkItems),
  ]);
  const have = new Set(existing.filter((x) => x.workDate === today).map((x) => x.title));
  const items: { title: string; type: string; targetName: string; platformName: string; categoryName: string; status: string; dealStage: string; script: string; ruleId?: number; sequenceId?: number; notes: string }[] = [];
  for (const l of leads.filter((x) => x.nextDate && x.nextDate <= today && !["已拒绝", "勿联系", "已成交"].includes(x.status)).slice(0, 20)) {
    items.push({ title: `跟进到期线索：${l.company || l.contactName}`, type: "跟进", targetName: l.company || l.contactName,
      platformName: l.platformName, categoryName: l.categoryName, status: "待人工确认", dealStage: "已触达",
      script: `您好，我是之前和您联系过的。关于${l.categoryName || "产品"}，您这边考虑得怎么样？需要我按您的数量和国家重新报价吗？`,
      notes: `线索批次：${l.batch}；${l.verdict}` });
  }
  for (const m of msgs.filter((x) => x.status === "转人工").slice(-10)) {
    const cust = custs.find((c) => c.id === m.customerId);
    items.push({ title: `转人工对话接手：${cust?.name ?? "客户"}`, type: "谈单", targetName: cust?.name ?? "",
      platformName: cust?.platform ?? "", categoryName: m.categoryName, status: "转人工", dealStage: "谈判中",
      script: "", notes: m.reason || m.body });
  }
  for (const e of inbox.filter((x) => x.status === "待处理" || x.status === "转人工").slice(0, 10)) {
    items.push({ title: `回复客服邮件：${e.subject || e.fromEmail}`, type: "跟进", targetName: e.fromName || e.fromEmail,
      platformName: "邮件", categoryName: "", status: e.status === "转人工" ? "转人工" : "待人工确认",
      dealStage: "已回复", script: e.replyDraft, notes: `邮件分类：${e.category}` });
  }
  for (const r of rules.filter((x) => x.status === "启用")) {
    items.push({ title: `引流巡检：${r.name}（${r.platformName || "全平台"}）`, type: "引流", targetName: "",
      platformName: r.platformName, categoryName: r.categoryName, status: "待执行", dealStage: "新线索",
      script: r.replyTemplate, ruleId: r.id,
      notes: `检查${r.triggerType}触发（关键词：${r.keywords || "—"}），今日限频 ${r.dailyLimit}，分流到${r.destination}；只回应主动触发的客户。` });
  }
  for (const sq of seqs.filter((x) => x.status === "启用")) {
    let steps: { day: number; channel: string; script: string; condition: string }[] = [];
    try { steps = JSON.parse(sq.stepsJson) as typeof steps; } catch { steps = []; }
    const first = steps[0];
    items.push({ title: `销售序列推进：${sq.name}`, type: "跟进", targetName: sq.audience,
      platformName: first?.channel ?? "", categoryName: sq.categoryName, status: "待人工确认",
      dealStage: "已触达", script: first?.script ?? "", sequenceId: sq.id,
      notes: `共 ${steps.length} 步；停止条件：${sq.stopConditions}` });
  }
  let added = 0;
  for (const it of items) {
    if (have.has(it.title)) continue;
    await db.insert(schema.robotWorkItems).values({
      workDate: today, title: it.title, type: it.type, ruleId: it.ruleId ?? 0, sequenceId: it.sequenceId ?? 0,
      targetName: it.targetName, platformName: it.platformName, categoryName: it.categoryName,
      status: it.status, dealStage: it.dealStage, script: it.script, notes: it.notes,
      logJson: JSON.stringify([{ at: new Date().toISOString(), text: "机器人生成今日工作项" }]),
    });
    added++;
  }
  return added;
}


// 真实公开渠道扫描：系统内置联网搜索找公开商务页面，AI 只做严格抽取——
// 邮箱/电话必须在搜索原文里出现、来源链接必须是搜索结果原链接，抽不到就留空，绝不编造联系方式。
async function scanCollectionTask(ctx: Ctx, taskId: number): Promise<{ added: number; total: number; scanned: number }> {
  const db = ctx.db<typeof schema>();
  const [task] = await db.select().from(schema.collectionTasks).where(eq(schema.collectionTasks.id, taskId));
  if (!task) throw new Error("采集任务不存在");
  if (task.status === "已暂停") throw new Error("采集任务已暂停，先启用再扫描");
  const queryParts = [task.keywords, task.categoryName, task.companyType, task.country,
    "wholesale distributor buyer contact company"].filter(Boolean);
  const query = queryParts.join(" ").slice(0, 200);
  let results: { title: string; url: string | null; source: string | null; snippet: string | null }[] = [];
  try {
    const res = await ctx.tool.web_search(query, { timeout_secs: 60 });
    results = res.content.results ?? [];
  } catch {
    throw new Error("联网搜索暂时不可用，本次没有扫描到任何结果（没有冒充已扫描），请稍后重试或手动导入公开渠道结果");
  }
  const usable = results.filter((r) => r.url).slice(0, 15);
  const now = new Date();
  const next = new Date(now.getTime() + (task.schedule === "每周" ? 7 : 1) * 24 * 3600 * 1000);
  await db.update(schema.collectionTasks).set({
    status: "可定时扫描", lastRunAt: now.toISOString().slice(0, 16),
    nextRunAt: task.schedule === "手动" ? "" : `${next.toISOString().slice(0, 10)} ${task.scheduleTime || "09:00"}`,
    updatedAt: now,
  }).where(eq(schema.collectionTasks.id, task.id));
  if (!usable.length) {
    const mine = (await db.select().from(schema.collectionResults)).filter((r) => r.taskId === task.id);
    return { added: 0, total: mine.length, scanned: 0 };
  }
  const corpus = usable.map((r, i) => `[${i}] 标题：${r.title}\n链接：${r.url}\n摘要：${r.snippet ?? ""}`).join("\n\n").slice(0, 12000);
  type Extracted = { company: string; contactName: string; roleTitle: string; email: string; phone: string; website: string; sourceUrl: string; rawNotes: string };
  let items: Extracted[] = [];
  try {
    const out = await ctx.inference.complete(
      [
        `从下面公开网页搜索结果里，抽取与「${task.categoryName || task.keywords || "目标行业"}」相关的真实公司/商家信息。`,
        "严格规则：只能抄搜索结果里出现的内容；邮箱、电话、联系人姓名、职位在原文没出现就留空，绝不猜测或编造；sourceUrl 必须原样复制对应结果的链接；个人社交主页、新闻、百科、招聘广告本身不要抽；同一公司只保留一条。",
        corpus,
      ].join("\n\n"),
      {
        schema: z.object({
          items: z.array(z.object({
            company: z.string().max(160), contactName: z.string().max(80), roleTitle: z.string().max(80),
            email: z.string().max(160), phone: z.string().max(60), website: z.string().max(300),
            sourceUrl: z.string().max(500), rawNotes: z.string().max(400),
          })).max(15),
        }),
        timeout_secs: 60,
      },
    );
    items = out.items;
  } catch { items = []; }
  const urlSet = new Set(usable.map((r) => r.url as string));
  const corpusLower = corpus.toLowerCase();
  const existing = await db.select().from(schema.collectionResults);
  const leads = await db.select().from(schema.leads);
  const seen = new Set(existing.map((r) => `${r.company.toLowerCase()}|${r.email.toLowerCase()}|${r.website.toLowerCase()}`));
  let added = 0;
  for (const it of items) {
    const company = it.company.trim();
    if (!company || !urlSet.has(it.sourceUrl)) continue;
    const email = EMAIL_RE.test(it.email.trim()) && corpusLower.includes(it.email.trim().toLowerCase()) ? it.email.trim() : "";
    const phoneDigits = it.phone.replace(/\D/g, "");
    const phone = phoneDigits.length >= 7 && corpus.replace(/\D/g, "").includes(phoneDigits) ? it.phone.trim() : "";
    const website = it.website.trim() && corpusLower.includes(it.website.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "")) ? it.website.trim() : it.sourceUrl;
    const key = `${company.toLowerCase()}|${email.toLowerCase()}|${website.toLowerCase()}`;
    const dupResult = existing.find((r) => r.company.toLowerCase() === company.toLowerCase() && company.length > 2);
    const dupLead = leads.some((l) => l.company.toLowerCase() === company.toLowerCase() && company.length > 2);
    if (seen.has(key)) continue;
    seen.add(key);
    const scored = scoreLead({
      company, roleTitle: it.roleTitle, categoryName: task.categoryName, country: task.country,
      language: task.language, email, phone, website, source: "公开渠道联网搜索", notes: it.rawNotes, status: "待核实",
    });
    const excluded = scored.batch.includes("不联系");
    await db.insert(schema.collectionResults).values({
      taskId: task.id, company, contactName: it.contactName.trim(), roleTitle: it.roleTitle.trim(),
      email, phone, website, country: task.country, language: task.language,
      categoryName: task.categoryName, source: "公开渠道联网搜索", sourceUrl: it.sourceUrl,
      rawNotes: `${it.rawNotes}${dupLead ? "（线索池已有同名公司）" : ""}`,
      decisionScore: scored.decisionScore, credibilityScore: scored.credibilityScore,
      intentScore: scored.intentScore, verdict: scored.verdict,
      status: excluded ? "已排除" : dupResult ? "重复" : "待核实",
      duplicateOf: dupResult?.id ?? 0,
    });
    added++;
  }
  const mine = (await db.select().from(schema.collectionResults)).filter((r) => r.taskId === task.id);
  return { added, total: mine.length, scanned: usable.length };
}


// 订单联动：进入已付款/已发货/已完成自动扣库存+记收入；取消/退款自动恢复库存+记支出。
// skipFinance=true 时只联动库存（售后全额退款已单独记账，避免重复记支出）。
async function applyOrderEffects(
  ctx: Ctx,
  old: typeof schema.orders.$inferSelect | null,
  order: typeof schema.orders.$inferSelect,
  skipFinance = false,
) {
  const db = ctx.db<typeof schema>();
  const paid = (x: string) => ["已付款", "已发货", "已完成"].includes(x);
  const wasPaid = old ? paid(old.status) : false;
  const isPaid = paid(order.status);
  const today = new Date().toISOString().slice(0, 10);
  if (isPaid && !wasPaid) {
    if (order.productId && !order.stockDeducted) {
      const [p] = await db.select().from(schema.products).where(eq(schema.products.id, order.productId));
      if (p) {
        await db.update(schema.products).set({ stock: Math.max(0, p.stock - order.qty), updatedAt: new Date() })
          .where(eq(schema.products.id, p.id));
      }
      await db.update(schema.orders).set({ stockDeducted: 1 }).where(eq(schema.orders.id, order.id));
    }
    if (!skipFinance && order.total > 0) {
      await db.insert(schema.financeEntries).values({
        entryDate: today, type: "收入", category: "订单收入", amount: order.total,
        currency: order.currency, channel: order.payMethod || order.platformName,
        orderId: order.id, orderNo: order.orderNo,
        expectedAmount: order.total, actualAmount: order.total, reconciled: 0,
        notes: `订单 ${order.orderNo} 付款自动记账，实收核对后标已对账`,
      });
    }
  }
  if (!isPaid && wasPaid && ["已取消", "已退款"].includes(order.status)) {
    if (order.productId && order.stockDeducted) {
      const [p] = await db.select().from(schema.products).where(eq(schema.products.id, order.productId));
      if (p) {
        await db.update(schema.products).set({ stock: p.stock + order.qty, updatedAt: new Date() })
          .where(eq(schema.products.id, p.id));
      }
      await db.update(schema.orders).set({ stockDeducted: 0 }).where(eq(schema.orders.id, order.id));
    }
    if (!skipFinance && order.total > 0) {
      await db.insert(schema.financeEntries).values({
        entryDate: today, type: "支出", category: order.status === "已退款" ? "订单退款" : "订单取消退款",
        amount: order.total, currency: order.currency, channel: order.payMethod || order.platformName,
        orderId: order.id, orderNo: order.orderNo,
        expectedAmount: order.total, actualAmount: order.total, reconciled: 0,
        notes: `订单 ${order.orderNo} ${order.status}自动记账`,
      });
    }
  }
}

// ---------- 全自动工作流引擎 ----------
// 状态机：待执行 → 执行中 →（待人工确认 / 待连接 / 重试中）→ 已完成 / 失败待处理。
// 自动步真正执行并校验结果；人工步必须确认且校验真实数据（订单真付款、真发货才算完成）；
// 平台未接通的步停在「待连接」不假装完成；失败按限次+间隔重试，超时卡住转人工待办；全程日志。
type WStep = {
  key: string; label: string; mode: "自动" | "人工确认" | "待连接";
  status: string; attempts: number; lastError: string; startedAt: string; doneAt: string; verifyNote: string;
};
const WORKFLOW_TEMPLATES: Record<string, { label: string; steps: { key: string; label: string; mode: WStep["mode"] }[] }> = {
  "商品上新全流程": {
    label: "商品上新全流程",
    steps: [
      { key: "product_ready", label: "商品资料校验（价格/规格/图片）", mode: "自动" },
      { key: "creative_generate", label: "AI生成整套素材（文案/脚本/提示词）", mode: "自动" },
      { key: "creative_confirm", label: "人工确认素材敏感内容", mode: "人工确认" },
      { key: "publish_queue", label: "自动送多平台发布队列", mode: "自动" },
      { key: "platform_publish", label: "平台发布（接口未接通停待连接）", mode: "待连接" },
      { key: "inbox_reply", label: "评论私信进收件箱并生成AI回复", mode: "人工确认" },
      { key: "order_paid", label: "谈单建单并收款", mode: "人工确认" },
      { key: "ship", label: "发货填物流单号", mode: "人工确认" },
      { key: "aftercare", label: "售后回访与复购跟进", mode: "人工确认" },
      { key: "finance_reconcile", label: "财务记账与对账校验", mode: "自动" },
    ],
  },
  "每日获客全流程": {
    label: "每日获客全流程",
    steps: [
      { key: "collect_scan", label: "联网扫描公开渠道找决策人", mode: "自动" },
      { key: "leads_push", label: "决策人自动送线索池分批", mode: "自动" },
      { key: "lead_follow", label: "线索跟进/转客户", mode: "人工确认" },
      { key: "reply_draft", label: "AI回复草稿确认发送", mode: "人工确认" },
      { key: "order_create", label: "建单收款", mode: "人工确认" },
    ],
  },
  "订单履约全流程": {
    label: "订单履约全流程",
    steps: [
      { key: "order_confirm", label: "订单资料校验", mode: "自动" },
      { key: "payment", label: "客户付款确认", mode: "人工确认" },
      { key: "ship", label: "发货填物流单号", mode: "人工确认" },
      { key: "aftercare", label: "售后回访与复购跟进", mode: "人工确认" },
      { key: "finance_reconcile", label: "财务记账与对账校验", mode: "自动" },
    ],
  },
};

function parseWSteps(json: string): WStep[] {
  try { return JSON.parse(json) as WStep[]; } catch { return []; }
}
function parseWLogs(json: string): { at: string; text: string }[] {
  try { return JSON.parse(json) as { at: string; text: string }[]; } catch { return []; }
}

async function executeWorkflowStep(ctx: Ctx, run: typeof schema.workflowRuns.$inferSelect, step: WStep): Promise<string> {
  const db = ctx.db<typeof schema>();
  const today = new Date().toISOString().slice(0, 10);
  if (step.key === "product_ready") {
    const [p] = run.productId
      ? await db.select().from(schema.products).where(eq(schema.products.id, run.productId))
      : [undefined];
    if (!p) throw new Error("还没有选择商品：先在商品中心录入并在创建工作流时选商品");
    const missing = [
      p.price <= 0 ? "售价" : "", !p.specs ? "规格" : "",
      !productImageKeys(p).length && !p.imageUrl ? "商品图" : "",
    ].filter(Boolean);
    if (missing.length) throw new Error(`商品「${p.name}」缺${missing.join("、")}，补齐后重试（不会带病推进）`);
    return `商品「${p.name}」资料完整：${p.currency} ${p.price}，规格 ${p.specs}，库存 ${p.stock}`;
  }
  if (step.key === "creative_generate") {
    const [p] = await db.select().from(schema.products).where(eq(schema.products.id, run.productId));
    if (!p) throw new Error("商品不存在，无法生成素材");
    const existing = (await db.select().from(schema.creativeAssets)).filter((a) => a.productId === p.id);
    if (existing.length) return `已有 ${existing.length} 条素材，跳过重复生成`;
    const cats = await db.select().from(schema.categories);
    const allProds = await db.select().from(schema.products);
    const category = cats.find((c) => c.name === p.categoryName) ?? null;
    const points = extractCorePoints(p);
    const opts = { goal: "种草转化", audience: "", language: "中文", tone: "真实种草", includePrice: true, extra: "", duration: 30, ratio: "9:16" };
    const drafts = ["测评式", "开箱", "对比", "教程"].map((st) => copyDraft(st, p, points, opts));
    drafts.push(...mediaDrafts(p, points, opts));
    const batchId = `wf-${Date.now().toString(36)}`;
    for (const d of drafts) {
      const checks = creativeChecks({
        product: p, category, allCategories: cats, otherProducts: allProds,
        text: [d.title, d.body, d.hashtags, d.coverText, d.voiceover, d.script].join("\n"), includePrice: true,
      });
      const isMedia = d.kind !== "文案方案";
      await db.insert(schema.creativeAssets).values({
        batchId, productId: p.id, productName: p.name, categoryName: p.categoryName,
        kind: d.kind, style: d.style, title: d.title, body: d.body, hashtags: d.hashtags,
        coverText: d.coverText, voiceover: d.voiceover, script: d.script, storyboard: d.storyboard,
        promptText: d.promptText, negativePrompt: d.negativePrompt, ratio: d.ratio,
        durationSecs: d.durationSecs, language: opts.language, goal: opts.goal, audience: "",
        status: isMedia ? "待 Muse 制作" : "待确认",
        source: isMedia ? "已指派 Muse 本人制作" : "工作流自动生成",
        provider: isMedia ? MUSE_PROVIDER : "", model: isMedia ? MUSE_MODEL : "",
        checkJson: JSON.stringify(checks), notes: d.notes,
      });
    }
    const after = (await db.select().from(schema.creativeAssets)).filter((a) => a.productId === p.id);
    if (!after.length) throw new Error("素材生成后校验失败：素材库里没有新素材");
    return `已自动生成 ${drafts.length} 条素材（文案+图片/视频任务），校验通过`;
  }
  if (step.key === "creative_confirm") {
    const assets = (await db.select().from(schema.creativeAssets)).filter((a) => a.productId === run.productId);
    const confirmed = assets.filter((a) => ["已确认", "已完成", "已送发布队列"].includes(a.status));
    if (!confirmed.length) {
      throw new Error("还没有已确认的素材：去 AI 创作中心确认敏感内容（或 AI 润色/生图后确认），再回来点人工确认完成");
    }
    return `已有 ${confirmed.length} 条已确认/已完成素材`;
  }
  if (step.key === "publish_queue") {
    const assets = (await db.select().from(schema.creativeAssets))
      .filter((a) => a.productId === run.productId && ["已确认", "已完成"].includes(a.status));
    const asset = assets[0];
    if (!asset) throw new Error("没有已确认素材可送发布队列，先完成上一步");
    const existing = (await db.select().from(schema.publishItems))
      .filter((x) => x.productName === run.productName && x.status !== "已发布（人工确认）");
    if (existing.length) return `发布队列已有 ${existing.length} 条待发布，跳过重复入队`;
    const accounts = await db.select().from(schema.platformAccounts);
    const platRows = await db.select().from(schema.platforms);
    const targets = ["TikTok", "抖音", "小红书", "Instagram"]
      .filter((name) => PLATFORM_CATALOG.some((c) => c.name === name) || platRows.some((r) => r.name === name));
    const groupId = `wf-grp-${Date.now().toString(36)}`;
    let n = 0;
    for (const name of targets) {
      const adapted = adaptForPlatform(name, asset.title, asset.body, asset.hashtags);
      const acct = accounts.find((a) => a.platformName === name);
      const catalog = PLATFORM_CATALOG.find((c) => c.name === name);
      await db.insert(schema.publishItems).values({
        platformName: name, groupId, coverUrl: "", sizeSpec: asset.ratio || catalog?.defaultSize || "",
        contentType: "视频", publishUrl: "", title: adapted.title, caption: adapted.caption,
        hashtags: adapted.hashtags, categoryName: asset.categoryName, productName: asset.productName,
        account: acct ? (acct.handle || acct.accountName) : "", scheduledAt: "",
        status: acct ? "人工确认" : "待授权",
        notes: `工作流自动入队，来自素材 #${asset.id}`,
      });
      n++;
    }
    await db.update(schema.creativeAssets).set({ status: "已送发布队列", updatedAt: new Date() })
      .where(eq(schema.creativeAssets.id, asset.id));
    if (!n) throw new Error("没有可用平台入队");
    return `已自动送入发布队列 ${n} 个平台版本`;
  }
  if (step.key === "platform_publish") {
    const items = (await db.select().from(schema.publishItems)).filter((x) => x.productName === run.productName);
    const published = items.filter((x) => x.status === "已发布（人工确认）");
    if (published.length) return `已有 ${published.length} 条已发布（人工确认）`;
    const accounts = await db.select().from(schema.platformAccounts);
    const connected = accounts.filter((a) => a.connectionStatus === "已配置");
    if (!connected.length) {
      throw new Error("待连接：还没有平台账号完成官方接口授权，系统不会假装已发布。请登录平台手动发布后在发布队列标记已发布，或完成接口审核后重试");
    }
    throw new Error("已有已配置账号，但发布队列里还没有已发布记录：发布后标记已发布并填链接，再确认完成");
  }
  if (step.key === "inbox_reply" || step.key === "reply_draft") {
    const msgs = await db.select().from(schema.messages);
    const relevant = run.customerId ? msgs.filter((m) => m.customerId === run.customerId) : msgs;
    const confirmed = relevant.filter((m) => m.status === "已确认");
    const drafts = relevant.filter((m) => m.status === "草稿");
    if (!confirmed.length && !drafts.length) {
      throw new Error("收件箱里还没有回复草稿：把评论/私信录入统一收件箱，AI 生成草稿并确认后再完成这一步");
    }
    return confirmed.length ? `已有 ${confirmed.length} 条已确认回复` : `已有 ${drafts.length} 条 AI 回复草稿待确认发送`;
  }
  if (step.key === "collect_scan") {
    const tasks = (await db.select().from(schema.collectionTasks)).filter((x) => x.status !== "已暂停");
    const task = tasks.find((x) => !x.lastRunAt.startsWith(today)) ?? tasks[0];
    if (!task) throw new Error("还没有采集任务：去信息采集建任务（填品类/国家/关键词）后重试");
    const r = await scanCollectionTask(ctx, task.id);
    return `已扫描「${task.name}」：${r.scanned} 条公开结果，新增 ${r.added} 条进结果池`;
  }
  if (step.key === "leads_push") {
    const results = (await db.select().from(schema.collectionResults))
      .filter((r) => r.decisionScore >= 65 && r.status === "待核实");
    const leads = await db.select().from(schema.leads);
    let added = 0;
    for (const r of results.slice(0, 30)) {
      if (leads.some((l) => l.company.toLowerCase() === r.company.toLowerCase() && r.company)) continue;
      const scored = scoreLead({
        company: r.company, roleTitle: r.roleTitle, categoryName: r.categoryName, country: r.country,
        language: r.language, email: r.email, phone: r.phone, website: r.website,
        source: r.source, notes: r.rawNotes, status: "待核实",
      });
      const [row] = await db.insert(schema.leads).values({
        company: r.company, contactName: r.contactName, roleTitle: r.roleTitle,
        categoryName: r.categoryName, country: r.country, language: r.language,
        email: r.email, phone: r.phone, website: r.website, source: r.source,
        platformName: "", notes: r.rawNotes, status: "待核实", nextDate: today,
        decisionScore: scored.decisionScore, credibilityScore: scored.credibilityScore,
        intentScore: scored.intentScore, batch: scored.batch, verdict: scored.verdict,
      }).returning();
      await db.update(schema.collectionResults).set({ status: "已送线索池", leadId: row?.id ?? 0, updatedAt: new Date() })
        .where(eq(schema.collectionResults.id, r.id));
      added++;
    }
    return added ? `已自动把 ${added} 位决策人送线索池并分批` : "结果池暂无新的高分决策人，线索池已是最新";
  }
  if (step.key === "lead_follow") {
    const leads = await db.select().from(schema.leads);
    const custs = await db.select().from(schema.customers);
    const active = leads.filter((l) => ["已联系", "有意向", "已成交"].includes(l.status));
    if (!active.length && !custs.length) {
      throw new Error("还没有跟进记录：在线索页标记已联系，或把决策人转为客户进收件箱，再确认完成");
    }
    return `已有 ${active.length} 条已跟进线索、${custs.length} 个客户档案`;
  }
  if (step.key === "order_create" || step.key === "order_paid" || step.key === "payment") {
    const orders = await db.select().from(schema.orders);
    const relevant = orders.filter((o) =>
      (run.orderId && o.id === run.orderId)
      || (run.customerId && o.customerId === run.customerId)
      || (run.productId && o.productId === run.productId));
    const paid = relevant.filter((o) => ["已付款", "已发货", "已完成"].includes(o.status));
    if (step.key === "order_create") {
      if (!relevant.length) throw new Error("还没有订单：谈成后在订单售后建单，再确认完成");
      return `已有订单 ${relevant[0]?.orderNo}（${relevant[0]?.status}）`;
    }
    if (!paid.length) {
      throw new Error(relevant.length
        ? `订单 ${relevant[0]?.orderNo} 还没付款（${relevant[0]?.status}）：客户付款后标记已付款，系统自动扣库存记财务，再确认完成`
        : "还没有已付款订单：先建单，客户付款后标记已付款再确认完成");
    }
    return `订单 ${paid[0]?.orderNo} 已付款，金额 ${paid[0]?.currency} ${paid[0]?.total}`;
  }
  if (step.key === "order_confirm") {
    const [order] = run.orderId
      ? await db.select().from(schema.orders).where(eq(schema.orders.id, run.orderId))
      : [undefined];
    if (!order) throw new Error("还没有关联订单：创建工作流时选择订单，或先建单");
    if (order.total <= 0) throw new Error(`订单 ${order.orderNo} 总价为 0，先补单价数量`);
    return `订单 ${order.orderNo} 资料完整，总价 ${order.currency} ${order.total}`;
  }
  if (step.key === "ship") {
    const orders = await db.select().from(schema.orders);
    const relevant = orders.filter((o) =>
      (run.orderId && o.id === run.orderId)
      || (run.customerId && o.customerId === run.customerId)
      || (run.productId && o.productId === run.productId));
    const shipped = relevant.filter((o) => ["已发货", "已完成"].includes(o.status));
    if (!shipped.length) {
      throw new Error("订单还没发货：发货后在订单里填物流单号并标记已发货，再确认完成（没真发货不标完成）");
    }
    return `订单 ${shipped[0]?.orderNo} 已发货${shipped[0]?.trackingNo ? `，物流 ${shipped[0].trackingNo}` : ""}`;
  }
  if (step.key === "aftercare") {
    const pending = (await db.select().from(schema.afterSales))
      .filter((x) => ["待处理", "处理中"].includes(x.status)
        && (!run.orderId || x.orderId === run.orderId));
    if (pending.length) throw new Error(`还有 ${pending.length} 个售后工单未处理完，先处理再完成回访`);
    const existing = (await db.select().from(schema.robotWorkItems))
      .filter((x) => x.title.startsWith("复购跟进") && (!run.customerName || x.targetName === run.customerName));
    if (!existing.length) {
      await db.insert(schema.robotWorkItems).values({
        workDate: today, title: `复购跟进：${run.customerName || run.productName || "客户"}`,
        type: "跟进", targetName: run.customerName, platformName: "", categoryName: run.categoryName,
        status: "待人工确认", dealStage: "已触达",
        script: "您好，之前买的产品用得怎么样？最近有新款和老客户优惠，需要我发您看看吗？",
        logJson: JSON.stringify([{ at: new Date().toISOString(), text: "工作流售后回访步自动生成复购跟进" }]),
        notes: `来自工作流「${run.title}」`,
      });
    }
    return "售后无待处理工单，已生成复购跟进工作项";
  }
  if (step.key === "finance_reconcile") {
    const entries = await db.select().from(schema.financeEntries);
    const relevant = run.orderId ? entries.filter((f) => f.orderId === run.orderId) : entries;
    const income = relevant.filter((f) => f.type === "收入");
    if (!income.length) throw new Error("财务里还没有订单收入记录：订单标记已付款后会自动记账，再重试");
    const diff = relevant.filter((f) => !f.reconciled && f.expectedAmount > 0
      && Math.abs(f.expectedAmount - f.actualAmount) > 0.01);
    if (diff.length) throw new Error(`有 ${diff.length} 笔应收实收差异未对账，去财务对账核对后重试`);
    return `财务校验通过：收入记录 ${income.length} 笔，无对账差异`;
  }
  throw new Error(`未知工作流步骤 ${step.key}`);
}

async function saveWorkflowRun(
  ctx: Ctx, run: typeof schema.workflowRuns.$inferSelect,
  patch: Partial<typeof schema.workflowRuns.$inferInsert>, steps: WStep[], logs: { at: string; text: string }[],
) {
  await ctx.db<typeof schema>().update(schema.workflowRuns).set({
    ...patch, stepsJson: JSON.stringify(steps), logsJson: JSON.stringify(logs.slice(-100)),
    updatedAt: new Date(),
  }).where(eq(schema.workflowRuns.id, run.id));
}

async function advanceWorkflow(ctx: Ctx, id: number, action: string): Promise<string> {
  const db = ctx.db<typeof schema>();
  const [run] = await db.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, id));
  if (!run) throw new Error("工作流不存在");
  if (run.status === "已完成") return `工作流「${run.title}」已完成`;
  if (run.status === "已取消") return `工作流「${run.title}」已取消`;
  const steps = parseWSteps(run.stepsJson);
  const logs = parseWLogs(run.logsJson);
  const log = (text: string) => logs.push({ at: new Date().toISOString(), text });
  if (action === "取消") {
    log("人工取消工作流");
    await saveWorkflowRun(ctx, run, { status: "已取消" }, steps, logs);
    return `工作流「${run.title}」已取消`;
  }
  if (action === "转人工") {
    const step = steps[run.currentStep];
    if (step) step.status = "待人工确认";
    log(`卡住转人工：${step?.label ?? "当前步"}`);
    await saveWorkflowRun(ctx, run, { status: "待人工确认" }, steps, logs);
    await notifyOnce(ctx, "工作流", `工作流卡住转人工：${run.title}`,
      `当前步「${step?.label ?? ""}」需要人工处理，去全自动工作流页查看日志。`, "workflow",
      `wf-human-${run.id}-${run.currentStep}-${new Date().toISOString().slice(0, 10)}`);
    return `已转人工待办：${step?.label ?? run.title}`;
  }
  // 自动化总开关关闭时，自动步降级为人工确认
  const autoRules = await db.select().from(schema.automationRules);
  const master = autoRules.find((r) => r.scopeType === "总控");
  const masterOff = master ? !master.enabled : false;
  let current = run.currentStep;
  let lastMessage = "";
  for (let guardCount = 0; guardCount < 12; guardCount++) {
    const step = steps[current];
    if (!step) {
      log("全部步骤校验完成，工作流已完成");
      await saveWorkflowRun(ctx, run, { status: "已完成", currentStep: current, lastError: "" }, steps, logs);
      await notifyOnce(ctx, "工作流", `工作流已完成：${run.title}`, "全部步骤已校验完成，去老板工作台看下一步。", "workflow", `wf-done-${run.id}`);
      return `工作流「${run.title}」全部完成：${lastMessage}`;
    }
    const effectiveMode = step.mode === "自动" && (masterOff || run.mode === "全人工确认") ? "人工确认" : step.mode;
    if (effectiveMode !== "自动" && action !== "人工确认完成") {
      step.status = effectiveMode === "待连接" ? "待连接" : "待人工确认";
      log(`停在「${step.label}」：${effectiveMode === "待连接" ? "平台未接通，待连接不假装完成" : masterOff ? "自动化总开关已关闭，等人工确认" : "等人工确认"}`);
      await saveWorkflowRun(ctx, run, {
        status: effectiveMode === "待连接" ? "待连接" : "待人工确认", currentStep: current,
      }, steps, logs);
      return `工作流停在「${step.label}」：${effectiveMode === "待连接" ? "平台未接通（待连接），手动完成或接口授权后点人工确认完成，系统会校验" : "等你确认，处理完点「人工确认完成」，系统会校验真实数据"}`;
    }
    step.status = "执行中";
    step.startedAt = new Date().toISOString();
    try {
      const note = await executeWorkflowStep(ctx, run, step);
      step.status = "已完成";
      step.doneAt = new Date().toISOString();
      step.verifyNote = note;
      step.lastError = "";
      log(`完成「${step.label}」：${note}`);
      lastMessage = note;
      current++;
      action = "执行下一步"; // 后续自动步继续推进，人工步自然停下
      await saveWorkflowRun(ctx, run, { status: "执行中", currentStep: current, lastError: "", nextRetryAt: "" }, steps, logs);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "执行失败";
      step.attempts++;
      step.lastError = msg;
      const isConnect = msg.startsWith("待连接");
      if (isConnect) {
        step.status = "待连接";
        log(`待连接「${step.label}」：${msg}`);
        await saveWorkflowRun(ctx, run, { status: "待连接", currentStep: current, lastError: msg }, steps, logs);
        return `工作流停在待连接：${msg}`;
      }
      if (step.attempts < run.retryLimit && effectiveMode === "自动") {
        const retryAt = new Date(Date.now() + step.attempts * 10 * 60 * 1000);
        step.status = "重试中";
        log(`失败重试「${step.label}」第 ${step.attempts} 次：${msg}；${retryAt.toISOString().slice(11, 16)} 后自动重试`);
        await saveWorkflowRun(ctx, run, {
          status: "重试中", currentStep: current, lastError: msg, nextRetryAt: retryAt.toISOString(),
        }, steps, logs);
        return `「${step.label}」执行失败，已安排自动重试（第 ${step.attempts}/${run.retryLimit} 次）：${msg}`;
      }
      step.status = "失败待处理";
      log(`失败待处理「${step.label}」：${msg}`);
      await saveWorkflowRun(ctx, run, { status: "失败待处理", currentStep: current, lastError: msg }, steps, logs);
      await notifyOnce(ctx, "工作流", `工作流失败待处理：${run.title}`,
        `步骤「${step.label}」失败：${msg}。去全自动工作流页处理后点重试。`, "workflow",
        `wf-fail-${run.id}-${current}-${step.attempts}`);
      return `「${step.label}」失败待处理：${msg}。处理后点「重试这一步」`;
    }
  }
  return lastMessage || "工作流已推进";
}

async function runWorkflowEngine(ctx: Ctx): Promise<{ advanced: number; stuck: number }> {
  const db = ctx.db<typeof schema>();
  const runs = await db.select().from(schema.workflowRuns);
  const now = Date.now();
  let advanced = 0, stuck = 0;
  for (const run of runs.filter((r) => !["已完成", "已取消"].includes(r.status))) {
    // 超时卡住转人工
    if (run.dueAt && new Date(run.dueAt).getTime() < now && run.status !== "待人工确认") {
      const steps = parseWSteps(run.stepsJson);
      const logs = parseWLogs(run.logsJson);
      logs.push({ at: new Date().toISOString(), text: `超时未完成（截止 ${run.dueAt.slice(0, 16)}），卡住转人工待办` });
      const step = steps[run.currentStep];
      if (step) step.status = "待人工确认";
      await saveWorkflowRun(ctx, run, { status: "待人工确认" }, steps, logs);
      await notifyOnce(ctx, "工作流", `工作流超时卡住：${run.title}`,
        `已超过截止时间，当前步「${step?.label ?? ""}」转人工待办，去全自动工作流页处理。`, "workflow",
        `wf-timeout-${run.id}-${new Date().toISOString().slice(0, 10)}`);
      stuck++;
      continue;
    }
    const retryDue = run.status === "重试中" && run.nextRetryAt && new Date(run.nextRetryAt).getTime() <= now;
    if (run.status === "待执行" || run.status === "执行中" || retryDue) {
      await advanceWorkflow(ctx, run.id, "执行下一步");
      advanced++;
    }
  }
  return { advanced, stuck };
}



export const Actions = {
  authStatus: defineAction({
    description: "检查登录状态：是否需要首次创建老板账号，以及当前会话对应的成员（角色以数据库为准）。",
    request: z.object({ sessionToken: tokenField }),
    response: z.object({ needsSetup: z.boolean(), user: authUserOut.nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const mems = await db.select().from(schema.members);
      const needsSetup = !mems.some((m) => m.role === "老板" && m.status === "启用" && m.passwordHash && m.username);
      const user = needsSetup ? null : await resolveUser(ctx, args.sessionToken);
      return { needsSetup, user };
    },
  }),

  setupOwner: defineAction({
    description: "首次使用时创建老板账号（用户名+密码，密码带盐哈希存储）并直接登录；已有老板账号后不可再用。",
    request: z.object({ sessionToken: tokenField, name: s(60), username: s(60), password: z.string().min(8).max(100) }),
    response: z.object({ ok: z.literal(true), token: z.string(), user: authUserOut, message: z.string() }),
    async handler(ctx, args) {
      if (!args.name) throw new Error("请填写你的姓名或称呼");
      if (!/^[A-Za-z0-9_.-]{3,60}$/.test(args.username)) throw new Error("用户名需为 3-60 位字母、数字或 _ . -");
      const db = ctx.db<typeof schema>();
      const mems = await db.select().from(schema.members);
      if (mems.some((m) => m.role === "老板" && m.status === "启用" && m.passwordHash && m.username)) {
        throw new Error("老板账号已创建，请直接登录");
      }
      if (mems.some((m) => m.username.toLowerCase() === args.username.toLowerCase())) {
        throw new Error("这个用户名已被占用，请换一个");
      }
      const [row] = await db.insert(schema.members).values({
        name: args.name, username: args.username, passwordHash: await hashPassword(args.password),
        role: "老板", status: "启用", notes: "首次创建的老板账号",
      }).returning();
      if (!row) throw new Error("创建失败，请重试");
      const token = await createSession(ctx, row.id);
      await audit(ctx, "创建老板账号", args.username);
      ctx.invalidateQueries();
      return { ok: true as const, token, user: { id: row.id, name: row.name, username: row.username, role: row.role }, message: "老板账号已创建并登录" };
    },
  }),

  login: defineAction({
    description: "成员用户名密码登录；连续失败会临时锁定，成功后发放 30 天会话令牌（服务端只存哈希）。",
    request: z.object({ sessionToken: tokenField, username: s(60), password: z.string().min(1).max(100) }),
    response: z.object({ ok: z.literal(true), token: z.string(), user: authUserOut, message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const uname = args.username.toLowerCase();
      const [fail] = await db.select().from(schema.loginFailures).where(eq(schema.loginFailures.username, uname));
      if (fail && fail.lockedUntil.getTime() > Date.now()) {
        throw new Error("失败次数过多，账号已临时锁定 15 分钟，请稍后再试");
      }
      const mems = await db.select().from(schema.members);
      const member = mems.find((m) => m.username.toLowerCase() === uname);
      const valid = !!member && member.status === "启用" && (await verifyPassword(args.password, member.passwordHash, member.username));
      if (!valid || !member) {
        const count = (fail?.failCount ?? 0) + 1;
        const lockedUntil = count >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : new Date(0);
        await db.insert(schema.loginFailures).values({ username: uname, failCount: count >= 5 ? 0 : count, lockedUntil, updatedAt: new Date() })
          .onConflictDoUpdate({ target: schema.loginFailures.username, set: { failCount: count >= 5 ? 0 : count, lockedUntil, updatedAt: new Date() } });
        throw new Error("用户名或密码不正确，或账号已被停用");
      }
      await db.delete(schema.loginFailures).where(eq(schema.loginFailures.username, uname));
      if (!member.passwordHash.startsWith("pbkdf2$")) {
        await db.update(schema.members).set({ passwordHash: await hashPassword(args.password) }).where(eq(schema.members.id, member.id));
      }
      const token = await createSession(ctx, member.id);
      await audit(ctx, "成员登录", `${member.name}（${member.role}）`);
      ctx.invalidateQueries();
      return { ok: true as const, token, user: { id: member.id, name: member.name, username: member.username, role: member.role }, message: `欢迎回来，${member.name}` };
    },
  }),

  logout: defineAction({
    description: "退出登录并注销当前会话令牌。",
    request: z.object({ sessionToken: tokenField }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "logout");
      if (args.sessionToken) {
        await ctx.db<typeof schema>().delete(schema.sessions)
          .where(eq(schema.sessions.tokenHash, await sha256Hex(args.sessionToken)));
      }
      ctx.invalidateQueries();
      return done(0, "已退出登录");
    },
  }),

  changePassword: defineAction({
    description: "修改自己的密码；改密后全部旧会话失效，并发放新会话令牌。",
    request: z.object({ sessionToken: tokenField, currentPassword: z.string().min(1).max(100), newPassword: z.string().min(8).max(100) }),
    response: z.object({ ok: z.literal(true), token: z.string(), message: z.string() }),
    async handler(ctx, args) {
      const user = await guard(ctx, args, "changePassword");
      if (!user) throw new Error("请先登录");
      const db = ctx.db<typeof schema>();
      const [member] = await db.select().from(schema.members).where(eq(schema.members.id, user.id));
      if (!member || !(await verifyPassword(args.currentPassword, member.passwordHash, member.username))) {
        throw new Error("当前密码不正确");
      }
      await db.update(schema.members).set({ passwordHash: await hashPassword(args.newPassword), updatedAt: new Date() })
        .where(eq(schema.members.id, user.id));
      await revokeSessions(ctx, user.id);
      const token = await createSession(ctx, user.id);
      await audit(ctx, "修改密码", user.name);
      ctx.invalidateQueries();
      return { ok: true as const, token, message: "密码已修改，旧会话已全部失效" };
    },
  }),

  getState: defineAction({
    description: "登录后读取全部真实保存的数据并计算每日汇总与各平台统计；角色以服务端会话为准，非老板不返回底价与成员名单。",
    request: z.object({ sessionToken: tokenField, role: s(20) }),
    response: z.object({
      currentUser: authUserOut,
      categories: z.array(z.object({ id: z.number(), name: z.string(), keywords: z.string(), scriptTemplate: z.string(), promptTemplate: z.string(), handoffKeywords: z.string(), status: z.string() })),
      products: z.array(z.object({ id: z.number(), name: z.string(), categoryName: z.string(), sku: z.string(), price: z.number(), floorPrice: z.number().nullable(), currency: z.string(), specs: z.string(), stock: z.number(), sellingPoints: z.string(), taboos: z.string(), description: z.string(), imageUrl: z.string(), attributes: z.array(z.object({ key: z.string(), value: z.string() })), images: z.array(z.object({ key: z.string(), url: z.string() })), status: z.string(), updatedAt: z.string() })),
      customers: z.array(z.object({ id: z.number(), name: z.string(), platform: z.string(), handle: z.string(), categoryName: z.string(), country: z.string(), language: z.string(), notes: z.string(), status: z.string(), updatedAt: z.string() })),
      messages: z.array(z.object({ id: z.number(), customerId: z.number(), direction: z.string(), body: z.string(), status: z.string(), categoryName: z.string(), reason: z.string(), createdAt: z.string() })),
      leads: z.array(z.object({ id: z.number(), company: z.string(), contactName: z.string(), roleTitle: z.string(), categoryName: z.string(), country: z.string(), language: z.string(), email: z.string(), phone: z.string(), website: z.string(), source: z.string(), platformName: z.string(), notes: z.string(), status: z.string(), nextDate: z.string(), decisionScore: z.number(), credibilityScore: z.number(), intentScore: z.number(), batch: z.string(), verdict: z.string() })),
      platforms: z.array(z.object({ id: z.number(), name: z.string(), region: z.string(), contentTypes: z.string(), apiCapability: z.string(), reviewReq: z.string(), safetyRules: z.string(), defaultSize: z.string(), recommendedMode: z.string(), status: z.string(), isCustom: z.boolean(), accountCount: z.number() })),
      platformAccounts: z.array(z.object({ id: z.number(), platformName: z.string(), accountName: z.string(), handle: z.string(), profileUrl: z.string(), country: z.string(), language: z.string(), categoryName: z.string(), owner: z.string(), executionMode: z.string(), connectionStatus: z.string(), dailyLimit: z.number(), healthStatus: z.string(), healthNote: z.string(), lastCheckedAt: z.string(), notes: z.string() })),
      publishItems: z.array(z.object({ id: z.number(), platformName: z.string(), groupId: z.string(), coverUrl: z.string(), sizeSpec: z.string(), contentType: z.string(), publishUrl: z.string(), title: z.string(), caption: z.string(), hashtags: z.string(), categoryName: z.string(), productName: z.string(), account: z.string(), scheduledAt: z.string(), status: z.string(), notes: z.string() })),
      creativeAssets: z.array(z.object({
        id: z.number(), batchId: z.string(), productId: z.number(), productName: z.string(), categoryName: z.string(),
        kind: z.string(), style: z.string(), title: z.string(), body: z.string(), hashtags: z.string(), coverText: z.string(),
        voiceover: z.string(), script: z.string(), storyboard: z.string(), promptText: z.string(), negativePrompt: z.string(),
        ratio: z.string(), durationSecs: z.number(), language: z.string(), goal: z.string(), audience: z.string(),
        status: z.string(), source: z.string(), provider: z.string(), model: z.string(),
        resultUrl: z.string(), resultMime: z.string(), hasResult: z.boolean(),
        checks: z.array(z.object({ level: z.string(), label: z.string(), detail: z.string() })),
        notes: z.string(), createdAt: z.string(), updatedAt: z.string(),
      })),
      tasks: z.array(z.object({
        id: z.number(), goal: z.string(), description: z.string(), templateKey: z.string(), categoryName: z.string(),
        ownerAgent: z.string(), assigneeName: z.string(), productId: z.number(), productName: z.string(),
        platformName: z.string(), accountName: z.string(), priority: z.string(), dueAt: z.string(),
        scheduleType: z.string(), scheduleTime: z.string(), approvalRequired: z.boolean(), approvalStatus: z.string(),
        resultUrl: z.string(), resultNote: z.string(), retryCount: z.number(), lastError: z.string(),
        links: z.array(z.object({ kind: z.string(), id: z.number(), title: z.string(), at: z.string() })),
        status: z.string(),
        subtasks: z.array(z.object({ title: z.string(), done: z.boolean(), owner: z.string() })),
        logs: z.array(z.object({ at: z.string(), text: z.string() })), createdAt: z.string(), updatedAt: z.string(),
      })),
      emailContacts: z.array(z.object({ id: z.number(), name: z.string(), email: z.string(), company: z.string(), categoryName: z.string(), groupName: z.string(), language: z.string(), country: z.string(), source: z.string(), status: z.string(), consentSource: z.string(), consentAt: z.string(), tags: z.string(), notes: z.string(), leadId: z.number(), customerId: z.number() })),
      emailTemplates: z.array(z.object({ id: z.number(), name: z.string(), subject: z.string(), body: z.string(), categoryName: z.string(), language: z.string(), status: z.string(), notes: z.string() })),
      emailCampaigns: z.array(z.object({ id: z.number(), name: z.string(), templateId: z.number(), subject: z.string(), body: z.string(), groupName: z.string(), categoryName: z.string(), scheduledAt: z.string(), status: z.string(), provider: z.string(), totalCount: z.number(), sentCount: z.number(), openedCount: z.number(), clickedCount: z.number(), repliedCount: z.number(), bouncedCount: z.number(), unsubscribedCount: z.number(), compliance: z.array(z.object({ level: z.string(), label: z.string(), detail: z.string() })), notes: z.string(), queue: z.array(z.object({ id: z.number(), email: z.string(), status: z.string(), sentAt: z.string(), opened: z.boolean(), clicked: z.boolean(), replied: z.boolean(), error: z.string() })) })),
      emailInbox: z.array(z.object({ id: z.number(), fromName: z.string(), fromEmail: z.string(), subject: z.string(), body: z.string(), category: z.string(), customerId: z.number(), customerName: z.string(), leadId: z.number(), leadName: z.string(), status: z.string(), replyDraft: z.string(), receivedAt: z.string(), source: z.string(), historyCount: z.number() })),
      collectionSources: z.array(z.object({ id: z.number(), name: z.string(), type: z.string(), url: z.string(), categoryName: z.string(), country: z.string(), language: z.string(), status: z.string(), notes: z.string() })),
      collectionTasks: z.array(z.object({ id: z.number(), name: z.string(), categoryName: z.string(), country: z.string(), language: z.string(), companyType: z.string(), keywords: z.string(), sources: z.array(z.string()), schedule: z.string(), scheduleTime: z.string(), status: z.string(), lastRunAt: z.string(), nextRunAt: z.string(), resultCount: z.number(), notes: z.string() })),
      collectionResults: z.array(z.object({ id: z.number(), taskId: z.number(), company: z.string(), contactName: z.string(), roleTitle: z.string(), email: z.string(), phone: z.string(), website: z.string(), country: z.string(), language: z.string(), categoryName: z.string(), source: z.string(), sourceUrl: z.string(), rawNotes: z.string(), decisionScore: z.number(), credibilityScore: z.number(), intentScore: z.number(), verdict: z.string(), status: z.string(), duplicateOf: z.number(), leadId: z.number() })),
      robotRules: z.array(z.object({ id: z.number(), name: z.string(), triggerType: z.string(), platformName: z.string(), categoryName: z.string(), keywords: z.string(), hookMaterial: z.string(), destination: z.string(), trackingCode: z.string(), trackingLink: z.string(), replyTemplate: z.string(), status: z.string(), dailyLimit: z.number(), stopConditions: z.string(), triggerCount: z.number(), conversionCount: z.number(), notes: z.string() })),
      salesSequences: z.array(z.object({ id: z.number(), name: z.string(), categoryName: z.string(), audience: z.string(), steps: z.array(z.object({ day: z.number(), channel: z.string(), script: z.string(), condition: z.string() })), status: z.string(), stopConditions: z.string(), notes: z.string() })),
      robotWorkItems: z.array(z.object({ id: z.number(), workDate: z.string(), title: z.string(), type: z.string(), ruleId: z.number(), sequenceId: z.number(), targetName: z.string(), platformName: z.string(), categoryName: z.string(), status: z.string(), dealStage: z.string(), script: z.string(), logs: z.array(z.object({ at: z.string(), text: z.string() })), dueAt: z.string(), notes: z.string() })),
      providers: z.array(z.object({ id: z.number(), provider: z.string(), model: z.string(), purpose: z.string(), keyMask: z.string(), envName: z.string(), status: z.string(), priority: z.number(), notes: z.string() })),
      members: z.array(z.object({ id: z.number(), name: z.string(), username: z.string(), hasPassword: z.boolean(), role: z.string(), status: z.string(), notes: z.string() })),
      settings: z.object({ notifyEmail: z.string(), notifyTelegram: z.string(), notifyWhatsapp: z.string() }),
      automationRules: z.array(z.object({
        id: z.number(), scopeType: z.string(), scopeKey: z.string(), enabled: z.boolean(),
        proactiveMode: z.string(), passiveMode: z.string(), dmMode: z.string(), commentMode: z.string(),
        commentLeadMode: z.string(), emailMode: z.string(), salesMode: z.string(), notes: z.string(),
      })),
      automationPolicies: z.object({
        comment: z.record(z.string(), z.string()),
        leadMethods: z.record(z.string(), z.boolean()),
        email: z.object({ onlySubscribedOrPublic: z.boolean(), firstMailLowFreq: z.boolean(), unsubscribeLink: z.boolean(), dailyCap: z.number(), stopOnUnsubscribe: z.boolean(), requireApprovalFirstBatch: z.boolean() }),
        safety: z.object({ perHourLimit: z.number(), dailyLimit: z.number(), randomDelayMinSecs: z.number(), randomDelayMaxSecs: z.number(), nightPauseStart: z.string(), nightPauseEnd: z.string(), circuitOnCaptcha: z.boolean(), circuitOnWarning: z.boolean(), anomalyToHuman: z.boolean(), stopOnReject: z.boolean() }),
      }),
      orders: z.array(z.object({ id: z.number(), orderNo: z.string(), customerId: z.number(), customerName: z.string(), productId: z.number(), productName: z.string(), categoryName: z.string(), platformName: z.string(), spec: z.string(), qty: z.number(), unitPrice: z.number(), shippingFee: z.number(), discount: z.number(), total: z.number(), currency: z.string(), status: z.string(), payMethod: z.string(), trackingNo: z.string(), address: z.string(), source: z.string(), notes: z.string(), createdAt: z.string() })),
      afterSales: z.array(z.object({ id: z.number(), orderId: z.number(), orderNo: z.string(), customerName: z.string(), productName: z.string(), type: z.string(), reason: z.string(), refundAmount: z.number(), currency: z.string(), status: z.string(), resolution: z.string(), notes: z.string(), createdAt: z.string() })),
      financeEntries: z.array(z.object({ id: z.number(), entryDate: z.string(), type: z.string(), category: z.string(), amount: z.number(), currency: z.string(), channel: z.string(), orderId: z.number(), orderNo: z.string(), expectedAmount: z.number(), actualAmount: z.number(), reconciled: z.boolean(), notes: z.string() })),
      adCampaigns: z.array(z.object({ id: z.number(), name: z.string(), platformName: z.string(), categoryName: z.string(), productName: z.string(), startDate: z.string(), endDate: z.string(), spend: z.number(), currency: z.string(), impressions: z.number(), clicks: z.number(), conversions: z.number(), revenue: z.number(), status: z.string(), notes: z.string() })),
      promoLinks: z.array(z.object({ id: z.number(), name: z.string(), url: z.string(), platformName: z.string(), categoryName: z.string(), trackingCode: z.string(), clicks: z.number(), conversions: z.number(), revenue: z.number(), status: z.string(), notes: z.string() })),
      notifications: z.array(z.object({ id: z.number(), kind: z.string(), title: z.string(), body: z.string(), viewKey: z.string(), isRead: z.boolean(), createdAt: z.string() })),
      dailyReports: z.array(z.object({ id: z.number(), reportDate: z.string(), title: z.string(), body: z.string(), createdAt: z.string() })),
      agentNotes: z.array(z.object({ id: z.number(), kind: z.string(), title: z.string(), content: z.string(), categoryName: z.string(), ownerAgent: z.string(), status: z.string() })),
      workflowRuns: z.array(z.object({ id: z.number(), title: z.string(), templateKey: z.string(), categoryName: z.string(), productId: z.number(), productName: z.string(), customerId: z.number(), customerName: z.string(), orderId: z.number(), mode: z.string(), status: z.string(), currentStep: z.number(), stepsJson: z.string(), logsJson: z.string(), retryLimit: z.number(), nextRetryAt: z.string(), dueAt: z.string(), lastError: z.string(), createdAt: z.string(), updatedAt: z.string() })),
      metricSnapshots: z.array(z.object({ id: z.number(), platformName: z.string(), accountName: z.string(), snapshotDate: z.string(), followers: z.number(), newFollowers: z.number(), views: z.number(), likes: z.number(), comments: z.number(), shares: z.number(), profileVisits: z.number(), dmInquiries: z.number(), leadsCount: z.number(), ordersCount: z.number(), revenue: z.number(), currency: z.string(), source: z.string(), notes: z.string() })),
      contentMetrics: z.array(z.object({ id: z.number(), publishId: z.number(), title: z.string(), platformName: z.string(), accountName: z.string(), metricDate: z.string(), views: z.number(), likes: z.number(), comments: z.number(), shares: z.number(), dmInquiries: z.number(), leadsCount: z.number(), ordersCount: z.number(), revenue: z.number(), source: z.string(), notes: z.string() })),
      audit: z.array(z.object({ id: z.number(), action: z.string(), detail: z.string(), createdAt: z.string() })),
      summary: z.object({
        productCount: z.number(), onSaleCount: z.number(), lowStockCount: z.number(), outOfStockCount: z.number(),
        customerCount: z.number(), messageCount: z.number(), draftCount: z.number(), handoffCount: z.number(),
        leadCount: z.number(), decisionMakerCount: z.number(), excludedLeadCount: z.number(), leadDueCount: z.number(),
        publishWaiting: z.number(), publishDone: z.number(), taskRunning: z.number(), taskWaiting: z.number(),
        creativeCount: z.number(), creativePendingConfirm: z.number(), creativeWaitingConfig: z.number(),
        creativeGenerating: z.number(), creativeDone: z.number(), creativeHighRisk: z.number(), creativeMuseWaiting: z.number(),
        emailContactCount: z.number(), emailSubscribed: z.number(), emailCampaignWaiting: z.number(), emailInboxPending: z.number(),
        collectionResultCount: z.number(), collectionDecisionMakers: z.number(), collectionWaitingService: z.number(),
        robotRuleCount: z.number(), robotTodayPending: z.number(), robotHandoff: z.number(),
        categoryCount: z.number(), providerReady: z.number(), anomalies: z.array(z.string()),
        platformCount: z.number(), platformAccountCount: z.number(),
        orderCount: z.number(), orderPendingPay: z.number(), orderToShip: z.number(), afterSalePending: z.number(),
        revenueTotal: z.number(), financeIncome: z.number(), financeExpense: z.number(), financeUnreconciled: z.number(),
        adSpend: z.number(), adRevenue: z.number(), notificationUnread: z.number(), accountHealthRisk: z.number(),
        dailyReportDate: z.string(),
        platformStats: z.array(z.object({ name: z.string(), accounts: z.number(), publishWaiting: z.number(), publishDone: z.number(), customers: z.number(), messages: z.number(), leads: z.number(), handoffs: z.number() })),
      }),
    }),
    async handler(ctx, args) {
      await guard(ctx, args, "getState");
      const db = ctx.db<typeof schema>();
      const me = currentUser(ctx);
      const isOwner = me.role === "老板";
      const [cats, prods, custs, msgs, leads, pubs, tasks, provs, mems, logs, settingRows, platRows, platAccounts, creative, eContacts, eTemplates, eCampaigns, eQueue, eInbox, colSources, colTasks, colResults, rRules, sSeqs, rWork, autoRules, orderRows, afterSaleRows, financeRows, adRows, promoRows, notifRows, reportRows, noteRows, workflowRows, metricRows, contentMetricRows] = await Promise.all([
        db.select().from(schema.categories).orderBy(asc(schema.categories.id)),
        db.select().from(schema.products).orderBy(desc(schema.products.updatedAt)),
        db.select().from(schema.customers).orderBy(desc(schema.customers.updatedAt)),
        db.select().from(schema.messages).orderBy(asc(schema.messages.id)),
        db.select().from(schema.leads).orderBy(desc(schema.leads.decisionScore)),
        db.select().from(schema.publishItems).orderBy(asc(schema.publishItems.scheduledAt)),
        db.select().from(schema.agentTasks).orderBy(desc(schema.agentTasks.id)),
        db.select().from(schema.aiProviders).orderBy(asc(schema.aiProviders.priority)),
        db.select().from(schema.members).orderBy(asc(schema.members.id)),
        db.select().from(schema.auditLog).orderBy(desc(schema.auditLog.id)).limit(30),
        db.select().from(schema.settings),
        db.select().from(schema.platforms).orderBy(asc(schema.platforms.id)),
        db.select().from(schema.platformAccounts).orderBy(asc(schema.platformAccounts.id)),
        db.select().from(schema.creativeAssets).orderBy(desc(schema.creativeAssets.id)),
        db.select().from(schema.emailContacts).orderBy(desc(schema.emailContacts.id)),
        db.select().from(schema.emailTemplates).orderBy(desc(schema.emailTemplates.id)),
        db.select().from(schema.emailCampaigns).orderBy(desc(schema.emailCampaigns.id)),
        db.select().from(schema.emailQueue).orderBy(asc(schema.emailQueue.id)),
        db.select().from(schema.emailInbox).orderBy(desc(schema.emailInbox.id)),
        db.select().from(schema.collectionSources).orderBy(asc(schema.collectionSources.id)),
        db.select().from(schema.collectionTasks).orderBy(desc(schema.collectionTasks.id)),
        db.select().from(schema.collectionResults).orderBy(desc(schema.collectionResults.decisionScore)),
        db.select().from(schema.robotRules).orderBy(desc(schema.robotRules.id)),
        db.select().from(schema.salesSequences).orderBy(desc(schema.salesSequences.id)),
        db.select().from(schema.robotWorkItems).orderBy(desc(schema.robotWorkItems.id)),
        db.select().from(schema.automationRules).orderBy(asc(schema.automationRules.id)),
        db.select().from(schema.orders).orderBy(desc(schema.orders.id)),
        db.select().from(schema.afterSales).orderBy(desc(schema.afterSales.id)),
        db.select().from(schema.financeEntries).orderBy(desc(schema.financeEntries.id)),
        db.select().from(schema.adCampaigns).orderBy(desc(schema.adCampaigns.id)),
        db.select().from(schema.promoLinks).orderBy(desc(schema.promoLinks.id)),
        db.select().from(schema.notifications).orderBy(desc(schema.notifications.id)).limit(100),
        db.select().from(schema.dailyReports).orderBy(desc(schema.dailyReports.id)).limit(30),
        db.select().from(schema.agentNotes).orderBy(desc(schema.agentNotes.id)),
        db.select().from(schema.workflowRuns).orderBy(desc(schema.workflowRuns.id)),
        db.select().from(schema.metricSnapshots).orderBy(desc(schema.metricSnapshots.snapshotDate)),
        db.select().from(schema.contentMetrics).orderBy(desc(schema.contentMetrics.views)),
      ]);
      // 全平台目录 + 用户编辑/自定义平台合并（数据库记录优先）
      const platByName = new Map(platRows.map((r) => [r.name, r]));
      const mergedPlatforms = [
        ...PLATFORM_CATALOG.map((c) => {
          const r = platByName.get(c.name);
          return r
            ? { id: r.id, name: r.name, region: r.region, contentTypes: r.contentTypes, apiCapability: r.apiCapability, reviewReq: r.reviewReq, safetyRules: r.safetyRules, defaultSize: r.defaultSize, recommendedMode: r.recommendedMode, status: r.status, isCustom: false }
            : { id: 0, ...c, status: "启用", isCustom: false };
        }),
        ...platRows.filter((r) => !PLATFORM_CATALOG.some((c) => c.name === r.name)).map((r) => ({
          id: r.id, name: r.name, region: r.region, contentTypes: r.contentTypes, apiCapability: r.apiCapability,
          reviewReq: r.reviewReq, safetyRules: r.safetyRules, defaultSize: r.defaultSize,
          recommendedMode: r.recommendedMode, status: r.status, isCustom: true,
        })),
      ];
      const custPlatform = new Map(custs.map((c) => [c.id, c.platform]));
      const platformStats = mergedPlatforms.map((pl) => ({
        name: pl.name,
        accounts: platAccounts.filter((a) => a.platformName === pl.name).length,
        publishWaiting: pubs.filter((x) => (x.platformName || "TikTok") === pl.name && x.status !== "已发布（人工确认）").length,
        publishDone: pubs.filter((x) => (x.platformName || "TikTok") === pl.name && x.status === "已发布（人工确认）").length,
        customers: custs.filter((c) => c.platform === pl.name).length,
        messages: msgs.filter((m) => custPlatform.get(m.customerId) === pl.name).length,
        leads: leads.filter((l) => l.platformName === pl.name).length,
        handoffs: msgs.filter((m) => m.status === "转人工" && custPlatform.get(m.customerId) === pl.name).length,
      }));
      const today = new Date().toISOString().slice(0, 10);
      const anomalies: string[] = [];
      for (const p of prods) {
        if (p.status === "在售" && p.stock === 0) anomalies.push(`商品「${p.name}」在售但库存为 0`);
        if (p.price > 0 && p.floorPrice > p.price) anomalies.push(`商品「${p.name}」底价高于售价，请检查`);
        if (p.price === 0) anomalies.push(`商品「${p.name}」还没填售价，回复引擎无法报价`);
      }
      const handoff = msgs.filter((m) => m.status === "转人工").length;
      if (handoff > 0) anomalies.push(`有 ${handoff} 条对话已转人工待处理`);
      const leadDue = leads.filter((l) => l.nextDate && l.nextDate <= today && !["已拒绝", "勿联系", "已成交"].includes(l.status)).length;
      if (leadDue > 0) anomalies.push(`有 ${leadDue} 条线索到了跟进日期`);
      const pubOverdue = pubs.filter((p) => p.scheduledAt && p.scheduledAt.slice(0, 10) < today && p.status !== "已发布（人工确认）").length;
      if (pubOverdue > 0) anomalies.push(`有 ${pubOverdue} 条各平台发布内容已过排期仍未发布`);
      const unbound = mergedPlatforms.filter((pl) => pl.status === "启用" && !platAccounts.some((a) => a.platformName === pl.name)).length;
      const creativeChecksOf = (a: typeof creative[number]): CreativeCheck[] => {
        try { return JSON.parse(a.checkJson) as CreativeCheck[]; } catch { return []; }
      };
      const creativeHighRisk = creative.filter((a) => creativeChecksOf(a).some((c) => c.level === "高风险")).length;
      const creativeWaitingConfig = creative.filter((a) => a.status === "待配置接口").length;
      const creativePendingConfirm = creative.filter((a) => a.status === "待确认").length;
      const creativeMuseWaiting = creative.filter((a) => MUSE_STATUSES.includes(a.status)).length;
      if (creativeHighRisk > 0) anomalies.push(`AI 创作中心有 ${creativeHighRisk} 条素材防错检查高风险（价格/尺码/敏感词），发布前必须处理`);
      if (creativeMuseWaiting > 0) anomalies.push(`有 ${creativeMuseWaiting} 个创作任务已指派给 Muse 本人制作（待 Muse 制作/制作中/待上传结果）：去 Muse 对话发商品图和要求，Muse 制作发回后上传回素材库或填结果链接`);
      if (creativeWaitingConfig > 0) anomalies.push(`有 ${creativeWaitingConfig} 个图片/视频生成任务停在「待配置接口」：可一键指派给 Muse 本人制作，或配置其他生成服务商`);
      if (creativePendingConfirm > 0) anomalies.push(`有 ${creativePendingConfirm} 套文案方案待你确认敏感内容后送发布队列`);
      const emailInboxPending = eInbox.filter((x) => x.status === "待处理" || x.status === "转人工").length;
      if (emailInboxPending > 0) anomalies.push(`邮件中心有 ${emailInboxPending} 封客服邮件待处理/转人工`);
      const robotTodayPending = rWork.filter((x) => x.workDate === today && ["待执行", "待人工确认"].includes(x.status)).length;
      const robotHandoff = rWork.filter((x) => x.status === "转人工").length;
      if (robotHandoff > 0) anomalies.push(`机器人销售有 ${robotHandoff} 个谈单已转人工，请及时接手`);
      if (robotTodayPending > 0) anomalies.push(`机器人今日工作清单还有 ${robotTodayPending} 项待执行/待确认`);
      const orderPendingPay = orderRows.filter((o) => o.status === "待付款").length;
      const orderToShip = orderRows.filter((o) => o.status === "已付款").length;
      const afterSalePending = afterSaleRows.filter((x) => ["待处理", "处理中"].includes(x.status)).length;
      if (orderPendingPay > 0) anomalies.push(`有 ${orderPendingPay} 个订单待付款，请跟进客户付款`);
      if (orderToShip > 0) anomalies.push(`有 ${orderToShip} 个已付款订单待发货`);
      if (afterSalePending > 0) anomalies.push(`有 ${afterSalePending} 个售后工单待处理/处理中`);
      const accountHealthRisk = platAccounts.filter((a) => ["警告", "限流", "封禁风险"].includes(a.healthStatus)).length;
      if (accountHealthRisk > 0) anomalies.push(`有 ${accountHealthRisk} 个平台账号健康巡检为警告/限流/封禁风险，请暂停自动化并人工处理`);
      const financeUnreconciled = financeRows.filter((f) => !f.reconciled && f.expectedAmount > 0 && Math.abs(f.expectedAmount - f.actualAmount) > 0.01).length;
      if (financeUnreconciled > 0) anomalies.push(`财务对账有 ${financeUnreconciled} 笔应收与实收不一致待核对`);
      if (platAccounts.length === 0) anomalies.push("还没有绑定任何平台账号，去「全平台渠道」把你的账号逐个登记（你自己登录，系统不存密码）");
      else if (unbound > 0) anomalies.push(`还有 ${unbound} 个平台未绑定账号`);
      return {
        currentUser: me,
        categories: cats.map((c) => ({ id: c.id, name: c.name, keywords: c.keywords, scriptTemplate: c.scriptTemplate, promptTemplate: c.promptTemplate, handoffKeywords: c.handoffKeywords, status: c.status })),
        products: await Promise.all(prods.map(async (p) => {
          let keys: string[] = [];
          try { keys = JSON.parse(p.imagesJson) as string[]; } catch { keys = []; }
          const images = await Promise.all(keys.slice(0, 8).map(async (key) => ({
            key, url: await ctx.blobs.getUrl(key).catch(() => ""),
          })));
          return {
            id: p.id, name: p.name, categoryName: p.categoryName, sku: p.sku, price: p.price,
            floorPrice: isOwner ? p.floorPrice : null, currency: p.currency || "USD", specs: p.specs,
            stock: p.stock, sellingPoints: p.sellingPoints, taboos: p.taboos, description: p.description,
            imageUrl: p.imageUrl, attributes: parseAttrs(p.attributesJson), images, status: p.status,
            updatedAt: p.updatedAt.toISOString(),
          };
        })),
        customers: custs.map((c) => ({ id: c.id, name: c.name, platform: c.platform, handle: c.handle, categoryName: c.categoryName, country: c.country, language: c.language, notes: c.notes, status: c.status, updatedAt: c.updatedAt.toISOString() })),
        messages: msgs.map((m) => ({ id: m.id, customerId: m.customerId, direction: m.direction, body: m.body, status: m.status, categoryName: m.categoryName, reason: m.reason, createdAt: m.createdAt.toISOString() })),
        leads: leads.map((l) => ({ id: l.id, company: l.company, contactName: l.contactName, roleTitle: l.roleTitle, categoryName: l.categoryName, country: l.country, language: l.language, email: l.email, phone: l.phone, website: l.website, source: l.source, platformName: l.platformName, notes: l.notes, status: l.status, nextDate: l.nextDate, decisionScore: l.decisionScore, credibilityScore: l.credibilityScore, intentScore: l.intentScore, batch: l.batch, verdict: l.verdict })),
        platforms: mergedPlatforms.map((pl) => ({ ...pl, accountCount: platAccounts.filter((a) => a.platformName === pl.name).length })),
        platformAccounts: platAccounts.map((a) => ({ id: a.id, platformName: a.platformName, accountName: a.accountName, handle: a.handle, profileUrl: a.profileUrl, country: a.country, language: a.language, categoryName: a.categoryName, owner: a.owner, executionMode: a.executionMode, connectionStatus: a.connectionStatus, dailyLimit: a.dailyLimit, healthStatus: a.healthStatus, healthNote: a.healthNote, lastCheckedAt: a.lastCheckedAt, notes: a.notes })),
        publishItems: pubs.map((p) => ({ id: p.id, platformName: p.platformName || "TikTok", groupId: p.groupId, coverUrl: p.coverUrl, sizeSpec: p.sizeSpec, contentType: p.contentType, publishUrl: p.publishUrl, title: p.title, caption: p.caption, hashtags: p.hashtags, categoryName: p.categoryName, productName: p.productName, account: p.account, scheduledAt: p.scheduledAt, status: p.status, notes: p.notes })),
        creativeAssets: await Promise.all(creative.map(async (a) => ({
          id: a.id, batchId: a.batchId, productId: a.productId, productName: a.productName, categoryName: a.categoryName,
          kind: a.kind, style: a.style, title: a.title, body: a.body, hashtags: a.hashtags, coverText: a.coverText,
          voiceover: a.voiceover, script: a.script, storyboard: a.storyboard, promptText: a.promptText,
          negativePrompt: a.negativePrompt, ratio: a.ratio, durationSecs: a.durationSecs, language: a.language,
          goal: a.goal, audience: a.audience, status: a.status, source: a.source, provider: a.provider, model: a.model,
          resultUrl: a.resultBlobKey ? await ctx.blobs.getUrl(a.resultBlobKey).catch(() => a.resultUrl) : a.resultUrl,
          resultMime: a.resultMime, hasResult: !!a.resultBlobKey || !!a.resultUrl,
          checks: creativeChecksOf(a), notes: a.notes,
          createdAt: a.createdAt.toISOString(), updatedAt: a.updatedAt.toISOString(),
        }))),
        tasks: tasks.map((t) => {
          let rawSub: { title: string; done: boolean; owner?: string }[] = [];
          let logsArr: { at: string; text: string }[] = [];
          let links: { kind: string; id: number; title: string; at: string }[] = [];
          try { rawSub = JSON.parse(t.subtasksJson) as typeof rawSub; } catch { /* ignore */ }
          try { logsArr = JSON.parse(t.logJson) as typeof logsArr; } catch { /* ignore */ }
          try { links = JSON.parse(t.linkedJson) as typeof links; } catch { /* ignore */ }
          return {
            id: t.id, goal: t.goal, description: t.description, templateKey: t.templateKey, categoryName: t.categoryName,
            ownerAgent: t.ownerAgent, assigneeName: t.assigneeName, productId: t.productId, productName: t.productName,
            platformName: t.platformName, accountName: t.accountName, priority: t.priority, dueAt: t.dueAt,
            scheduleType: t.scheduleType, scheduleTime: t.scheduleTime, approvalRequired: !!t.approvalRequired,
            approvalStatus: t.approvalStatus, resultUrl: t.resultUrl, resultNote: t.resultNote,
            retryCount: t.retryCount, lastError: t.lastError, links, status: t.status,
            subtasks: rawSub.map((x) => ({ title: x.title, done: !!x.done, owner: x.owner ?? t.ownerAgent })),
            logs: logsArr, createdAt: t.createdAt.toISOString(), updatedAt: t.updatedAt.toISOString(),
          };
        }),
        emailContacts: eContacts.map((c) => ({ id: c.id, name: c.name, email: c.email, company: c.company, categoryName: c.categoryName, groupName: c.groupName, language: c.language, country: c.country, source: c.source, status: c.status, consentSource: c.consentSource, consentAt: c.consentAt, tags: c.tags, notes: c.notes, leadId: c.leadId, customerId: c.customerId })),
        emailTemplates: eTemplates.map((x) => ({ id: x.id, name: x.name, subject: x.subject, body: x.body, categoryName: x.categoryName, language: x.language, status: x.status, notes: x.notes })),
        emailCampaigns: eCampaigns.map((c) => {
          let compliance: CreativeCheck[] = [];
          try { compliance = JSON.parse(c.complianceJson) as CreativeCheck[]; } catch { compliance = []; }
          return { id: c.id, name: c.name, templateId: c.templateId, subject: c.subject, body: c.body, groupName: c.groupName, categoryName: c.categoryName, scheduledAt: c.scheduledAt, status: c.status, provider: c.provider, totalCount: c.totalCount, sentCount: c.sentCount, openedCount: c.openedCount, clickedCount: c.clickedCount, repliedCount: c.repliedCount, bouncedCount: c.bouncedCount, unsubscribedCount: c.unsubscribedCount, compliance, notes: c.notes,
            queue: eQueue.filter((q) => q.campaignId === c.id).slice(0, 200).map((q) => ({ id: q.id, email: q.email, status: q.status, sentAt: q.sentAt, opened: !!q.opened, clicked: !!q.clicked, replied: !!q.replied, error: q.error })) };
        }),
        emailInbox: eInbox.map((x) => ({ id: x.id, fromName: x.fromName, fromEmail: x.fromEmail, subject: x.subject, body: x.body, category: x.category, customerId: x.customerId,
          customerName: custs.find((c) => c.id === x.customerId)?.name ?? "", leadId: x.leadId,
          leadName: leads.find((l) => l.id === x.leadId)?.company ?? leads.find((l) => l.id === x.leadId)?.contactName ?? "",
          status: x.status, replyDraft: x.replyDraft, receivedAt: x.receivedAt, source: x.source,
          historyCount: msgs.filter((m) => m.customerId === x.customerId && x.customerId > 0).length })),
        collectionSources: colSources.map((x) => ({ id: x.id, name: x.name, type: x.type, url: x.url, categoryName: x.categoryName, country: x.country, language: x.language, status: x.status, notes: x.notes })),
        collectionTasks: colTasks.map((x) => { let sources: string[] = []; try { sources = JSON.parse(x.sourcesJson) as string[]; } catch { sources = []; }
          return { id: x.id, name: x.name, categoryName: x.categoryName, country: x.country, language: x.language, companyType: x.companyType, keywords: x.keywords, sources, schedule: x.schedule, scheduleTime: x.scheduleTime, status: x.status, lastRunAt: x.lastRunAt, nextRunAt: x.nextRunAt, resultCount: colResults.filter((r) => r.taskId === x.id).length, notes: x.notes }; }),
        collectionResults: colResults.map((x) => ({ id: x.id, taskId: x.taskId, company: x.company, contactName: x.contactName, roleTitle: x.roleTitle, email: x.email, phone: x.phone, website: x.website, country: x.country, language: x.language, categoryName: x.categoryName, source: x.source, sourceUrl: x.sourceUrl, rawNotes: x.rawNotes, decisionScore: x.decisionScore, credibilityScore: x.credibilityScore, intentScore: x.intentScore, verdict: x.verdict, status: x.status, duplicateOf: x.duplicateOf, leadId: x.leadId })),
        robotRules: rRules.map((x) => ({ id: x.id, name: x.name, triggerType: x.triggerType, platformName: x.platformName, categoryName: x.categoryName, keywords: x.keywords, hookMaterial: x.hookMaterial, destination: x.destination, trackingCode: x.trackingCode, trackingLink: x.trackingLink, replyTemplate: x.replyTemplate, status: x.status, dailyLimit: x.dailyLimit, stopConditions: x.stopConditions, triggerCount: x.triggerCount, conversionCount: x.conversionCount, notes: x.notes })),
        salesSequences: sSeqs.map((x) => { let steps: { day: number; channel: string; script: string; condition: string }[] = []; try { steps = JSON.parse(x.stepsJson) as typeof steps; } catch { steps = []; }
          return { id: x.id, name: x.name, categoryName: x.categoryName, audience: x.audience, steps, status: x.status, stopConditions: x.stopConditions, notes: x.notes }; }),
        robotWorkItems: rWork.map((x) => { let logs: { at: string; text: string }[] = []; try { logs = JSON.parse(x.logJson) as typeof logs; } catch { logs = []; }
          return { id: x.id, workDate: x.workDate, title: x.title, type: x.type, ruleId: x.ruleId, sequenceId: x.sequenceId, targetName: x.targetName, platformName: x.platformName, categoryName: x.categoryName, status: x.status, dealStage: x.dealStage, script: x.script, logs, dueAt: x.dueAt, notes: x.notes }; }),
        providers: [
          // 首选生成服务商：Muse 本人制作通道（虚拟登记，不存 Key、不是自动 API）
          ...["内容创作", "图片生成", "视频生成"]
            .filter((purpose) => !provs.some((p) => p.provider === MUSE_PROVIDER && p.purpose === purpose))
            .map((purpose, i) => ({
              id: -(i + 1), provider: MUSE_PROVIDER, model: MUSE_MODEL, purpose,
              keyMask: "", envName: "", status: "本人制作通道（非API）", priority: 0,
              notes: "首选：任务指派给 Muse，用户在 Muse 对话里发商品图和要求，Muse 本人制作后把文件发回，上传回素材库或填结果链接即完成。当前没有可供商家软件自动调用的 Muse 官方接口；Hu 个人使用由 Muse 本人交付，以后卖给商家需官方接口或替换为其他生成服务商。",
            })),
          ...provs.map((p) => ({ id: p.id, provider: p.provider, model: p.model, purpose: p.purpose, keyMask: p.keyMask, envName: p.envName, status: p.status, priority: p.priority, notes: p.notes })),
        ],
        members: (isOwner ? mems : []).map((m) => ({ id: m.id, name: m.name, username: m.username, hasPassword: !!m.passwordHash, role: m.role, status: m.status, notes: m.notes })),
        settings: {
          notifyEmail: settingRows.find((x) => x.key === "notifyEmail")?.value ?? "",
          notifyTelegram: settingRows.find((x) => x.key === "notifyTelegram")?.value ?? "",
          notifyWhatsapp: settingRows.find((x) => x.key === "notifyWhatsapp")?.value ?? "",
        },
        automationRules: autoRules.map((r) => ({
          id: r.id, scopeType: r.scopeType, scopeKey: r.scopeKey, enabled: !!r.enabled,
          proactiveMode: r.proactiveMode, passiveMode: r.passiveMode, dmMode: r.dmMode,
          commentMode: r.commentMode, commentLeadMode: r.commentLeadMode,
          emailMode: r.emailMode, salesMode: r.salesMode, notes: r.notes,
        })),
        automationPolicies: {
          comment: parsePolicy(settingRows.find((x) => x.key === "automation_comment_policy")?.value, DEFAULT_COMMENT_POLICY),
          leadMethods: parsePolicy(settingRows.find((x) => x.key === "automation_lead_methods")?.value, DEFAULT_LEAD_POLICY),
          email: parsePolicy(settingRows.find((x) => x.key === "automation_email_policy")?.value, DEFAULT_EMAIL_POLICY),
          safety: parsePolicy(settingRows.find((x) => x.key === "automation_safety_policy")?.value, DEFAULT_SAFETY_POLICY),
        },
        orders: orderRows.map((o) => ({ id: o.id, orderNo: o.orderNo, customerId: o.customerId, customerName: o.customerName, productId: o.productId, productName: o.productName, categoryName: o.categoryName, platformName: o.platformName, spec: o.spec, qty: o.qty, unitPrice: o.unitPrice, shippingFee: o.shippingFee, discount: o.discount, total: o.total, currency: o.currency, status: o.status, payMethod: o.payMethod, trackingNo: o.trackingNo, address: me.role === "只读" ? "" : o.address, source: o.source, notes: o.notes, createdAt: o.createdAt.toISOString() })),
        afterSales: afterSaleRows.map((x) => ({ id: x.id, orderId: x.orderId, orderNo: x.orderNo, customerName: x.customerName, productName: x.productName, type: x.type, reason: x.reason, refundAmount: x.refundAmount, currency: x.currency, status: x.status, resolution: x.resolution, notes: x.notes, createdAt: x.createdAt.toISOString() })),
        financeEntries: (["老板", "运营", "财务"].includes(me.role) ? financeRows : []).map((f) => ({ id: f.id, entryDate: f.entryDate, type: f.type, category: f.category, amount: f.amount, currency: f.currency, channel: f.channel, orderId: f.orderId, orderNo: f.orderNo, expectedAmount: f.expectedAmount, actualAmount: f.actualAmount, reconciled: !!f.reconciled, notes: f.notes })),
        adCampaigns: adRows.map((a) => ({ id: a.id, name: a.name, platformName: a.platformName, categoryName: a.categoryName, productName: a.productName, startDate: a.startDate, endDate: a.endDate, spend: a.spend, currency: a.currency, impressions: a.impressions, clicks: a.clicks, conversions: a.conversions, revenue: a.revenue, status: a.status, notes: a.notes })),
        promoLinks: promoRows.map((x) => ({ id: x.id, name: x.name, url: x.url, platformName: x.platformName, categoryName: x.categoryName, trackingCode: x.trackingCode, clicks: x.clicks, conversions: x.conversions, revenue: x.revenue, status: x.status, notes: x.notes })),
        notifications: notifRows.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, viewKey: n.viewKey, isRead: !!n.isRead, createdAt: n.createdAt.toISOString() })),
        dailyReports: reportRows.map((r) => ({ id: r.id, reportDate: r.reportDate, title: r.title, body: r.body, createdAt: r.createdAt.toISOString() })),
        agentNotes: noteRows.map((n) => ({ id: n.id, kind: n.kind, title: n.title, content: n.content, categoryName: n.categoryName, ownerAgent: n.ownerAgent, status: n.status })),
        workflowRuns: workflowRows.map((w) => ({ id: w.id, title: w.title, templateKey: w.templateKey, categoryName: w.categoryName, productId: w.productId, productName: w.productName, customerId: w.customerId, customerName: w.customerName, orderId: w.orderId, mode: w.mode, status: w.status, currentStep: w.currentStep, stepsJson: w.stepsJson, logsJson: w.logsJson, retryLimit: w.retryLimit, nextRetryAt: w.nextRetryAt, dueAt: w.dueAt, lastError: w.lastError, createdAt: w.createdAt.toISOString(), updatedAt: w.updatedAt.toISOString() })),
        metricSnapshots: metricRows.map((x) => ({ id: x.id, platformName: x.platformName, accountName: x.accountName, snapshotDate: x.snapshotDate, followers: x.followers, newFollowers: x.newFollowers, views: x.views, likes: x.likes, comments: x.comments, shares: x.shares, profileVisits: x.profileVisits, dmInquiries: x.dmInquiries, leadsCount: x.leadsCount, ordersCount: x.ordersCount, revenue: x.revenue, currency: x.currency, source: x.source, notes: x.notes })),
        contentMetrics: contentMetricRows.map((x) => ({ id: x.id, publishId: x.publishId, title: x.title, platformName: x.platformName, accountName: x.accountName, metricDate: x.metricDate, views: x.views, likes: x.likes, comments: x.comments, shares: x.shares, dmInquiries: x.dmInquiries, leadsCount: x.leadsCount, ordersCount: x.ordersCount, revenue: x.revenue, source: x.source, notes: x.notes })),
        audit: (me.role === "老板" || me.role === "运营" ? logs : []).map((l) => ({ id: l.id, action: l.action, detail: l.detail, createdAt: l.createdAt.toISOString() })),
        summary: {
          productCount: prods.length,
          onSaleCount: prods.filter((p) => p.status === "在售").length,
          lowStockCount: prods.filter((p) => p.stock > 0 && p.stock <= 10).length,
          outOfStockCount: prods.filter((p) => p.stock === 0).length,
          customerCount: custs.length,
          messageCount: msgs.length,
          draftCount: msgs.filter((m) => m.status === "草稿").length,
          handoffCount: handoff,
          leadCount: leads.length,
          decisionMakerCount: leads.filter((l) => l.decisionScore >= 90).length,
          excludedLeadCount: leads.filter((l) => l.batch.includes("不联系")).length,
          leadDueCount: leadDue,
          publishWaiting: pubs.filter((p) => p.status !== "已发布（人工确认）").length,
          publishDone: pubs.filter((p) => p.status === "已发布（人工确认）").length,
          creativeCount: creative.length,
          creativePendingConfirm,
          creativeWaitingConfig,
          creativeGenerating: creative.filter((a) => ["待生成", "生成中", "制作中"].includes(a.status)).length,
          creativeMuseWaiting,
          creativeDone: creative.filter((a) => a.status === "已完成" || a.status === "已送发布队列").length,
          creativeHighRisk,
          emailContactCount: eContacts.length,
          emailSubscribed: eContacts.filter((c) => c.status === "已订阅").length,
          emailCampaignWaiting: eCampaigns.filter((c) => ["待配置发送服务", "待发送", "发送中"].includes(c.status)).length,
          emailInboxPending,
          collectionResultCount: colResults.length,
          collectionDecisionMakers: colResults.filter((r) => r.decisionScore >= 90 && r.status !== "已排除").length,
          collectionWaitingService: colTasks.filter((x) => x.status === "待接入数据服务").length,
          robotRuleCount: rRules.filter((x) => x.status === "启用").length,
          robotTodayPending,
          robotHandoff,
          taskRunning: tasks.filter((t) => t.status === "执行中").length,
          taskWaiting: tasks.filter((t) => ["待执行", "待审批", "失败"].includes(t.status)).length,
          categoryCount: cats.filter((c) => c.status === "启用").length,
          providerReady: provs.filter((p) => p.status === "已配置（环境变量）" && p.provider !== MUSE_PROVIDER).length,
          anomalies,
          orderCount: orderRows.length, orderPendingPay, orderToShip, afterSalePending,
          revenueTotal: money(orderRows.filter((o) => ["已付款", "已发货", "已完成"].includes(o.status)).reduce((sum, o) => sum + o.total, 0)),
          financeIncome: money(financeRows.filter((f) => f.type === "收入").reduce((sum, f) => sum + f.amount, 0)),
          financeExpense: money(financeRows.filter((f) => f.type === "支出").reduce((sum, f) => sum + f.amount, 0)),
          financeUnreconciled,
          adSpend: money(adRows.reduce((sum, a) => sum + a.spend, 0)),
          adRevenue: money(adRows.reduce((sum, a) => sum + a.revenue, 0)),
          notificationUnread: notifRows.filter((n) => !n.isRead).length,
          accountHealthRisk,
          dailyReportDate: reportRows[0]?.reportDate ?? "",
          platformCount: mergedPlatforms.filter((pl) => pl.status === "启用").length,
          platformAccountCount: platAccounts.length,
          platformStats,
        },
      };
    },
  }),

  saveCategory: defineAction({
    description: "新增或修改一个自定义品类（含识别关键词、话术模板、提示词模板、转人工关键词，可停用）。",
    request: categoryIn,
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveCategory");
      if (!args.name) throw new Error("品类名称不能为空");
      const db = ctx.db<typeof schema>();
      const values = { name: args.name, keywords: args.keywords, scriptTemplate: args.scriptTemplate, promptTemplate: args.promptTemplate, handoffKeywords: args.handoffKeywords, status: args.status || "启用", updatedAt: new Date() };
      let id = args.id ?? 0;
      if (args.id) {
        const [old] = await db.select().from(schema.categories).where(eq(schema.categories.id, args.id));
        await db.update(schema.categories).set(values).where(eq(schema.categories.id, args.id));
        if (old && old.name !== args.name) {
          // 改名同步到商品/客户/线索/发布/任务，保证动态品类不断链
          await db.update(schema.products).set({ categoryName: args.name }).where(eq(schema.products.categoryName, old.name));
          await db.update(schema.customers).set({ categoryName: args.name }).where(eq(schema.customers.categoryName, old.name));
          await db.update(schema.leads).set({ categoryName: args.name }).where(eq(schema.leads.categoryName, old.name));
          await db.update(schema.publishItems).set({ categoryName: args.name }).where(eq(schema.publishItems.categoryName, old.name));
          await db.update(schema.agentTasks).set({ categoryName: args.name }).where(eq(schema.agentTasks.categoryName, old.name));
          await db.update(schema.platformAccounts).set({ categoryName: args.name }).where(eq(schema.platformAccounts.categoryName, old.name));
          await db.update(schema.creativeAssets).set({ categoryName: args.name }).where(eq(schema.creativeAssets.categoryName, old.name));
          await db.update(schema.emailContacts).set({ categoryName: args.name }).where(eq(schema.emailContacts.categoryName, old.name));
          await db.update(schema.emailCampaigns).set({ categoryName: args.name }).where(eq(schema.emailCampaigns.categoryName, old.name));
          await db.update(schema.collectionTasks).set({ categoryName: args.name }).where(eq(schema.collectionTasks.categoryName, old.name));
          await db.update(schema.collectionResults).set({ categoryName: args.name }).where(eq(schema.collectionResults.categoryName, old.name));
          await db.update(schema.robotRules).set({ categoryName: args.name }).where(eq(schema.robotRules.categoryName, old.name));
          await db.update(schema.salesSequences).set({ categoryName: args.name }).where(eq(schema.salesSequences.categoryName, old.name));
          await db.update(schema.robotWorkItems).set({ categoryName: args.name }).where(eq(schema.robotWorkItems.categoryName, old.name));
        }
      } else {
        const [row] = await db.insert(schema.categories).values(values).returning();
        id = row?.id ?? 0;
      }
      await audit(ctx, args.id ? "修改品类" : "新增品类", args.name);
      ctx.invalidateQueries();
      return done(id, `品类「${args.name}」已保存`);
    },
  }),

  deleteCategory: defineAction({
    description: "删除一个品类（商品等记录保留，只是品类标签清空）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deleteCategory");
      const db = ctx.db<typeof schema>();
      const [old] = await db.select().from(schema.categories).where(eq(schema.categories.id, args.id));
      await db.delete(schema.categories).where(eq(schema.categories.id, args.id));
      if (old) await audit(ctx, "删除品类", old.name);
      ctx.invalidateQueries();
      return done(args.id, "品类已删除，相关商品记录保留");
    },
  }),

  addExampleCategories: defineAction({
    description: "一键添加鞋子、纹身产品两个示例品类（带识别关键词与话术模板，可改名可删除）。",
    request: z.object({ sessionToken: tokenField }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "addExampleCategories");
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.categories);
      const names = new Set(existing.map((c) => c.name));
      const examples = [
        { name: "鞋子", keywords: "鞋,鞋码,尺码,shoe,shoes,sneaker,heels,sandal,size", scriptTemplate: "您好！{商品名} 现在 {价格}，可选规格：{规格}。{卖点} 需要我帮您确认尺码和库存吗？", promptTemplate: "你是鞋类客服。只用商品资料里的价格、尺码、库存回答；不承诺资料外的材质和功效；议价不低于底价。", handoffKeywords: "磨脚,过敏,退货,换货,refund,return" },
        { name: "纹身产品", keywords: "纹身,纹绣,墨水,色料,针,转印,tattoo,ink,needle,stencil", scriptTemplate: "您好！{商品名} 现在 {价格}，规格：{规格}。{卖点} 需要我帮您确认库存和发货时间吗？", promptTemplate: "你是纹身用品客服。只用商品资料回答；涉及皮肤、过敏、感染等健康问题一律转人工；不承诺医疗效果。", handoffKeywords: "过敏,感染,疼痛,皮肤,红肿,allergy,infection" },
      ];
      let added = 0;
      for (const ex of examples) {
        if (!names.has(ex.name)) {
          await db.insert(schema.categories).values({ ...ex, status: "启用" });
          added++;
        }
      }
      await audit(ctx, "添加示例品类", `新增 ${added} 个`);
      ctx.invalidateQueries();
      return done(0, added ? `已添加 ${added} 个示例品类，可改名或删除` : "示例品类已存在");
    },
  }),

  saveProduct: defineAction({
    description: "新增或修改商品（品类、售价、底价、规格、库存、卖点、禁忌、自定义属性）。",
    request: productIn,
    response: ok,
    async handler(ctx, args) {
      const me = await guard(ctx, args, "saveProduct");
      if (!args.name) throw new Error("商品名称不能为空");
      if (me?.role !== "老板") args = { ...args, floorPrice: 0, keepFloor: true };
      if (args.floorPrice > 0 && args.price > 0 && args.floorPrice > args.price) throw new Error("底价不能高于售价");
      const db = ctx.db<typeof schema>();
      const values = {
        name: args.name, categoryName: args.categoryName, sku: args.sku, price: args.price,
        floorPrice: args.floorPrice, currency: args.currency || "USD", specs: args.specs, stock: args.stock,
        sellingPoints: args.sellingPoints, taboos: args.taboos, description: args.description,
        imageUrl: args.imageUrl, attributesJson: JSON.stringify(args.attributes.filter((a) => a.key)), imagesJson: JSON.stringify(args.imageKeys.slice(0, 8)),
        status: args.status || "在售", updatedAt: new Date(),
      };
      let id = args.id ?? 0;
      if (args.id) {
        if (args.keepFloor) {
          const [oldRow] = await db.select().from(schema.products).where(eq(schema.products.id, args.id));
          if (oldRow) values.floorPrice = oldRow.floorPrice;
        }
        await db.update(schema.products).set(values).where(eq(schema.products.id, args.id));
      }
      else { const [row] = await db.insert(schema.products).values(values).returning(); id = row?.id ?? 0; }
      await audit(ctx, args.id ? "修改商品" : "新增商品", args.name);
      ctx.invalidateQueries();
      return done(id, `商品「${args.name}」已保存`);
    },
  }),

  deleteProduct: defineAction({
    description: "删除一个商品。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deleteProduct");
      const db = ctx.db<typeof schema>();
      await db.delete(schema.products).where(eq(schema.products.id, args.id));
      await audit(ctx, "删除商品", String(args.id));
      ctx.invalidateQueries();
      return done(args.id, "商品已删除");
    },
  }),

  importProducts: defineAction({
    description: "批量导入商品（客户端解析 CSV/JSON 后传入）。",
    request: z.object({ sessionToken: tokenField, items: z.array(productIn).max(500) }),
    response: ok,
    async handler(ctx, args) {
      const me = await guard(ctx, args, "importProducts");
      const db = ctx.db<typeof schema>();
      let n = 0;
      for (const it of args.items) {
        if (!it.name) continue;
        await db.insert(schema.products).values({
          name: it.name, categoryName: it.categoryName, sku: it.sku, price: it.price, floorPrice: me?.role === "老板" ? it.floorPrice : 0,
          currency: it.currency || "USD", specs: it.specs, stock: it.stock, sellingPoints: it.sellingPoints,
          taboos: it.taboos, description: it.description, imageUrl: it.imageUrl,
          attributesJson: JSON.stringify(it.attributes.filter((a) => a.key)), imagesJson: JSON.stringify(it.imageKeys.slice(0, 8)), status: it.status || "在售",
        });
        n++;
      }
      await audit(ctx, "导入商品", `${n} 条`);
      ctx.invalidateQueries();
      return done(n, `已导入 ${n} 个商品`);
    },
  }),

  saveCustomer: defineAction({
    description: "新增或修改客户（平台、账号、品类、国家、语言、备注）。",
    request: customerIn,
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveCustomer");
      if (!args.name) throw new Error("客户名称不能为空");
      const db = ctx.db<typeof schema>();
      const values = { name: args.name, platform: args.platform || "TikTok", handle: args.handle, categoryName: args.categoryName, country: args.country, language: args.language, notes: args.notes, status: args.status || "跟进中", updatedAt: new Date() };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.customers).set(values).where(eq(schema.customers.id, args.id));
      else { const [row] = await db.insert(schema.customers).values(values).returning(); id = row?.id ?? 0; }
      await audit(ctx, args.id ? "修改客户" : "新增客户", args.name);
      ctx.invalidateQueries();
      return done(id, `客户「${args.name}」已保存`);
    },
  }),

  deleteCustomer: defineAction({
    description: "删除客户及其对话记录。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deleteCustomer");
      const db = ctx.db<typeof schema>();
      await db.delete(schema.messages).where(eq(schema.messages.customerId, args.id));
      await db.delete(schema.customers).where(eq(schema.customers.id, args.id));
      await audit(ctx, "删除客户", String(args.id));
      ctx.invalidateQueries();
      return done(args.id, "客户及对话已删除");
    },
  }),

  importCustomers: defineAction({
    description: "批量导入客户（客户端解析 CSV/JSON 后传入）。",
    request: z.object({ sessionToken: tokenField, items: z.array(customerIn).max(500) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "importCustomers");
      const db = ctx.db<typeof schema>();
      let n = 0;
      for (const it of args.items) {
        if (!it.name) continue;
        await db.insert(schema.customers).values({ name: it.name, platform: it.platform || "TikTok", handle: it.handle, categoryName: it.categoryName, country: it.country, language: it.language, notes: it.notes, status: it.status || "跟进中" });
        n++;
      }
      await audit(ctx, "导入客户", `${n} 条`);
      ctx.invalidateQueries();
      return done(n, `已导入 ${n} 个客户`);
    },
  }),

  addMessage: defineAction({
    description: "给客户补录一条历史对话（客户说的或已发出的回复），供回复引擎读取历史。",
    request: z.object({ sessionToken: tokenField, customerId: z.number().int(), direction: s(10), body: s(2000), categoryName: s(60) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "addMessage");
      if (!args.body) throw new Error("对话内容不能为空");
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.messages).values({
        customerId: args.customerId, direction: args.direction === "out" ? "out" : "in",
        body: args.body, status: "已记录", categoryName: args.categoryName,
      }).returning();
      ctx.invalidateQueries();
      return done(row?.id ?? 0, "对话已记录");
    },
  }),

  generateReply: defineAction({
    description: "回复引擎：保存客户新消息，读取该客户全部历史，规则引擎先识别品类、匹配真实商品、校验底价并判转人工，再由系统内置 AI 按真实资料生成回复草稿（不用填 Key，AI 不可用自动退回规则草稿）；分不清品类先澄清。草稿需人工确认，不会自动发送。",
    request: z.object({ sessionToken: tokenField, customerId: z.number().int(), incoming: s(2000), productId: z.number().int().optional() }),
    response: z.object({
      ok: z.literal(true), draftId: z.number(), draft: z.string(), status: z.string(),
      categoryName: z.string(), reason: z.string(), engine: z.string(),
    }),
    async handler(ctx, args) {
      await guard(ctx, args, "generateReply");
      if (!args.incoming) throw new Error("客户消息不能为空");
      const db = ctx.db<typeof schema>();
      const [customer] = await db.select().from(schema.customers).where(eq(schema.customers.id, args.customerId));
      if (!customer) throw new Error("客户不存在");
      const history = await db.select().from(schema.messages)
        .where(eq(schema.messages.customerId, args.customerId)).orderBy(asc(schema.messages.id));
      const cats = (await db.select().from(schema.categories)).filter((c) => c.status === "启用");
      const prods = await db.select().from(schema.products);
      const text = args.incoming.toLowerCase();

      // 品类识别：新消息关键词/商品名 > 历史品类 > 客户标注品类
      let categoryName = "";
      let matchedProduct = args.productId ? prods.find((p) => p.id === args.productId) : undefined;
      let ambiguous: typeof prods = [];
      if (!matchedProduct) {
        // 多商品精准匹配：颜色等属性必须对上，问红色绝不报金色
        const COLORS: [string, string[]][] = [
          ["红", ["红", "red"]], ["橙", ["橙", "orange"]], ["黄", ["黄", "yellow"]],
          ["绿", ["绿", "green"]], ["蓝", ["蓝", "blue"]], ["紫", ["紫", "purple"]],
          ["黑", ["黑", "black"]], ["白", ["白", "white"]], ["金", ["金", "gold", "golden"]],
          ["银", ["银", "silver"]], ["粉", ["粉", "pink"]], ["棕", ["棕", "brown"]],
          ["灰", ["灰", "gray", "grey"]], ["米", ["米色", "beige"]],
        ];
        const mentionedColors = COLORS.filter(([, words]) => words.some((w) => text.includes(w))).map(([c]) => c);
        const hay = (p: (typeof prods)[number]) =>
          `${p.name} ${p.description} ${p.specs} ${parseAttrs(p.attributesJson).map((a) => `${a.key}${a.value}`).join(" ")}`.toLowerCase();
        const scored = prods.filter((p) => p.status === "在售").map((p) => {
          const h = hay(p);
          let score = 0;
          if (p.name && text.includes(p.name.toLowerCase())) score += 60;
          for (const a of parseAttrs(p.attributesJson)) {
            if (a.value && text.includes(a.value.toLowerCase())) score += 35;
          }
          // 商品名与消息的中文二字词重合
          const nameChars = p.name.replace(/\s/g, "");
          for (let i = 0; i + 1 < nameChars.length; i++) {
            if (text.includes(nameChars.slice(i, i + 2))) score += 6;
          }
          const productColors = COLORS.filter(([, words]) => words.some((w) => h.includes(w))).map(([c]) => c);
          if (mentionedColors.length) {
            if (mentionedColors.some((c) => productColors.includes(c))) score += 45;
            else if (productColors.length) score = -999; // 颜色对不上，直接排除
          }
          return { p, score };
        }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
        const top = scored[0];
        const second = scored[1];
        if (top && top.score >= 30 && (!second || top.score - second.score >= 15)) {
          matchedProduct = top.p;
        } else if (top && second && top.score >= 20) {
          ambiguous = scored.slice(0, 3).map((x) => x.p);
        }
      }
      if (matchedProduct?.categoryName) categoryName = matchedProduct.categoryName;
      if (!categoryName) {
        const hit = cats.find((c) => splitWords(c.keywords).some((w) => w && text.includes(w)));
        if (hit) categoryName = hit.name;
      }
      if (!categoryName) {
        const histCats = history.map((m) => m.categoryName).filter(Boolean);
        categoryName = histCats[histCats.length - 1] ?? customer.categoryName ?? "";
      }
      const category = cats.find((c) => c.name === categoryName);
      if (!matchedProduct && categoryName) {
        const inCat = prods.filter((p) => p.categoryName === categoryName && p.status === "在售");
        if (inCat.length === 1) matchedProduct = inCat[0];
      }

      // 转人工规则
      const reasons: string[] = [];
      if (/退款|退货|投诉|纠纷|refund|return|complaint|chargeback/.test(text)) reasons.push("涉及退款/投诉");
      if (/过敏|感染|红肿|疼痛|发炎|allergy|infection|swollen|pain/.test(text)) reasons.push("涉及健康问题");
      if (category && splitWords(category.handoffKeywords).some((w) => w && text.includes(w))) reasons.push(`命中品类「${categoryName}」转人工关键词`);
      const qtyMatch = text.match(/(\d{2,})\s*(件|双|个|pcs|pieces|units|pairs)/);
      if ((/批发|wholesale|bulk|代理|distributor/.test(text) && qtyMatch) || (qtyMatch && Number(qtyMatch[1]) >= 100)) {
        reasons.push("大额批发询价，需人工报价");
      }
      // 尺码与价格严格区分：38码是尺码不是38元；只有带货币/出价语境的数字才是出价
      const sizeMatch = text.match(/(\d{2}(?:\.\d)?)\s*(?:码|号)/) ?? text.match(/size\s*(\d{1,2}(?:\.\d)?)/);
      const requestedSize = sizeMatch ? Number(sizeMatch[1]) : 0;
      const offerMatch = text.match(/(?:出价|offer|pay|\$|¥|￥)\s*(\d+(?:\.\d+)?)(?!\s*(?:码|号))/)
        ?? text.match(/(\d+(?:\.\d+)?)\s*(?:元|块|美元|usd|dollars?)(?!\s*(?:码|号))/);
      if (matchedProduct && offerMatch && matchedProduct.floorPrice > 0 && Number(offerMatch[1]) < matchedProduct.floorPrice) {
        reasons.push("客户出价低于底价");
      }
      if (matchedProduct?.taboos && splitWords(matchedProduct.taboos).some((w) => w.length > 1 && text.includes(w))) {
        reasons.push("触及商品禁忌说明");
      }

      const english = /english/i.test(customer.language) || (/[a-z]{3,}/.test(text) && !/[\u4e00-\u9fff]/.test(args.incoming));
      let draft = "";
      let status = "草稿";
      let reason = "";
      if (reasons.length) {
        status = "转人工";
        reason = reasons.join("；");
        draft = english
          ? "Thanks for your message. I've passed this to our specialist who will reply to you personally very soon."
          : "您好，您的情况我已经转给专人处理，会尽快亲自回复您，请稍等。";
      } else if (!categoryName) {
        reason = "无法判断品类，先向客户澄清，避免答错产品";
        const names = cats.map((c) => c.name).join("、") || "我们的产品";
        draft = english
          ? `Hi! Could you tell me which product you're asking about? We currently offer: ${names}. Once I know, I'll give you exact price and stock.`
          : `您好！请问您咨询的是哪类产品呢？我们目前有：${names}。您告诉我具体哪款，我马上给您准确的价格和库存。`;
      } else if (!matchedProduct && ambiguous.length > 1) {
        reason = "匹配到多个相近商品，先让客户确认具体款式，避免报错价";
        draft = english
          ? `Hi! We have a few similar options: ${ambiguous.map((p) => `${p.name} (${p.currency} ${p.price})`).join(", ")}. Which one do you mean?`
          : `您好！我们有几款相近的：${ambiguous.map((p) => `${p.name}（${p.currency} ${p.price}）`).join("、")}。您问的是哪一款呢？我给您确认准确价格和库存。`;
      } else if (!matchedProduct) {
        const inCat = prods.filter((p) => p.categoryName === categoryName && p.status === "在售");
        reason = inCat.length ? `已识别品类「${categoryName}」，请客户确认具体款式` : `品类「${categoryName}」下暂无在售商品资料`;
        draft = inCat.length
          ? (english
            ? `Hi! For ${categoryName} we currently have: ${inCat.map((p) => `${p.name} (${p.currency} ${p.price})`).join(", ")}. Which one are you interested in?`
            : `您好！${categoryName} 目前在售有：${inCat.map((p) => `${p.name}（${p.currency} ${p.price}）`).join("、")}。您看中哪一款？我给您确认规格和库存。`)
          : (english
            ? `Hi! Thanks for asking about ${categoryName}. Let me confirm the latest details and get back to you shortly.`
            : `您好！感谢咨询${categoryName}，我确认一下最新资料马上回复您。`);
        if (!inCat.length) { status = "转人工"; reason = `品类「${categoryName}」下没有在售商品，需人工补充资料后回复`; }
      } else {
        const p = matchedProduct;
        const attrs = parseAttrs(p.attributesJson).map((a) => `${a.key}：${a.value}`).join("；");
        const wantsDiscount = /便宜|优惠|折扣|少点|discount|cheaper|best price|lower/.test(text);
        let offerPrice = p.price;
        if (wantsDiscount && p.floorPrice > 0 && p.price > p.floorPrice) {
          offerPrice = Math.max(Math.ceil(p.floorPrice * 1.05 * 100) / 100, Math.round(p.price * 0.95 * 100) / 100);
          if (offerPrice >= p.price) offerPrice = p.price;
        }
        reason = `已读该客户 ${history.length} 条历史，按品类「${categoryName}」与商品「${p.name}」真实资料生成`;
        if (category?.scriptTemplate && !english) {
          draft = category.scriptTemplate
            .replaceAll("{商品名}", p.name)
            .replaceAll("{价格}", `${p.currency} ${offerPrice}`)
            .replaceAll("{规格}", p.specs || "请咨询")
            .replaceAll("{库存}", String(p.stock))
            .replaceAll("{卖点}", p.sellingPoints || "");
          if (attrs) draft += ` ${attrs}。`;
          if (p.stock === 0) draft += " 这款目前暂时缺货，我帮您登记到货通知好吗？";
          else if (p.stock <= 10) draft += ` 目前只剩 ${p.stock} 件现货。`;
        } else if (english) {
          draft = `Hi! ${p.name} is ${p.currency} ${offerPrice}${p.specs ? `, options: ${p.specs}` : ""}. ${p.sellingPoints}${attrs ? ` ${attrs}.` : ""} ${p.stock === 0 ? "It's currently out of stock — shall I notify you when it's back?" : p.stock <= 10 ? `Only ${p.stock} left in stock.` : "It's in stock and ready to ship."} Would you like me to reserve one for you?`;
        } else {
          draft = `您好！${p.name} 现在 ${p.currency} ${offerPrice}${p.specs ? `，可选规格：${p.specs}` : ""}。${p.sellingPoints}${attrs ? ` ${attrs}。` : ""}${p.stock === 0 ? "这款目前暂时缺货，我帮您登记到货通知好吗？" : p.stock <= 10 ? `目前只剩 ${p.stock} 件现货。` : "现货充足，可以尽快发货。"}需要我帮您留一件吗？`;
        }
        if (requestedSize > 0) {
          const range = p.specs.match(/(\d{2}(?:\.\d)?)\s*[-~至]\s*(\d{2}(?:\.\d)?)/);
          const listed = p.specs.split(/[,，、/\s]+/).map(Number).filter((n) => n > 0);
          const available = range
            ? requestedSize >= Number(range[1]) && requestedSize <= Number(range[2])
            : listed.length ? listed.includes(requestedSize) : null;
          if (available === true) draft += english ? ` Size ${requestedSize} is within our size range; let me confirm stock for that size.` : ` ${requestedSize} 码在可选范围内，我帮您确认这个尺码的库存。`;
          else if (available === false) draft += english ? ` Size ${requestedSize} is not in our current range (${p.specs}).` : ` ${requestedSize} 码目前不在可选范围（${p.specs}）内，我帮您看看相近尺码好吗？`;
          else draft += english ? ` I'll confirm size ${requestedSize} for you.` : ` ${requestedSize} 码我帮您确认一下。`;
          reason += `；已区分尺码 ${requestedSize} 码与价格`;
        }
      }

      // 系统内置 AI 润色：规则先定事实与转人工，AI 只按真实资料表达；失败自动退回规则草稿
      let engine = "本地规则引擎（资料全部来自你录入的商品）";
      if (status === "草稿") {
        const relevant = matchedProduct ? [matchedProduct]
          : prods.filter((x) => x.categoryName === categoryName && x.status === "在售").slice(0, 6);
        const facts = relevant.length
          ? relevant.map((x) => `${x.name}｜品类 ${x.categoryName}｜售价 ${x.currency} ${x.price}｜规格 ${x.specs || "未填"}｜库存 ${x.stock}｜卖点 ${x.sellingPoints || "未填"}｜属性 ${parseAttrs(x.attributesJson).map((a) => `${a.key}:${a.value}`).join("；") || "无"}｜禁忌 ${x.taboos || "无"}`).join("\n")
          : `在售品类：${cats.map((c) => c.name).join("、") || "暂无"}`;
        const aiDraft = await aiWriteReply(ctx, {
          customerName: customer.name, platform: customer.platform, language: customer.language,
          categoryName, incoming: args.incoming, history, ruleDraft: draft, facts,
          scriptTemplate: category?.scriptTemplate ?? "", promptTemplate: category?.promptTemplate ?? "",
          floorPrice: matchedProduct?.floorPrice ?? 0,
          allowedPrices: relevant.map((x) => x.price),
        });
        if (aiDraft) {
          draft = aiDraft;
          engine = "系统内置 AI（已读客户历史+真实商品资料，规则引擎校验价格与转人工）";
          reason += "；AI 已按真实资料生成并通过价格校验";
        }
      }

      await db.insert(schema.messages).values({
        customerId: args.customerId, direction: "in", body: args.incoming, status: "已记录", categoryName,
      });
      const [draftRow] = await db.insert(schema.messages).values({
        customerId: args.customerId, direction: "out", body: draft, status, categoryName, reason,
      }).returning();
      if (categoryName && customer.categoryName !== categoryName) {
        await db.update(schema.customers).set({ categoryName, updatedAt: new Date() }).where(eq(schema.customers.id, customer.id));
      }
      await audit(ctx, status === "转人工" ? "回复转人工" : "生成回复草稿", `${customer.name}：${reason}`);
      ctx.invalidateQueries();
      return {
        ok: true as const, draftId: draftRow?.id ?? 0, draft, status, categoryName, reason,
        engine,
      };
    },
  }),

  confirmReply: defineAction({
    description: "编辑并确认一条回复草稿，记录为已确认（不会自动发送到任何平台，需人工粘贴发送或待对应平台接口授权）。",
    request: z.object({ sessionToken: tokenField, messageId: z.number().int(), body: s(2000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "confirmReply");
      if (!args.body) throw new Error("回复内容不能为空");
      const db = ctx.db<typeof schema>();
      await db.update(schema.messages).set({ body: args.body, status: "已确认" }).where(eq(schema.messages.id, args.messageId));
      await audit(ctx, "确认回复", String(args.messageId));
      ctx.invalidateQueries();
      return done(args.messageId, "回复已确认并记录（未自动发送）");
    },
  }),

  saveLead: defineAction({
    description: "新增或修改线索/决策人，自动计算决策权、可信度、意向分并按品类/国家/语言分批。",
    request: leadIn,
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveLead");
      if (!args.company && !args.contactName) throw new Error("公司或联系人至少填一个");
      const db = ctx.db<typeof schema>();
      const scored = scoreLead({ ...args, status: args.status || "待核实" });
      const values = {
        company: args.company, contactName: args.contactName, roleTitle: args.roleTitle,
        categoryName: args.categoryName, country: args.country, language: args.language,
        email: args.email, phone: args.phone, website: args.website, source: args.source, platformName: args.platformName,
        notes: args.notes, status: args.status || "待核实", nextDate: args.nextDate,
        ...scored, updatedAt: new Date(),
      };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.leads).set(values).where(eq(schema.leads.id, args.id));
      else { const [row] = await db.insert(schema.leads).values(values).returning(); id = row?.id ?? 0; }
      await audit(ctx, args.id ? "修改线索" : "新增线索", `${args.company || args.contactName}（${scored.batch}）`);
      ctx.invalidateQueries();
      return done(id, `线索已保存，批次：${scored.batch}`);
    },
  }),

  deleteLead: defineAction({
    description: "删除一条线索。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deleteLead");
      const db = ctx.db<typeof schema>();
      await db.delete(schema.leads).where(eq(schema.leads.id, args.id));
      ctx.invalidateQueries();
      return done(args.id, "线索已删除");
    },
  }),

  importLeads: defineAction({
    description: "批量导入线索并逐条评分分批（客户端解析 CSV/JSON 后传入）。",
    request: z.object({ sessionToken: tokenField, items: z.array(leadIn).max(500) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "importLeads");
      const db = ctx.db<typeof schema>();
      let n = 0;
      for (const it of args.items) {
        if (!it.company && !it.contactName) continue;
        const scored = scoreLead({ ...it, status: it.status || "待核实" });
        await db.insert(schema.leads).values({
          company: it.company, contactName: it.contactName, roleTitle: it.roleTitle, categoryName: it.categoryName,
          country: it.country, language: it.language, email: it.email, phone: it.phone, website: it.website,
          source: it.source, platformName: it.platformName, notes: it.notes, status: it.status || "待核实", nextDate: it.nextDate, ...scored,
        });
        n++;
      }
      await audit(ctx, "导入线索", `${n} 条`);
      ctx.invalidateQueries();
      return done(n, `已导入 ${n} 条线索并完成评分分批`);
    },
  }),

  savePlatform: defineAction({
    description: "新增自定义社交平台，或修改/停用已有平台的接入说明（官方接口能力、审核要求、安全限频、默认尺寸、推荐执行方式），真实保存。",
    request: platformIn,
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "savePlatform");
      if (!args.name) throw new Error("平台名称不能为空");
      const db = ctx.db<typeof schema>();
      const isCatalog = PLATFORM_CATALOG.some((c) => c.name === args.name);
      const values = {
        name: args.name, region: args.region, contentTypes: args.contentTypes,
        apiCapability: args.apiCapability, reviewReq: args.reviewReq, safetyRules: args.safetyRules,
        defaultSize: args.defaultSize, recommendedMode: args.recommendedMode || "人工操作",
        status: args.status || "启用", isCustom: isCatalog ? 0 : 1, updatedAt: new Date(),
      };
      let id = args.id ?? 0;
      if (args.id) {
        const [old] = await db.select().from(schema.platforms).where(eq(schema.platforms.id, args.id));
        await db.update(schema.platforms).set(values).where(eq(schema.platforms.id, args.id));
        if (old && old.name !== args.name) {
          await db.update(schema.platformAccounts).set({ platformName: args.name }).where(eq(schema.platformAccounts.platformName, old.name));
          await db.update(schema.publishItems).set({ platformName: args.name }).where(eq(schema.publishItems.platformName, old.name));
          await db.update(schema.customers).set({ platform: args.name }).where(eq(schema.customers.platform, old.name));
          await db.update(schema.leads).set({ platformName: args.name }).where(eq(schema.leads.platformName, old.name));
        }
      } else {
        const [exist] = await db.select().from(schema.platforms).where(eq(schema.platforms.name, args.name));
        if (exist) { await db.update(schema.platforms).set(values).where(eq(schema.platforms.id, exist.id)); id = exist.id; }
        else { const [row] = await db.insert(schema.platforms).values(values).returning(); id = row?.id ?? 0; }
      }
      await audit(ctx, "保存平台", args.name);
      ctx.invalidateQueries();
      return done(id, `平台「${args.name}」已保存`);
    },
  }),

  deletePlatform: defineAction({
    description: "删除一个自定义平台（内置平台请用停用；相关账号与发布记录保留）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deletePlatform");
      const db = ctx.db<typeof schema>();
      const [old] = await db.select().from(schema.platforms).where(eq(schema.platforms.id, args.id));
      if (old && PLATFORM_CATALOG.some((c) => c.name === old.name)) {
        throw new Error("内置平台不能删除，可以停用");
      }
      await db.delete(schema.platforms).where(eq(schema.platforms.id, args.id));
      if (old) await audit(ctx, "删除自定义平台", old.name);
      ctx.invalidateQueries();
      return done(args.id, "自定义平台已删除，账号与发布记录保留");
    },
  }),

  savePlatformAccount: defineAction({
    description: "为某个社交平台绑定/修改一个账号（账号名、主页链接、国家语言、品类、负责人、执行方式、接入状态、每日限频）。登录由用户本人完成，系统不保存任何平台密码。",
    request: platformAccountIn,
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "savePlatformAccount");
      if (!args.platformName.trim()) throw new Error("请选择要绑定账号的平台");
      if (!args.accountName.trim() && !args.handle.trim()) throw new Error("账号名或账号ID至少填一个：请填写后再点绑定");
      if (args.profileUrl && !/^https?:\/\//i.test(args.profileUrl)) throw new Error("主页链接要以 http:// 或 https:// 开头，请检查后重试");
      if (args.executionMode && !EXECUTION_MODES.includes(args.executionMode)) throw new Error("执行方式不在可选范围内，请重新选择");
      if (args.connectionStatus && !CONNECTION_STATUSES.includes(args.connectionStatus)) throw new Error("接入状态不在可选范围内，请重新选择");
      const db = ctx.db<typeof schema>();
      const samePlatform = await db.select().from(schema.platformAccounts)
        .where(eq(schema.platformAccounts.platformName, args.platformName.trim()));
      const dup = samePlatform.find((a) => a.id !== (args.id ?? 0) && (
        (args.handle.trim() && a.handle.trim().toLowerCase() === args.handle.trim().toLowerCase())
        || (args.accountName.trim() && a.accountName.trim() === args.accountName.trim() && !args.handle.trim() && !a.handle.trim())
      ));
      if (dup) throw new Error(`这个账号已经绑定在 ${args.platformName} 了（${dup.accountName || dup.handle}），不用重复绑定；要改资料请点该账号的「编辑账号」`);
      const values = {
        platformName: args.platformName, accountName: args.accountName, handle: args.handle,
        profileUrl: args.profileUrl, country: args.country, language: args.language,
        categoryName: args.categoryName, owner: args.owner,
        executionMode: args.executionMode || "人工操作",
        connectionStatus: args.connectionStatus || "待授权",
        dailyLimit: args.dailyLimit, notes: args.notes, updatedAt: new Date(),
      };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.platformAccounts).set(values).where(eq(schema.platformAccounts.id, args.id));
      else { const [row] = await db.insert(schema.platformAccounts).values(values).returning(); id = row?.id ?? 0; }
      await audit(ctx, args.id ? "修改平台账号" : "绑定平台账号", `${args.platformName} · ${args.accountName || args.handle}（${values.executionMode} / ${values.connectionStatus}）`);
      ctx.invalidateQueries();
      return done(id, `${args.platformName} 账号已保存（${values.connectionStatus}，未冒充已接通）`);
    },
  }),

  deletePlatformAccount: defineAction({
    description: "解除一个平台账号绑定（不影响平台本身与历史发布/对话记录）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deletePlatformAccount");
      const db = ctx.db<typeof schema>();
      await db.delete(schema.platformAccounts).where(eq(schema.platformAccounts.id, args.id));
      ctx.invalidateQueries();
      return done(args.id, "账号绑定已解除");
    },
  }),


  savePublish: defineAction({
    description: "新增或修改统一发布队列中某一个平台版本（平台、标题、文案、话题、封面、尺寸、排期、状态、发布链接）。",
    request: publishIn,
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "savePublish");
      if (!args.title) throw new Error("标题不能为空");
      const db = ctx.db<typeof schema>();
      const values = {
        platformName: args.platformName || "TikTok", groupId: args.groupId, coverUrl: args.coverUrl,
        sizeSpec: args.sizeSpec, contentType: args.contentType || "视频", publishUrl: args.publishUrl,
        title: args.title, caption: args.caption, hashtags: args.hashtags, categoryName: args.categoryName,
        productName: args.productName, account: args.account, scheduledAt: args.scheduledAt,
        status: args.status || "待授权", notes: args.notes, updatedAt: new Date(),
      };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.publishItems).set(values).where(eq(schema.publishItems.id, args.id));
      else { const [row] = await db.insert(schema.publishItems).values(values).returning(); id = row?.id ?? 0; }
      await audit(ctx, args.id ? "修改发布队列" : "新增发布队列", `${values.platformName} · ${args.title}`);
      ctx.invalidateQueries();
      return done(id, `${values.platformName} 发布内容已保存到队列`);
    },
  }),

  deletePublish: defineAction({
    description: "删除一条发布队列内容。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deletePublish");
      const db = ctx.db<typeof schema>();
      await db.delete(schema.publishItems).where(eq(schema.publishItems.id, args.id));
      ctx.invalidateQueries();
      return done(args.id, "已删除");
    },
  }),

  savePublishMulti: defineAction({
    description: "一条内容适配多平台：一次保存多个平台版本（各平台标题、文案、话题、封面、尺寸、账号、排期、状态分别保存，共享同一内容组）。",
    request: z.object({ sessionToken: tokenField, variants: z.array(publishIn).min(1).max(30) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "savePublishMulti");
      const db = ctx.db<typeof schema>();
      const groupId = `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      let n = 0;
      for (const v of args.variants) {
        if (!v.title || !v.platformName) continue;
        await db.insert(schema.publishItems).values({
          platformName: v.platformName, groupId, coverUrl: v.coverUrl, sizeSpec: v.sizeSpec,
          contentType: v.contentType || "视频", publishUrl: v.publishUrl,
          title: v.title, caption: v.caption, hashtags: v.hashtags, categoryName: v.categoryName,
          productName: v.productName, account: v.account, scheduledAt: v.scheduledAt,
          status: v.status || "待授权", notes: v.notes,
        });
        n++;
      }
      if (!n) throw new Error("至少选择一个平台并填写标题");
      await audit(ctx, "多平台发布入队", `${n} 个平台版本`);
      ctx.invalidateQueries();
      return done(n, `已加入发布队列：${n} 个平台版本，各自排期与状态独立保存`);
    },
  }),


  generateCreative: defineAction({
    description: "创作智能体为某个真实商品生成一整套素材：多风格文案方案（标题/正文/话题/封面字/口播稿/广告脚本/分镜）+ 文生图、文生视频、图生视频提示词与生成任务，自动提取核心卖点并做防错检查，全部保存到素材库。图片/视频（可选含文案润色）首选指派给 Muse 本人制作通道，也可改走其他生成服务商。",
    request: z.object({
      sessionToken: tokenField, productId: z.number().int(),
      goal: s(40), audience: s(120), language: s(20), tone: s(40),
      styles: z.array(z.string().max(20)).max(6).default([]),
      ratio: s(20), durationSecs: z.number().int().min(10).max(180).default(30),
      includePrice: z.boolean().default(true), extra: s(300),
      includeMedia: z.boolean().default(true),
      channel: s(20), // muse=图片/视频指派 Muse 本人制作（首选）；museAll=含文案润色；provider=其他生成服务商
    }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "generateCreative");
      const db = ctx.db<typeof schema>();
      const [product] = await db.select().from(schema.products).where(eq(schema.products.id, args.productId));
      if (!product) throw new Error("请先选择一个已录入的商品");
      const [cats, allProds] = await Promise.all([
        db.select().from(schema.categories),
        db.select().from(schema.products),
      ]);
      const category = cats.find((c) => c.name === product.categoryName) ?? null;
      const points = extractCorePoints(product);
      const styles = (args.styles.length ? args.styles : ["测评式", "开箱", "对比", "教程"])
        .filter((x) => CREATIVE_STYLES.includes(x));
      if (!styles.length) throw new Error("请至少选择一种文案风格");
      const opts = {
        goal: args.goal || "种草转化", audience: args.audience, language: args.language || "中文",
        tone: args.tone, includePrice: args.includePrice, extra: args.extra,
        duration: args.durationSecs, ratio: args.ratio || "9:16",
      };
      const batchId = `cr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const drafts: CreativeDraft[] = styles.map((st) => copyDraft(st, product, points, opts));
      if (args.includeMedia) drafts.push(...mediaDrafts(product, points, opts));
      const channel = ["muse", "museAll", "provider"].includes(args.channel) ? args.channel : "muse";
      const imgProvider = await providerFor(ctx, "图片生成");
      const vidProvider = await providerFor(ctx, "视频生成");
      let copyN = 0, mediaN = 0, waitingConfig = 0, museN = 0;
      for (const d of drafts) {
        const checkText = [d.title, d.body, d.hashtags, d.coverText, d.voiceover, d.script].join("\n");
        const checks = creativeChecks({
          product, category, allCategories: cats, otherProducts: allProds,
          text: checkText, includePrice: args.includePrice,
        });
        let status = "待确认", provider = "", model = "";
        if (d.kind !== "文案方案") {
          if (channel !== "provider") {
            status = "待 Muse 制作"; provider = MUSE_PROVIDER; model = MUSE_MODEL; museN++;
          } else {
            const prov = d.kind === "图片生成任务" ? imgProvider : vidProvider;
            if (prov) { status = "待生成"; provider = prov.provider; model = prov.model; }
            else { status = "待配置接口"; waitingConfig++; }
          }
          mediaN++;
        } else {
          copyN++;
          if (channel === "museAll") { status = "待 Muse 制作"; provider = MUSE_PROVIDER; model = MUSE_MODEL; museN++; }
        }
        await db.insert(schema.creativeAssets).values({
          batchId, productId: product.id, productName: product.name, categoryName: product.categoryName,
          kind: d.kind, style: d.style, title: d.title, body: d.body, hashtags: d.hashtags,
          coverText: d.coverText, voiceover: d.voiceover, script: d.script, storyboard: d.storyboard,
          promptText: d.promptText, negativePrompt: d.negativePrompt, ratio: d.ratio,
          durationSecs: d.durationSecs, language: opts.language, goal: opts.goal, audience: opts.audience,
          status, source: provider === MUSE_PROVIDER ? "已指派 Muse 本人制作" : "创作智能体（本地规则引擎）", provider, model,
          checkJson: JSON.stringify(checks), notes: d.notes,
        });
      }
      await audit(ctx, "AI创作生成", `${product.name}：文案 ${copyN} 套，图片/视频任务 ${mediaN} 个，指派 Muse ${museN} 个`);
      ctx.invalidateQueries();
      return done(copyN, `创作智能体已为「${product.name}」生成 ${copyN} 套文案方案${mediaN ? ` + ${mediaN} 个图片/视频任务` : ""}，核心卖点：${points.slice(0, 3).join("；") || "（商品卖点待补）"}。${museN ? `其中 ${museN} 个任务已指派给 Muse 本人制作（首选通道）：下一步去 Muse 对话里发商品图和要求（素材卡上有「复制给 Muse 的任务单」），Muse 制作后把文件发回，你上传回素材库或填结果链接，系统自动关联商品与文案话题，再一键送发布队列。` : ""}${waitingConfig ? `其中 ${waitingConfig} 个生成任务停在「待配置接口」：可指派给 Muse 本人制作，或配置其他生成服务商。` : ""}请确认敏感内容后再送发布队列。`);
    },
  }),

  saveCreativeAsset: defineAction({
    description: "修改一条创作素材（文案/脚本/分镜/提示词/状态/外部结果链接），保存时自动重跑防错检查。",
    request: z.object({
      sessionToken: tokenField, id: z.number().int(),
      title: s(200), body: s(3000), hashtags: s(500), coverText: s(100), voiceover: s(2000),
      script: s(4000), storyboard: s(3000), promptText: s(3000), negativePrompt: s(1000),
      status: s(30), resultUrl: s(1000), notes: s(1000),
    }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveCreativeAsset");
      if (!args.title) throw new Error("素材标题不能为空");
      const db = ctx.db<typeof schema>();
      const [asset] = await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.id, args.id));
      if (!asset) throw new Error("素材不存在");
      const [cats, allProds] = await Promise.all([db.select().from(schema.categories), db.select().from(schema.products)]);
      const product = allProds.find((x) => x.id === asset.productId) ?? null;
      const checks = creativeChecks({
        product, category: cats.find((c) => c.name === asset.categoryName) ?? null,
        allCategories: cats, otherProducts: allProds,
        text: [args.title, args.body, args.hashtags, args.coverText, args.voiceover, args.script].join("\n"),
        includePrice: true,
      });
      let status = args.status || asset.status;
      if (args.resultUrl && asset.kind !== "文案方案" && status !== "已送发布队列") status = "已完成";
      await db.update(schema.creativeAssets).set({
        title: args.title, body: args.body, hashtags: args.hashtags, coverText: args.coverText,
        voiceover: args.voiceover, script: args.script, storyboard: args.storyboard,
        promptText: args.promptText, negativePrompt: args.negativePrompt, status,
        resultUrl: args.resultUrl, notes: args.notes,
        source: args.resultUrl && !asset.resultUrl
          ? (isMuseAsset(asset) ? "Muse 本人制作交付（链接）" : "外部生成回填链接") : asset.source,
        checkJson: JSON.stringify(checks), updatedAt: new Date(),
      }).where(eq(schema.creativeAssets.id, args.id));
      await audit(ctx, "修改创作素材", args.title);
      ctx.invalidateQueries();
      const high = checks.filter((c) => c.level === "高风险").length;
      return done(args.id, high ? `素材已保存，但防错检查有 ${high} 项高风险，请处理后再发布` : "素材已保存，防错检查无高风险");
    },
  }),

  deleteCreativeAsset: defineAction({
    description: "删除一条创作素材或生成任务。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deleteCreativeAsset");
      const db = ctx.db<typeof schema>();
      const [asset] = await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.id, args.id));
      await db.delete(schema.creativeAssets).where(eq(schema.creativeAssets.id, args.id));
      if (asset) await audit(ctx, "删除创作素材", asset.title);
      ctx.invalidateQueries();
      return done(args.id, "素材已删除");
    },
  }),

  refreshCreativeQueue: defineAction({
    description: "刷新图片/视频生成队列状态：指派给 Muse 本人制作的任务保持其状态流转不动；走其他生成服务商的任务，已配置（Key 在服务器环境变量）进入待生成，未配置停在待配置接口。",
    request: z.object({ sessionToken: tokenField }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "refreshCreativeQueue");
      const db = ctx.db<typeof schema>();
      const imgProvider = await providerFor(ctx, "图片生成");
      const vidProvider = await providerFor(ctx, "视频生成");
      const assets = await db.select().from(schema.creativeAssets);
      let moved = 0, waiting = 0;
      const museWaiting = assets.filter((a) => MUSE_STATUSES.includes(a.status)).length;
      for (const a of assets) {
        if (a.kind === "文案方案" || isMuseAsset(a) || !["待配置接口", "待生成"].includes(a.status)) continue;
        const prov = a.kind === "图片生成任务" ? imgProvider : vidProvider;
        const next = prov ? "待生成" : "待配置接口";
        if (next === "待配置接口") waiting++;
        if (next !== a.status || (prov && a.provider !== prov.provider)) {
          await db.update(schema.creativeAssets).set({
            status: next, provider: prov?.provider ?? "", model: prov?.model ?? "", updatedAt: new Date(),
          }).where(eq(schema.creativeAssets.id, a.id));
          moved++;
        }
      }
      ctx.invalidateQueries();
      return done(moved, [
        museWaiting ? `${museWaiting} 个任务在 Muse 本人制作通道中（待 Muse 制作/制作中/待上传结果），去 Muse 对话推进，制作发回后上传结果` : "",
        waiting ? `${waiting} 个任务仍待配置接口：可一键指派给 Muse 本人制作，或去「AI接口池」登记其他生成服务商（Key 放服务器环境变量）` : "",
        !museWaiting && !waiting ? "队列已刷新：生成任务都已配置服务商，处于待生成/生成中" : "",
      ].filter(Boolean).join("；"));
    },
  }),

  advanceCreativeTask: defineAction({
    description: "推进创作任务状态：指派给 Muse 本人制作（文案/图片/视频均可，状态 待 Muse 制作→制作中→待上传结果→上传后已完成）、改用其他生成服务商、开始生成/标记失败/取消/重新排队；标记完成必须上传或回填真实结果，不冒充已生成。",
    request: z.object({ sessionToken: tokenField, id: z.number().int(), action: s(20) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "advanceCreativeTask");
      const db = ctx.db<typeof schema>();
      const [asset] = await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.id, args.id));
      if (!asset) throw new Error("任务不存在");
      const muse = isMuseAsset(asset);
      let status = asset.status, message = "";
      const patch: Partial<typeof schema.creativeAssets.$inferInsert> = {};
      if (args.action === "指派给Muse") {
        if (["已完成", "已送发布队列"].includes(asset.status)) throw new Error("这条素材已完成，不需要再指派制作");
        status = "待 Muse 制作";
        patch.provider = MUSE_PROVIDER; patch.model = MUSE_MODEL; patch.source = "已指派 Muse 本人制作";
        message = `已指派给 Muse 本人制作（首选通道）：去 Muse 对话里发商品图和要求（可复制素材卡上的「给 Muse 的任务单」），Muse 制作后把文件发回，你上传回素材库或填结果链接即可完成`;
      } else if (args.action === "开始制作") {
        if (!muse) throw new Error("这条任务没有指派给 Muse，请先点「指派给 Muse 制作」");
        status = "制作中";
        message = "已标记 Muse 制作中：Muse 在对话里制作完成后，把文件发回给你，再点「制作完成，待上传」并上传结果";
      } else if (args.action === "待上传结果") {
        if (!muse) throw new Error("这条任务没有指派给 Muse");
        status = "待上传结果";
        message = "已标记待上传结果：把 Muse 发回的图片/视频上传到这条素材上（或编辑填结果链接），系统自动关联商品与文案话题，即可一键送发布队列";
      } else if (args.action === "改用生成服务商") {
        if (asset.kind === "文案方案") {
          status = "待确认"; patch.provider = ""; patch.model = ""; patch.source = "创作智能体（本地规则引擎）";
          message = "已取消指派 Muse，文案回到待确认（本地规则引擎草稿）";
        } else {
          const prov = await providerFor(ctx, asset.kind === "图片生成任务" ? "图片生成" : "视频生成");
          status = prov ? "待生成" : "待配置接口";
          patch.provider = prov?.provider ?? ""; patch.model = prov?.model ?? "";
          patch.source = "创作智能体（本地规则引擎）";
          message = prov
            ? `已改用生成服务商 ${prov.provider}，等待生成`
            : "已改用生成服务商，但还没配置接口，停在「待配置接口」；也可随时改回指派 Muse 本人制作";
        }
      } else if (args.action === "开始生成") {
        if (asset.kind === "文案方案") throw new Error("文案方案请用确认/指派 Muse 润色/送发布队列，不走生成队列");
        if (muse) throw new Error("这条任务已指派给 Muse 本人制作：请在 Muse 对话里推进，用「标记 Muse 制作中」流转；想改走接口请点「改用生成服务商」");
        const prov = await providerFor(ctx, asset.kind === "图片生成任务" ? "图片生成" : "视频生成");
        if (!prov) throw new Error("还没配置生成服务商：可一键指派给 Muse 本人制作（首选），或去「AI接口池」登记其他服务商（Key 放服务器环境变量）");
        status = "生成中"; patch.provider = prov.provider; patch.model = prov.model;
        message = `已进入生成中（${prov.provider}${prov.model ? ` / ${prov.model}` : ""}）；结果回来后上传或回填链接才会标记完成`;
      } else if (args.action === "标记失败") { status = "生成失败"; message = "已标记生成失败，可重新排队、换提示词，或指派给 Muse 本人制作"; }
      else if (args.action === "取消任务") { status = "已取消"; message = "任务已取消"; }
      else if (args.action === "重新排队") {
        if (muse) { status = "待 Muse 制作"; message = "已重新排队，等待 Muse 本人制作"; }
        else if (asset.kind === "文案方案") { status = "待确认"; message = "文案已回到待确认"; }
        else {
          const prov = await providerFor(ctx, asset.kind === "图片生成任务" ? "图片生成" : "视频生成");
          status = prov ? "待生成" : "待配置接口";
          message = prov ? "已重新排队，等待生成" : "已重新排队，但仍待配置接口；可指派给 Muse 本人制作";
        }
      } else throw new Error("操作不在可选范围内");
      await db.update(schema.creativeAssets).set({ ...patch, status, updatedAt: new Date() })
        .where(eq(schema.creativeAssets.id, args.id));
      await audit(ctx, "创作任务流转", `${asset.title} → ${status}`);
      ctx.invalidateQueries();
      return done(args.id, message);
    },
  }),

  uploadCreativeResult: defineAction({
    description: "把 Muse 本人制作交付、外部工具或生成接口产出的图片/视频上传回素材库（可挂到已有任务上标记完成，也可新建一条上传素材并关联所选商品）。",
    request: z.object({
      sessionToken: tokenField, id: z.number().int().default(0),
      title: s(200), productId: z.number().int().default(0),
      dataBase64: z.string().min(100).max(17000000), mimeType: s(60), fileName: s(200),
      fromMuse: z.boolean().default(false),
    }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "uploadCreativeResult");
      const isImage = ["image/jpeg", "image/png", "image/webp"].includes(args.mimeType);
      const isVideo = ["video/mp4", "video/webm", "video/quicktime"].includes(args.mimeType);
      if (!isImage && !isVideo) throw new Error("只支持 JPG/PNG/WebP 图片或 MP4/WebM/MOV 视频");
      const bytes = Uint8Array.from(atob(args.dataBase64), (c) => c.charCodeAt(0));
      if (bytes.length > 12_500_000) throw new Error("文件太大（需小于约 12MB），请压缩后上传或回填外部链接");
      const ext = args.mimeType.split("/")[1]?.replace("jpeg", "jpg").replace("quicktime", "mov") ?? "bin";
      const key = `creative-assets/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
      await ctx.blobs.put(key, bytes, { contentType: args.mimeType });
      const db = ctx.db<typeof schema>();
      if (args.id) {
        const [asset] = await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.id, args.id));
        if (!asset) throw new Error("生成任务不存在");
        const museMade = isMuseAsset(asset) || args.fromMuse;
        await db.update(schema.creativeAssets).set({
          resultBlobKey: key, resultMime: args.mimeType, status: "已完成",
          source: museMade ? "Muse 本人制作交付" : "外部生成上传",
          provider: museMade ? MUSE_PROVIDER : asset.provider,
          model: museMade ? MUSE_MODEL : asset.model,
          updatedAt: new Date(),
          notes: `${asset.notes}${args.fileName ? ` 上传文件：${args.fileName}。` : ""}`,
        }).where(eq(schema.creativeAssets.id, args.id));
        await audit(ctx, "上传生成结果", asset.title);
        ctx.invalidateQueries();
        return done(args.id, museMade
          ? `Muse 制作的结果已上传回素材库，「${asset.title}」标记为已完成，商品与文案话题已自动关联，可一键送发布队列`
          : `结果已上传回素材库，「${asset.title}」标记为已完成，可一键送发布队列`);
      }
      let productName = "", categoryName = "";
      if (args.productId) {
        const [p] = await db.select().from(schema.products).where(eq(schema.products.id, args.productId));
        if (p) { productName = p.name; categoryName = p.categoryName; }
      }
      const [row] = await db.insert(schema.creativeAssets).values({
        batchId: `up-${Date.now().toString(36)}`, productId: args.productId, productName, categoryName,
        kind: "上传素材", style: isVideo ? "视频素材" : "图片素材",
        title: args.title || args.fileName || (isVideo ? "上传的视频素材" : "上传的图片素材"),
        body: args.fromMuse ? "Muse 本人制作交付后上传的素材，已关联所选商品，可一键送发布队列（文案话题自动借用该商品最新文案方案）。" : "外部生成/拍摄后上传的素材，可一键送发布队列。",
        status: "已完成", source: args.fromMuse ? "Muse 本人制作交付" : "外部生成上传",
        provider: args.fromMuse ? MUSE_PROVIDER : "", model: args.fromMuse ? MUSE_MODEL : "",
        resultBlobKey: key, resultMime: args.mimeType,
        ratio: "", checkJson: "[]", notes: args.fileName ? `上传文件：${args.fileName}` : "",
      }).returning();
      await audit(ctx, "上传创作素材", args.title || args.fileName);
      ctx.invalidateQueries();
      return done(row?.id ?? 0, args.fromMuse
        ? "Muse 制作的素材已上传并关联所选商品，可一键送发布队列（文案话题自动关联）"
        : "素材已上传到素材库，可一键送发布队列");
    },
  }),

  sendCreativeToPublish: defineAction({
    description: "把一条创作素材一键送入统一发布队列，并按各平台适配标题/文案/话题/尺寸；防错高风险需老板确认敏感内容后才能送。",
    request: z.object({
      sessionToken: tokenField, id: z.number().int(),
      platformNames: z.array(z.string().max(60)).min(1).max(30),
      scheduledAt: s(30), confirmSensitive: z.boolean().default(false),
      captionOverride: s(3000), titleOverride: s(200),
    }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "sendCreativeToPublish");
      const db = ctx.db<typeof schema>();
      const [asset] = await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.id, args.id));
      if (!asset) throw new Error("素材不存在");
      let checks: CreativeCheck[] = [];
      try { checks = JSON.parse(asset.checkJson) as CreativeCheck[]; } catch { checks = []; }
      const high = checks.filter((c) => c.level === "高风险");
      if (high.length && !args.confirmSensitive) {
        throw new Error(`防错检查有 ${high.length} 项高风险（${high.map((c) => c.label).join("、")}），请先改素材，或勾选「我已确认敏感内容」后再送发布队列`);
      }
      const [platRows, accounts, prods] = await Promise.all([
        db.select().from(schema.platforms),
        db.select().from(schema.platformAccounts),
        db.select().from(schema.products),
      ]);
      const product = prods.find((x) => x.id === asset.productId) ?? null;
      let coverUrl = "";
      if (asset.resultBlobKey && asset.resultMime.startsWith("image/")) {
        coverUrl = await ctx.blobs.getUrl(asset.resultBlobKey).catch(() => "");
      } else if (asset.resultUrl && asset.kind !== "视频生成任务") coverUrl = asset.resultUrl;
      if (!coverUrl && product) {
        const keys = productImageKeys(product);
        if (keys[0]) coverUrl = await ctx.blobs.getUrl(keys[0]).catch(() => "");
        if (!coverUrl) coverUrl = product.imageUrl;
      }
      // 文案方案优先；图片/视频素材若本身没文案，借同批次文案方案的文案
      let title = args.titleOverride || asset.title;
      let body = args.captionOverride || asset.body;
      let hashtags = asset.hashtags;
      if (!asset.hashtags || asset.kind !== "文案方案") {
        const siblings = asset.batchId
          ? await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.batchId, asset.batchId))
          : [];
        let copy = siblings.find((x) => x.kind === "文案方案" && x.status !== "已归档");
        if (!copy && asset.productId) {
          // Muse 交付后单独上传的素材：自动关联该商品最新一套文案方案的标题/文案/话题
          const sameProduct = await db.select().from(schema.creativeAssets)
            .where(eq(schema.creativeAssets.productId, asset.productId))
            .orderBy(desc(schema.creativeAssets.id));
          copy = sameProduct.find((x) => x.kind === "文案方案" && x.status !== "已归档");
        }
        if (copy) {
          if (!args.titleOverride && asset.kind !== "文案方案") title = copy.title;
          if (!args.captionOverride && asset.kind !== "文案方案") body = copy.body;
          if (!hashtags) hashtags = copy.hashtags;
        }
      }
      const contentType = asset.kind === "图片生成任务" || (asset.kind === "上传素材" && asset.resultMime.startsWith("image/"))
        ? "图文" : "视频";
      const groupId = `grp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      let n = 0;
      for (const name of args.platformNames) {
        const catalog = PLATFORM_CATALOG.find((c) => c.name === name);
        const row = platRows.find((r) => r.name === name);
        if (!catalog && !row) continue;
        const adapted = adaptForPlatform(name, title, body, hashtags);
        const acct = accounts.find((a) => a.platformName === name);
        await db.insert(schema.publishItems).values({
          platformName: name, groupId, coverUrl,
          sizeSpec: asset.ratio ? `${asset.ratio}` : (row?.defaultSize ?? catalog?.defaultSize ?? ""),
          contentType, publishUrl: "", title: adapted.title, caption: adapted.caption,
          hashtags: adapted.hashtags, categoryName: asset.categoryName, productName: asset.productName,
          account: acct ? (acct.handle || acct.accountName) : "",
          scheduledAt: args.scheduledAt, status: acct ? "人工确认" : "待授权",
          notes: `来自 AI 创作中心素材 #${asset.id}「${asset.title}」${asset.script ? `\n脚本：${asset.script}` : ""}${asset.storyboard ? `\n分镜：${asset.storyboard}` : ""}${asset.promptText ? `\n生成提示词：${asset.promptText}` : ""}${asset.resultUrl ? `\n素材链接：${asset.resultUrl}` : ""}`,
        });
        n++;
      }
      if (!n) throw new Error("请选择至少一个有效平台");
      await db.update(schema.creativeAssets).set({ status: "已送发布队列", updatedAt: new Date() })
        .where(eq(schema.creativeAssets.id, args.id));
      await audit(ctx, "素材送发布队列", `${asset.title} → ${n} 个平台`);
      ctx.invalidateQueries();
      return done(n, `已送入统一发布队列：${n} 个平台版本，标题/文案/话题/尺寸已按平台适配，去「统一发布队列」排期确认`);
    },
  }),

  // ---------- 邮件中心 ----------
  saveEmailContact: defineAction({
    description: "新增或修改邮件联系人（分组、品类、订阅/退订状态、同意来源）；只联系已订阅且可退订的人，不买名单。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
      name: s(80), email: s(160), company: s(120), categoryName: s(60), groupName: s(60),
      language: s(40), country: s(60), source: s(120), status: s(20), consentSource: s(200),
      consentAt: s(30), tags: s(200), notes: s(1000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveEmailContact");
      if (!EMAIL_RE.test(args.email)) throw new Error("邮箱格式不正确");
      const db = ctx.db<typeof schema>();
      const all = await db.select().from(schema.emailContacts);
      const dup = all.find((c) => c.id !== args.id && c.email.toLowerCase() === args.email.toLowerCase());
      if (dup) throw new Error(`这个邮箱已在联系人名单中（${dup.name || dup.company || dup.email}，状态 ${dup.status}），请直接编辑那一条`);
      const values = { name: args.name, email: args.email, company: args.company, categoryName: args.categoryName,
        groupName: args.groupName, language: args.language, country: args.country, source: args.source,
        status: args.status || "未确认", consentSource: args.consentSource, consentAt: args.consentAt,
        tags: args.tags, notes: args.notes, updatedAt: new Date() };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.emailContacts).set(values).where(eq(schema.emailContacts.id, args.id));
      else { const [row] = await db.insert(schema.emailContacts).values(values).returning(); id = row?.id ?? 0; }
      await audit(ctx, "保存邮件联系人", `${args.email}（${values.status}）`);
      ctx.invalidateQueries();
      return done(id, values.status === "已订阅" ? "联系人已保存（已订阅，可进群发队列）" : `联系人已保存（${values.status}，不会进群发队列）`);
    },
  }),
  deleteEmailContact: defineAction({
    description: "删除一个邮件联系人。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }), response: ok,
    async handler(ctx, args) { await guard(ctx, args, "deleteEmailContact");
      await ctx.db<typeof schema>().delete(schema.emailContacts).where(eq(schema.emailContacts.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "联系人已删除"); },
  }),
  importEmailContacts: defineAction({
    description: "批量导入邮件联系人并按邮箱去重；导入默认未确认，只有明确标注已订阅且有同意来源的才可群发。",
    request: z.object({ sessionToken: tokenField, items: z.array(z.object({
      name: s(80), email: s(160), company: s(120), categoryName: s(60), groupName: s(60),
      language: s(40), country: s(60), source: s(120), status: s(20), consentSource: s(200), tags: s(200), notes: s(1000),
    })).max(1000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "importEmailContacts");
      const db = ctx.db<typeof schema>();
      const existing = new Set((await db.select().from(schema.emailContacts)).map((c) => c.email.toLowerCase()));
      let added = 0, skipped = 0;
      for (const it of args.items) {
        if (!EMAIL_RE.test(it.email) || existing.has(it.email.toLowerCase())) { skipped++; continue; }
        const status = it.status === "已订阅" && it.consentSource ? "已订阅" : (["已退订", "勿联系"].includes(it.status) ? it.status : "未确认");
        await db.insert(schema.emailContacts).values({ ...it, status, consentAt: status === "已订阅" ? new Date().toISOString().slice(0, 10) : "" });
        existing.add(it.email.toLowerCase()); added++;
      }
      await audit(ctx, "导入邮件联系人", `新增 ${added}，跳过 ${skipped}`);
      ctx.invalidateQueries();
      return done(added, `已导入 ${added} 个联系人，跳过重复/格式错误 ${skipped} 个；未确认订阅的不会进群发队列`);
    },
  }),
  saveEmailTemplate: defineAction({
    description: "新增或修改邮件模板（主题、正文、品类、语言；正文应含 {{退订链接}} 与 {{公司名}}）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
      name: s(100), subject: s(200), body: s(6000), categoryName: s(60), language: s(40), status: s(20), notes: s(500) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveEmailTemplate");
      if (!args.name || !args.subject) throw new Error("模板名称和主题不能为空");
      const db = ctx.db<typeof schema>();
      const values = { name: args.name, subject: args.subject, body: args.body, categoryName: args.categoryName,
        language: args.language, status: args.status || "启用", notes: args.notes, updatedAt: new Date() };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.emailTemplates).set(values).where(eq(schema.emailTemplates.id, args.id));
      else { const [row] = await db.insert(schema.emailTemplates).values(values).returning(); id = row?.id ?? 0; }
      ctx.invalidateQueries(); return done(id, "邮件模板已保存");
    },
  }),
  deleteEmailTemplate: defineAction({
    description: "删除一个邮件模板。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }), response: ok,
    async handler(ctx, args) { await guard(ctx, args, "deleteEmailTemplate");
      await ctx.db<typeof schema>().delete(schema.emailTemplates).where(eq(schema.emailTemplates.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "模板已删除"); },
  }),
  saveEmailCampaign: defineAction({
    description: "创建或修改邮件群发活动（选分组/品类、排期）；保存时自动做合规检查，入队另走队列动作。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
      name: s(120), templateId: z.number().int().default(0), subject: s(200), body: s(6000),
      groupName: s(60), categoryName: s(60), scheduledAt: s(30), notes: s(1000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveEmailCampaign");
      if (!args.name || !args.subject) throw new Error("活动名称和主题不能为空");
      const db = ctx.db<typeof schema>();
      const contacts = await db.select().from(schema.emailContacts);
      const audience = contacts.filter((c) => c.status === "已订阅"
        && (!args.groupName || c.groupName === args.groupName)
        && (!args.categoryName || c.categoryName === args.categoryName));
      const skipped = contacts.filter((c) => c.status !== "已订阅"
        && (!args.groupName || c.groupName === args.groupName)
        && (!args.categoryName || c.categoryName === args.categoryName)).length;
      const compliance = emailCompliance(args.subject, args.body, audience.length, skipped);
      const values = { name: args.name, templateId: args.templateId, subject: args.subject, body: args.body,
        groupName: args.groupName, categoryName: args.categoryName, scheduledAt: args.scheduledAt,
        complianceJson: JSON.stringify(compliance), notes: args.notes, updatedAt: new Date() };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.emailCampaigns).set(values).where(eq(schema.emailCampaigns.id, args.id));
      else { const [row] = await db.insert(schema.emailCampaigns).values({ ...values, status: "草稿" }).returning(); id = row?.id ?? 0; }
      await audit(ctx, "保存邮件群发活动", args.name);
      ctx.invalidateQueries();
      const high = compliance.filter((c) => c.level === "高风险").length;
      return done(id, high ? `活动已保存为草稿，但合规检查有 ${high} 项高风险，处理后才能入队` : `活动已保存为草稿，目标已订阅联系人 ${audience.length} 人，可入队发送`);
    },
  }),
  queueEmailCampaign: defineAction({
    description: "把邮件群发活动加入发送队列：合规高风险拦截、只发已订阅、退订自动跳过；未配置发送服务商时停在待配置发送服务，不冒充已发。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "queueEmailCampaign");
      const db = ctx.db<typeof schema>();
      const [campaign] = await db.select().from(schema.emailCampaigns).where(eq(schema.emailCampaigns.id, args.id));
      if (!campaign) throw new Error("活动不存在");
      const contacts = await db.select().from(schema.emailContacts);
      const inScope = contacts.filter((c) => (!campaign.groupName || c.groupName === campaign.groupName)
        && (!campaign.categoryName || c.categoryName === campaign.categoryName));
      const audience = inScope.filter((c) => c.status === "已订阅");
      const compliance = emailCompliance(campaign.subject, campaign.body, audience.length, inScope.length - audience.length);
      const high = compliance.filter((c) => c.level === "高风险");
      if (high.length) throw new Error(`合规检查未通过：${high.map((c) => c.label).join("、")}。请先修改活动再入队`);
      if (!audience.length) throw new Error("目标分组没有已订阅联系人，队列为空；请先导入并确认订阅（不买名单）");
      const prov = await providerFor(ctx, "邮件发送");
      await db.delete(schema.emailQueue).where(eq(schema.emailQueue.campaignId, args.id));
      for (const c of audience) {
        await db.insert(schema.emailQueue).values({ campaignId: args.id, contactId: c.id, email: c.email,
          status: prov ? "待发送" : "待配置发送服务" });
      }
      const status = prov ? "待发送" : "待配置发送服务";
      await db.update(schema.emailCampaigns).set({ status, provider: prov?.provider ?? "",
        totalCount: audience.length, complianceJson: JSON.stringify(compliance), updatedAt: new Date() })
        .where(eq(schema.emailCampaigns.id, args.id));
      await audit(ctx, "邮件群发入队", `${campaign.name}：${audience.length} 人，${status}`);
      ctx.invalidateQueries();
      return done(audience.length, prov
        ? `已加入发送队列：${audience.length} 封，发送服务商 ${prov.provider}，状态待发送`
        : `已加入发送队列：${audience.length} 封，但还没配置邮件发送服务商，停在「待配置发送服务」，不会冒充已发。去「AI接口池」登记邮件发送服务商（Key 放服务器环境变量）`);
    },
  }),
  gmailStatus: defineAction({
    description: "检查两个 Gmail 账号的授权与登录状态（只返回邮箱地址，不返回任何密钥）。",
    request: z.object({ sessionToken: tokenField }),
    response: z.object({ ok: z.literal(true), accounts: z.array(z.object({
      account: z.string(), configured: z.boolean(), email: z.string(), error: z.string(),
    })) }),
    async handler(ctx, args) {
      await guard(ctx, args, "gmailStatus");
      const accounts = [] as { account: string; configured: boolean; email: string; error: string }[];
      for (const account of GMAIL_ACCOUNTS) {
        if (!gmailConfigured(account)) { accounts.push({ account, configured: false, email: "", error: "未找到授权文件" }); continue; }
        try {
          const p = await gmailProfile(account);
          accounts.push({ account, configured: true, email: p.email, error: "" });
        } catch (e) {
          accounts.push({ account, configured: true, email: "", error: e instanceof Error ? e.message : String(e) });
        }
      }
      return { ok: true as const, accounts };
    },
  }),
  syncGmailInbox: defineAction({
    description: "从已授权的 Gmail 账号拉取最近收件箱，自动去重、分类、生成回复草稿并关联客户/线索；只读邮件，不发送。",
    request: z.object({ sessionToken: tokenField, account: s(8), query: s(200), max: z.number().int().min(1).max(50).default(20) }),
    response: z.object({ ok: z.literal(true), id: z.number().default(0), message: z.string().default(""), fetched: z.number(), inserted: z.number(), skipped: z.number(), messages: z.array(z.string()) }),
    async handler(ctx, args) {
      await guard(ctx, args, "syncGmailInbox");
      const db = ctx.db<typeof schema>();
      const accounts = args.account ? GMAIL_ACCOUNTS.filter((a) => a === args.account) : GMAIL_ACCOUNTS;
      if (!accounts.length) throw new Error("账号不存在，只支持 2036 / 2038");
      const [existing, custs, leads, contacts] = await Promise.all([
        db.select().from(schema.emailInbox), db.select().from(schema.customers),
        db.select().from(schema.leads), db.select().from(schema.emailContacts),
      ]);
      const seen = new Set(existing.map((m) => m.source));
      let fetched = 0, inserted = 0, skipped = 0;
      const messages: string[] = [];
      for (const account of accounts) {
        if (!gmailConfigured(account)) continue;
        const rows = await gmailInbox(account, { query: args.query || "in:inbox newer_than:7d", max: args.max });
        fetched += rows.length;
        for (const row of rows) {
          const source = `gmail:${account}:${row.id}`;
          if (seen.has(source)) { skipped++; continue; }
          const { category, draft } = classifyEmail(row.subject, row.body);
          const email = row.fromEmail.toLowerCase();
          const contact = contacts.find((c) => c.email.toLowerCase() === email);
          const lead = leads.find((l) => l.email.toLowerCase() === email && email);
          const customer = custs.find((c) => c.handle.toLowerCase() === email && email)
            ?? custs.find((c) => c.id === (contact?.customerId ?? 0));
          const status = category === "售后" ? "转人工" : category === "疑似垃圾" ? "已处理" : "待处理";
          await db.insert(schema.emailInbox).values({
            fromName: row.fromName, fromEmail: row.fromEmail, subject: row.subject, body: row.body,
            category, customerId: customer?.id ?? 0, leadId: lead?.id ?? contact?.leadId ?? 0,
            status, replyDraft: draft, receivedAt: row.receivedAt, source, updatedAt: new Date(),
          });
          seen.add(source); inserted++;
          messages.push(`${account} · ${row.fromEmail} · ${row.subject}`);
        }
      }
      await audit(ctx, "同步Gmail收件箱", `拉取${fetched}，新增${inserted}，跳过${skipped}`);
      ctx.invalidateQueries();
      return { ok: true as const, id: inserted, message: `已拉取 ${fetched} 封，新增 ${inserted} 封，跳过 ${skipped} 封`, fetched, inserted, skipped, messages: messages.slice(0, 20) };
    },
  }),
  sendEmailCampaign: defineAction({
    description: "用已授权的 Gmail 账号真实发送邮件活动队列中的待发送邮件；逐封返回成功/失败，失败保留错误，不伪造成功。",
    request: z.object({ sessionToken: tokenField, id: z.number().int(), account: s(8), limit: z.number().int().min(1).max(100).default(20), confirm: z.boolean().default(false) }),
    response: z.object({ ok: z.literal(true), id: z.number().default(0), message: z.string().default(""), sent: z.number(), failed: z.number(), remaining: z.number(), errors: z.array(z.string()) }),
    async handler(ctx, args) {
      await guard(ctx, args, "sendEmailCampaign");
      if (!args.confirm) throw new Error("真实发送需要明确确认：请勾选「我确认发送」后再执行");
      const account = (args.account || "2036") as "2036" | "2038";
      if (!GMAIL_ACCOUNTS.includes(account)) throw new Error("账号不存在，只支持 2036 / 2038");
      if (!gmailConfigured(account)) throw new Error(`Gmail ${account} 未授权，请先导入授权文件`);
      const db = ctx.db<typeof schema>();
      const [campaign] = await db.select().from(schema.emailCampaigns).where(eq(schema.emailCampaigns.id, args.id));
      if (!campaign) throw new Error("活动不存在");
      const queue = await db.select().from(schema.emailQueue).where(eq(schema.emailQueue.campaignId, args.id));
      const pending = queue.filter((q) => q.status === "待发送" || q.status === "待配置发送服务").slice(0, args.limit);
      if (!pending.length) throw new Error("没有待发送的邮件；请先加入发送队列或检查状态");
      let sent = 0, failed = 0;
      const errors: string[] = [];
      for (const q of pending) {
        try {
          const result = await gmailSend(account, {
            to: q.email,
            subject: campaign.subject,
            body: campaign.body,
          });
          await db.update(schema.emailQueue).set({
            status: "已发送", sentAt: new Date().toISOString(), error: `gmail:${result.id}`, updatedAt: new Date(),
          }).where(eq(schema.emailQueue.id, q.id));
          sent++;
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          failed++;
          errors.push(`${q.email}：${msg.slice(0, 160)}`);
          await db.update(schema.emailQueue).set({ status: "发送失败", error: msg.slice(0, 300), updatedAt: new Date() })
            .where(eq(schema.emailQueue.id, q.id));
        }
      }
      const remaining = Math.max(0, queue.filter((q) => q.status === "待发送" || q.status === "待配置发送服务").length - sent);
      await db.update(schema.emailCampaigns).set({
        status: remaining > 0 ? "发送中" : failed > 0 && sent === 0 ? "发送失败" : "已发送（服务回执）",
        provider: `Gmail ${account}`, sentCount: campaign.sentCount + sent, updatedAt: new Date(),
      }).where(eq(schema.emailCampaigns.id, args.id));
      await audit(ctx, "Gmail真实发送", `${campaign.name} 账号${account}：成功${sent} 失败${failed}`);
      ctx.invalidateQueries();
      return { ok: true as const, id: args.id, message: `Gmail ${account} 已发送 ${sent} 封，失败 ${failed} 封，剩余 ${remaining} 封`, sent, failed, remaining, errors: errors.slice(0, 10) };
    },
  }),
  updateEmailCampaign: defineAction({
    description: "更新邮件活动状态（暂停/取消/凭服务商回执标记已发送）或录入打开/点击/回复/退信/退订数据。",
    request: z.object({ sessionToken: tokenField, id: z.number().int(), status: s(30),
      sentCount: z.number().int().min(0).max(1000000).default(-1),
      openedCount: z.number().int().min(0).max(1000000).default(-1),
      clickedCount: z.number().int().min(0).max(1000000).default(-1),
      repliedCount: z.number().int().min(0).max(1000000).default(-1),
      bouncedCount: z.number().int().min(0).max(1000000).default(-1),
      unsubscribedCount: z.number().int().min(0).max(1000000).default(-1), notes: s(1000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "updateEmailCampaign");
      const db = ctx.db<typeof schema>();
      const [campaign] = await db.select().from(schema.emailCampaigns).where(eq(schema.emailCampaigns.id, args.id));
      if (!campaign) throw new Error("活动不存在");
      if (args.status === "已发送（服务回执）") {
        const prov = await providerFor(ctx, "邮件发送");
        if (!prov) throw new Error("还没配置邮件发送服务商，不能标记已发送；配置后凭服务商回执再标记");
      }
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (args.status) patch.status = args.status;
      if (args.notes) patch.notes = args.notes;
      for (const k of ["sentCount", "openedCount", "clickedCount", "repliedCount", "bouncedCount", "unsubscribedCount"] as const) {
        if (args[k] >= 0) patch[k] = args[k];
      }
      await db.update(schema.emailCampaigns).set(patch).where(eq(schema.emailCampaigns.id, args.id));
      if (args.status === "已发送（服务回执）") {
        const queue = await db.select().from(schema.emailQueue).where(eq(schema.emailQueue.campaignId, args.id));
        for (const q of queue) if (q.status === "待发送") {
          await db.update(schema.emailQueue).set({ status: "已发送", sentAt: new Date().toISOString(), updatedAt: new Date() })
            .where(eq(schema.emailQueue.id, q.id));
        }
      }
      ctx.invalidateQueries(); return done(args.id, "邮件活动已更新");
    },
  }),
  deleteEmailCampaign: defineAction({
    description: "删除一个邮件群发活动及其发送队列。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }), response: ok,
    async handler(ctx, args) { await guard(ctx, args, "deleteEmailCampaign");
      const db = ctx.db<typeof schema>();
      await db.delete(schema.emailQueue).where(eq(schema.emailQueue.campaignId, args.id));
      await db.delete(schema.emailCampaigns).where(eq(schema.emailCampaigns.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "活动已删除"); },
  }),
  importEmailMetrics: defineAction({
    description: "导入邮件打开/点击/回复/退信/退订事件并更新活动与队列统计；退订事件会自动把联系人改为已退订。",
    request: z.object({ sessionToken: tokenField, campaignId: z.number().int(),
      items: z.array(z.object({ email: s(160), event: s(20) })).max(2000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "importEmailMetrics");
      const db = ctx.db<typeof schema>();
      const [campaign] = await db.select().from(schema.emailCampaigns).where(eq(schema.emailCampaigns.id, args.campaignId));
      if (!campaign) throw new Error("活动不存在");
      const queue = await db.select().from(schema.emailQueue).where(eq(schema.emailQueue.campaignId, args.campaignId));
      const contacts = await db.select().from(schema.emailContacts);
      let opened = 0, clicked = 0, replied = 0, bounced = 0, unsub = 0;
      for (const it of args.items) {
        const q = queue.find((x) => x.email.toLowerCase() === it.email.toLowerCase());
        const ev = it.event.toLowerCase();
        if (/open|打开/.test(ev)) { opened++; if (q) await db.update(schema.emailQueue).set({ opened: 1, updatedAt: new Date() }).where(eq(schema.emailQueue.id, q.id)); }
        else if (/click|点击/.test(ev)) { clicked++; if (q) await db.update(schema.emailQueue).set({ clicked: 1, opened: 1, updatedAt: new Date() }).where(eq(schema.emailQueue.id, q.id)); }
        else if (/repl|回复/.test(ev)) { replied++; if (q) await db.update(schema.emailQueue).set({ replied: 1, updatedAt: new Date() }).where(eq(schema.emailQueue.id, q.id)); }
        else if (/bounce|退信/.test(ev)) { bounced++; if (q) await db.update(schema.emailQueue).set({ status: "退信", updatedAt: new Date() }).where(eq(schema.emailQueue.id, q.id)); }
        else if (/unsub|退订/.test(ev)) {
          unsub++;
          const contact = contacts.find((c) => c.email.toLowerCase() === it.email.toLowerCase());
          if (contact) await db.update(schema.emailContacts).set({ status: "已退订", updatedAt: new Date() }).where(eq(schema.emailContacts.id, contact.id));
          if (q) await db.update(schema.emailQueue).set({ status: "已退订", updatedAt: new Date() }).where(eq(schema.emailQueue.id, q.id));
        }
      }
      await db.update(schema.emailCampaigns).set({
        openedCount: campaign.openedCount + opened, clickedCount: campaign.clickedCount + clicked,
        repliedCount: campaign.repliedCount + replied, bouncedCount: campaign.bouncedCount + bounced,
        unsubscribedCount: campaign.unsubscribedCount + unsub, updatedAt: new Date(),
      }).where(eq(schema.emailCampaigns.id, args.campaignId));
      await audit(ctx, "导入邮件数据", `${campaign.name}：打开${opened} 点击${clicked} 回复${replied} 退信${bounced} 退订${unsub}`);
      ctx.invalidateQueries();
      return done(args.items.length, `邮件数据已更新：打开 ${opened}、点击 ${clicked}、回复 ${replied}、退信 ${bounced}、退订 ${unsub}（退订者已自动移出可发送名单）`);
    },
  }),
  saveEmailInbox: defineAction({
    description: "录入一封客服邮件：自动分类（询价/批发/订单/售后/合作/垃圾）、生成回复草稿，并按邮箱关联客户档案与线索历史。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
      fromName: s(80), fromEmail: s(160), subject: s(300), body: s(6000), receivedAt: s(30), source: s(60) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveEmailInbox");
      if (!args.subject && !args.body) throw new Error("请填写邮件主题或正文");
      const db = ctx.db<typeof schema>();
      const { category, draft } = classifyEmail(args.subject, args.body);
      const [custs, leads, contacts] = await Promise.all([
        db.select().from(schema.customers), db.select().from(schema.leads), db.select().from(schema.emailContacts),
      ]);
      const email = args.fromEmail.toLowerCase();
      const contact = contacts.find((c) => c.email.toLowerCase() === email);
      const lead = leads.find((l) => l.email.toLowerCase() === email && email);
      const customer = custs.find((c) => c.handle.toLowerCase() === email && email)
        ?? custs.find((c) => c.id === (contact?.customerId ?? 0));
      const status = category === "售后" ? "转人工" : category === "疑似垃圾" ? "已处理" : "待处理";
      const values = { fromName: args.fromName, fromEmail: args.fromEmail, subject: args.subject, body: args.body,
        category, customerId: customer?.id ?? 0, leadId: lead?.id ?? contact?.leadId ?? 0,
        status, replyDraft: draft, receivedAt: args.receivedAt || new Date().toISOString().slice(0, 16),
        source: args.source || "手动录入", updatedAt: new Date() };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.emailInbox).set(values).where(eq(schema.emailInbox.id, args.id));
      else { const [row] = await db.insert(schema.emailInbox).values(values).returning(); id = row?.id ?? 0; }
      await audit(ctx, "录入客服邮件", `${category}：${args.subject || args.fromEmail}`);
      ctx.invalidateQueries();
      return done(id, `邮件已分类为「${category}」${customer ? `，已关联客户「${customer.name}」的历史对话` : lead ? `，已关联线索「${lead.company || lead.contactName}」` : ""}${draft ? "，回复草稿已生成待确认" : ""}${status === "转人工" ? "，售后问题已转人工" : ""}`);
    },
  }),
  updateEmailInbox: defineAction({
    description: "更新客服邮件处理状态与回复草稿（确认回复/转人工/已处理）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int(), status: s(20), replyDraft: s(4000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "updateEmailInbox");
      const db = ctx.db<typeof schema>();
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (args.status) patch.status = args.status;
      if (args.replyDraft) patch.replyDraft = args.replyDraft;
      await db.update(schema.emailInbox).set(patch).where(eq(schema.emailInbox.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "邮件处理状态已更新");
    },
  }),
  deleteEmailInbox: defineAction({
    description: "删除一封客服邮件记录。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }), response: ok,
    async handler(ctx, args) { await guard(ctx, args, "deleteEmailInbox");
      await ctx.db<typeof schema>().delete(schema.emailInbox).where(eq(schema.emailInbox.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "邮件记录已删除"); },
  }),

  // ---------- 信息采集中心 ----------
  saveCollectionSource: defineAction({
    description: "配置一个信息采集来源（公开官网/商家目录/展会/招聘/社交企业主页/手动导入），标注接入状态。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
      name: s(120), type: s(40), url: s(500), categoryName: s(60), country: s(60), language: s(40), status: s(30), notes: s(1000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveCollectionSource");
      if (!args.name) throw new Error("来源名称不能为空");
      const db = ctx.db<typeof schema>();
      const values = { name: args.name, type: args.type, url: args.url, categoryName: args.categoryName,
        country: args.country, language: args.language, status: args.status || "待接入", notes: args.notes, updatedAt: new Date() };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.collectionSources).set(values).where(eq(schema.collectionSources.id, args.id));
      else { const [row] = await db.insert(schema.collectionSources).values(values).returning(); id = row?.id ?? 0; }
      ctx.invalidateQueries(); return done(id, "采集来源已保存");
    },
  }),
  deleteCollectionSource: defineAction({
    description: "删除一个采集来源配置。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }), response: ok,
    async handler(ctx, args) { await guard(ctx, args, "deleteCollectionSource");
      await ctx.db<typeof schema>().delete(schema.collectionSources).where(eq(schema.collectionSources.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "来源已删除"); },
  }),
  saveCollectionTask: defineAction({
    description: "创建或修改信息采集任务（品类不写死、国家语言、目标公司类型、关键词、来源、定时扫描计划）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
      name: s(120), categoryName: s(60), country: s(60), language: s(40), companyType: s(80),
      keywords: s(500), sources: z.array(z.string().max(60)).max(20).default([]),
      schedule: s(20), scheduleTime: s(20), status: s(30), notes: s(1000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveCollectionTask");
      if (!args.name) throw new Error("任务名称不能为空");
      const db = ctx.db<typeof schema>();
      const status = args.status === "已暂停" ? "已暂停" : "可定时扫描";
      const values = { name: args.name, categoryName: args.categoryName, country: args.country, language: args.language,
        companyType: args.companyType, keywords: args.keywords, sourcesJson: JSON.stringify(args.sources),
        schedule: args.schedule || "手动", scheduleTime: args.scheduleTime, status, notes: args.notes, updatedAt: new Date() };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.collectionTasks).set(values).where(eq(schema.collectionTasks.id, args.id));
      else { const [row] = await db.insert(schema.collectionTasks).values(values).returning(); id = row?.id ?? 0; }
      await audit(ctx, "保存采集任务", `${args.name}（${status}）`);
      ctx.invalidateQueries();
      return done(id, "采集任务已保存：点「运行一次扫描」立即联网搜索公开渠道，每日自动运行时也会按计划扫描；也可手动导入结果");
    },
  }),
  deleteCollectionTask: defineAction({
    description: "删除一个采集任务（已采集结果保留在结果池）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }), response: ok,
    async handler(ctx, args) { await guard(ctx, args, "deleteCollectionTask");
      await ctx.db<typeof schema>().delete(schema.collectionTasks).where(eq(schema.collectionTasks.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "采集任务已删除，结果池保留"); },
  }),
  importCollectionResults: defineAction({
    description: "导入采集结果入池：自动决策人识别、业务员排除、多来源验真评分与去重（同邮箱/同官网同公司判重）。",
    request: z.object({ sessionToken: tokenField, taskId: z.number().int().default(0),
      items: z.array(z.object({ company: s(160), contactName: s(80), roleTitle: s(80), email: s(160),
        phone: s(60), website: s(300), country: s(60), language: s(40), categoryName: s(60),
        source: s(80), sourceUrl: s(500), rawNotes: s(1000) })).max(1000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "importCollectionResults");
      const db = ctx.db<typeof schema>();
      const [existing, leads, tasks] = await Promise.all([
        db.select().from(schema.collectionResults), db.select().from(schema.leads), db.select().from(schema.collectionTasks),
      ]);
      const task = tasks.find((x) => x.id === args.taskId);
      const norm = (x: string) => x.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").trim();
      let added = 0, dupN = 0, excluded = 0, decisionMakers = 0;
      const pool = [...existing];
      for (const it of args.items) {
        if (!it.company && !it.contactName && !it.email) continue;
        const categoryName = it.categoryName || task?.categoryName || "";
        const country = it.country || task?.country || "";
        const language = it.language || task?.language || "";
        const scored = scoreLead({ company: it.company, roleTitle: it.roleTitle, categoryName, country, language,
          email: it.email, phone: it.phone, website: it.website, source: it.source || it.sourceUrl, notes: it.rawNotes, status: "待核实" });
        // 多来源验真：同一公司在不同来源出现过，可信度加分
        const sameCompany = pool.filter((r) => it.company && r.company.toLowerCase() === it.company.toLowerCase());
        const multiSource = sameCompany.some((r) => r.source && it.source && r.source !== it.source);
        const credibility = Math.min(100, scored.credibilityScore + (multiSource ? 20 : 0) + (it.sourceUrl ? 10 : 0));
        const dup = pool.find((r) =>
          (it.email && r.email.toLowerCase() === it.email.toLowerCase()) ||
          (it.website && it.company && norm(r.website) === norm(it.website) && r.company.toLowerCase() === it.company.toLowerCase()));
        const leadDup = leads.find((l) => it.email && l.email.toLowerCase() === it.email.toLowerCase());
        const isExcluded = scored.batch.includes("不联系");
        const status = dup || leadDup ? "重复" : isExcluded ? "已排除" : "待核实";
        if (status === "重复") dupN++;
        if (status === "已排除") excluded++;
        if (scored.decisionScore >= 90 && status === "待核实") decisionMakers++;
        const verdict = `${scored.verdict}${multiSource ? "；多来源交叉出现，可信度加分" : ""}${dup ? `；与结果池 #${dup.id} 重复` : ""}${leadDup ? "；已在线索池中" : ""}`;
        const [row] = await db.insert(schema.collectionResults).values({
          taskId: args.taskId, company: it.company, contactName: it.contactName, roleTitle: it.roleTitle,
          email: it.email, phone: it.phone, website: it.website, country, language, categoryName,
          source: it.source, sourceUrl: it.sourceUrl, rawNotes: it.rawNotes,
          decisionScore: scored.decisionScore, credibilityScore: credibility, intentScore: scored.intentScore,
          verdict, status, duplicateOf: dup?.id ?? 0, leadId: leadDup?.id ?? 0,
        }).returning();
        if (row) pool.push(row);
        added++;
      }
      if (task) await db.update(schema.collectionTasks).set({ lastRunAt: new Date().toISOString().slice(0, 16), updatedAt: new Date() })
        .where(eq(schema.collectionTasks.id, task.id));
      await audit(ctx, "导入采集结果", `${added} 条，决策人 ${decisionMakers}，排除 ${excluded}，重复 ${dupN}`);
      ctx.invalidateQueries();
      return done(added, `采集结果已入池 ${added} 条：决策人 ${decisionMakers} 人、业务员/非决策人排除 ${excluded} 条、重复 ${dupN} 条。核实后一键送线索池分批跟进`);
    },
  }),
  pushCollectionToLeads: defineAction({
    description: "把采集结果池中核实通过的决策人送入线索池（自动评分分批）；已排除和重复的不会送。",
    request: z.object({ sessionToken: tokenField, ids: z.array(z.number().int()).max(500).default([]), taskId: z.number().int().default(0) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "pushCollectionToLeads");
      const db = ctx.db<typeof schema>();
      const [results, leads] = await Promise.all([db.select().from(schema.collectionResults), db.select().from(schema.leads)]);
      const targets = results.filter((r) => r.status === "待核实"
        && (args.ids.length ? args.ids.includes(r.id) : (!args.taskId || r.taskId === args.taskId)));
      let pushed = 0, skipped = 0;
      for (const r of targets) {
        if (leads.some((l) => r.email && l.email.toLowerCase() === r.email.toLowerCase())) { skipped++; continue; }
        const scored = scoreLead({ company: r.company, roleTitle: r.roleTitle, categoryName: r.categoryName,
          country: r.country, language: r.language, email: r.email, phone: r.phone, website: r.website,
          source: r.source || r.sourceUrl, notes: r.rawNotes, status: "待核实" });
        const [lead] = await db.insert(schema.leads).values({
          company: r.company, contactName: r.contactName, roleTitle: r.roleTitle, categoryName: r.categoryName,
          country: r.country, language: r.language, email: r.email, phone: r.phone, website: r.website,
          source: `信息采集：${r.source || "导入"}${r.sourceUrl ? ` ${r.sourceUrl}` : ""}`,
          platformName: "", notes: r.rawNotes, status: "待核实", nextDate: "", ...scored,
        }).returning();
        await db.update(schema.collectionResults).set({ status: "已入线索池", leadId: lead?.id ?? 0, updatedAt: new Date() })
          .where(eq(schema.collectionResults.id, r.id));
        pushed++;
      }
      await audit(ctx, "采集结果入线索池", `${pushed} 条`);
      ctx.invalidateQueries();
      return done(pushed, `已送入线索池 ${pushed} 条并自动分批${skipped ? `，跳过已存在 ${skipped} 条` : ""}；去「线索决策人」按批次跟进`);
    },
  }),
  runCollectionTask: defineAction({
    description: "真实扫描一次公开渠道：系统内置联网搜索按任务关键词/品类/国家找公开商务页面，AI 严格抽取公司与公开联系方式（原文没有就留空，不编造），自动验真去重筛决策人进结果池。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "runCollectionTask");
      const r = await scanCollectionTask(ctx, args.id);
      await audit(ctx, "采集任务联网扫描", `扫描 ${r.scanned} 条公开结果，新增 ${r.added} 条`);
      ctx.invalidateQueries();
      return done(r.added, r.scanned === 0
        ? "本次联网搜索没有找到可用公开结果，结果池不变；可以换关键词/国家再扫，或手动导入公开渠道结果"
        : `已真实扫描 ${r.scanned} 条公开渠道结果，新增 ${r.added} 条进结果池（共 ${r.total} 条）：已自动验真、去重、排除非决策人，核实后点「决策人送线索池」分批跟进。联系方式只抄公开原文，没有的留空待核实`);
    },
  }),
  deleteCollectionResult: defineAction({
    description: "删除一条采集结果。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }), response: ok,
    async handler(ctx, args) { await guard(ctx, args, "deleteCollectionResult");
      await ctx.db<typeof schema>().delete(schema.collectionResults).where(eq(schema.collectionResults.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "采集结果已删除"); },
  }),

  // ---------- 机器人引流与销售工作台 ----------
  saveRobotRule: defineAction({
    description: "新增或修改引流规则（评论关键词/私信触发/主页链接/广告点击/直播询问/独立站弃购、钩子物料、专属链接追踪、自动分流去向、限频与停止条件）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
      name: s(120), triggerType: s(40), platformName: s(60), categoryName: s(60), keywords: s(500),
      hookMaterial: s(1000), destination: s(40), trackingCode: s(60), trackingLink: s(500),
      replyTemplate: s(2000), status: s(20), dailyLimit: z.number().int().min(1).max(500).default(30),
      stopConditions: s(500), notes: s(1000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveRobotRule");
      if (!args.name) throw new Error("规则名称不能为空");
      const db = ctx.db<typeof schema>();
      const trackingCode = args.trackingCode || `src-${Date.now().toString(36).slice(-6)}`;
      const values = { name: args.name, triggerType: args.triggerType, platformName: args.platformName,
        categoryName: args.categoryName, keywords: args.keywords, hookMaterial: args.hookMaterial,
        destination: args.destination || "私信", trackingCode, trackingLink: args.trackingLink,
        replyTemplate: args.replyTemplate, status: args.status || "启用", dailyLimit: args.dailyLimit,
        stopConditions: args.stopConditions || "客户说不要/退订/投诉立即停止；同一人每天最多触达 1 次",
        notes: args.notes, updatedAt: new Date() };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.robotRules).set(values).where(eq(schema.robotRules.id, args.id));
      else { const [row] = await db.insert(schema.robotRules).values(values).returning(); id = row?.id ?? 0; }
      await audit(ctx, "保存引流规则", `${args.name}（追踪码 ${trackingCode}）`);
      ctx.invalidateQueries();
      return done(id, `引流规则已保存，专属追踪码 ${trackingCode}：把带追踪码的链接放在主页/评论区，来源自动可查`);
    },
  }),
  deleteRobotRule: defineAction({
    description: "删除一条引流规则。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }), response: ok,
    async handler(ctx, args) { await guard(ctx, args, "deleteRobotRule");
      await ctx.db<typeof schema>().delete(schema.robotRules).where(eq(schema.robotRules.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "引流规则已删除"); },
  }),
  recordRobotTrigger: defineAction({
    description: "登记一次引流触发（客户主动评论关键词/私信/点链接等）：自动生成销售跟进工作项并按规则分流，计数来源转化。",
    request: z.object({ sessionToken: tokenField, ruleId: z.number().int(), targetName: s(120),
      platformName: s(60), note: s(500), converted: z.boolean().default(false) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "recordRobotTrigger");
      const db = ctx.db<typeof schema>();
      const [rule] = await db.select().from(schema.robotRules).where(eq(schema.robotRules.id, args.ruleId));
      if (!rule) throw new Error("引流规则不存在");
      if (rule.status !== "启用") throw new Error("这条引流规则已停用");
      const today = new Date().toISOString().slice(0, 10);
      const todays = (await db.select().from(schema.robotWorkItems))
        .filter((x) => x.ruleId === rule.id && x.workDate === today).length;
      if (todays >= rule.dailyLimit) throw new Error(`这条规则今天已达限频 ${rule.dailyLimit} 次，账号安全优先，明天再继续`);
      await db.update(schema.robotRules).set({
        triggerCount: rule.triggerCount + 1,
        conversionCount: rule.conversionCount + (args.converted ? 1 : 0), updatedAt: new Date(),
      }).where(eq(schema.robotRules.id, rule.id));
      const script = (rule.replyTemplate || "您好，感谢关注！请告诉我您需要的产品和规格，我马上帮您确认。")
        + (rule.trackingLink ? `\n${rule.trackingLink}` : "");
      const [row] = await db.insert(schema.robotWorkItems).values({
        workDate: today, title: `引流跟进：${args.targetName || "新客户"}（${rule.name}）`,
        type: "引流", ruleId: rule.id, targetName: args.targetName,
        platformName: args.platformName || rule.platformName, categoryName: rule.categoryName,
        status: "待人工确认", dealStage: args.converted ? "已回复" : "已触达", script,
        logJson: JSON.stringify([{ at: new Date().toISOString(), text: `客户主动触发「${rule.triggerType}」→ 分流到${rule.destination}；追踪码 ${rule.trackingCode}${args.note ? `；${args.note}` : ""}` }]),
        notes: `停止条件：${rule.stopConditions}`,
      }).returning();
      await audit(ctx, "登记引流触发", `${rule.name} → ${args.targetName || "新客户"}`);
      ctx.invalidateQueries();
      return done(row?.id ?? 0, `已登记触发并生成跟进工作项：按规则分流到「${rule.destination}」，话术已备好待你确认发送（今日 ${todays + 1}/${rule.dailyLimit}）`);
    },
  }),
  saveSalesSequence: defineAction({
    description: "新增或修改销售跟进序列（第几天、走什么渠道、话术版本、触发条件、停止条件）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
      name: s(120), categoryName: s(60), audience: s(200),
      steps: z.array(z.object({ day: z.number().int().min(0).max(90), channel: s(40), script: s(2000), condition: s(300) })).max(12).default([]),
      status: s(20), stopConditions: s(500), notes: s(1000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveSalesSequence");
      if (!args.name) throw new Error("序列名称不能为空");
      const db = ctx.db<typeof schema>();
      const values = { name: args.name, categoryName: args.categoryName, audience: args.audience,
        stepsJson: JSON.stringify(args.steps), status: args.status || "启用",
        stopConditions: args.stopConditions || "客户回复/成交/明确拒绝/退订即停止后续跟进", notes: args.notes, updatedAt: new Date() };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.salesSequences).set(values).where(eq(schema.salesSequences.id, args.id));
      else { const [row] = await db.insert(schema.salesSequences).values(values).returning(); id = row?.id ?? 0; }
      ctx.invalidateQueries(); return done(id, `销售序列已保存（${args.steps.length} 步跟进节奏）`);
    },
  }),
  deleteSalesSequence: defineAction({
    description: "删除一个销售跟进序列。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }), response: ok,
    async handler(ctx, args) { await guard(ctx, args, "deleteSalesSequence");
      await ctx.db<typeof schema>().delete(schema.salesSequences).where(eq(schema.salesSequences.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "销售序列已删除"); },
  }),
  generateRobotDailyTasks: defineAction({
    description: "生成机器人今日工作清单：到期线索跟进、转人工对话、待处理邮件、引流规则巡检、销售序列到期步骤，自动去重。",
    request: z.object({ sessionToken: tokenField }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "generateRobotDailyTasks");
      const added = await buildRobotDaily(ctx);
      await audit(ctx, "生成机器人今日清单", `新增 ${added} 项`);
      ctx.invalidateQueries();
      return done(added, added ? `机器人今日工作清单已生成 ${added} 项（到期线索/转人工/邮件/引流巡检/销售序列），逐项确认执行` : "今日清单已是最新，没有新的待办");
    },
  }),
  saveRobotWorkItem: defineAction({
    description: "新增或修改机器人工作项/谈单（类型、对象、平台、状态、谈单阶段、话术）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
      title: s(200), type: s(20), targetName: s(120), platformName: s(60), categoryName: s(60),
      status: s(20), dealStage: s(20), script: s(3000), dueAt: s(30), notes: s(1000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveRobotWorkItem");
      if (!args.title) throw new Error("工作项标题不能为空");
      const db = ctx.db<typeof schema>();
      const values = { title: args.title, type: args.type || "跟进", targetName: args.targetName,
        platformName: args.platformName, categoryName: args.categoryName, status: args.status || "待执行",
        dealStage: args.dealStage || "新线索", script: args.script, dueAt: args.dueAt, notes: args.notes, updatedAt: new Date() };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.robotWorkItems).set(values).where(eq(schema.robotWorkItems.id, args.id));
      else {
        const [row] = await db.insert(schema.robotWorkItems).values({
          ...values, workDate: new Date().toISOString().slice(0, 10),
          logJson: JSON.stringify([{ at: new Date().toISOString(), text: "手动创建工作项" }]),
        }).returning();
        id = row?.id ?? 0;
      }
      ctx.invalidateQueries(); return done(id, "工作项已保存");
    },
  }),
  updateRobotWorkItem: defineAction({
    description: "推进机器人工作项：改状态/谈单阶段、追加执行日志；谈判/售后/低于底价等情形转人工。",
    request: z.object({ sessionToken: tokenField, id: z.number().int(), status: s(20), dealStage: s(20), logText: s(500) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "updateRobotWorkItem");
      const db = ctx.db<typeof schema>();
      const [item] = await db.select().from(schema.robotWorkItems).where(eq(schema.robotWorkItems.id, args.id));
      if (!item) throw new Error("工作项不存在");
      let logs: { at: string; text: string }[] = [];
      try { logs = JSON.parse(item.logJson) as typeof logs; } catch { logs = []; }
      if (args.status && args.status !== item.status) logs.push({ at: new Date().toISOString(), text: `状态：${item.status} → ${args.status}` });
      if (args.dealStage && args.dealStage !== item.dealStage) logs.push({ at: new Date().toISOString(), text: `谈单阶段：${item.dealStage} → ${args.dealStage}` });
      if (args.logText) logs.push({ at: new Date().toISOString(), text: args.logText });
      await db.update(schema.robotWorkItems).set({
        status: args.status || item.status, dealStage: args.dealStage || item.dealStage,
        logJson: JSON.stringify(logs), updatedAt: new Date(),
      }).where(eq(schema.robotWorkItems.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "工作项已更新，执行日志已记录");
    },
  }),
  deleteRobotWorkItem: defineAction({
    description: "删除一个机器人工作项。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }), response: ok,
    async handler(ctx, args) { await guard(ctx, args, "deleteRobotWorkItem");
      await ctx.db<typeof schema>().delete(schema.robotWorkItems).where(eq(schema.robotWorkItems.id, args.id));
      ctx.invalidateQueries(); return done(args.id, "工作项已删除"); },
  }),

  saveTask: defineAction({
    description: "创建或修改 Agent 任务：支持模板自动拆解子任务、指派智能体/负责人、关联商品品类平台账号、优先级、截止时间、定时重复、人工审批与结果链接。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
      goal: s(500), description: s(2000), templateKey: s(40), categoryName: s(60), ownerAgent: s(40),
      assigneeName: s(60), productId: z.number().int().min(0).default(0), productName: s(120),
      platformName: s(60), accountName: s(120), priority: s(10), dueAt: s(40),
      scheduleType: s(10), scheduleTime: s(10), approvalRequired: z.boolean().default(false),
      resultUrl: s(500), resultNote: s(1000), status: s(20) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveTask");
      if (!args.goal.trim()) throw new Error("任务目标不能为空：请先填写这个任务要完成什么，再点创建");
      if (args.dueAt && Number.isNaN(Date.parse(args.dueAt))) throw new Error("截止时间格式不正确，请重新选择日期时间");
      if (args.resultUrl && !/^https?:\/\//i.test(args.resultUrl)) throw new Error("结果链接要以 http:// 或 https:// 开头，请检查后重试");
      const db = ctx.db<typeof schema>();
      const priority = ["高", "普通", "低"].includes(args.priority) ? args.priority : "普通";
      const scheduleType = ["一次", "每天", "每周", "每月"].includes(args.scheduleType) ? args.scheduleType : "一次";
      const templateKey = args.templateKey || "自定义";
      const ownerAgent = args.ownerAgent || "总智能体";
      const base = {
        goal: args.goal.trim(), description: args.description, templateKey, categoryName: args.categoryName,
        ownerAgent, assigneeName: args.assigneeName, productId: args.productId, productName: args.productName,
        platformName: args.platformName, accountName: args.accountName, priority, dueAt: args.dueAt,
        scheduleType, scheduleTime: args.scheduleTime, approvalRequired: args.approvalRequired ? 1 : 0,
        resultUrl: args.resultUrl, resultNote: args.resultNote, updatedAt: new Date(),
      };
      let id = args.id ?? 0;
      if (args.id) {
        const [old] = await db.select().from(schema.agentTasks).where(eq(schema.agentTasks.id, args.id));
        if (!old) throw new Error("要修改的任务不存在，可能已被删除，请刷新后再试");
        let logs: { at: string; text: string }[] = [];
        try { logs = JSON.parse(old.logJson) as typeof logs; } catch { logs = []; }
        logs.push({ at: new Date().toISOString(), text: "任务内容已修改（目标/说明/指派/截止时间等）" });
        const approvalStatus = !args.approvalRequired ? "无需审批"
          : old.approvalStatus === "已批准" ? "已批准" : "待审批";
        await db.update(schema.agentTasks).set({
          ...base, approvalStatus,
          status: !args.approvalRequired && old.status === "待审批" ? "待执行" : (args.status || old.status),
          logJson: JSON.stringify(logs),
        }).where(eq(schema.agentTasks.id, args.id));
      } else {
        const scope = [args.categoryName || "全部品类", args.productName, args.platformName, args.accountName].filter(Boolean).join(" · ");
        const titles = TASK_TEMPLATE_SUBTASKS[templateKey] ?? TASK_TEMPLATE_SUBTASKS["自定义"] ?? [];
        const subtasks = titles.map((title) => ({
          title: title.replace("{scope}", scope),
          done: false,
          owner: /人工|审批|确认/.test(title) ? (args.assigneeName || "老板确认") : ownerAgent,
        }));
        const approvalStatus = args.approvalRequired ? "待审批" : "无需审批";
        const status = args.approvalRequired ? "待审批" : (args.status || "待执行");
        const logs = [{ at: new Date().toISOString(), text: `任务创建：${args.goal.trim()}（模板：${templateKey}，负责智能体：${ownerAgent}${args.assigneeName ? `，负责人：${args.assigneeName}` : ""}，优先级：${priority}${args.dueAt ? `，截止：${args.dueAt.replace("T", " ")}` : ""}${scheduleType !== "一次" ? `，重复：${scheduleType}${args.scheduleTime ? ` ${args.scheduleTime}` : ""}` : ""}）` }];
        const [row] = await db.insert(schema.agentTasks).values({
          ...base, approvalStatus, status,
          subtasksJson: JSON.stringify(subtasks), logJson: JSON.stringify(logs),
        }).returning();
        id = row?.id ?? 0;
        if (!id) throw new Error("任务保存失败：数据库没有返回记录，请重试；如果一直失败，请退出重新登录");
      }
      await audit(ctx, args.id ? "修改Agent任务" : "创建Agent任务", args.goal.trim());
      ctx.invalidateQueries();
      return done(id, args.id ? "任务已保存修改" : `任务已创建并拆解为子任务${args.approvalRequired ? "，当前状态：待审批" : ""}`);
    },
  }),

  updateTask: defineAction({
    description: "更新 Agent 任务：状态流转、勾选/新增子任务、追加日志、人工审批通过或驳回、标记失败与重试、保存结果链接；重复任务完成时自动生成下一期。",
    request: z.object({ sessionToken: tokenField,
      id: z.number().int(), status: s(20), action: s(20),
      subtaskIndex: z.number().int().min(-1).default(-1),
      newSubtask: s(300), logText: s(500), resultUrl: s(500), resultNote: s(1000),
    }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "updateTask");
      const db = ctx.db<typeof schema>();
      const [task] = await db.select().from(schema.agentTasks).where(eq(schema.agentTasks.id, args.id));
      if (!task) throw new Error("任务不存在，可能已被删除，请刷新后再试");
      if (args.resultUrl && !/^https?:\/\//i.test(args.resultUrl)) throw new Error("结果链接要以 http:// 或 https:// 开头，请检查后重试");
      let subtasks: { title: string; done: boolean; owner?: string }[] = [];
      let logs: { at: string; text: string }[] = [];
      try { subtasks = JSON.parse(task.subtasksJson) as typeof subtasks; } catch { /* ignore */ }
      try { logs = JSON.parse(task.logJson) as typeof logs; } catch { /* ignore */ }
      const now = () => new Date().toISOString();
      let status = task.status;
      let approvalStatus = task.approvalStatus;
      let retryCount = task.retryCount;
      let lastError = task.lastError;
      let message = "任务已更新";

      if (args.action === "approve") {
        approvalStatus = "已批准"; status = "待执行";
        logs.push({ at: now(), text: "人工审批通过，任务进入待执行" });
        message = "审批通过，任务可开始执行";
      } else if (args.action === "reject") {
        approvalStatus = "已驳回"; status = "已暂停";
        logs.push({ at: now(), text: `人工审批驳回${args.logText ? `：${args.logText}` : ""}，任务已暂停，请修改后重新提交` });
        message = "已驳回并暂停任务";
      } else if (args.action === "retry") {
        retryCount += 1; status = "待执行"; lastError = "";
        logs.push({ at: now(), text: `第 ${retryCount} 次重试：回到待执行` });
        message = `已安排第 ${retryCount} 次重试`;
      } else if (args.action === "fail") {
        status = "失败";
        lastError = args.logText || "未填写失败原因";
        logs.push({ at: now(), text: `执行失败：${lastError}` });
        message = "已标记失败，可点「失败重试」重新执行";
      }

      if (args.subtaskIndex >= 0 && subtasks[args.subtaskIndex]) {
        const sub = subtasks[args.subtaskIndex];
        if (sub) { sub.done = !sub.done; logs.push({ at: now(), text: `${sub.done ? "完成" : "重开"}子任务：${sub.title}` }); }
      }
      if (args.newSubtask.trim()) {
        subtasks.push({ title: args.newSubtask.trim(), done: false, owner: task.ownerAgent });
        logs.push({ at: now(), text: `新增子任务：${args.newSubtask.trim()}` });
        message = "子任务已添加";
      }
      if (args.status && !args.action) {
        if (args.status === "执行中" && task.approvalRequired && approvalStatus !== "已批准") {
          throw new Error("这个任务需要人工审批：请先点「审批通过」，再开始执行");
        }
        status = args.status;
        logs.push({ at: now(), text: `状态变更为：${status}` });
        message = `任务状态已改为「${status}」`;
      }
      if (args.logText && !args.action) logs.push({ at: now(), text: args.logText });
      if (args.resultUrl || args.resultNote) {
        logs.push({ at: now(), text: `结果已更新${args.resultUrl ? `：${args.resultUrl}` : ""}${args.resultNote ? `（${args.resultNote}）` : ""}` });
        message = "结果链接/说明已保存";
      }
      if (subtasks.length && subtasks.every((t) => t.done)
        && !["已完成", "失败", "已暂停", "已取消", "待审批"].includes(status)) {
        status = "已完成";
        logs.push({ at: now(), text: "全部子任务完成，任务自动标记已完成" });
        message = "全部子任务完成，任务已完成";
      }

      await db.update(schema.agentTasks).set({
        status, approvalStatus, retryCount, lastError,
        resultUrl: args.resultUrl || task.resultUrl,
        resultNote: args.resultNote || task.resultNote,
        subtasksJson: JSON.stringify(subtasks), logJson: JSON.stringify(logs), updatedAt: new Date(),
      }).where(eq(schema.agentTasks.id, args.id));

      // 重复任务：完成时自动生成下一期（真实落库，不冒充已自动执行对外动作）
      if (status === "已完成" && task.status !== "已完成" && task.scheduleType !== "一次") {
        const baseDate = task.dueAt && !Number.isNaN(Date.parse(task.dueAt)) ? new Date(task.dueAt) : new Date();
        const next = new Date(baseDate);
        if (task.scheduleType === "每天") next.setDate(next.getDate() + 1);
        else if (task.scheduleType === "每周") next.setDate(next.getDate() + 7);
        else if (task.scheduleType === "每月") next.setMonth(next.getMonth() + 1);
        const nextDue = next.toISOString().slice(0, 16);
        await db.insert(schema.agentTasks).values({
          goal: task.goal, description: task.description, templateKey: task.templateKey,
          categoryName: task.categoryName, ownerAgent: task.ownerAgent, assigneeName: task.assigneeName,
          productId: task.productId, productName: task.productName, platformName: task.platformName,
          accountName: task.accountName, priority: task.priority, dueAt: nextDue,
          scheduleType: task.scheduleType, scheduleTime: task.scheduleTime,
          approvalRequired: task.approvalRequired,
          approvalStatus: task.approvalRequired ? "待审批" : "无需审批",
          status: task.approvalRequired ? "待审批" : "待执行",
          subtasksJson: JSON.stringify(subtasks.map((x) => ({ ...x, done: false }))),
          logJson: JSON.stringify([{ at: now(), text: `由上一期重复任务自动生成（${task.scheduleType}），截止：${nextDue.replace("T", " ")}` }]),
        });
        message = `本期已完成，下一期（${task.scheduleType}）任务已自动生成`;
      }
      ctx.invalidateQueries();
      return done(args.id, message);
    },
  }),

  createTaskLinkedItem: defineAction({
    description: "把 Agent 任务联动生成机器人工作项、发布队列草稿或 AI 创作素材，并把联动记录写回任务日志。",
    request: z.object({ sessionToken: tokenField, id: z.number().int(), kind: s(20) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "createTaskLinkedItem");
      const db = ctx.db<typeof schema>();
      const [task] = await db.select().from(schema.agentTasks).where(eq(schema.agentTasks.id, args.id));
      if (!task) throw new Error("任务不存在，可能已被删除，请刷新后再试");
      let linkedId = 0;
      let where = "";
      if (args.kind === "robot") {
        const [row] = await db.insert(schema.robotWorkItems).values({
          workDate: new Date().toISOString().slice(0, 10), title: task.goal, type: "跟进",
          targetName: task.productName || task.categoryName || task.goal,
          platformName: task.platformName, categoryName: task.categoryName,
          status: "待人工确认", dealStage: "新线索",
          script: task.description || task.goal,
          notes: `由 Agent 任务 #${task.id} 生成（负责智能体：${task.ownerAgent}）`,
          dueAt: task.dueAt,
          logJson: JSON.stringify([{ at: new Date().toISOString(), text: `由 Agent 任务「${task.goal}」生成，待人工确认后执行` }]),
        }).returning();
        linkedId = row?.id ?? 0; where = "机器人引流销售 · 今日工作清单";
      } else if (args.kind === "publish") {
        if (!task.platformName) throw new Error("还没有选择平台：请先点「编辑任务」选择平台和账号，再生成发布草稿");
        const [row] = await db.insert(schema.publishItems).values({
          platformName: task.platformName, title: task.goal, caption: task.description,
          categoryName: task.categoryName, productName: task.productName, account: task.accountName,
          scheduledAt: task.dueAt, status: "人工确认", contentType: "视频",
          notes: `由 Agent 任务 #${task.id} 生成，发布前请人工确认文案与素材`,
        }).returning();
        linkedId = row?.id ?? 0; where = "统一发布队列";
      } else if (args.kind === "creative") {
        const [row] = await db.insert(schema.creativeAssets).values({
          productId: task.productId, productName: task.productName, categoryName: task.categoryName,
          kind: "文案方案", title: task.goal, body: task.description, goal: task.goal,
          status: "待确认", source: "Agent任务",
          notes: `由 Agent 任务 #${task.id} 生成（负责智能体：${task.ownerAgent}），请在 AI 创作中心继续生成文案/脚本/提示词`,
        }).returning();
        linkedId = row?.id ?? 0; where = "AI 创作中心";
      } else {
        throw new Error("联动类型不正确，请刷新页面后重试");
      }
      let links: { kind: string; id: number; title: string; at: string }[] = [];
      let logs: { at: string; text: string }[] = [];
      try { links = JSON.parse(task.linkedJson) as typeof links; } catch { links = []; }
      try { logs = JSON.parse(task.logJson) as typeof logs; } catch { logs = []; }
      links.push({ kind: args.kind, id: linkedId, title: task.goal, at: new Date().toISOString() });
      logs.push({ at: new Date().toISOString(), text: `已联动生成到「${where}」（记录 #${linkedId}）` });
      await db.update(schema.agentTasks).set({
        linkedJson: JSON.stringify(links), logJson: JSON.stringify(logs), updatedAt: new Date(),
      }).where(eq(schema.agentTasks.id, args.id));
      await audit(ctx, "Agent任务联动生成", `${task.goal} -> ${where}`);
      ctx.invalidateQueries();
      return done(linkedId, `已生成到「${where}」，去对应页面继续处理`);
    },
  }),

  deleteTask: defineAction({
    description: "删除一个 Agent 任务。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deleteTask");
      const db = ctx.db<typeof schema>();
      await db.delete(schema.agentTasks).where(eq(schema.agentTasks.id, args.id));
      ctx.invalidateQueries();
      return done(args.id, "任务已删除");
    },
  }),

  saveProvider: defineAction({
    description: "保存 AI 接口池配置（只存服务商/模型/掩码/环境变量名/状态，绝不保存明文 Key）。",
    request: z.object({ sessionToken: tokenField,
      id: z.number().int().optional(), provider: s(60), model: s(80), purpose: s(40),
      keyMask: s(40), envName: s(60), status: s(40), priority: z.number().int().min(1).max(99).default(1), notes: s(500),
    }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveProvider");
      if (!args.provider) throw new Error("服务商不能为空");
      if (args.provider === MUSE_PROVIDER && args.status === "已配置（环境变量）") {
        throw new Error("Muse 创作通道是本人制作交付，不是自动 API，没有 Key 可配；状态请选「本人制作通道（非API）」。卖给商家时需官方接口或替换为其他生成服务商");
      }
      if (/sk-[A-Za-z0-9]{16,}/.test(args.keyMask) || args.keyMask.length > 24) {
        throw new Error("不要填明文 Key！这里只填掩码（如 sk-****1234），真实 Key 放服务器环境变量");
      }
      const db = ctx.db<typeof schema>();
      const values = {
        provider: args.provider, model: args.model, purpose: args.purpose || "客服回复",
        keyMask: args.keyMask, envName: args.envName, status: args.status || "未配置Key",
        priority: args.priority, notes: args.notes, updatedAt: new Date(),
      };
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.aiProviders).set(values).where(eq(schema.aiProviders.id, args.id));
      else { const [row] = await db.insert(schema.aiProviders).values(values).returning(); id = row?.id ?? 0; }
      await audit(ctx, "保存AI接口配置", `${args.provider}/${args.model}`);
      ctx.invalidateQueries();
      return done(id, "接口配置已保存（未保存明文 Key）");
    },
  }),

  deleteProvider: defineAction({
    description: "删除一条 AI 接口池配置。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deleteProvider");
      if (args.id <= 0) throw new Error("Muse 创作通道是系统首选通道，不能删除；不用时把任务改用其他生成服务商即可");
      const db = ctx.db<typeof schema>();
      await db.delete(schema.aiProviders).where(eq(schema.aiProviders.id, args.id));
      ctx.invalidateQueries();
      return done(args.id, "已删除");
    },
  }),

  saveMember: defineAction({
    description: "老板新增或修改成员与角色（用户名唯一；设密码/停用/改角色后该成员旧会话立即失效）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(), name: s(60), username: s(60), password: z.string().max(100).default(""), role: s(20), status: s(20), notes: s(300) }),
    response: ok,
    async handler(ctx, args) {
      const me = await guard(ctx, args, "saveMember");
      if (!args.name) throw new Error("成员名称不能为空");
      if (args.username && !/^[A-Za-z0-9_.-]{3,60}$/.test(args.username)) throw new Error("用户名需为 3-60 位字母、数字或 _ . -");
      if (args.password && !args.username) throw new Error("设置密码前请先填写登录用户名");
      if (args.password && args.password.length < 8) throw new Error("密码至少 8 位");
      if (!["老板", "运营", "客服", "财务", "只读"].includes(args.role || "客服")) throw new Error("角色不在可选范围内");
      const db = ctx.db<typeof schema>();
      const mems = await db.select().from(schema.members);
      if (args.username && mems.some((m) => m.id !== args.id && m.username.toLowerCase() === args.username.toLowerCase())) {
        throw new Error("这个用户名已被占用，请换一个");
      }
      const old = args.id ? mems.find((m) => m.id === args.id) : undefined;
      if (args.id && !old) throw new Error("成员不存在");
      const values: { name: string; username: string; role: string; status: string; notes: string; updatedAt: Date; passwordHash?: string } =
        { name: args.name, username: args.username, role: args.role || "客服", status: args.status || "启用", notes: args.notes, updatedAt: new Date() };
      if (args.password) values.passwordHash = await hashPassword(args.password);
      if (old && old.id === me?.id && (values.status !== "启用" || values.role !== "老板")) {
        throw new Error("不能停用或降级自己当前登录的老板账号");
      }
      if (old && old.role === "老板" && (values.role !== "老板" || values.status !== "启用")) {
        const otherOwners = mems.filter((m) => m.id !== old.id && m.role === "老板" && m.status === "启用" && m.passwordHash);
        if (!otherOwners.length) throw new Error("至少保留一个可登录的老板账号");
      }
      let id = args.id ?? 0;
      if (args.id) await db.update(schema.members).set(values).where(eq(schema.members.id, args.id));
      else { const [row] = await db.insert(schema.members).values(values).returning(); id = row?.id ?? 0; }
      if (old && (args.password || values.status !== old.status || values.role !== old.role || values.username !== old.username)) {
        await revokeSessions(ctx, old.id);
      }
      await audit(ctx, "保存成员", `${args.name}（${values.role}）`);
      ctx.invalidateQueries();
      return done(id, old && (args.password || values.status !== old.status) ? "成员已保存，该成员旧会话已失效，需重新登录" : "成员已保存");
    },
  }),

uploadProductImage: defineAction({
    description: "上传一张商品图片（客户端已压缩，服务端校验类型与大小后存入图片存储，只返回图片标识与地址）。",
    request: z.object({ sessionToken: tokenField, dataBase64: z.string().min(100).max(3000000), mimeType: s(40) }),
    response: z.object({ ok: z.literal(true), key: z.string(), url: z.string(), message: z.string() }),
    async handler(ctx, args) {
      await guard(ctx, args, "uploadProductImage");
      if (!["image/jpeg", "image/png", "image/webp"].includes(args.mimeType)) {
        throw new Error("只支持 JPG / PNG / WebP 图片");
      }
      const bytes = Uint8Array.from(atob(args.dataBase64), (c) => c.charCodeAt(0));
      if (bytes.length > 2_200_000) throw new Error("图片太大（压缩后需小于约 2MB），请换一张或降低画质");
      const ext = args.mimeType === "image/png" ? "png" : args.mimeType === "image/webp" ? "webp" : "jpg";
      const key = `product-images/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
      await ctx.blobs.put(key, bytes, { contentType: args.mimeType });
      const url = await ctx.blobs.getUrl(key).catch(() => "");
      return { ok: true as const, key, url, message: "图片已上传" };
    },
  }),

  saveAutomationRule: defineAction({
    description: "保存自动回复与引流开关：总控或每平台/每账号/每品类独立开关，分别控制主动回复、被动回复、私信、评论、评论区引流、邮件、销售跟进的模式（关闭/只生成草稿/人工确认后发/全自动发送）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
      scopeType: s(10), scopeKey: s(160), enabled: z.boolean().default(true),
      proactiveMode: s(20), passiveMode: s(20), dmMode: s(20), commentMode: s(20),
      commentLeadMode: s(20), emailMode: s(20), salesMode: s(20), notes: s(500) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveAutomationRule");
      const scopeType = AUTOMATION_SCOPES.includes(args.scopeType) ? args.scopeType : "";
      if (!scopeType) throw new Error("开关范围不正确：请选择总控、平台、账号或品类");
      const scopeKey = scopeType === "总控" ? "" : args.scopeKey.trim();
      if (scopeType !== "总控" && !scopeKey) throw new Error(`请先选择要单独控制的${scopeType}，再保存开关`);
      const modes = {
        proactiveMode: args.proactiveMode, passiveMode: args.passiveMode, dmMode: args.dmMode,
        commentMode: args.commentMode, commentLeadMode: args.commentLeadMode,
        emailMode: args.emailMode, salesMode: args.salesMode,
      };
      for (const [k, v] of Object.entries(modes)) {
        if (!AUTOMATION_MODES.includes(v)) throw new Error(`模式不正确（${k}）：只能选关闭、只生成草稿、人工确认后发或全自动发送`);
      }
      const db = ctx.db<typeof schema>();
      // 邮件全自动必须先满足合规策略
      if (modes.emailMode === "全自动发送") {
        const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, "automation_email_policy"));
        const email = parsePolicy(row?.value, DEFAULT_EMAIL_POLICY);
        if (!email.onlySubscribedOrPublic || !email.unsubscribeLink || !email.stopOnUnsubscribe) {
          throw new Error("邮件不能设为全自动：必须先在「邮件合规」里开启仅已订阅/公开商务、退订链接、退订立即停");
        }
      }
      const values = { scopeType, scopeKey, enabled: args.enabled ? 1 : 0, ...modes, notes: args.notes, updatedAt: new Date() };
      const existing = await db.select().from(schema.automationRules);
      const dup = existing.find((r) => r.scopeType === scopeType && r.scopeKey === scopeKey && r.id !== (args.id ?? 0));
      let id = args.id ?? dup?.id ?? 0;
      if (id) await db.update(schema.automationRules).set(values).where(eq(schema.automationRules.id, id));
      else { const [row] = await db.insert(schema.automationRules).values(values).returning(); id = row?.id ?? 0; }
      if (!id) throw new Error("开关保存失败：数据库没有返回记录，请重试");
      await audit(ctx, "保存自动回复引流开关", `${scopeType}${scopeKey ? ` · ${scopeKey}` : ""} ${args.enabled ? "开" : "关"}`);
      ctx.invalidateQueries();
      return done(id, scopeType === "总控"
        ? `总开关已${args.enabled ? "开启" : "关闭"}并保存${args.enabled ? "" : "：所有平台/账号/品类的自动回复与引流都会停止"}`
        : `${scopeType}「${scopeKey}」的独立开关已保存`);
    },
  }),

  deleteAutomationRule: defineAction({
    description: "删除某个平台/账号/品类的独立自动回复开关，恢复跟随总控（总控开关不能删除，只能关闭）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deleteAutomationRule");
      const db = ctx.db<typeof schema>();
      const [old] = await db.select().from(schema.automationRules).where(eq(schema.automationRules.id, args.id));
      if (!old) throw new Error("这条开关不存在，可能已被删除，请刷新后再试");
      if (old.scopeType === "总控") throw new Error("总控开关不能删除：不用时把总开关关掉即可");
      await db.delete(schema.automationRules).where(eq(schema.automationRules.id, args.id));
      await audit(ctx, "删除自动回复独立开关", `${old.scopeType} · ${old.scopeKey}`);
      ctx.invalidateQueries();
      return done(args.id, `已删除${old.scopeType}「${old.scopeKey}」的独立开关，恢复跟随总控`);
    },
  }),

  saveAutomationPolicy: defineAction({
    description: "保存自动回复与引流策略：评论分级处理、引流方式开关、邮件合规（退订不可关闭）、限频随机间隔夜间暂停与验证码/警告熔断。",
    request: z.object({ sessionToken: tokenField, kind: s(20), valueJson: s(4000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveAutomationPolicy");
      let v: Record<string, unknown>;
      try {
        const parsed = JSON.parse(args.valueJson) as unknown;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad");
        v = parsed as Record<string, unknown>;
      } catch { throw new Error("策略内容格式不正确，请刷新页面后重试"); }
      const db = ctx.db<typeof schema>();
      let key = "";
      let label = "";
      if (args.kind === "comment") {
        const out: Record<string, string> = {};
        for (const g of COMMENT_GRADES) {
          const a = String(v[g] ?? DEFAULT_COMMENT_POLICY[g] ?? "转人工");
          if (!COMMENT_ACTIONS.includes(a)) throw new Error(`评论分级「${g}」的处理方式不正确`);
          out[g] = a;
        }
        if (out["负面敏感"] !== "转人工") throw new Error("负面敏感评论必须转人工，不能自动回复，避免火上浇油和封号风险");
        key = "automation_comment_policy"; label = "评论分级处理";
        v = out;
      } else if (args.kind === "leadMethods") {
        const out: Record<string, boolean> = {};
        for (const m of LEAD_METHODS) out[m] = v[m] !== false;
        key = "automation_lead_methods"; label = "引流方式开关";
        v = out;
      } else if (args.kind === "email") {
        const dailyCap = Math.round(Number(v.dailyCap ?? DEFAULT_EMAIL_POLICY.dailyCap));
        if (!Number.isFinite(dailyCap) || dailyCap < 1 || dailyCap > 500) {
          throw new Error("邮件每日上限请填 1 到 500 之间的数字（新邮箱建议不超过 50）");
        }
        if (v.unsubscribeLink === false) throw new Error("退订链接不能关闭：这是邮件合规底线，关掉会被判垃圾邮件");
        if (v.stopOnUnsubscribe === false) throw new Error("退订立即停不能关闭：客户退订后继续发会投诉并封域名");
        if (v.onlySubscribedOrPublic === false) throw new Error("只能给已订阅或公开商务邮箱发信：不买名单、不群发陌生人");
        key = "automation_email_policy"; label = "邮件合规";
        v = { ...DEFAULT_EMAIL_POLICY, ...v, dailyCap, onlySubscribedOrPublic: true, unsubscribeLink: true, stopOnUnsubscribe: true };
      } else if (args.kind === "safety") {
        const num = (x: unknown, d: number) => { const n = Math.round(Number(x)); return Number.isFinite(n) ? n : d; };
        const perHourLimit = num(v.perHourLimit, DEFAULT_SAFETY_POLICY.perHourLimit);
        const dailyLimit = num(v.dailyLimit, DEFAULT_SAFETY_POLICY.dailyLimit);
        const minD = num(v.randomDelayMinSecs, DEFAULT_SAFETY_POLICY.randomDelayMinSecs);
        const maxD = num(v.randomDelayMaxSecs, DEFAULT_SAFETY_POLICY.randomDelayMaxSecs);
        if (perHourLimit < 1 || perHourLimit > 200) throw new Error("每小时限频请填 1 到 200（防封号建议不超过 20）");
        if (dailyLimit < 1 || dailyLimit > 1000) throw new Error("每日限频请填 1 到 1000（防封号建议不超过 100）");
        if (minD < 0 || maxD < minD || maxD > 3600) throw new Error("随机间隔不正确：最小间隔不能大于最大间隔，最大不超过 3600 秒");
        const timeOk = (x: unknown) => typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
        if (!timeOk(v.nightPauseStart) || !timeOk(v.nightPauseEnd)) throw new Error("夜间暂停时间格式不正确，请重新选择");
        key = "automation_safety_policy"; label = "限频与熔断";
        v = { ...DEFAULT_SAFETY_POLICY, ...v, perHourLimit, dailyLimit, randomDelayMinSecs: minD, randomDelayMaxSecs: maxD };
      } else {
        throw new Error("策略类型不正确，请刷新页面后重试");
      }
      const value = JSON.stringify(v);
      const [exist] = await db.select().from(schema.settings).where(eq(schema.settings.key, key));
      if (exist) await db.update(schema.settings).set({ value }).where(eq(schema.settings.key, key));
      else await db.insert(schema.settings).values({ key, value });
      await audit(ctx, "保存自动回复引流策略", label);
      ctx.invalidateQueries();
      return done(0, `${label}已保存，刷新页面不会丢`);
    },
  }),

  saveSettings: defineAction({
    description: "保存通知渠道设置（邮件/Telegram/WhatsApp 接收方式）。",
    request: z.object({ sessionToken: tokenField, notifyEmail: s(120), notifyTelegram: s(120), notifyWhatsapp: s(60) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveSettings");
      const db = ctx.db<typeof schema>();
      for (const [key, value] of [["notifyEmail", args.notifyEmail], ["notifyTelegram", args.notifyTelegram], ["notifyWhatsapp", args.notifyWhatsapp]] as const) {
        await db.insert(schema.settings).values({ key, value })
          .onConflictDoUpdate({ target: schema.settings.key, set: { value } });
      }
      await audit(ctx, "保存通知设置", "");
      ctx.invalidateQueries();
      return done(0, "通知设置已保存（发送通道接通后自动推送）");
    },
  }),

  deleteMember: defineAction({
    description: "老板删除一个成员并注销其全部会话（不能删除自己或最后一个老板）。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      const me = await guard(ctx, args, "deleteMember");
      if (args.id === me?.id) throw new Error("不能删除自己当前登录的账号");
      const db = ctx.db<typeof schema>();
      const mems = await db.select().from(schema.members);
      const target = mems.find((m) => m.id === args.id);
      if (target?.role === "老板" && !mems.some((m) => m.id !== target.id && m.role === "老板" && m.status === "启用" && m.passwordHash)) {
        throw new Error("至少保留一个可登录的老板账号");
      }
      await revokeSessions(ctx, args.id);
      await db.delete(schema.members).where(eq(schema.members.id, args.id));
      await audit(ctx, "删除成员", target ? target.name : String(args.id));
      ctx.invalidateQueries();
      return done(args.id, "成员已删除，其会话已失效");
    },
  }),

// ---------- 订单与售后 ----------
saveOrder: defineAction({
description: "新增或修改订单（客户、商品、规格、数量、单价、运费、优惠自动算总价）；已付款自动扣库存并记财务收入，取消/退款自动恢复库存并记退款支出；单价低于底价需老板确认。",
request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
customerId: z.number().int().min(0).default(0), customerName: s(120),
productId: z.number().int().min(0).default(0), productName: s(160), categoryName: s(60),
platformName: s(60), spec: s(200), qty: z.number().int().min(1).max(100000).default(1),
unitPrice: z.number().min(0).max(10000000).default(0), shippingFee: z.number().min(0).max(1000000).default(0),
discount: z.number().min(0).max(1000000).default(0), currency: s(10), status: s(20),
payMethod: s(60), trackingNo: s(120), address: s(500), source: s(120), notes: s(1000)}),
response: ok,
async handler(ctx, args) {
const me = await guard(ctx, args, "saveOrder");
const db = ctx.db<typeof schema>();
let productName = args.productName, categoryName = args.categoryName, unitPrice = args.unitPrice;
let customerName = args.customerName, platformName = args.platformName;
let product: ProductRow | undefined;
if (args.productId) {
[product] = await db.select().from(schema.products).where(eq(schema.products.id, args.productId));
if (product) {
productName = productName || product.name;
categoryName = categoryName || product.categoryName;
if (!unitPrice) unitPrice = product.price;
}
}
if (args.customerId) {
const [cust] = await db.select().from(schema.customers).where(eq(schema.customers.id, args.customerId));
if (cust) { customerName = customerName || cust.name; platformName = platformName || cust.platform; categoryName = categoryName || cust.categoryName;}
}
if (!customerName) throw new Error("请填写客户名称或选择已有客户");
if (!productName) throw new Error("请填写商品名称或选择已有商品");
if (product && product.floorPrice > 0 && unitPrice < product.floorPrice && me?.role!== "老板") {
throw new Error("单价低于底价，需老板确认后才能建单（已拦截，避免亏本成交）");
}
const status = ["待付款", "已付款", "已发货", "已完成", "已取消", "已退款"].includes(args.status)? args.status: "待付款";
const total = money(Math.max(0, unitPrice * args.qty + args.shippingFee - args.discount));
const old = args.id? (await db.select().from(schema.orders).where(eq(schema.orders.id, args.id)))[0]: undefined;
if (args.id &&!old) throw new Error("订单不存在");
const values = {
customerId: args.customerId, customerName, productId: args.productId, productName, categoryName,
platformName, spec: args.spec, qty: args.qty, unitPrice, shippingFee: args.shippingFee,
discount: args.discount, total, currency: args.currency || product?.currency || "USD", status,
payMethod: args.payMethod, trackingNo: args.trackingNo, address: args.address,
source: args.source, notes: args.notes, updatedAt: new Date(),
};
let id = args.id?? 0;
let orderNo = old?.orderNo?? "";
if (args.id) await db.update(schema.orders).set(values).where(eq(schema.orders.id, args.id));
else {
orderNo = `OD${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
const [row] = await db.insert(schema.orders).values({...values, orderNo}).returning();
id = row?.id?? 0;
}
const [saved] = await db.select().from(schema.orders).where(eq(schema.orders.id, id));
if (saved) await applyOrderEffects(ctx, old?? null, saved);
await audit(ctx, "保存订单", `${orderNo} ${customerName} ${productName} ${values.currency} ${total}（${status}）`);
ctx.invalidateQueries();
return done(id, `订单 ${orderNo} 已保存，总价 ${values.currency} ${total}，状态「${status}」${status === "已付款"? "，已自动扣库存并记财务收入": ""}`);
},
}),
updateOrderStatus: defineAction({
description: "推进订单状态（待付款→已付款→已发货→已完成，或取消/退款），自动联动库存与财务记录，可填物流单号。",
request: z.object({ sessionToken: tokenField, id: z.number().int(), status: s(20), trackingNo: s(120)}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "updateOrderStatus");
const db = ctx.db<typeof schema>();
const [old] = await db.select().from(schema.orders).where(eq(schema.orders.id, args.id));
if (!old) throw new Error("订单不存在");
if (!["待付款", "已付款", "已发货", "已完成", "已取消", "已退款"].includes(args.status)) throw new Error("订单状态不正确");
await db.update(schema.orders).set({
status: args.status, trackingNo: args.trackingNo || old.trackingNo, updatedAt: new Date(),
}).where(eq(schema.orders.id, args.id));
const [saved] = await db.select().from(schema.orders).where(eq(schema.orders.id, args.id));
if (saved) await applyOrderEffects(ctx, old, saved);
await audit(ctx, "订单状态流转", `${old.orderNo} ${old.status} → ${args.status}`);
ctx.invalidateQueries();
return done(args.id, `订单 ${old.orderNo} 已更新为「${args.status}」${args.status === "已付款"? "，库存与财务已自动联动": ""}`);
},
}),
deleteOrder: defineAction({
description: "删除一个订单（已付款订单请先取消/退款再删除，避免库存与财务对不上）。",
request: z.object({ sessionToken: tokenField, id: z.number().int()}), response: ok,
async handler(ctx, args) {
await guard(ctx, args, "deleteOrder");
const db = ctx.db<typeof schema>();
const [old] = await db.select().from(schema.orders).where(eq(schema.orders.id, args.id));
if (old && ["已付款", "已发货", "已完成"].includes(old.status)) {
throw new Error("已付款/已发货订单不能直接删除：请先改为已取消或已退款，系统会自动恢复库存并记财务");
}
await db.delete(schema.orders).where(eq(schema.orders.id, args.id));
ctx.invalidateQueries(); return done(args.id, "订单已删除");
},
}),
saveAfterSale: defineAction({
description: "新增或修改售后工单（退款/退货/换货/维修/咨询），关联订单；工单完成且有退款金额时自动记财务支出，全额退款自动把订单标为已退款。",
request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
orderId: z.number().int().min(0).default(0), customerName: s(120), productName: s(160),
type: s(20), reason: s(1000), refundAmount: z.number().min(0).max(10000000).default(0),
currency: s(10), status: s(20), resolution: s(1000), notes: s(1000)}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "saveAfterSale");
const db = ctx.db<typeof schema>();
let orderNo = "", customerName = args.customerName, productName = args.productName, currency = args.currency;
let order: typeof schema.orders.$inferSelect | undefined;
if (args.orderId) {
[order] = await db.select().from(schema.orders).where(eq(schema.orders.id, args.orderId));
if (order) {
orderNo = order.orderNo; customerName = customerName || order.customerName;
productName = productName || order.productName; currency = currency || order.currency;
}
}
if (!customerName &&!orderNo) throw new Error("请关联订单或填写客户名称");
const status = ["待处理", "处理中", "已完成", "已拒绝"].includes(args.status)? args.status: "待处理";
const old = args.id? (await db.select().from(schema.afterSales).where(eq(schema.afterSales.id, args.id)))[0]: undefined;
const values = {
orderId: args.orderId, orderNo, customerName, productName,
type: ["退款", "退货", "换货", "维修", "咨询"].includes(args.type)? args.type: "退款",
reason: args.reason, refundAmount: args.refundAmount, currency: currency || "USD",
status, resolution: args.resolution, notes: args.notes, updatedAt: new Date(),
};
let id = args.id?? 0;
if (args.id) await db.update(schema.afterSales).set(values).where(eq(schema.afterSales.id, args.id));
else { const [row] = await db.insert(schema.afterSales).values(values).returning(); id = row?.id?? 0;}
if (status === "已完成" && old?.status!== "已完成" && args.refundAmount > 0) {
await db.insert(schema.financeEntries).values({
entryDate: new Date().toISOString().slice(0, 10), type: "支出", category: `售后${values.type}`,
amount: args.refundAmount, currency: values.currency, channel: order?.payMethod?? "",
orderId: args.orderId, orderNo, expectedAmount: args.refundAmount, actualAmount: args.refundAmount,
reconciled: 1, notes: `售后工单 #${id} 完成自动记账`,
});
if (order && args.refundAmount >= order.total && order.status!== "已退款") {
await db.update(schema.orders).set({ status: "已退款", updatedAt: new Date()}).where(eq(schema.orders.id, order.id));
const [savedOrder] = await db.select().from(schema.orders).where(eq(schema.orders.id, order.id));
if (savedOrder) await applyOrderEffects(ctx, order, savedOrder, true);
}
}
await audit(ctx, "保存售后工单", `${customerName} ${values.type}（${status}）`);
ctx.invalidateQueries();
return done(id, `售后工单已保存（${values.type} · ${status}）${status === "已完成" && args.refundAmount > 0? "，退款已自动记入财务": ""}`);
},
}),
deleteAfterSale: defineAction({
description: "删除一个售后工单。",
request: z.object({ sessionToken: tokenField, id: z.number().int()}), response: ok,
async handler(ctx, args) {
await guard(ctx, args, "deleteAfterSale");
await ctx.db<typeof schema>().delete(schema.afterSales).where(eq(schema.afterSales.id, args.id));
ctx.invalidateQueries(); return done(args.id, "售后工单已删除");
},
}),

// ---------- 财务对账 ----------
saveFinanceEntry: defineAction({
description: "新增或修改财务流水（收入/支出、分类、渠道、应收与实收对账）；订单付款与售后退款会自动记账，这里补录广告费、运费、平台佣金等。",
request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
entryDate: s(20), type: s(10), category: s(80), amount: z.number().min(0).max(100000000).default(0),
currency: s(10), channel: s(80), expectedAmount: z.number().min(0).max(100000000).default(0),
actualAmount: z.number().min(0).max(100000000).default(0), reconciled: z.boolean().default(false), notes: s(1000)}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "saveFinanceEntry");
if (!args.category) throw new Error("请填写财务分类（如：订单收入、广告费、运费、平台佣金）");
const db = ctx.db<typeof schema>();
const values = {
entryDate: args.entryDate || new Date().toISOString().slice(0, 10),
type: args.type === "支出"? "支出": "收入", category: args.category, amount: args.amount,
currency: args.currency || "USD", channel: args.channel,
expectedAmount: args.expectedAmount, actualAmount: args.actualAmount,
reconciled: args.reconciled? 1: 0, notes: args.notes, updatedAt: new Date(),
};
let id = args.id?? 0;
if (args.id) await db.update(schema.financeEntries).set(values).where(eq(schema.financeEntries.id, args.id));
else { const [row] = await db.insert(schema.financeEntries).values(values).returning(); id = row?.id?? 0;}
const diff = money(values.expectedAmount - values.actualAmount);
ctx.invalidateQueries();
return done(id, `财务流水已保存（${values.type} ${values.currency} ${values.amount}）${values.expectedAmount > 0 && diff!== 0? `；应收与实收差 ${diff}，待对账`: ""}`);
},
}),
deleteFinanceEntry: defineAction({
description: "删除一条财务流水。",
request: z.object({ sessionToken: tokenField, id: z.number().int()}), response: ok,
async handler(ctx, args) {
await guard(ctx, args, "deleteFinanceEntry");
await ctx.db<typeof schema>().delete(schema.financeEntries).where(eq(schema.financeEntries.id, args.id));
ctx.invalidateQueries(); return done(args.id, "财务流水已删除");
},
}),

// ---------- 广告与推广 ----------
saveAdCampaign: defineAction({
description: "新增或修改广告投放记录（平台、花费、曝光、点击、转化、收入），系统自动算点击率、单次点击成本、获客成本与投产比。",
request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
name: s(160), platformName: s(60), categoryName: s(60), productName: s(160),
startDate: s(20), endDate: s(20), spend: z.number().min(0).max(100000000).default(0), currency: s(10),
impressions: z.number().int().min(0).max(1000000000).default(0), clicks: z.number().int().min(0).max(1000000000).default(0),
conversions: z.number().int().min(0).max(100000000).default(0), revenue: z.number().min(0).max(100000000).default(0),
status: s(20), notes: s(1000)}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "saveAdCampaign");
if (!args.name) throw new Error("请填写广告计划名称");
const db = ctx.db<typeof schema>();
const values = {
name: args.name, platformName: args.platformName, categoryName: args.categoryName,
productName: args.productName, startDate: args.startDate, endDate: args.endDate,
spend: args.spend, currency: args.currency || "USD", impressions: args.impressions,
clicks: args.clicks, conversions: args.conversions, revenue: args.revenue,
status: args.status || "投放中", notes: args.notes, updatedAt: new Date(),
};
let id = args.id?? 0;
if (args.id) await db.update(schema.adCampaigns).set(values).where(eq(schema.adCampaigns.id, args.id));
else { const [row] = await db.insert(schema.adCampaigns).values(values).returning(); id = row?.id?? 0;}
const roas = args.spend > 0? (args.revenue / args.spend).toFixed(2): "—";
ctx.invalidateQueries();
return done(id, `广告计划已保存，当前投产比 ROAS ${roas}${args.spend > 0 && args.revenue < args.spend? "（还在亏，先看素材和落地页再加预算）": ""}`);
},
}),
deleteAdCampaign: defineAction({
description: "删除一条广告投放记录。",
request: z.object({ sessionToken: tokenField, id: z.number().int()}), response: ok,
async handler(ctx, args) {
await guard(ctx, args, "deleteAdCampaign");
await ctx.db<typeof schema>().delete(schema.adCampaigns).where(eq(schema.adCampaigns.id, args.id));
ctx.invalidateQueries(); return done(args.id, "广告记录已删除");
},
}),
savePromoLink: defineAction({
description: "新增或修改推广链接（独立站/落地页/主页链接，自动生成追踪码，统计点击、转化与收入）。",
request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
name: s(160), url: s(1000), platformName: s(60), categoryName: s(60),
clicks: z.number().int().min(0).max(1000000000).default(0),
conversions: z.number().int().min(0).max(100000000).default(0),
revenue: z.number().min(0).max(100000000).default(0), status: s(20), notes: s(1000)}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "savePromoLink");
if (!args.name) throw new Error("请填写推广链接名称");
if (args.url &&!/^https?:\/\//i.test(args.url)) throw new Error("链接请填完整网址（以 http:// 或 https:// 开头）");
const db = ctx.db<typeof schema>();
const old = args.id? (await db.select().from(schema.promoLinks).where(eq(schema.promoLinks.id, args.id)))[0]: undefined;
const trackingCode = old?.trackingCode || `promo-${Math.random().toString(36).slice(2, 8)}`;
const values = {
name: args.name, url: args.url, platformName: args.platformName, categoryName: args.categoryName,
trackingCode, clicks: args.clicks, conversions: args.conversions, revenue: args.revenue,
status: args.status || "启用", notes: args.notes, updatedAt: new Date(),
};
let id = args.id?? 0;
if (args.id) await db.update(schema.promoLinks).set(values).where(eq(schema.promoLinks.id, args.id));
else { const [row] = await db.insert(schema.promoLinks).values(values).returning(); id = row?.id?? 0;}
ctx.invalidateQueries();
return done(id, `推广链接已保存，追踪码 ${trackingCode}：把链接加上?utm_source=${trackingCode} 再发出去，来源就能分清`);
},
}),
deletePromoLink: defineAction({
description: "删除一条推广链接。",
request: z.object({ sessionToken: tokenField, id: z.number().int()}), response: ok,
async handler(ctx, args) {
await guard(ctx, args, "deletePromoLink");
await ctx.db<typeof schema>().delete(schema.promoLinks).where(eq(schema.promoLinks.id, args.id));
ctx.invalidateQueries(); return done(args.id, "推广链接已删除");
},
}),
recordPromoClick: defineAction({
description: "给推广链接登记一次点击/转化（手动回填平台数据时用），自动累计。",
request: z.object({ sessionToken: tokenField, id: z.number().int(), kind: s(20), revenue: z.number().min(0).max(1000000).default(0)}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "recordPromoClick");
const db = ctx.db<typeof schema>();
const [old] = await db.select().from(schema.promoLinks).where(eq(schema.promoLinks.id, args.id));
if (!old) throw new Error("推广链接不存在");
const isConv = args.kind === "转化";
await db.update(schema.promoLinks).set({
clicks: old.clicks + (isConv? 0: 1),
conversions: old.conversions + (isConv? 1: 0),
revenue: money(old.revenue + (isConv? args.revenue: 0)),
updatedAt: new Date(),
}).where(eq(schema.promoLinks.id, args.id));
ctx.invalidateQueries();
return done(args.id, isConv? `已登记转化，累计转化 ${old.conversions + 1}`: `已登记点击，累计点击 ${old.clicks + 1}`);
},
}),

// ---------- 账号健康巡检 ----------
saveAccountHealth: defineAction({
description: "记录一次平台账号健康巡检（正常/警告/限流/封禁风险）；标为风险时自动生成通知提醒暂停自动化。",
request: z.object({ sessionToken: tokenField, id: z.number().int(), healthStatus: s(20), healthNote: s(500)}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "saveAccountHealth");
const db = ctx.db<typeof schema>();
const [acct] = await db.select().from(schema.platformAccounts).where(eq(schema.platformAccounts.id, args.id));
if (!acct) throw new Error("账号不存在");
const status = ["正常", "警告", "限流", "封禁风险", "未巡检"].includes(args.healthStatus)? args.healthStatus: "正常";
await db.update(schema.platformAccounts).set({
healthStatus: status, healthNote: args.healthNote,
lastCheckedAt: new Date().toISOString().slice(0, 16), updatedAt: new Date(),
}).where(eq(schema.platformAccounts.id, args.id));
if (["警告", "限流", "封禁风险"].includes(status)) {
await notifyOnce(ctx, "账号风险", `${acct.platformName} 账号「${acct.accountName || acct.handle}」健康巡检：${status}`,
`${args.healthNote || "请暂停该账号的自动化动作，人工登录检查平台通知，确认恢复后再开启。"}`, "channels",
`health-${acct.id}-${new Date().toISOString().slice(0, 10)}-${status}`);
}
await audit(ctx, "账号健康巡检", `${acct.platformName}/${acct.accountName} ${status}`);
ctx.invalidateQueries();
return done(args.id, `巡检已记录：${acct.platformName} 账号「${acct.accountName || acct.handle}」${status}${status!== "正常" && status!== "未巡检"? "，已生成风险通知，请暂停自动化": ""}`);
},
}),

// ---------- 通知中心 ----------
markNotificationRead: defineAction({
description: "把一条通知标为已读（id 传 0 表示全部已读）。",
request: z.object({ sessionToken: tokenField, id: z.number().int().min(0).default(0)}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "markNotificationRead");
const db = ctx.db<typeof schema>();
if (args.id) await db.update(schema.notifications).set({ isRead: 1}).where(eq(schema.notifications.id, args.id));
else {
const rows = await db.select().from(schema.notifications);
for (const n of rows.filter((x) =>!x.isRead)) {
await db.update(schema.notifications).set({ isRead: 1}).where(eq(schema.notifications.id, n.id));
}
}
ctx.invalidateQueries();
return done(args.id, args.id? "通知已读": "全部通知已标为已读");
},
}),

// ---------- 智能体记忆与技能 ----------
saveAgentNote: defineAction({
description: "保存智能体记忆/技能/规则（Hermes 式长期记忆）：启用的记忆会自动注入 AI 客服回复与文案生成，让它越用越懂你的生意。",
request: z.object({ sessionToken: tokenField, id: z.number().int().optional(),
kind: s(20), title: s(160), content: s(3000), categoryName: s(60), ownerAgent: s(40), status: s(20)}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "saveAgentNote");
if (!args.title ||!args.content) throw new Error("标题和内容都要填，AI 才会照着做");
const db = ctx.db<typeof schema>();
const values = {
kind: ["记忆", "技能", "规则", "话术经验"].includes(args.kind)? args.kind: "记忆",
title: args.title, content: args.content, categoryName: args.categoryName,
ownerAgent: args.ownerAgent || "总智能体", status: args.status || "启用", updatedAt: new Date(),
};
let id = args.id?? 0;
if (args.id) await db.update(schema.agentNotes).set(values).where(eq(schema.agentNotes.id, args.id));
else { const [row] = await db.insert(schema.agentNotes).values(values).returning(); id = row?.id?? 0;}
ctx.invalidateQueries();
return done(id, `智能体${values.kind}已保存，之后的 AI 回复和文案生成会自动遵守`);
},
}),
deleteAgentNote: defineAction({
description: "删除一条智能体记忆/技能/规则。",
request: z.object({ sessionToken: tokenField, id: z.number().int()}), response: ok,
async handler(ctx, args) {
await guard(ctx, args, "deleteAgentNote");
await ctx.db<typeof schema>().delete(schema.agentNotes).where(eq(schema.agentNotes.id, args.id));
ctx.invalidateQueries(); return done(args.id, "已删除，AI 不再使用这条记忆");
},
}),

// ---------- 系统内置 AI 创作（不用填 Key）----------
aiPolishCreative: defineAction({
description: "用系统内置 AI 润色一条文案素材（标题/正文/话题/封面字/口播稿），只用真实商品资料，润色后自动重跑防错检查。",
request: z.object({ sessionToken: tokenField, id: z.number().int()}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "aiPolishCreative");
const db = ctx.db<typeof schema>();
const [asset] = await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.id, args.id));
if (!asset) throw new Error("素材不存在");
const [cats, prods] = await Promise.all([db.select().from(schema.categories), db.select().from(schema.products)]);
const product = prods.find((x) => x.id === asset.productId)?? null;
const memory = await agentMemoryText(ctx, asset.categoryName);
let out: { title: string; body: string; hashtags: string; coverText: string; voiceover: string};
try {
out = await ctx.inference.complete(
[
`你是短视频带货文案高手。把下面这条${asset.style || ""}文案润色得更抓人：开头 3 秒有钩子，卖点具体，结尾引导评论/私信。`,
product? `真实商品（价格规格只能用这些，不得编造）：${product.name}｜${product.currency} ${product.price}｜规格 ${product.specs}｜卖点 ${product.sellingPoints}｜禁忌 ${product.taboos}`: `商品：${asset.productName}`,
`目标：${asset.goal || "种草转化"}；受众：${asset.audience || "目标客户"}；语言：${asset.language || "中文"}`,
memory? `商家长期记忆与规则：\n${memory}`: "",
`原文标题：${asset.title}\n原文正文：${asset.body}\n原文话题：${asset.hashtags}\n原文封面字：${asset.coverText}\n原文口播：${asset.voiceover}`,
"不要夸大承诺、不要绝对化用语、不要出现原文和商品资料之外的价格。",
].filter(Boolean).join("\n\n"),
{
schema: z.object({
title: z.string().min(2).max(120), body: z.string().min(10).max(2000),
hashtags: z.string().max(300), coverText: z.string().max(40), voiceover: z.string().max(1200),
}),
timeout_secs: 60,
},
);
} catch {
throw new Error("系统内置 AI 暂时不可用，素材没有被改动，请稍后重试");
}
const checks = creativeChecks({
product, category: cats.find((c) => c.name === asset.categoryName)?? null,
allCategories: cats, otherProducts: prods,
text: [out.title, out.body, out.hashtags, out.coverText, out.voiceover, asset.script].join("\n"),
includePrice: true,
});
await db.update(schema.creativeAssets).set({
title: out.title, body: out.body, hashtags: out.hashtags, coverText: out.coverText,
voiceover: out.voiceover, source: "系统内置 AI 润色", checkJson: JSON.stringify(checks),
status: asset.status === "待 Muse 制作"? "待确认": asset.status, updatedAt: new Date(),
}).where(eq(schema.creativeAssets.id, args.id));
await audit(ctx, "AI润色文案", out.title);
ctx.invalidateQueries();
const high = checks.filter((c) => c.level === "高风险").length;
return done(args.id, high? `AI 已润色，但防错检查有 ${high} 项高风险，请改完再发布`: "AI 已润色完成，防错检查无高风险，可确认后送发布队列");
},
}),
aiGenerateImage: defineAction({
description: "用系统内置 AI 直接生成一张商品宣传图并存回素材库（不用填 Key、不用等外部服务商）；生成的是宣传示意图，真实商品照片仍建议用实拍或指派 Muse 精修。",
request: z.object({ sessionToken: tokenField, id: z.number().int()}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "aiGenerateImage");
const db = ctx.db<typeof schema>();
const [asset] = await db.select().from(schema.creativeAssets).where(eq(schema.creativeAssets.id, args.id));
if (!asset) throw new Error("素材不存在");
const [product] = asset.productId
? await db.select().from(schema.products).where(eq(schema.products.id, asset.productId))
: [undefined];
const prompt = [
asset.promptText || `Premium e-commerce advertising photo of ${asset.productName || "the product"}`,
product? `Product details that must stay accurate: ${product.name}, ${product.specs}, ${product.sellingPoints}`: "",
"Clean commercial advertising style, no text, no watermark, no logo, product clearly visible.",
].filter(Boolean).join(". ").slice(0, 1500);
let media: { blobKey: string; contentType: string};
try {
media = await ctx.tool.generate_media(prompt, {
orientation: asset.ratio === "16:9"? "landscape": asset.ratio === "1:1"? "square": "portrait",
});
} catch {
throw new Error("系统内置 AI 生图暂时不可用，任务状态没有改动；可稍后重试，或指派给 Muse 本人制作");
}
await db.update(schema.creativeAssets).set({
resultBlobKey: media.blobKey, resultMime: media.contentType, status: "已完成",
source: "系统内置 AI 生成（宣传示意图）", provider: "系统内置 AI", model: "内置生图",
notes: `${asset.notes} 系统内置 AI 生成的宣传示意图，发布前请核对与实物一致。`,
updatedAt: new Date(),
}).where(eq(schema.creativeAssets.id, args.id));
await audit(ctx, "AI生成商品图", asset.title);
ctx.invalidateQueries();
return done(args.id, "AI 商品宣传图已生成并存回素材库，核对与实物一致后可一键送发布队列");
},
}),
aiDraftEmailReply: defineAction({
description: "用系统内置 AI 为一封客服邮件重新生成回复草稿（读客户历史与真实商品资料，退款/投诉类只生成安抚草稿并标转人工）。",
request: z.object({ sessionToken: tokenField, id: z.number().int()}),
response: ok,
async handler(ctx, args) {
await guard(ctx, args, "aiDraftEmailReply");
const db = ctx.db<typeof schema>();
const [mail] = await db.select().from(schema.emailInbox).where(eq(schema.emailInbox.id, args.id));
if (!mail) throw new Error("邮件不存在");
const [custs, prods, msgs] = await Promise.all([
db.select().from(schema.customers), db.select().from(schema.products), db.select().from(schema.messages),
]);
const cust = custs.find((c) => c.id === mail.customerId);
const history = cust? msgs.filter((m) => m.customerId === cust.id).slice(-10): [];
const facts = prods.filter((x) => x.status === "在售").slice(0, 8)
.map((x) => `${x.name}｜${x.currency} ${x.price}｜规格 ${x.specs}｜库存 ${x.stock}`).join("\n");
const memory = await agentMemoryText(ctx, cust?.categoryName?? "");
let draft = "";
try {
const out = await ctx.inference.complete(
[
"你是专业客服，回复一封客户邮件。语气礼貌专业，简短解决问题，结尾给出明确下一步。",
`发件人：${mail.fromName || mail.fromEmail}；主题：${mail.subject}；分类：${mail.category}`,
`邮件正文：${mail.body.slice(0, 3000)}`,
history.length? `该客户之前的咨询历史：\n${history.map((m) => `${m.direction === "in"? "客户": "我们"}：${m.body}`).join("\n").slice(0, 3000)}`: "",
facts? `真实在售商品（价格规格只能用这些）：\n${facts}`: "",
memory? `商家长期记忆与规则：\n${memory}`: "",
mail.replyDraft? `现有草稿（可参考改进）：${mail.replyDraft}`: "",
"涉及退款、投诉、健康问题时只安抚并说明专人会跟进，不承诺退款金额和时限。语言跟随客户邮件。",
].filter(Boolean).join("\n\n"),
{ schema: z.object({ reply: z.string().min(5).max(2500)}), timeout_secs: 45},
);
draft = out.reply.trim();
} catch {
throw new Error("系统内置 AI 暂时不可用，邮件草稿没有改动，请稍后重试");
}
await db.update(schema.emailInbox).set({ replyDraft: draft, updatedAt: new Date()})
.where(eq(schema.emailInbox.id, args.id));
ctx.invalidateQueries();
return done(args.id, "AI 已生成新的邮件回复草稿，确认后再发送");
},
}),


// ---------- 每日自动运行（定时任务 + 手动一键）----------
createWorkflow: defineAction({
    description: "启动一条全自动工作流流水线并立即自动推进自动步",
    request: z.object({ sessionToken: tokenField, templateKey: z.string(), title: s(200), productId: z.number().int().default(0),
      customerId: z.number().int().default(0), orderId: z.number().int().default(0),
      mode: z.string().default("关键步人工确认"), retryLimit: z.number().int().min(1).max(10).default(3) }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const me = await guard(ctx, args, "createWorkflow");
      const db = ctx.db<typeof schema>();
      const template = WORKFLOW_TEMPLATES[args.templateKey];
      if (!template) throw new Error("请选择工作流模板");
      const [product] = args.productId ? await db.select().from(schema.products).where(eq(schema.products.id, args.productId)) : [undefined];
      const [customer] = args.customerId ? await db.select().from(schema.customers).where(eq(schema.customers.id, args.customerId)) : [undefined];
      const [order] = args.orderId ? await db.select().from(schema.orders).where(eq(schema.orders.id, args.orderId)) : [undefined];
      if (args.templateKey === "商品上新全流程" && !product) throw new Error("商品上新流水线要先选择商品");
      if (args.templateKey === "订单履约全流程" && !order) throw new Error("订单履约流水线要先选择订单");
      const steps: WStep[] = template.steps.map((s) => ({
        ...s, status: "待执行", attempts: 0, lastError: "", startedAt: "", doneAt: "", verifyNote: "",
      }));
      const title = args.title || `${template.label}${product ? ` · ${product.name}` : customer ? ` · ${customer.name}` : order ? ` · ${order.orderNo}` : ""}`;
      const [row] = await db.insert(schema.workflowRuns).values({
        title, templateKey: args.templateKey,
        categoryName: product?.categoryName ?? customer?.categoryName ?? order?.categoryName ?? "",
        productId: product?.id ?? order?.productId ?? 0, productName: product?.name ?? order?.productName ?? "",
        customerId: customer?.id ?? order?.customerId ?? 0, customerName: customer?.name ?? order?.customerName ?? "",
        orderId: order?.id ?? 0, mode: args.mode, status: "待执行", currentStep: 0,
        stepsJson: JSON.stringify(steps),
        logsJson: JSON.stringify([{ at: new Date().toISOString(), text: `${me?.name ?? "系统"} 创建工作流，模式：${args.mode}，失败最多重试 ${args.retryLimit} 次` }]),
        retryLimit: args.retryLimit, dueAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
      }).returning();
      await audit(ctx, "创建工作流", title);
      const msg = row ? await advanceWorkflow(ctx, row.id, "执行下一步") : "";
      return { ok: true, message: `工作流已启动并自动推进：${msg}` };
    },
  }),

advanceWorkflowRun: defineAction({
    description: "推进工作流：执行下一步、人工确认完成、重试、转人工或取消",
    request: z.object({ sessionToken: tokenField, id: z.number().int(), action: z.string() }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const me = await guard(ctx, args, "advanceWorkflowRun");
      const db = ctx.db<typeof schema>();
      if (args.action === "重试这一步") {
        const [run] = await db.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, args.id));
        if (!run) throw new Error("工作流不存在");
        const steps = parseWSteps(run.stepsJson);
        const logs = parseWLogs(run.logsJson);
        const step = steps[run.currentStep];
        if (step) { step.attempts = 0; step.status = "待执行"; step.lastError = ""; }
        logs.push({ at: new Date().toISOString(), text: `${me?.name ?? "系统"} 手动重试「${step?.label ?? "当前步"}」` });
        await saveWorkflowRun(ctx, run, { status: "执行中", nextRetryAt: "", lastError: "" }, steps, logs);
        return { ok: true, message: await advanceWorkflow(ctx, args.id, "人工确认完成") };
      }
      const msg = await advanceWorkflow(ctx, args.id, args.action);
      await audit(ctx, "推进工作流", `#${args.id} ${args.action}`);
      return { ok: true, message: msg };
    },
  }),

runWorkflowEngineNow: defineAction({
    description: "立即运行工作流引擎：推进自动步、处理到期重试、超时卡住转人工",
    request: z.object({ sessionToken: tokenField }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      await guard(ctx, args, "runWorkflowEngineNow");
      const r = await runWorkflowEngine(ctx);
      return { ok: true, message: `工作流引擎已运行：自动推进 ${r.advanced} 条，超时卡住转人工 ${r.stuck} 条。待人工确认/待连接的不会被假装完成。` };
    },
  }),

deleteWorkflow: defineAction({
    description: "删除一条工作流记录（不影响业务数据）",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      await guard(ctx, args, "deleteWorkflow");
      await ctx.db<typeof schema>().delete(schema.workflowRuns).where(eq(schema.workflowRuns.id, args.id));
      return { ok: true, message: "工作流已删除（业务数据不受影响）" };
    },
  }),

saveMetricSnapshot: defineAction({
    description: "保存一个账号某天的数据快照：粉丝、新增粉丝、播放、点赞、评论、分享、主页访问、私信咨询、线索、订单、收入",
    request: z.object({ sessionToken: tokenField, id: z.number().int().default(0),
      platformName: s(60), accountName: s(120), snapshotDate: s(20),
      followers: z.number().int().min(0).default(0), newFollowers: z.number().int().default(0),
      views: z.number().int().min(0).default(0), likes: z.number().int().min(0).default(0),
      comments: z.number().int().min(0).default(0), shares: z.number().int().min(0).default(0),
      profileVisits: z.number().int().min(0).default(0), dmInquiries: z.number().int().min(0).default(0),
      leadsCount: z.number().int().min(0).default(0), ordersCount: z.number().int().min(0).default(0),
      revenue: z.number().min(0).default(0), currency: s(10), source: s(30), notes: s(500) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveMetricSnapshot");
      if (!args.platformName) throw new Error("请选择平台");
      if (!args.snapshotDate) throw new Error("请选择数据日期");
      const db = ctx.db<typeof schema>();
      const values = {
        platformName: args.platformName, accountName: args.accountName, snapshotDate: args.snapshotDate,
        followers: args.followers, newFollowers: args.newFollowers, views: args.views, likes: args.likes,
        comments: args.comments, shares: args.shares, profileVisits: args.profileVisits,
        dmInquiries: args.dmInquiries, leadsCount: args.leadsCount, ordersCount: args.ordersCount,
        revenue: args.revenue, currency: args.currency || "USD",
        source: args.source || "手动录入", notes: args.notes, updatedAt: new Date(),
      };
      // 同平台同账号同日期只保留一条快照，重复录入自动更新
      const existing = (await db.select().from(schema.metricSnapshots)).find((x) =>
        x.platformName === values.platformName && x.accountName === values.accountName
        && x.snapshotDate === values.snapshotDate);
      let id = args.id;
      if (args.id) await db.update(schema.metricSnapshots).set(values).where(eq(schema.metricSnapshots.id, args.id));
      else if (existing) { id = existing.id; await db.update(schema.metricSnapshots).set(values).where(eq(schema.metricSnapshots.id, existing.id)); }
      else { const [row] = await db.insert(schema.metricSnapshots).values(values).returning(); id = row?.id ?? 0; }
      // 异常预警：掉粉 / 互动骤降
      const history = (await db.select().from(schema.metricSnapshots))
        .filter((x) => x.platformName === values.platformName && x.accountName === values.accountName
          && x.snapshotDate < values.snapshotDate)
        .sort((a, b) => b.snapshotDate.localeCompare(a.snapshotDate));
      const prev = history[0];
      let warn = "";
      if (prev) {
        if (values.followers < prev.followers) {
          warn = `⚠️ ${values.platformName} ${values.accountName} 掉粉 ${prev.followers - values.followers}（${prev.followers} → ${values.followers}），检查最近内容和账号状态`;
          await notifyOnce(ctx, "数据预警", `${values.platformName} 账号掉粉`, warn, "monitor",
            `metric-drop-${values.platformName}-${values.accountName}-${values.snapshotDate}`);
        }
        const prevInteract = prev.likes + prev.comments + prev.shares;
        const interact = values.likes + values.comments + values.shares;
        if (prevInteract >= 20 && interact < prevInteract * 0.5) {
          const msg = `⚠️ ${values.platformName} ${values.accountName} 互动骤降：点赞+评论+分享 ${prevInteract} → ${interact}，检查是否限流或内容问题`;
          warn = warn ? `${warn}；${msg}` : msg;
          await notifyOnce(ctx, "数据预警", `${values.platformName} 互动骤降`, msg, "monitor",
            `metric-interact-${values.platformName}-${values.accountName}-${values.snapshotDate}`);
        }
      }
      ctx.invalidateQueries();
      return done(id, `数据快照已保存（${values.source}）：${values.platformName} ${values.accountName} ${values.snapshotDate} 粉丝 ${values.followers}${warn ? `。${warn}` : ""}`);
    },
  }),

deleteMetricSnapshot: defineAction({
    description: "删除一条账号数据快照",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deleteMetricSnapshot");
      await ctx.db<typeof schema>().delete(schema.metricSnapshots).where(eq(schema.metricSnapshots.id, args.id));
      ctx.invalidateQueries();
      return done(args.id, "数据快照已删除");
    },
  }),

importMetricCsv: defineAction({
    description: "CSV 批量导入账号数据快照（表头：日期,平台,账号,粉丝,新增粉丝,播放,点赞,评论,分享,主页访问,私信咨询,线索,订单,收入）",
    request: z.object({ sessionToken: tokenField, csv: z.string().max(200000) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "importMetricCsv");
      const db = ctx.db<typeof schema>();
      const lines = args.csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) throw new Error("CSV 至少要有表头和一行数据");
      const header = (lines[0] ?? "").split(",").map((h) => h.trim());
      const col = (names: string[]) => header.findIndex((h) => names.includes(h));
      const idx = {
        date: col(["日期", "date", "snapshotDate"]), platform: col(["平台", "platform", "platformName"]),
        account: col(["账号", "account", "accountName"]), followers: col(["粉丝", "粉丝数", "followers"]),
        newFollowers: col(["新增粉丝", "涨粉", "newFollowers"]), views: col(["播放", "曝光", "播放/曝光", "views"]),
        likes: col(["点赞", "likes"]), comments: col(["评论", "comments"]), shares: col(["分享", "shares"]),
        profileVisits: col(["主页访问", "profileVisits"]), dm: col(["私信咨询", "私信", "dmInquiries"]),
        leads: col(["线索", "leads", "leadsCount"]), orders: col(["订单", "orders", "ordersCount"]),
        revenue: col(["收入", "revenue"]),
      };
      if (idx.date < 0 || idx.platform < 0) throw new Error("CSV 表头必须包含「日期」和「平台」两列");
      const num = (cells: string[], i: number) => (i < 0 ? 0 : Number((cells[i] ?? "").replace(/[^0-9.\-]/g, "")) || 0);
      const existing = await db.select().from(schema.metricSnapshots);
      let added = 0, updated = 0, skipped = 0;
      for (const line of lines.slice(1, 501)) {
        const cells = line.split(",").map((c) => c.trim());
        const platformName = cells[idx.platform] ?? "";
        const snapshotDate = (cells[idx.date] ?? "").slice(0, 10);
        if (!platformName || !/^\d{4}-\d{2}-\d{2}$/.test(snapshotDate)) { skipped++; continue; }
        const accountName = idx.account >= 0 ? (cells[idx.account] ?? "") : "";
        const values = {
          platformName, accountName, snapshotDate,
          followers: Math.round(num(cells, idx.followers)), newFollowers: Math.round(num(cells, idx.newFollowers)),
          views: Math.round(num(cells, idx.views)), likes: Math.round(num(cells, idx.likes)),
          comments: Math.round(num(cells, idx.comments)), shares: Math.round(num(cells, idx.shares)),
          profileVisits: Math.round(num(cells, idx.profileVisits)), dmInquiries: Math.round(num(cells, idx.dm)),
          leadsCount: Math.round(num(cells, idx.leads)), ordersCount: Math.round(num(cells, idx.orders)),
          revenue: num(cells, idx.revenue), currency: "USD", source: "CSV导入", notes: "", updatedAt: new Date(),
        };
        const dup = existing.find((x) => x.platformName === platformName && x.accountName === accountName
          && x.snapshotDate === snapshotDate);
        if (dup) { await db.update(schema.metricSnapshots).set(values).where(eq(schema.metricSnapshots.id, dup.id)); updated++; }
        else { await db.insert(schema.metricSnapshots).values(values); added++; }
      }
      ctx.invalidateQueries();
      return done(added, `CSV 导入完成：新增 ${added} 条、更新 ${updated} 条${skipped ? `、跳过格式不对的 ${skipped} 行` : ""}，来源已标注 CSV导入`);
    },
  }),

saveContentMetric: defineAction({
    description: "保存单条内容的播放/点赞/评论/分享/私信/线索/订单/收入数据，用于内容排行",
    request: z.object({ sessionToken: tokenField, id: z.number().int().default(0),
      publishId: z.number().int().default(0), title: s(300), platformName: s(60), accountName: s(120),
      metricDate: s(20), views: z.number().int().min(0).default(0), likes: z.number().int().min(0).default(0),
      comments: z.number().int().min(0).default(0), shares: z.number().int().min(0).default(0),
      dmInquiries: z.number().int().min(0).default(0), leadsCount: z.number().int().min(0).default(0),
      ordersCount: z.number().int().min(0).default(0), revenue: z.number().min(0).default(0),
      source: s(30), notes: s(500) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "saveContentMetric");
      if (!args.title && !args.publishId) throw new Error("请选择已发布内容或填写内容标题");
      const db = ctx.db<typeof schema>();
      let title = args.title, platformName = args.platformName, accountName = args.accountName;
      if (args.publishId) {
        const [pub] = await db.select().from(schema.publishItems).where(eq(schema.publishItems.id, args.publishId));
        if (pub) { title = title || pub.title; platformName = platformName || pub.platformName; accountName = accountName || pub.account; }
      }
      const values = {
        publishId: args.publishId, title, platformName, accountName,
        metricDate: args.metricDate || new Date().toISOString().slice(0, 10),
        views: args.views, likes: args.likes, comments: args.comments, shares: args.shares,
        dmInquiries: args.dmInquiries, leadsCount: args.leadsCount, ordersCount: args.ordersCount,
        revenue: args.revenue, source: args.source || "手动录入", notes: args.notes, updatedAt: new Date(),
      };
      let id = args.id;
      if (args.id) await db.update(schema.contentMetrics).set(values).where(eq(schema.contentMetrics.id, args.id));
      else { const [row] = await db.insert(schema.contentMetrics).values(values).returning(); id = row?.id ?? 0; }
      ctx.invalidateQueries();
      return done(id, `内容数据已保存：${title} 播放 ${values.views}，去内容排行看哪条最能带线索`);
    },
  }),

deleteContentMetric: defineAction({
    description: "删除一条内容数据",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "deleteContentMetric");
      await ctx.db<typeof schema>().delete(schema.contentMetrics).where(eq(schema.contentMetrics.id, args.id));
      ctx.invalidateQueries();
      return done(args.id, "内容数据已删除");
    },
  }),

dailyRun: defineAction({
description: "每日自动运行：生成机器人今日清单、按计划联网扫描采集任务、账号健康与异常巡检、生成每日汇总报告并推送站内通知。系统每天定时自动执行，也可手动点「立即运行今日自动化」。",
request: z.object({ sessionToken: tokenField, force: z.boolean().default(false)}),
response: ok,
async handler(ctx, args) {
// 定时任务没有登录会话：无令牌时只允许每天跑一次（以当日日报为准），防止被反复触发；
// 手动运行带登录令牌，走正常权限校验，可强制重跑。
let manual = false;
if (args.sessionToken) { await guard(ctx, args, "dailyRun"); manual = true;}
const db = ctx.db<typeof schema>();
const today = new Date().toISOString().slice(0, 10);
const existingReports = await db.select().from(schema.dailyReports);
const todayReport = existingReports.find((r) => r.reportDate === today);
if (!manual && todayReport) {
return done(0, `今日自动化已运行过（${today} 日报已生成），明天再自动运行`);
}
const robotAdded = await buildRobotDaily(ctx);
const wfRun = await runWorkflowEngine(ctx);
// 按计划扫描到期的采集任务（每日/每周且今天还没扫过），最多 3 个，避免一次跑太久
const colTasks = await db.select().from(schema.collectionTasks);
let scannedTasks = 0, scannedAdded = 0;
for (const task of colTasks.filter((x) => x.status!== "已暂停" && x.schedule!== "手动"
&&!x.lastRunAt.startsWith(today)).slice(0, 3)) {
try {
const r = await scanCollectionTask(ctx, task.id);
scannedTasks++; scannedAdded += r.added;
} catch { /* 单个任务扫描失败不中断每日运行，日报里会体现结果池变化 */}
}
const [prods, msgs, leads, pubs, inbox, orders, afterSales, accounts, rWork, colResults] = await Promise.all([
db.select().from(schema.products), db.select().from(schema.messages), db.select().from(schema.leads),
db.select().from(schema.publishItems), db.select().from(schema.emailInbox), db.select().from(schema.orders),
db.select().from(schema.afterSales), db.select().from(schema.platformAccounts),
db.select().from(schema.robotWorkItems), db.select().from(schema.collectionResults),
]);
const handoffs = msgs.filter((m) => m.status === "转人工").length;
const leadDue = leads.filter((l) => l.nextDate && l.nextDate <= today && !["已拒绝", "勿联系", "已成交"].includes(l.status)).length;
const pubDue = pubs.filter((x) => x.scheduledAt && x.scheduledAt.slice(0, 10) <= today && x.status!== "已发布（人工确认）").length;
const mailPending = inbox.filter((x) => ["待处理", "转人工"].includes(x.status)).length;
const orderPendingPay = orders.filter((o) => o.status === "待付款").length;
const orderToShip = orders.filter((o) => o.status === "已付款").length;
const afterPending = afterSales.filter((x) => ["待处理", "处理中"].includes(x.status)).length;
const lowStock = prods.filter((x) => x.status === "在售" && x.stock <= 10).length;
const healthRisk = accounts.filter((a) => ["警告", "限流", "封禁风险"].includes(a.healthStatus)).length;
const robotPending = rWork.filter((x) => x.workDate === today && ["待执行", "待人工确认", "转人工"].includes(x.status)).length;
const decisionNew = colResults.filter((r) => r.decisionScore >= 90 && r.status === "待核实").length;
const metricSnaps = await db.select().from(schema.metricSnapshots);
const latestByAccount = new Map<string, typeof metricSnaps[number]>();
for (const x of metricSnaps.sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate))) {
latestByAccount.set(`${x.platformName}|${x.accountName}`, x);
}
const totalFollowers = [...latestByAccount.values()].reduce((sum, x) => sum + x.followers, 0);
const todayNewFollowers = metricSnaps.filter((x) => x.snapshotDate === today).reduce((sum, x) => sum + x.newFollowers, 0);
const todayViews = metricSnaps.filter((x) => x.snapshotDate === today).reduce((sum, x) => sum + x.views, 0);
const revenue = money(orders.filter((o) => ["已付款", "已发货", "已完成"].includes(o.status)).reduce((sum, o) => sum + o.total, 0));
const lines = [
`机器人今日清单新增 ${robotAdded} 项，待处理 ${robotPending} 项。`,
`全自动工作流：自动推进 ${wfRun.advanced} 条，超时卡住转人工 ${wfRun.stuck} 条；待人工确认/待连接的停在原地等处理，不假装完成。`,
scannedTasks? `信息采集：自动扫描 ${scannedTasks} 个任务，新增 ${scannedAdded} 条公开渠道结果，待核实决策人共 ${decisionNew} 位。`: `信息采集：今日无到期扫描任务，待核实决策人共 ${decisionNew} 位。`,
`客服：转人工 ${handoffs} 条，待处理邮件 ${mailPending} 封。`,
`线索：到期跟进 ${leadDue} 条。发布：到期未发布 ${pubDue} 条。`,
`订单：待付款 ${orderPendingPay} 个，待发货 ${orderToShip} 个，售后待处理 ${afterPending} 个，累计已付订单额 ${revenue}。`,
`库存：低库存/缺货在售商品 ${lowStock} 款。账号健康风险 ${healthRisk} 个。`,
metricSnaps.length? `数据监控：全平台粉丝共 ${totalFollowers}，今日新增 ${todayNewFollowers}，今日播放/曝光 ${todayViews}（来源：手动录入/CSV导入，官方接口接通后自动同步）。`: "数据监控：还没有粉丝数据快照，去数据监控中心录入或导入 CSV，日报会自动带上粉丝增长。",
"先处理顺序：转人工和售后 → 待发货 → 到期线索 → 到期发布 → 机器人清单逐项确认。",
];
const body = lines.join("\n");
if (todayReport) {
await db.update(schema.dailyReports).set({ title: `${today} 每日汇总`, body}).where(eq(schema.dailyReports.id, todayReport.id));
} else {
await db.insert(schema.dailyReports).values({
reportDate: today, title: `${today} 每日汇总`, body,
metricsJson: JSON.stringify({ robotAdded, robotPending, handoffs, leadDue, pubDue, mailPending, orderPendingPay, orderToShip, afterPending, lowStock, healthRisk, scannedTasks, scannedAdded, decisionNew, revenue}),
});
}
let notif = 0;
const push = async (kind: string, title: string, text: string, viewKey: string, key: string) => {
if (await notifyOnce(ctx, kind, title, text, viewKey, `${today}-${key}`)) notif++;
};
await push("日报", `${today} 每日汇总已生成`, body, "summary", "daily-report");
if (handoffs) await push("转人工", `${handoffs} 条对话转人工待处理`, "去统一收件箱接手，处理完客户不会等太久。", "chat", "handoff");
if (orderToShip) await push("订单", `${orderToShip} 个已付款订单待发货`, "去订单售后填物流单号并标记已发货。", "orders", "to-ship");
if (afterPending) await push("售后", `${afterPending} 个售后工单待处理`, "售后拖久了容易差评和投诉，先处理。", "orders", "after-sale");
if (leadDue) await push("线索", `${leadDue} 条线索到了跟进日期`, "去线索决策人或机器人清单按批次跟进。", "leads", "lead-due");
if (pubDue) await push("发布", `${pubDue} 条内容到期未发布`, "去统一发布队列确认发布并回填链接。", "publish", "pub-due");
if (healthRisk) await push("账号风险", `${healthRisk} 个账号健康有风险`, "暂停这些账号的自动化，人工检查平台通知。", "channels", "health");
if (lowStock) await push("库存", `${lowStock} 款在售商品低库存/缺货`, "去商品中心补库存或下架，避免卖了没货。", "products", "low-stock");
await audit(ctx, "每日自动运行", `${manual? "手动": "定时"}：机器人+${robotAdded}，扫描任务 ${scannedTasks}，通知 ${notif}`);
ctx.invalidateQueries();
return done(robotAdded, `今日自动化已运行：机器人清单新增 ${robotAdded} 项${scannedTasks? `，采集扫描 ${scannedTasks} 个任务新增 ${scannedAdded} 条`: ""}，每日汇总已生成，推送 ${notif} 条站内通知。先看通知中心和每日汇总`);
},
}),


  convertLeadToCustomer: defineAction({
    description: "把一条线索一键转为客户档案（公司/联系人、平台、品类、国家、语言、邮箱电话职位自动带入，不重复填写），之后可在统一收件箱读历史回复、建订单。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "convertLeadToCustomer");
      const db = ctx.db<typeof schema>();
      const [lead] = await db.select().from(schema.leads).where(eq(schema.leads.id, args.id));
      if (!lead) throw new Error("线索不存在");
      const name = lead.contactName || lead.company;
      if (!name) throw new Error("线索没有公司或联系人名称，先补全再转客户");
      const custs = await db.select().from(schema.customers);
      const existing = custs.find((c) => c.name.toLowerCase() === name.toLowerCase()
        || (lead.company && c.name.toLowerCase() === lead.company.toLowerCase()));
      if (existing) {
        ctx.invalidateQueries();
        return done(existing.id, `客户档案已存在：「${existing.name}」，去统一收件箱继续对话，不要重复建档`);
      }
      const [row] = await db.insert(schema.customers).values({
        name, platform: lead.platformName || "其他", handle: lead.email || lead.phone,
        categoryName: lead.categoryName, country: lead.country, language: lead.language,
        notes: [`由线索转化：${lead.company}`, lead.roleTitle && `职位 ${lead.roleTitle}`,
          lead.email && `邮箱 ${lead.email}`, lead.phone && `电话 ${lead.phone}`,
          lead.website && `官网 ${lead.website}`, lead.notes].filter(Boolean).join("；"),
        status: "跟进中",
      }).returning();
      await db.update(schema.leads).set({ status: "已联系", updatedAt: new Date() }).where(eq(schema.leads.id, lead.id));
      await audit(ctx, "线索转客户", `${name}（${lead.company}）`);
      ctx.invalidateQueries();
      return done(row?.id ?? 0, `已转为客户档案「${name}」，资料自动带入。下一步：去统一收件箱粘贴他的消息，AI 读历史生成回复草稿`);
    },
  }),

  getComments: defineAction({
    description: "评论中心：读取小红书等平台的评论列表，按状态筛选，供人工确认后再回评。",
    request: z.object({ sessionToken: tokenField, status: s(20) }),
    response: z.object({ ok: z.literal(true), comments: z.array(z.any()) }),
    async handler(ctx, args) {
      await guard(ctx, args, "getState");
      const db = ctx.db<typeof schema>();
      let rows = await db.select().from(schema.comments);
      if (args.status) rows = rows.filter((r) => r.status === args.status);
      rows = rows.sort((a, b) => b.id - a.id).slice(0, 200);
      return { ok: true as const, comments: rows };
    },
  }),

  draftComment: defineAction({
    description: "为一条公开评论生成回复草稿：只回应问题并引导私信，公开评论里绝不报价、不承诺时效。",
    request: z.object({ sessionToken: tokenField, id: z.number().int() }),
    response: z.object({ ok: z.literal(true), draft: z.string() }),
    async handler(ctx, args) {
      await guard(ctx, args, "generateReply");
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.comments).where(eq(schema.comments.id, args.id));
      if (!row) throw new Error("评论不存在");
      const prods = (await db.select().from(schema.products)).filter((p) => p.status === "在售").slice(0, 8);
      const facts = prods.map((p) => `- ${p.name}（${p.specs}；卖点：${p.sellingPoints}）`).join("\n") || "（暂无商品资料）";
      const out = await ctx.inference.complete(
        [
          "你是小红书店铺的公开评论回复助手。",
          "硬规则：公开评论里绝不报价、绝不写具体金额、绝不承诺发货时效、绝不引导站外交易；只回答问题并用一句自然的话引导私信关键词「价格」。",
          `评论内容：${row.content}`,
          `作品：${row.postTitle || "（未知）"}`,
          `商品资料（仅供理解，不要报价格）：\n${facts}`,
          "语气像店主本人，口语化，1-2 句、不超过 60 字。",
          '只输出 JSON 对象，格式必须严格为 {"reply":"这里放评论回复"}；不要输出 Markdown 代码块、解释或其他字段。',
        ].join("\n"),
        { schema: z.object({ reply: z.string().min(2).max(200) }), timeout_secs: 45 },
      );
      const draft = out.reply.trim();
      if (/\d+\s*(元|块|美元|USD|\$)/i.test(draft)) throw new Error("AI 草稿里出现了价格，已拦截，请重试");
      await db.update(schema.comments).set({ draft, updatedAt: new Date().toISOString() }).where(eq(schema.comments.id, args.id));
      return { ok: true as const, draft };
    },
  }),

  updateComment: defineAction({
    description: "更新评论状态、草稿或实际回复内容；回评由本机浏览器会话执行，服务端只记录结果。",
    request: z.object({ sessionToken: tokenField, id: z.number().int(), status: s(20), draft: s(300), replyText: s(300), replyStatus: s(20) }),
    response: ok,
    async handler(ctx, args) {
      await guard(ctx, args, "generateReply");
      const db = ctx.db<typeof schema>();
      const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() };
      for (const k of ["status", "draft", "replyText", "replyStatus"] as const) {
        if (args[k]) patch[k] = args[k];
      }
      await db.update(schema.comments).set(patch).where(eq(schema.comments.id, args.id));
      return done(args.id, "评论状态已更新");
    },
  }),
} satisfies ActionsModule;
