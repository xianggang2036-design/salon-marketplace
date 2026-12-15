import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, bytesToBase64 } from "./sdk-client";
import {
Activity, AlertTriangle, ArrowRight, BarChart3, Bell, Bot, Brain, CalendarClock, CheckCircle2, CircleDollarSign,
ClipboardList, Copy, Download, Eye, Globe2, Heart, Inbox, KeyRound, LayoutDashboard, LogOut, Magnet, Mail, Megaphone,
MessageCircle, Package, Plus, Radar, Search, Send, ShieldCheck, ShoppingBag,
Sparkles, Tags, Target, Trash2, TrendingDown, TrendingUp, Upload, UserPlus, Users, Video, Wallet, X
} from "lucide-react";
import { actionFields } from "./fields";
import type { Actions } from "../../server/src/actions";
import { api, TOKEN_KEY, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Product = State["products"][number];
type Category = State["categories"][number];
type Lead = State["leads"][number];
type PublishItem = State["publishItems"][number];
type Task = State["tasks"][number];
type Provider = State["providers"][number];
type Member = State["members"][number];
type Platform = State["platforms"][number];
type PlatformAccount = State["platformAccounts"][number];
type CreativeAsset = State["creativeAssets"][number];
type EmailContact = State["emailContacts"][number];
type EmailCampaign = State["emailCampaigns"][number];
type CollectionResult = State["collectionResults"][number];
type RobotRule = State["robotRules"][number];
type RobotWorkItem = State["robotWorkItems"][number];
type Order = State["orders"][number];
type AfterSale = State["afterSales"][number];
type FinanceEntry = State["financeEntries"][number];
type AdCampaign = State["adCampaigns"][number];
type PromoLink = State["promoLinks"][number];
type AgentNote = State["agentNotes"][number];

const EXECUTION_MODES = ["官方接口", "Ego浏览器", "Chrome/Edge浏览器", "云端浏览器", "内置真机", "云手机", "人工操作"];
const CONNECTION_STATUSES = ["待授权", "待审核", "待设备", "人工确认", "已配置"];
const PUBLISH_STATUSES = ["待授权", "待审核", "待设备", "人工确认", "待发布", "已发布（人工确认）"];
const connTone = (x: string) => x === "已配置" ? "green" as const : x === "人工确认" ? "blue" as const : "amber" as const;

const ROLES = ["老板", "运营", "客服", "财务", "只读"];
// 每个模块一个专属色（侧栏图标、当前页高亮、页头图标、手机菜单共用），颜色分明、一眼定位
const VIEWS = [
  { key: "summary", label: "老板工作台", icon: LayoutDashboard, color: "#4f46e5", color2: "#7c3aed", group: "经营总览", desc: "流水线进度、异常待办、每日汇总，只看这一页也能管全盘" },
  { key: "monitor", label: "数据监控中心", icon: Radar, color: "#0369a1", color2: "#06b6d4", group: "经营总览", desc: "每平台每账号的粉丝、播放、互动、咨询、订单与收入" },
  { key: "analytics", label: "数据复盘", icon: BarChart3, color: "#7c3aed", color2: "#c026d3", group: "经营总览", desc: "转化漏斗、品类与平台表现、客户分层与复购" },
  { key: "notifications", label: "通知中心", icon: Bell, color: "#d97706", color2: "#f59e0b", group: "经营总览", desc: "异常提醒、每日汇总和系统通知集中在这里" },
  { key: "products", label: "商品中心", icon: Package, color: "#0f766e", color2: "#14b8a6", group: "商品与内容", desc: "品类、商品、价格底价、库存，全部可自定义" },
  { key: "creative", label: "AI创作中心", icon: Sparkles, color: "#db2777", color2: "#f472b6", group: "商品与内容", desc: "文案、图片、视频脚本一键生成，防错检查后送发布" },
  { key: "publish", label: "统一发布队列", icon: Video, color: "#e11d48", color2: "#fb7185", group: "商品与内容", desc: "一条内容适配多平台排期，发布状态一目了然" },
  { key: "channels", label: "全平台渠道", icon: Globe2, color: "#2563eb", color2: "#38bdf8", group: "商品与内容", desc: "16 个内置平台加自定义平台，账号绑定与健康巡检" },
  { key: "chat", label: "统一收件箱", icon: Inbox, color: "#0891b2", color2: "#22d3ee", group: "客户与销售", desc: "读客户历史再回复，底价自动拦截，敏感转人工" },
  { key: "leads", label: "线索决策人", icon: Users, color: "#059669", color2: "#34d399", group: "客户与销售", desc: "只留能拍板的决策人，自动评分分批跟进" },
  { key: "collect", label: "信息采集", icon: Radar, color: "#65a30d", color2: "#a3e635", group: "客户与销售", desc: "联网扫描公开渠道，核实后筛决策人进线索池" },
  { key: "robot", label: "机器人引流销售", icon: Magnet, color: "#ea580c", color2: "#fb923c", group: "客户与销售", desc: "引流规则、销售序列、今日工作清单自动生成" },
  { key: "email", label: "邮件中心", icon: Mail, color: "#0284c7", color2: "#38bdf8", group: "客户与销售", desc: "订阅联系人、群发活动、客服邮件 AI 草稿" },
  { key: "automation", label: "自动回复引流总控", icon: Bot, color: "#9333ea", color2: "#c084fc", group: "客户与销售", desc: "主动/被动/私信/评论/邮件各通道的自动化开关" },
  { key: "orders", label: "订单售后", icon: ShoppingBag, color: "#dc2626", color2: "#f87171", group: "成交与财务", desc: "建单收款扣库存、发货物流、售后退款防重复" },
  { key: "finance", label: "财务对账", icon: Wallet, color: "#15803d", color2: "#4ade80", group: "成交与财务", desc: "收入支出、应收实收对账、按品类平台看利润" },
  { key: "ads", label: "广告与推广", icon: Megaphone, color: "#c026d3", color2: "#e879f9", group: "成交与财务", desc: "广告计划、推广链接与追踪码，算清投产比" },
  { key: "workflow", label: "全自动工作流", icon: CalendarClock, color: "#4f46e5", color2: "#818cf8", group: "智能体与系统", desc: "任务自动推进、失败重试、卡住转人工、全程日志" },
  { key: "tasks", label: "Agent任务", icon: Bot, color: "#0d9488", color2: "#2dd4bf", group: "智能体与系统", desc: "给智能体派活：目标、负责人、审批与结果回填" },
  { key: "memory", label: "智能体记忆", icon: Brain, color: "#be185d", color2: "#fb7185", group: "智能体与系统", desc: "话术、规则、经验沉淀，回复和创作自动引用" },
  { key: "providers", label: "AI接口池", icon: KeyRound, color: "#b45309", color2: "#fbbf24", group: "智能体与系统", desc: "多服务商多密钥轮换，内置 AI 已可用不用填" },
  { key: "members", label: "账号权限", icon: ShieldCheck, color: "#334155", color2: "#64748b", group: "智能体与系统", desc: "老板、运营、客服、财务、只读，服务端校验" },
  { key: "status", label: "功能总清单", icon: ClipboardList, color: "#475569", color2: "#94a3b8", group: "智能体与系统", desc: "每项功能真实状态：已可用、待审核、待配置" },
] as const;
const VIEW_GROUPS = ["经营总览", "商品与内容", "客户与销售", "成交与财务", "智能体与系统"] as const;
type ViewKey = (typeof VIEWS)[number]["key"];
// 跨模块带入：点「下一步」时把商品/客户/订单等资料带到目标页表单，不重复填写
type Intent = {
  customerId?: number; productId?: number; customerName?: string; productName?: string;
  platform?: string; categoryName?: string; title?: string; notes?: string; tab?: string; search?: string;
};
type Go = (v: ViewKey, intent?: Intent) => void;
function readIntent(): Intent {
  try {
    const raw = localStorage.getItem("kefu-intent");
    localStorage.removeItem("kefu-intent");
    return raw ? JSON.parse(raw) as Intent : {};
  } catch { return {}; }
}

const inputCls = "w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)] outline-none transition placeholder:text-[var(--dim)]/70 focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:ring-[3px] focus:ring-[var(--accent)]/25";
const btnCls = "inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[linear-gradient(135deg,#4f46e5,#7c3aed)] px-3.5 py-2 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_#4f46e5] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50 disabled:shadow-none";
const ghostCls = "inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--text)] shadow-sm transition hover:border-[var(--accent)] hover:bg-[var(--accent)]/8 hover:text-[var(--accent-strong)] active:scale-[0.98] disabled:opacity-50";
const cardCls = "rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-card)]";

// 数据小方格：每种指标一个色（浅底+色条+图标芯片），全站共用一套
type TileTone = "teal" | "blue" | "cyan" | "violet" | "emerald" | "amber" | "orange" | "rose" | "pink" | "slate";
const TILE_TONES: TileTone[] = ["teal", "blue", "violet", "cyan", "emerald", "pink", "orange", "amber"];
function StatTile({ label, value, sub, tone = "teal", icon: Icon, onClick, alert }: {
  label: string; value: ReactNode; sub?: ReactNode; tone?: TileTone;
  icon?: typeof Users; onClick?: () => void; alert?: boolean;
}) {
  const inner = (
    <>
      <span className="flex items-center gap-2">
        {Icon && <span className="tile-chip"><Icon size={16} /></span>}
        <span className="tile-label min-w-0 flex-1 truncate text-[13px] font-semibold">{label}</span>
        {alert && <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold leading-none text-red-600 shadow">待处理</span>}
        {onClick && <ArrowRight size={14} className="tile-arrow shrink-0" />}
      </span>
      <span className="tile-value num mt-2 block truncate text-[30px] font-extrabold leading-9">{value}</span>
      {sub !== undefined && sub !== "" && <span className="tile-sub mt-0.5 block text-xs font-medium leading-5">{sub}</span>}
    </>
  );
  const cls = `tile tone-${alert ? "amber" : tone} block w-full p-3.5 pl-4`;
  return onClick
    ? <button type="button" className={cls} onClick={onClick}>{inner}</button>
    : <div className={cls}>{inner}</div>;
}
function MiniTile({ label, value, sub, tone = "teal", icon: Icon, trend }: {
  label: string; value: ReactNode; sub?: ReactNode; tone?: TileTone;
  icon?: typeof Users; trend?: "up" | "down" | "";
}) {
  return (
    <div className={`tile tone-${tone} px-3 py-2.5 pl-3.5`}>
      <p className="tile-label flex items-center gap-1 text-xs font-semibold">
        {Icon && <Icon size={13} className="tile-arrow shrink-0" />}
        <span className="truncate">{label}</span>
      </p>
      <p className="tile-value num mt-0.5 truncate text-[22px] font-extrabold leading-7">{value}</p>
      {sub ? (
        <p className="mt-1">
          <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-4 ${trend ? "bg-black/28 text-white" : "tile-sub"}`}>
            {trend === "up" && <TrendingUp size={12} />}{trend === "down" && <TrendingDown size={12} />}{sub}
          </span>
        </p>
      ) : null}
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-[var(--dim)]">{hint}</span>}
    </label>
  );
}

function Badge({ text, tone = "gray" }: { text: string; tone?: "gray" | "green" | "amber" | "red" | "blue" | "violet" }) {
  const tones: Record<string, string> = {
    gray: "bg-slate-500/18 text-slate-700 ring-slate-500/35 dark:text-slate-200",
    green: "bg-emerald-500/20 text-emerald-800 ring-emerald-500/40 dark:text-emerald-200",
    amber: "bg-amber-500/22 text-amber-800 ring-amber-500/45 dark:text-amber-200",
    red: "bg-rose-500/18 text-rose-800 ring-rose-500/40 dark:text-rose-200",
    blue: "bg-sky-500/20 text-sky-800 ring-sky-500/40 dark:text-sky-200",
    violet: "bg-violet-500/18 text-violet-800 ring-violet-500/40 dark:text-violet-200",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${tones[tone]}`}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />{text}
    </span>
  );
}

function Empty({ title, desc, action }: { title: string; desc: string; action?: ReactNode }) {
  return (
    <div className="rounded-[18px] border-2 border-dashed border-[var(--accent)]/35 bg-[linear-gradient(135deg,color-mix(in_srgb,var(--accent)_7%,transparent),color-mix(in_srgb,var(--accent-2)_10%,transparent))] px-4 py-10 text-center">
      <p className="text-base font-bold text-[var(--text)]">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--dim)]">{desc}</p>
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

function DeleteBtn({ label, onDelete, disabled, title }: { label: string; onDelete: () => void; disabled?: boolean; title?: string }) {
  const [confirm, setConfirm] = useState(false);
  if (confirm) {
    return (
      <span className="inline-flex gap-1">
        <button type="button" aria-label={`确认删除${label}`} disabled={disabled} title={title}
          className="min-h-9 rounded-lg bg-red-600 px-2.5 text-xs font-medium text-white disabled:opacity-50"
          onClick={() => { onDelete(); setConfirm(false); }}>确认删除</button>
        <button type="button" aria-label="取消删除" className="min-h-9 rounded-lg border border-[var(--border)] px-2.5 text-xs" onClick={() => setConfirm(false)}>取消</button>
      </span>
    );
  }
  return (
    <button type="button" aria-label={`删除${label}`} disabled={disabled} title={title ?? (disabled ? "当前不可用" : `删除${label}，点击后需二次确认`)}
      className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-red-300 bg-red-500/10 px-2.5 text-xs font-semibold text-red-700 transition hover:bg-red-500/20 dark:border-red-500/40 dark:text-red-300 disabled:opacity-50"
      onClick={() => setConfirm(true)}>
      <Trash2 size={14} />删除
    </button>
  );
}

// 会话失效时清掉本机令牌并回到登录页，避免点了没反应
function handleSessionExpired(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : "";
  if (msg.includes("请先登录")) {
    localStorage.removeItem(TOKEN_KEY);
    window.setTimeout(() => window.location.reload(), 600);
    return true;
  }
  return false;
}

// ---------- CSV / JSON 导入 ----------
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cell += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  const [header, ...body] = rows;
  if (!header) return [];
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

function parseImport(text: string): Record<string, unknown>[] {
  const t = text.trim();
  if (!t) return [];
  if (t.startsWith("[") || t.startsWith("{")) {
    const v = JSON.parse(t) as unknown;
    const arr = Array.isArray(v) ? v : [v];
    return arr.filter((x): x is Record<string, unknown> => !!x && typeof x === "object");
  }
  return parseCsv(t);
}

function pick(row: Record<string, unknown>, aliases: string[]): string {
  for (const a of aliases) {
    const v = row[a];
    if (v !== undefined && v !== null && String(v).trim()) return String(v).trim();
  }
  return "";
}
function pickNum(row: Record<string, unknown>, aliases: string[]): number {
  const n = Number(pick(row, aliases).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function downloadCsv(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function ImportBox({ title, templateName, template, onImport, busy }: {
  title: string; templateName: string; template: string;
  onImport: (rows: Record<string, unknown>[]) => void; busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const run = (raw: string) => {
    try {
      const rows = parseImport(raw);
      if (!rows.length) { setErr("没有解析到数据，请检查内容或先下载模板对照表头"); return; }
      setErr(""); onImport(rows);
    } catch { setErr("解析失败：请确认是正确的 CSV 或 JSON 格式"); }
  };
  if (!open) {
    return (
      <button type="button" className={ghostCls} onClick={() => setOpen(true)}>
        <Upload size={15} />{title}
      </button>
    );
  }
  return (
    <div className={`${cardCls} w-full`}>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-semibold">{title}（CSV / JSON）</p>
        <button type="button" aria-label="关闭导入" className="p-1" onClick={() => setOpen(false)}><X size={16} /></button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={ghostCls} onClick={() => downloadCsv(templateName, template)}>
          <Download size={15} />下载导入模板
        </button>
        <label className={`${ghostCls} cursor-pointer`}>
          <Upload size={15} />选择文件
          <input type="file" accept=".csv,.json,.txt" className="hidden" aria-label="选择导入文件"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(run); }} />
        </label>
      </div>
      <textarea aria-label="粘贴导入内容" className={`${inputCls} mt-3 min-h-24`} value={text}
        onChange={(e) => setText(e.target.value)} placeholder="也可以把 CSV 或 JSON 内容直接粘贴到这里" />
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
      <button type="button" className={`${btnCls} mt-3`} disabled={busy || !text.trim()} onClick={() => run(text)}>
        开始导入
      </button>
    </div>
  );
}

// ---------- 登录门（真登录：服务端校验用户名密码与会话） ----------
function AuthGate({ needsSetup, onDone }: { needsSetup: boolean; onDone: () => void }) {
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (needsSetup && !name.trim()) { setErr("请填写你的姓名或称呼"); return; }
    if (!username.trim()) { setErr("请填写用户名"); return; }
    if (!password) { setErr("请填写密码"); return; }
    if (needsSetup && password.length < 8) { setErr("密码至少 8 位"); return; }
    if (needsSetup && password !== confirm) { setErr("两次输入的密码不一致"); return; }
    setErr(""); setBusy(true);
    try {
      const r = needsSetup
        ? await api.setupOwner({ name: name.trim(), username: username.trim(), password })
        : await api.login({ username: username.trim(), password });
      localStorage.setItem(TOKEN_KEY, r.token);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "登录失败，请重试");
    } finally { setBusy(false); }
  };
  return (
    <div className="auth-bg flex min-h-screen items-center justify-center px-4 py-10 text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="#141238" />
      <section className={`${cardCls} relative w-full max-w-md overflow-hidden p-6 pt-6 shadow-[var(--shadow-pop)]`}>
        <span aria-hidden className="absolute inset-x-0 top-0 h-2 bg-[linear-gradient(90deg,#4f46e5,#0891b2,#059669,#d97706,#db2777)]" />
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#4f46e5,#0891b2)] text-white shadow-[0_10px_20px_-8px_#4f46e5]">
            <Bot size={26} />
          </span>
          <div className="min-w-0">
            <p className="text-base font-extrabold leading-6">专业客服系统</p>
            <p className="text-xs font-medium text-[var(--dim)]">全自动营销 · 真实版</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5" aria-hidden>
          {([["商品", "#0f766e"], ["AI创作", "#db2777"], ["多平台发布", "#e11d48"], ["智能客服", "#0891b2"], ["订单财务", "#15803d"], ["数据监控", "#0369a1"]] as [string, string][]).map(([t, c]) => (
            <span key={t} className="rounded-full px-2.5 py-1 text-[11px] font-bold text-white" style={{ background: c }}>{t}</span>
          ))}
        </div>
        <h1 className="mt-4 text-2xl font-extrabold">{needsSetup ? "首次使用：创建老板账号" : "登录"}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--dim)]">
          {needsSetup
            ? "这是你自己的系统。先创建老板账号（用户名 + 密码），之后员工账号由你在「账号权限」里开通。密码只以加密哈希保存在服务端，页面不显示明文。"
            : "用老板或员工账号登录。登录后全部功能菜单完整显示；底价只有老板能看，权限由服务端校验。"}
        </p>
        <div className="mt-4 space-y-3">
          {needsSetup && (
            <Field label="你的姓名 / 称呼 *">
              <input aria-label="姓名" {...FIELDS.setupOwner.name} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="如：Hu" />
            </Field>
          )}
          <Field label="用户名 *">
            <input aria-label="用户名" {...FIELDS.setupOwner.username} autoComplete="username" className={inputCls} value={username}
              onChange={(e) => setUsername(e.target.value)} placeholder="字母、数字或 _ . -" />
          </Field>
          <Field label="密码 *">
            <input aria-label="密码" {...FIELDS.setupOwner.password} type="password" autoComplete={needsSetup ? "new-password" : "current-password"}
              className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
              placeholder={needsSetup ? "至少 8 位，请记牢" : "输入密码"} />
          </Field>
          {needsSetup && (
            <Field label="再次输入密码 *">
              <input aria-label="确认密码" type="password" autoComplete="new-password" className={inputCls} value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void submit(); }} />
            </Field>
          )}
          {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
          <button type="button" className={`${btnCls} w-full justify-center`} disabled={busy} onClick={() => void submit()}>
            {busy ? "处理中…" : needsSetup ? "创建老板账号并进入系统" : "登录进入系统"}
          </button>
          <p className="text-xs leading-5 text-[var(--dim)]">
            登录状态保存在本机浏览器 30 天，刷新不用重新登录；退出登录、改密码、停用账号后旧登录立即失效。
          </p>
        </div>
      </section>
    </div>
  );
}

// 操作成功后的下一步引导：按结果文案给出流水线下一步入口
function noticeNextSteps(notice: string): [string, ViewKey][] {
  if (/工作流|待连接|重试/.test(notice)) return [["去全自动工作流", "workflow"], ["回老板工作台", "summary"]];
  if (/数据快照|CSV|粉丝|内容数据/.test(notice)) return [["看数据监控", "monitor"], ["看数据复盘", "analytics"]];
  if (/订单|已付款|待发货|物流/.test(notice)) return [["去订单发货", "orders"], ["看财务", "finance"], ["回工作台", "summary"]];
  if (/售后|退款/.test(notice)) return [["处理售后", "orders"], ["看财务", "finance"]];
  if (/素材|文案|生图|Muse 制作|发布队列/.test(notice)) return [["送发布队列", "publish"], ["继续创作", "creative"]];
  if (/回复草稿|转人工|客户档案|对话/.test(notice)) return [["去收件箱确认发送", "chat"], ["给客户建订单", "orders"]];
  if (/线索|决策人|采集|扫描/.test(notice)) return [["线索分批跟进", "leads"], ["机器人今日清单", "robot"]];
  if (/商品|品类/.test(notice)) return [["去 AI 创作", "creative"], ["去发布队列", "publish"]];
  if (/自动化|日报|通知/.test(notice)) return [["看通知中心", "notifications"], ["机器人清单", "robot"]];
  if (/广告|推广|追踪码/.test(notice)) return [["看数据复盘", "analytics"], ["广告与推广", "ads"]];
  if (/财务|对账|流水/.test(notice)) return [["财务对账", "finance"], ["数据复盘", "analytics"]];
  if (/记忆|技能|规则/.test(notice)) return [["去收件箱试 AI 回复", "chat"], ["AI 创作", "creative"]];
  return [["回老板工作台", "summary"]];
}

// ---------- 主壳 ----------
export function App() {
  const [view, setViewState] = useState<ViewKey>(() => {
    const saved = localStorage.getItem("kefu-view") as ViewKey | null;
    return saved && VIEWS.some((v) => v.key === saved) ? saved : "summary";
  });
  const setView = (v: ViewKey) => { setViewState(v); localStorage.setItem("kefu-view", v); };
  const [intentNonce, setIntentNonce] = useState(0);
  const go: Go = (v, intent) => {
    if (intent) { localStorage.setItem("kefu-intent", JSON.stringify(intent)); setIntentNonce((n) => n + 1); }
    setView(v);
  };
  const [globalSearch, setGlobalSearch] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const queryClient = useQueryClient();
  const auth = useQuery({ queryKey: ["auth"], queryFn: () => api.authStatus({}) });
  const user = auth.data?.user ?? null;
  const role = user?.role ?? "";
  const state = useQuery({
    queryKey: ["state", user?.id ?? 0],
    queryFn: () => api.getState({}),
    enabled: !!user,
  });
  const data = state.data;
  // 各模块可写范围与服务端校验一致；菜单对所有登录角色完整显示，不藏功能
  const canWriteOps = role === "老板" || role === "运营";
  const canWriteChat = canWriteOps || role === "客服";
  const canWriteOrders = canWriteChat || role === "财务";
  const canWriteFinance = canWriteOps || role === "财务";

  const act = useMutation({
    mutationFn: async (fn: () => Promise<{ message: string }>) => fn(),
    onSuccess: (r) => { setNotice(r.message); setError(""); },
    onError: (e) => {
      const msg = e instanceof Error ? e.message : "操作失败，请重试";
      setError(msg); setNotice("");
      if (msg.includes("请先登录")) {
        localStorage.removeItem(TOKEN_KEY);
        void queryClient.invalidateQueries({ queryKey: ["auth"] });
      }
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
  const run = (fn: () => Promise<{ message: string }>) => act.mutate(fn);
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ["state"] }); };
  const busy = act.isPending;
  const logout = async () => {
    try { await api.logout({}); } catch { /* 会话已失效也照常退出 */ }
    localStorage.removeItem(TOKEN_KEY);
    queryClient.clear();
    void queryClient.invalidateQueries({ queryKey: ["auth"] });
  };

  if (auth.isPending) {
    return <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-sm text-[var(--dim)]">正在确认登录状态…</div>;
  }
  if (auth.error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--bg)] px-4 text-center text-sm text-[var(--dim)]">
        <p>连接失败，请检查网络后重试。</p>
        <button type="button" className={btnCls} onClick={() => void auth.refetch()}>重新连接</button>
      </div>
    );
  }
  if (!user) {
    return <AuthGate needsSetup={!!auth.data?.needsSetup}
      onDone={() => { void queryClient.invalidateQueries({ queryKey: ["auth"] }); }} />;
  }
  const curView = VIEWS.find((v) => v.key === view) ?? VIEWS[0];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <div className="mx-auto flex max-w-7xl">
        {/* 桌面侧栏：全部功能菜单完整显示 */}
        <aside className="side-bg sticky top-0 hidden h-screen w-64 shrink-0 flex-col px-3 py-5 text-slate-200 shadow-[12px_0_32px_-18px_rgb(10_16_44/0.8)] md:flex">
          <div className="flex items-center gap-3 px-2 pb-4">
            <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#6366f1,#06b6d4)] text-white shadow-[0_10px_20px_-8px_#6366f1]">
              <Bot size={24} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[17px] font-extrabold leading-6 text-white">专业客服系统</p>
              <p className="text-[11px] font-medium tracking-wide text-cyan-300">全自动营销 · 真实可用版</p>
            </div>
          </div>
          <nav className="side-scroll flex flex-col gap-0.5 overflow-y-auto pr-1" aria-label="主菜单">
            {VIEW_GROUPS.map((g) => (
              <Fragment key={g}>
                <p className="px-3 pb-1 pt-3 text-[11px] font-bold tracking-[0.18em] text-slate-400">{g}</p>
                {VIEWS.filter((v) => v.group === g).map((v) => {
                  const active = view === v.key;
                  const badge = v.key === "chat" ? (data?.summary.handoffCount ?? 0)
                    : v.key === "notifications" ? (data?.summary.notificationUnread ?? 0)
                    : v.key === "orders" ? (data?.summary.orderToShip ?? 0) + (data?.summary.afterSalePending ?? 0)
                    : 0;
                  return (
                    <button key={v.key} type="button" onClick={() => setView(v.key)} aria-current={active ? "page" : undefined}
                      className={`flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 text-left text-sm transition ${active ? "font-bold text-white" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}
                      style={active ? { background: `linear-gradient(120deg, ${v.color}, ${v.color2})`, boxShadow: `0 10px 20px -10px ${v.color}` } : undefined}>
                      <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{ background: active ? "rgb(255 255 255 / 0.25)" : v.color }}>
                        <v.icon size={15} />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{v.label}</span>
                      {badge > 0 && (
                        <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${active ? "bg-white text-red-600" : "bg-red-500 text-white"}`}>{badge}</span>
                      )}
                    </button>
                  );
                })}
              </Fragment>
            ))}
          </nav>
          <div className="mt-3 flex items-center gap-2.5 rounded-2xl bg-white/8 px-3 py-2.5 ring-1 ring-white/10">
            <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#db2777,#f59e0b)] text-sm font-extrabold text-white">
              {user.name.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1 text-xs leading-5 text-slate-300">
              <p className="truncate font-semibold text-white">{user.name}（{role}）</p>
              <p className="truncate">{user.username}</p>
            </div>
            <button type="button" className="min-h-9 shrink-0 rounded-lg border border-white/25 px-2.5 text-xs font-medium text-slate-100 transition hover:bg-white/10" onClick={() => void logout()}>
              退出登录
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 pb-24 pt-4 md:px-6 md:pb-10">
          <div className="sticky top-3 z-20 mb-4 flex flex-wrap items-center gap-3 rounded-[18px] border border-[var(--border)] bg-[var(--surface)]/92 px-4 py-3 shadow-[var(--shadow-card)] backdrop-blur">
            <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white"
              style={{ background: `linear-gradient(135deg, ${curView.color}, ${curView.color2})`, boxShadow: `0 10px 20px -10px ${curView.color}` }}>
              <curView.icon size={22} />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-extrabold leading-7 tracking-wide">{curView.label}</h1>
              <p className="hidden max-w-md truncate text-xs text-[var(--dim)] lg:block">{curView.desc}</p>
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-1 text-sm text-[var(--dim)] sm:gap-2">
              <label className="relative hidden sm:block">
                <Search size={15} className="absolute left-2.5 top-2.5" />
                <input aria-label="全系统搜索" className={`${inputCls} w-52 pl-8`} placeholder="搜商品/客户/线索/订单…"
                  value={globalSearch} onChange={(e) => setGlobalSearch(e.target.value)} />
              </label>
              <span className="relative">
                <button type="button" aria-label="快捷新建" aria-expanded={quickOpen} className={`${btnCls} px-2.5 sm:px-3.5`}
                  onClick={() => setQuickOpen(!quickOpen)}>
                  <Plus size={15} /><span className="hidden sm:inline">快捷新建</span>
                </button>
                {quickOpen && (
                  <span className="absolute right-0 top-11 z-30 block w-44 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-[var(--shadow-pop)]">
                    {([
                      ["新商品", "products", {}], ["新品类", "products", { tab: "categories" }],
                      ["AI创作素材", "creative", {}], ["新客户", "chat", {}],
                      ["新线索", "leads", {}], ["采集任务", "collect", {}],
                      ["新订单", "orders", {}], ["售后工单", "orders", { tab: "after" }],
                      ["发布内容", "publish", {}], ["Agent任务", "tasks", {}],
                      ["财务流水", "finance", {}], ["广告计划", "ads", {}],
                      ["启动工作流", "workflow", {}], ["录入粉丝数据", "monitor", {}],
                    ] as [string, ViewKey, Intent][]).map(([label, v, intent]) => (
                      <button key={label} type="button"
                        className="block min-h-9 w-full rounded-xl px-2.5 text-left text-sm text-[var(--text)] transition hover:bg-[var(--accent)]/10 hover:text-[var(--accent-strong)]"
                        onClick={() => { setQuickOpen(false); go(v, intent); }}>
                        {label}
                      </button>
                    ))}
                  </span>
                )}
              </span>
              <button type="button" aria-label={`通知中心${data?.summary.notificationUnread ? `，${data.summary.notificationUnread} 条未读` : ""}`}
                className="relative min-h-9 rounded-xl border border-amber-300 bg-amber-500/15 px-2.5 text-amber-700 transition hover:bg-amber-500/25 dark:border-amber-500/40 dark:text-amber-300"
                onClick={() => setView("notifications")}>
                <Bell size={16} />
                {(data?.summary.notificationUnread ?? 0) > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 rounded-full bg-red-500 px-1 text-[10px] leading-4 text-white">{data?.summary.notificationUnread}</span>
                )}
              </button>
              <span className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-2)] p-1 text-sm font-medium text-[var(--text)] sm:py-1 sm:pl-1 sm:pr-3">
                <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#db2777,#f59e0b)] text-xs font-extrabold text-white">{user.name.slice(0, 1)}</span>
                <span className="hidden whitespace-nowrap sm:inline">{user.name} · {role}</span>
              </span>
              <button type="button" aria-label="退出登录" className={`${ghostCls} px-2.5 md:hidden`} onClick={() => void logout()}><LogOut size={15} /><span className="hidden sm:inline">退出登录</span></button>
            </div>
          </div>
          <label className="relative mb-3 block sm:hidden">
            <Search size={15} className="absolute left-2.5 top-2.5 text-[var(--dim)]" />
            <input aria-label="全系统搜索（手机）" className={`${inputCls} pl-8`} placeholder="搜商品/客户/线索/订单…"
              value={globalSearch} onChange={(e) => setGlobalSearch(e.target.value)} />
          </label>
          {role !== "老板" && (
            <p className="mb-3 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-sm font-medium text-amber-800 dark:text-amber-200">
              你以「{role}」账号登录：全部功能菜单可见，商品底价仅老板可见
              {role === "只读" ? "，你的角色只能查看、不能修改数据" : role === "财务" ? "，你可处理订单、售后与财务对账" : role === "客服" ? "，你可处理客户对话、订单与售后" : ""}。
              权限由服务端按账号校验。
            </p>
          )}
          {notice && (
            <div role="status" className="mb-3 rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-2 text-sm font-medium text-emerald-800 dark:text-emerald-200">
              <p className="flex items-center gap-1.5"><CheckCircle2 size={15} />{notice}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                <span>下一步：</span>
                {noticeNextSteps(notice).map(([label, v]) => (
                  <button key={label} type="button" className="rounded-full border border-emerald-600/40 px-2 py-0.5 font-medium"
                    onClick={() => go(v)}>{label}</button>
                ))}
                <button type="button" className="rounded-full px-2 py-0.5 underline" onClick={() => setNotice("")}>知道了</button>
              </p>
            </div>
          )}
          {error && <p role="alert" className="mb-3 flex items-center gap-1.5 rounded-xl border border-red-400/50 bg-red-500/15 px-3 py-2 text-sm font-medium text-red-800 dark:text-red-200"><AlertTriangle size={15} />{error}</p>}

          {data && globalSearch.trim() && (
            <GlobalSearch data={data} query={globalSearch.trim()} go={(v, intent) => { go(v, intent); setGlobalSearch(""); }} />
          )}
          {state.isPending && <p className="py-16 text-center text-sm text-[var(--dim)]">正在读取已保存的数据…</p>}
          {state.error && <p className="py-16 text-center text-sm text-red-600">数据读取失败，请刷新重试。</p>}
          <div key={`${view}-${intentNonce}`}>
          {data && view === "summary" && <SummaryView data={data} go={go} run={run} busy={busy} readOnly={!canWriteOps} />}
          {data && view === "channels" && <ChannelsView data={data} run={run} busy={busy} readOnly={!canWriteOps} go={go} refresh={refresh} role={role} />}
          {data && view === "products" && <ProductsView data={data} run={run} busy={busy} readOnly={!canWriteOps} isOwner={role === "老板"} go={go} />}
          {data && view === "chat" && <ChatView data={data} run={run} busy={busy} readOnly={!canWriteChat} go={go} />}
          {data && view === "leads" && <LeadsView data={data} run={run} busy={busy} readOnly={!canWriteOps} go={go} />}
          {data && view === "creative" && <CreativeView data={data} run={run} busy={busy} readOnly={!canWriteOps} go={go} />}
          {data && view === "collect" && <CollectView data={data} run={run} busy={busy} readOnly={!canWriteOps} go={go} />}
          {data && view === "email" && <EmailView data={data} run={run} busy={busy} readOnly={!canWriteOps} canInbox={canWriteChat} go={go} />}
          {data && view === "robot" && <RobotView data={data} run={run} busy={busy} readOnly={!canWriteOps} go={go} />}
          {data && view === "automation" && <AutomationView data={data} busy={busy} readOnly={!canWriteOps} go={go} refresh={refresh} role={role} />}
          {data && view === "publish" && <PublishView data={data} run={run} busy={busy} readOnly={!canWriteOps} go={go} />}
          {data && view === "tasks" && <TasksView data={data} run={run} busy={busy} readOnly={!canWriteOps} go={go} refresh={refresh} role={role} />}
          {data && view === "providers" && <ProvidersView data={data} run={run} busy={busy} readOnly={role !== "老板"} />}
          {data && view === "members" && <MembersView data={data} run={run} busy={busy} readOnly={role !== "老板"} currentUser={user} onLogout={() => void logout()} />}
          {data && view === "orders" && <OrdersView data={data} run={run} busy={busy} readOnly={!canWriteOrders} go={go} />}
          {data && view === "finance" && <FinanceView data={data} run={run} busy={busy} readOnly={!canWriteFinance} role={role} />}
          {data && view === "ads" && <AdsView data={data} run={run} busy={busy} readOnly={!canWriteOps} />}
          {data && view === "analytics" && <AnalyticsView data={data} go={go} run={run} busy={busy} readOnly={!canWriteOps} />}
          {data && view === "workflow" && <WorkflowView data={data} go={go} run={run} busy={busy} readOnly={!canWriteOps} />}
          {data && view === "monitor" && <MonitorView data={data} go={go} run={run} busy={busy} readOnly={!canWriteOps} />}
          {data && view === "notifications" && <NotificationsView data={data} run={run} busy={busy} readOnly={!canWriteOps} go={go} />}
          {data && view === "memory" && <MemoryView data={data} run={run} busy={busy} readOnly={!canWriteOps} />}
          {data && view === "status" && <StatusView data={data} go={go} />}
          </div>
        </main>
      </div>

      {/* 手机底部菜单：常用 5 个 + 更多（全部功能都在） */}
      {moreOpen && (
        <div className="fixed inset-x-0 bottom-16 z-20 max-h-[72vh] overflow-y-auto rounded-t-3xl border-t border-[var(--border)] bg-[var(--surface)] p-3 pb-safe shadow-[var(--shadow-pop)] md:hidden">
          <p className="mb-2 text-sm font-bold">全部功能</p>
          {VIEW_GROUPS.map((g) => (
            <div key={g} className="mb-3">
              <p className="mb-1.5 text-[11px] font-bold tracking-[0.18em] text-[var(--dim)]">{g}</p>
              <div className="grid grid-cols-3 gap-2">
                {VIEWS.filter((v) => v.group === g).map((v) => (
                  <button key={v.key} type="button" onClick={() => { setView(v.key); setMoreOpen(false); }}
                    className={`flex min-h-11 items-center gap-1.5 rounded-xl border px-2 text-[13px] transition ${view === v.key ? "border-transparent font-bold text-white" : "border-[var(--border)] bg-[var(--surface-2)]"}`}
                    style={view === v.key ? { background: `linear-gradient(120deg, ${v.color}, ${v.color2})` } : undefined}>
                    <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white"
                      style={{ background: view === v.key ? "rgb(255 255 255 / 0.28)" : v.color }}>
                      <v.icon size={13} />
                    </span>
                    <span className="min-w-0 truncate text-left">{v.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <nav aria-label="手机菜单" className="side-bg pb-safe fixed inset-x-0 bottom-0 z-20 md:hidden">
        <div className="grid grid-cols-6">
          {VIEWS.filter((v) => ["summary", "creative", "chat", "robot", "publish"].includes(v.key)).map((v) => (
            <button key={v.key} type="button" aria-label={v.label} onClick={() => { setView(v.key); setMoreOpen(false); }}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] leading-tight ${view === v.key ? "font-bold text-white" : "text-slate-400"}`}>
              <span className="flex h-7 w-12 items-center justify-center rounded-full text-white transition"
                style={view === v.key ? { background: `linear-gradient(120deg, ${v.color}, ${v.color2})`, boxShadow: `0 6px 14px -6px ${v.color}` } : { color: v.color2 }}><v.icon size={19} /></span>{({ summary: "工作台", creative: "创作", chat: "收件箱", robot: "机器人", publish: "发布" } as Record<string, string>)[v.key]}
            </button>
          ))}
          <button type="button" aria-label="更多功能" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] leading-tight ${moreOpen ? "font-bold text-white" : "text-slate-400"}`}>
            <span className="relative flex h-7 w-12 items-center justify-center rounded-full text-white transition"
              style={moreOpen ? { background: "linear-gradient(120deg,#475569,#94a3b8)" } : { color: "#94a3b8" }}><ClipboardList size={19} />
              {(data?.summary.notificationUnread ?? 0) > 0 && (
                <span className="absolute -right-3 -top-1.5 rounded-full bg-red-500 px-1 text-[10px] leading-4 text-white">{data?.summary.notificationUnread}</span>
              )}
            </span>更多
          </button>
        </div>
      </nav>
    </div>
  );
}

type Run = (fn: () => Promise<{ message: string }>) => void;

// ---------- 老板工作台：完整流水线 + 异常待办 ----------
function SummaryView({ data, go, run, busy, readOnly }: { data: State; go: Go; run: Run; busy: boolean; readOnly: boolean }) {
  const s = data.summary;
  const metrics: { label: string; value: number; sub: string; view: ViewKey; alert?: boolean }[] = [
    { label: "商品", value: s.productCount, sub: `在售 ${s.onSaleCount} · 缺货 ${s.outOfStockCount}`, view: "products", alert: s.outOfStockCount > 0 },
    { label: "客户", value: s.customerCount, sub: `对话 ${s.messageCount} 条`, view: "chat" },
    { label: "转人工待处理", value: s.handoffCount, sub: `回复草稿 ${s.draftCount} 条`, view: "chat", alert: s.handoffCount > 0 },
    { label: "线索 / 决策人", value: s.leadCount, sub: `决策人 ${s.decisionMakerCount} · 已排除 ${s.excludedLeadCount}`, view: "leads" },
    { label: "今日待跟进线索", value: s.leadDueCount, sub: "到了下一步日期", view: "leads", alert: s.leadDueCount > 0 },
    { label: "全平台渠道", value: s.platformCount, sub: `已绑定账号 ${s.platformAccountCount} 个`, view: "channels" },
    { label: "发布队列（全平台）", value: s.publishWaiting, sub: `已发布（人工确认）${s.publishDone}`, view: "publish" },
    { label: "Agent 任务", value: s.taskRunning + s.taskWaiting, sub: `执行中 ${s.taskRunning} · 待执行 ${s.taskWaiting}`, view: "tasks" },
    { label: "启用品类", value: s.categoryCount, sub: "系统内置 AI 已可用，不用填 Key", view: "products" },
    { label: "AI创作素材", value: s.creativeCount, sub: `指派 Muse 制作中 ${s.creativeMuseWaiting} · 待确认 ${s.creativePendingConfirm} · 待配置接口 ${s.creativeWaitingConfig}`, view: "creative", alert: s.creativeHighRisk > 0 },
    { label: "邮件中心", value: s.emailSubscribed, sub: `已订阅联系人 · 待处理邮件 ${s.emailInboxPending}`, view: "email", alert: s.emailInboxPending > 0 },
    { label: "信息采集", value: s.collectionResultCount, sub: `待核实决策人 ${s.collectionDecisionMakers} · 联网扫描已接通`, view: "collect" },
    { label: "机器人今日工作", value: s.robotTodayPending, sub: `引流规则 ${s.robotRuleCount} · 转人工 ${s.robotHandoff}`, view: "robot", alert: s.robotHandoff > 0 },
    { label: "订单", value: s.orderCount, sub: `待付款 ${s.orderPendingPay} · 待发货 ${s.orderToShip} · 售后待处理 ${s.afterSalePending}`, view: "orders", alert: s.orderToShip + s.afterSalePending > 0 },
    { label: "已付订单额", value: s.revenueTotal, sub: `财务收入 ${s.financeIncome} · 支出 ${s.financeExpense}${s.financeUnreconciled ? ` · ${s.financeUnreconciled} 笔待对账` : ""}`, view: "finance", alert: s.financeUnreconciled > 0 },
    { label: "广告投产", value: s.adRevenue, sub: `广告花费 ${s.adSpend}${s.adSpend > 0 ? ` · ROAS ${(s.adRevenue / s.adSpend).toFixed(2)}` : ""}`, view: "ads" },
    { label: "未读通知", value: s.notificationUnread, sub: s.dailyReportDate ? `最近日报 ${s.dailyReportDate}` : "每日自动运行后生成日报", view: "notifications", alert: s.notificationUnread > 0 },
    { label: "账号健康风险", value: s.accountHealthRisk, sub: "警告/限流/封禁风险账号", view: "channels", alert: s.accountHealthRisk > 0 },
    { label: "全自动工作流", value: data.workflowRuns.filter((w) => !["已完成", "已取消"].includes(w.status)).length,
      sub: `今日已完成 ${data.workflowRuns.filter((w) => w.status === "已完成" && w.updatedAt.startsWith(new Date().toISOString().slice(0, 10))).length} · 卡住待处理 ${data.workflowRuns.filter((w) => ["待人工确认", "待连接", "失败待处理"].includes(w.status)).length}`,
      view: "workflow", alert: data.workflowRuns.some((w) => w.status === "失败待处理") },
    { label: "总粉丝（数据监控）", value: (() => { const m = new Map<string, number>(); for (const x of [...data.metricSnapshots].sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate))) m.set(`${x.platformName}|${x.accountName}`, x.followers); return [...m.values()].reduce((a, b) => a + b, 0); })(),
      sub: `今日新增 ${data.metricSnapshots.filter((x) => x.snapshotDate === new Date().toISOString().slice(0, 10)).reduce((a, x) => a + x.newFollowers, 0)} · 今日播放 ${data.metricSnapshots.filter((x) => x.snapshotDate === new Date().toISOString().slice(0, 10)).reduce((a, x) => a + x.views, 0)}`,
      view: "monitor" },
  ];
  const steps = [
    { done: s.categoryCount > 0, label: "建立你的品类（可自定义，不写死）", view: "products" as ViewKey },
    { done: s.productCount > 0, label: "录入第一款真实商品（售价、底价、规格、库存）", view: "products" as ViewKey },
    { done: s.customerCount > 0, label: "录入第一个客户", view: "chat" as ViewKey },
    { done: s.messageCount > 0, label: "粘贴一条客户消息，生成第一条回复草稿", view: "chat" as ViewKey },
    { done: s.leadCount > 0, label: "导入或录入线索，自动筛决策人分批", view: "leads" as ViewKey },
    { done: s.platformAccountCount > 0, label: "在全平台渠道绑定你的第一个账号（你自己登录）", view: "channels" as ViewKey },
    { done: s.publishWaiting + s.publishDone > 0, label: "把第一条内容适配多平台放进统一发布队列排期", view: "publish" as ViewKey },
    { done: s.creativeCount > 0, label: "让创作智能体生成整套素材，AI 生图或指派 Muse 制作视频", view: "creative" as ViewKey },
    { done: s.emailContactCount > 0, label: "导入已订阅邮件联系人（不买名单），建第一个群发活动", view: "email" as ViewKey },
    { done: s.collectionResultCount > 0, label: "建采集任务联网扫描公开渠道，自动筛决策人", view: "collect" as ViewKey },
    { done: s.robotRuleCount > 0, label: "建第一条引流规则（评论关键词→私信），生成机器人今日清单", view: "robot" as ViewKey },
    { done: s.orderCount > 0, label: "建第一个订单，付款后自动扣库存并记财务", view: "orders" as ViewKey },
    { done: !!s.dailyReportDate, label: "运行一次今日自动化，生成每日汇总和通知", view: "notifications" as ViewKey },
  ];
  const today = new Date().toISOString().slice(0, 10);
  const dueLeads = data.leads.filter((l) => l.nextDate && l.nextDate <= today && !["已拒绝", "勿联系", "已成交"].includes(l.status)).slice(0, 5);
  const handoffs = data.messages.filter((m) => m.status === "转人工").slice(-5).reverse();
  const custName = (id: number) => data.customers.find((c) => c.id === id)?.name ?? "客户";
  const missingImage = data.products.filter((x) => x.status === "在售" && !x.images.length && !x.imageUrl).length;
  const missingPrice = data.products.filter((x) => x.price <= 0).length;
  const publishOverdue = data.publishItems.filter((x) => x.scheduledAt && x.scheduledAt.slice(0, 10) < today && x.status !== "已发布（人工确认）").length;
  const negotiating = data.robotWorkItems.filter((x) => ["谈判中", "待付款"].includes(x.dealStage) && !["已完成", "已取消"].includes(x.status)).length;
  const repeatCustomers = data.customers.filter((c) =>
    data.orders.filter((o) => o.customerId === c.id && ["已付款", "已发货", "已完成"].includes(o.status)).length >= 2).length;
  const stages: { label: string; count: string; status: string; next: string; view: ViewKey; alert?: boolean }[] = [
    { label: "1 商品录入", count: `${s.onSaleCount} 在售`, status: missingImage || missingPrice ? `缺图 ${missingImage} · 缺价 ${missingPrice}` : "资料完整", next: "下一步：AI创作", view: "creative", alert: missingImage + missingPrice > 0 },
    { label: "2 AI创作", count: `${s.creativeCount} 素材`, status: `待确认 ${s.creativePendingConfirm} · Muse制作中 ${s.creativeMuseWaiting}${s.creativeHighRisk ? ` · 高风险 ${s.creativeHighRisk}` : ""}`, next: "下一步：送发布队列", view: "publish", alert: s.creativeHighRisk > 0 },
    { label: "3 多平台发布", count: `${s.publishWaiting} 待发布`, status: `已发布 ${s.publishDone}${publishOverdue ? ` · 过期 ${publishOverdue}` : ""}（接口审核前手动发布确认）`, next: "下一步：评论私信进收件箱", view: "chat", alert: publishOverdue > 0 },
    { label: "4 评论私信", count: `${s.customerCount} 客户`, status: `转人工 ${s.handoffCount} · 邮件待处理 ${s.emailInboxPending}`, next: "下一步：AI回复草稿", view: "chat", alert: s.handoffCount > 0 },
    { label: "5 AI回复", count: `${s.draftCount} 草稿待确认`, status: "读历史+真实商品，底价自动拦截", next: "下一步：谈单议价", view: "robot" },
    { label: "6 谈单议价", count: `${negotiating} 谈判中`, status: `到期线索 ${s.leadDueCount} · 低于底价转人工/老板确认`, next: "下一步：建单收款", view: "orders", alert: s.leadDueCount > 0 },
    { label: "7 建单收款", count: `${s.orderPendingPay} 待付款`, status: `订单共 ${s.orderCount} · 已付额 ${s.revenueTotal}`, next: "下一步：发货物流", view: "orders", alert: s.orderPendingPay > 0 },
    { label: "8 发货物流", count: `${s.orderToShip} 待发货`, status: `已发货 ${data.orders.filter((o) => o.status === "已发货").length} · 已完成 ${data.orders.filter((o) => o.status === "已完成").length}`, next: "下一步：售后跟进", view: "orders", alert: s.orderToShip > 0 },
    { label: "9 售后", count: `${s.afterSalePending} 待处理`, status: "退款完成自动记财务", next: "下一步：财务利润", view: "finance", alert: s.afterSalePending > 0 },
    { label: "10 财务利润", count: `净额 ${(s.financeIncome - s.financeExpense).toFixed(2)}`, status: s.financeUnreconciled ? `${s.financeUnreconciled} 笔对账差异` : "对账无差异", next: "下一步：客户复购", view: "analytics", alert: s.financeUnreconciled > 0 },
    { label: "11 客户复购", count: `${repeatCustomers} 复购客户`, status: "分层看数据复盘，生成复购跟进", next: "下一步：每日汇总", view: "notifications" },
    { label: "12 每日汇总", count: s.dailyReportDate || "未生成", status: `未读通知 ${s.notificationUnread} · 机器人待办 ${s.robotTodayPending}`, next: "看通知中心", view: "notifications", alert: s.notificationUnread > 0 },
  ];
  const todos: { label: string; detail: string; view: ViewKey; intent?: Intent; level: number }[] = [
    ...(s.handoffCount ? [{ label: `${s.handoffCount} 条转人工对话`, detail: "退款/健康/批发/底价类，先接手", view: "chat" as ViewKey, level: 0 }] : []),
    ...(s.afterSalePending ? [{ label: `${s.afterSalePending} 个售后/待退款工单`, detail: "拖久易差评投诉", view: "orders" as ViewKey, intent: { tab: "after" }, level: 0 }] : []),
    ...(s.orderToShip ? [{ label: `${s.orderToShip} 个已付款订单待发货`, detail: "填物流单号标记已发货", view: "orders" as ViewKey, level: 1 }] : []),
    ...(s.accountHealthRisk ? [{ label: `${s.accountHealthRisk} 个账号健康风险`, detail: "警告/限流/封禁风险，暂停自动化人工检查", view: "channels" as ViewKey, level: 0 }] : []),
    ...(s.creativeHighRisk ? [{ label: `${s.creativeHighRisk} 条素材防错高风险`, detail: "价格/尺码/敏感词未审核，发布前处理", view: "creative" as ViewKey, level: 1 }] : []),
    ...(missingPrice ? [{ label: `${missingPrice} 个商品缺价`, detail: "没价格 AI 无法报价", view: "products" as ViewKey, level: 1 }] : []),
    ...(missingImage ? [{ label: `${missingImage} 个在售商品缺图`, detail: "补图或 AI 生图后再创作发布", view: "products" as ViewKey, level: 2 }] : []),
    ...(s.creativePendingConfirm ? [{ label: `${s.creativePendingConfirm} 套文案待确认`, detail: "确认敏感内容后送发布队列", view: "creative" as ViewKey, level: 2 }] : []),
    ...(s.creativeMuseWaiting ? [{ label: `${s.creativeMuseWaiting} 个 Muse 制作任务待推进`, detail: "去 Muse 对话制作，交付后上传结果", view: "creative" as ViewKey, level: 2 }] : []),
    ...(publishOverdue ? [{ label: `${publishOverdue} 条发布已过期`, detail: "手动发布后回来标记并填链接", view: "publish" as ViewKey, level: 1 }] : []),
    ...(s.draftCount ? [{ label: `${s.draftCount} 条回复草稿待确认`, detail: "确认后复制到平台发送", view: "chat" as ViewKey, level: 1 }] : []),
    ...(s.emailInboxPending ? [{ label: `${s.emailInboxPending} 封客服邮件待处理`, detail: "AI 草稿已备，确认后发送", view: "email" as ViewKey, level: 1 }] : []),
    ...(s.leadDueCount ? [{ label: `${s.leadDueCount} 条线索到期跟进`, detail: "按批次联系决策人", view: "leads" as ViewKey, level: 2 }] : []),
    ...(s.orderPendingPay ? [{ label: `${s.orderPendingPay} 个订单待付款`, detail: "跟进客户付款，议价不低于底价", view: "orders" as ViewKey, level: 2 }] : []),
    ...(s.financeUnreconciled ? [{ label: `${s.financeUnreconciled} 笔财务对账差异`, detail: "核对应收与实收", view: "finance" as ViewKey, level: 2 }] : []),
    ...(s.outOfStockCount ? [{ label: `${s.outOfStockCount} 个商品缺货`, detail: "补库存或下架，避免卖了没货", view: "products" as ViewKey, level: 2 }] : []),
    ...(s.robotHandoff ? [{ label: `${s.robotHandoff} 个机器人谈单转人工`, detail: "去机器人工作台接手", view: "robot" as ViewKey, level: 0 }] : []),
    ...(data.workflowRuns.filter((w) => ["待人工确认", "待连接", "失败待处理"].includes(w.status)).length
      ? [{ label: `${data.workflowRuns.filter((w) => ["待人工确认", "待连接", "失败待处理"].includes(w.status)).length} 条工作流卡住待处理`, detail: "待人工确认/待连接/失败，点开看当前步和日志", view: "workflow" as ViewKey, level: 0 }] : []),
    ...(data.collectionResults.filter((r) => r.decisionScore >= 90 && r.status === "待核实").length
      ? [{ label: `${data.collectionResults.filter((r) => r.decisionScore >= 90 && r.status === "待核实").length} 位决策人待核实`, detail: "核实后送线索池分批", view: "collect" as ViewKey, level: 2 }] : []),
  ].sort((a, b) => a.level - b.level);

  const heroStats: [string, string][] = [
    ["已付订单额", String(s.revenueTotal)],
    ["订单总数", String(s.orderCount)],
    ["客户", String(s.customerCount)],
    ["待处理事项", String(todos.length)],
  ];
  return (
    <div className="space-y-4">
      <section className="hero-bg relative overflow-hidden rounded-[20px] p-5 text-white shadow-[0_18px_34px_-16px_#3730a3]">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold leading-7">今日经营总览</h2>
            <p className="mt-1 max-w-xl text-[13px] leading-5 text-white/85">
              以下数字全部由你已保存的真实数据自动计算，没有演示数据。系统每天定时自动运行：生成机器人清单、扫描采集任务、巡检异常、生成日报并推送通知。
            </p>
          </div>
          <button type="button" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-bold text-indigo-800 shadow transition hover:bg-indigo-50 active:scale-[0.98] disabled:opacity-50"
            disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
            onClick={() => run(() => api.dailyRun({ force: true }))}>
            <Bot size={16} />立即运行今日自动化
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {heroStats.map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-white/14 px-3.5 py-3 ring-1 ring-white/25 backdrop-blur-sm">
              <p className="text-xs font-semibold text-white/85">{label}</p>
              <p className="num mt-0.5 truncate text-[26px] font-extrabold leading-8">{value}</p>
            </div>
          ))}
        </div>
      </section>
      {data.dailyReports[0] && (
        <section className={`${cardCls} border-[var(--accent)]`}>
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <h2 className="sec-title">{data.dailyReports[0].title}</h2>
            <button type="button" className={`${ghostCls} ml-auto`} onClick={() => go("notifications")}>看通知中心</button>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-6">{data.dailyReports[0].body}</p>
        </section>
      )}
      <section className={cardCls}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="sec-title">完整流水线</h2>
          <span className="text-xs text-[var(--dim)]">商品 → 创作 → 发布 → 评论私信 → AI回复 → 谈单 → 建单 → 发货 → 售后 → 财务 → 复购 → 日报，每步点下一步直达</span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
          {stages.map((st, i) => (
            <button key={st.label} type="button" onClick={() => go(st.view)}
              className={`tile tone-${st.alert ? "amber" : TILE_TONES[i % TILE_TONES.length]} p-3 pl-3.5`}>
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <span className="tile-chip !h-6 !w-6 !rounded-lg text-[11px] font-bold">{i + 1}</span>
                <span className="truncate">{st.label.replace(/^\d+ /, "")}</span>
                {st.alert && <span className="ml-auto rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">待处理</span>}
              </p>
              <p className="tile-value num mt-1.5 truncate text-lg font-bold leading-6">{st.count}</p>
              <p className="tile-sub mt-0.5 text-xs leading-5">{st.status}</p>
              <p className="tile-arrow mt-1 flex items-center gap-0.5 text-xs font-semibold">{st.next}<ArrowRight size={12} /></p>
            </button>
          ))}
        </div>
      </section>

      <section className={`${cardCls} ${todos.length ? "border-amber-400" : ""}`}>
        <h2 className="sec-title mb-2">
          <AlertTriangle size={16} className={todos.length ? "text-amber-500" : "text-emerald-500"} />
          异常待办集中处理（{todos.length}）
        </h2>
        {todos.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">目前没有异常待办。缺图、缺价、未审核、待确认、待发货、待退款等出现后会自动集中到这里，点一条直达处理页。</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {todos.map((todo) => (
              <li key={todo.label}>
                <button type="button" onClick={() => go(todo.view, todo.intent)}
                  className="flex w-full flex-wrap items-center gap-2 py-2.5 text-left text-sm">
                  <Badge text={todo.level === 0 ? "紧急" : todo.level === 1 ? "重要" : "待办"}
                    tone={todo.level === 0 ? "red" : todo.level === 1 ? "amber" : "gray"} />
                  <span className="font-medium">{todo.label}</span>
                  <span className="text-xs text-[var(--dim)]">{todo.detail}</span>
                  <span className="ml-auto font-medium text-[var(--accent)]">去处理 →</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 xl:grid-cols-4">
        {metrics.map((m, i) => (
          <StatTile key={m.label} label={m.label} value={m.value.toLocaleString()} sub={m.sub}
            tone={TILE_TONES[i % TILE_TONES.length]} alert={m.alert}
            icon={VIEWS.find((v) => v.key === m.view)?.icon}
            onClick={() => go(m.view)} />
        ))}
      </div>

      <section className={cardCls}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="sec-title">各平台数据</h2>
          <span className="text-xs text-[var(--dim)]">发布 / 对话 / 线索 / 转人工按平台分别统计</span>
          <button type="button" className={`${ghostCls} ml-auto`} onClick={() => go("channels")}>去全平台渠道</button>
        </div>
        <div className="grid grid-cols-[1fr_repeat(6,2.15rem)] items-center gap-x-0.5 gap-y-1 rounded-xl bg-[var(--surface-2)] px-2.5 py-2 text-center text-[11px] sm:grid-cols-[1fr_repeat(6,4rem)] sm:text-sm">
          <span className="text-left font-medium text-[var(--dim)]">平台</span>
          {["账号", "待发布", "已发布", "对话", "线索", "转人工"].map((h) => <span key={h} className="font-medium text-[var(--dim)]">{h}</span>)}
          {s.platformStats.map((pl) => (
            <Fragment key={pl.name}>
              <button type="button" onClick={() => go("channels")} className="break-all py-1 text-left font-medium leading-tight">{pl.name}</button>
              <span className="num">{pl.accounts}</span>
              <span className="num">{pl.publishWaiting}</span>
              <span className="num">{pl.publishDone}</span>
              <span className="num">{pl.messages}</span>
              <span className="num">{pl.leads}</span>
              <span className={`num ${pl.handoffs ? "font-bold text-red-600" : ""}`}>{pl.handoffs}</span>
            </Fragment>
          ))}
        </div>
      </section>

      {s.anomalies.length > 0 && (
        <section className={`${cardCls} border-amber-400`}>
          <h2 className="sec-title mb-2"><AlertTriangle size={16} className="text-amber-500" />异常提醒</h2>
          <ul className="space-y-1 text-sm">
            {s.anomalies.map((a) => <li key={a}>· {a}</li>)}
          </ul>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={cardCls}>
          <h2 className="sec-title mb-3">跑通清单</h2>
          <ul className="space-y-2">
            {steps.map((st) => (
              <li key={st.label}>
                <button type="button" onClick={() => go(st.view)} className="flex w-full items-center gap-2 text-left text-sm">
                  <CheckCircle2 size={17} className={st.done ? "text-emerald-500" : "text-[var(--dim)]"} />
                  <span className={st.done ? "text-[var(--dim)] line-through" : ""}>{st.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className={cardCls}>
          <h2 className="sec-title mb-3">今天要处理</h2>
          {handoffs.length === 0 && dueLeads.length === 0 && (
            <p className="text-sm text-[var(--dim)]">暂无转人工对话和到期线索。录入客户消息或线索后，这里会自动出现待办。</p>
          )}
          <ul className="space-y-2 text-sm">
            {handoffs.map((m) => (
              <li key={m.id} className="flex gap-2"><Badge text="转人工" tone="red" /><span>{custName(m.customerId)}：{m.reason || m.body}</span></li>
            ))}
            {dueLeads.map((l) => (
              <li key={l.id} className="flex gap-2"><Badge text="跟进线索" tone="amber" /><span>{l.company || l.contactName}（{l.batch}）</span></li>
            ))}
          </ul>
        </section>
      </div>

      {data.audit.length > 0 && (
        <section className={cardCls}>
          <h2 className="sec-title mb-2">最近操作记录</h2>
          <ul className="space-y-1 text-sm text-[var(--dim)]">
            {data.audit.slice(0, 8).map((a) => (
              <li key={a.id}>{new Date(a.createdAt).toLocaleString("zh-CN")} · {a.action}{a.detail ? `：${a.detail}` : ""}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// ---------- 全平台渠道中心 ----------
function ChannelsView({ data, run, busy, readOnly, go, refresh, role }: { data: State; run: Run; busy: boolean; readOnly: boolean; go: Go; refresh: () => void; role: string }) {
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("");
  const [err, setErr] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const acctFormRef = useRef<HTMLElement | null>(null);
  const platFormRef = useRef<HTMLElement | null>(null);
  const acctNameRef = useRef<HTMLInputElement | null>(null);
  const emptyAccount = { id: undefined as number | undefined, platformName: "TikTok", accountName: "", handle: "", profileUrl: "", country: "", language: "", categoryName: "", owner: "", executionMode: "人工操作", connectionStatus: "待授权", dailyLimit: 0, notes: "" };
  const [acct, setAcct] = useState(emptyAccount);
  const emptyPlatform = { id: undefined as number | undefined, name: "", region: "海外", contentTypes: "", apiCapability: "", reviewReq: "", safetyRules: "", defaultSize: "", recommendedMode: "人工操作", status: "启用" };
  const [plat, setPlat] = useState(emptyPlatform);
  const [showPlatForm, setShowPlatForm] = useState(false);
  const cats = data.categories.filter((c) => c.status === "启用");
  const enabled = data.platforms.filter((pl) => pl.status === "启用");
  const list = data.platforms.filter((pl) =>
    (!region || pl.region === region) &&
    (!search || `${pl.name}${pl.contentTypes}`.toLowerCase().includes(search.toLowerCase())));
  const accountsOf = (name: string) => data.platformAccounts.filter((a) => a.platformName === name);

  // 绑定表单在页面上方：点平台卡片上的绑定按钮必须打开表单并滚动定位，
  // 否则用户在长页面下方点击会以为按钮没反应（已修复的 bug）。
  const scrollToAcctForm = () => {
    window.setTimeout(() => {
      acctFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      window.setTimeout(() => acctNameRef.current?.focus({ preventScroll: true }), 350);
    }, 50);
  };
  const openBind = (pl: Platform) => {
    if (readOnly) { setErr(`当前账号是「${role}」，只能查看，不能绑定账号；请用老板或运营账号登录后绑定`); return; }
    if (pl.status !== "启用") { setErr(`平台「${pl.name}」已停用，请先点「启用平台」再绑定账号`); return; }
    setErr(""); setOkMsg(`正在绑定 ${pl.name} 账号：请在下方表单填写账号名或账号ID，再点「绑定到 ${pl.name}」保存`);
    setAcct({ ...emptyAccount, platformName: pl.name, executionMode: pl.recommendedMode });
    scrollToAcctForm();
  };
  const saveAccount = async () => {
    if (readOnly) { setErr(`当前账号是「${role}」，只能查看，不能绑定账号；请用老板或运营账号登录后绑定`); return; }
    if (!acct.platformName) { setErr("请选择要绑定账号的平台"); return; }
    if (!acct.accountName.trim() && !acct.handle.trim()) { setErr("账号名或账号ID至少填一个：填好后再点绑定保存"); acctNameRef.current?.focus(); return; }
    if (acct.profileUrl && !/^https?:\/\//i.test(acct.profileUrl)) { setErr("主页链接要以 http:// 或 https:// 开头，请检查后重试"); return; }
    setErr(""); setOkMsg(""); setSaving(true);
    try {
      const r = await api.savePlatformAccount(acct);
      setOkMsg(`${r.message}。账号已出现在下方「${acct.platformName}」平台卡片里，刷新页面不会丢。`);
      setAcct({ ...emptyAccount, platformName: acct.platformName });
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "绑定保存失败，请检查网络后重试"); handleSessionExpired(e);
    } finally { setSaving(false); }
  };
  const editAccount = (a: PlatformAccount) => {
    setErr(""); setOkMsg(`正在修改 ${a.platformName} 账号「${a.accountName || a.handle}」：改完点「保存修改」`);
    setAcct({ ...a });
    scrollToAcctForm();
  };
  const savePlatform = async () => {
    if (!plat.name.trim()) { setErr("请填写平台名称"); return; }
    setErr(""); setOkMsg(""); setSaving(true);
    try {
      const r = await api.savePlatform(plat);
      const name = plat.name.trim();
      setPlat(emptyPlatform); setShowPlatForm(false);
      setOkMsg(`${r.message}。现在可以在下方表单绑定「${name}」的账号了。`);
      setAcct({ ...emptyAccount, platformName: name, executionMode: plat.recommendedMode });
      refresh();
      scrollToAcctForm();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "平台保存失败，请检查网络后重试"); handleSessionExpired(e);
    } finally { setSaving(false); }
  };
  const editPlatform = (pl: Platform) => {
    setPlat({ id: pl.id || undefined, name: pl.name, region: pl.region, contentTypes: pl.contentTypes, apiCapability: pl.apiCapability, reviewReq: pl.reviewReq, safetyRules: pl.safetyRules, defaultSize: pl.defaultSize, recommendedMode: pl.recommendedMode, status: pl.status });
    setShowPlatForm(true);
    window.setTimeout(() => platFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const togglePlatform = (pl: Platform) => run(() => api.savePlatform({
    id: pl.id || undefined, name: pl.name, region: pl.region, contentTypes: pl.contentTypes,
    apiCapability: pl.apiCapability, reviewReq: pl.reviewReq, safetyRules: pl.safetyRules,
    defaultSize: pl.defaultSize, recommendedMode: pl.recommendedMode,
    status: pl.status === "启用" ? "停用" : "启用",
  }));

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-[var(--dim)]">
        全部社交平台都在这里，不只有 TikTok：国内抖音、快手、小红书、微信、微博、B站，海外 TikTok、Instagram、Facebook、WhatsApp、YouTube、Pinterest、X、Telegram、LinkedIn、Threads，还可自定义新增。
        每个平台可绑定多个账号，<b>登录和验证码由你本人完成，系统不保存任何平台密码</b>。
        接入状态如实标注：待授权 / 待审核 / 待设备 / 人工确认 / 已配置——「已配置」只代表你已登记登录方式或设备，不等于官方接口已接通，绝不冒充。
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Badge text={`启用平台 ${enabled.length} 个`} tone="blue" />
        <Badge text={`已绑定账号 ${data.platformAccounts.length} 个`} tone={data.platformAccounts.length ? "green" : "amber"} />
        <Badge text={`待授权/待审核/待设备 ${data.platformAccounts.filter((a) => ["待授权", "待审核", "待设备"].includes(a.connectionStatus)).length} 个账号`} tone="amber" />
        <span className="ml-auto flex gap-2">
          <button type="button" className={ghostCls} onClick={() => go("publish")}>统一发布队列</button>
          <button type="button" className={ghostCls} onClick={() => go("chat")}>统一收件箱</button>
          <button type="button" className={btnCls} onClick={() => {
            if (readOnly) { setErr(`当前账号是「${role}」，只能查看，不能新增平台；请用老板或运营账号登录`); return; }
            setPlat(emptyPlatform); setShowPlatForm(true);
            window.setTimeout(() => platFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
          }}>
            <Plus size={15} />自定义新增平台
          </button>
        </span>
      </div>
      {readOnly && (
        <p role="alert" className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
          当前账号是「{role}」，只能查看渠道和账号，不能绑定或修改；请用老板或运营账号登录后操作。
        </p>
      )}
      {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
      {okMsg && <p role="status" className="rounded-lg bg-emerald-500/15 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">{okMsg}</p>}

      {showPlatForm && (
        <section ref={platFormRef} className={`${cardCls} scroll-mt-4`}>
          <h2 className="sec-title mb-3">{plat.id ? `修改平台「${plat.name}」` : "新增自定义平台"}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="平台名称 *"><input aria-label="平台名称" {...FIELDS.savePlatform.name} className={inputCls} value={plat.name} onChange={(e) => setPlat({ ...plat, name: e.target.value })} placeholder="如：Snapchat / Reddit / 你的渠道" /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="地区">
                <select aria-label="平台地区" className={inputCls} value={plat.region} onChange={(e) => setPlat({ ...plat, region: e.target.value })}>
                  {["国内", "海外", "全球"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </Field>
              <Field label="状态">
                <select aria-label="平台状态" className={inputCls} value={plat.status} onChange={(e) => setPlat({ ...plat, status: e.target.value })}>
                  <option value="启用">启用</option><option value="停用">停用</option>
                </select>
              </Field>
            </div>
            <Field label="内容类型"><input aria-label="内容类型" {...FIELDS.savePlatform.contentTypes} className={inputCls} value={plat.contentTypes} onChange={(e) => setPlat({ ...plat, contentTypes: e.target.value })} placeholder="短视频、图文、直播…" /></Field>
            <Field label="默认尺寸"><input aria-label="默认尺寸" {...FIELDS.savePlatform.defaultSize} className={inputCls} value={plat.defaultSize} onChange={(e) => setPlat({ ...plat, defaultSize: e.target.value })} placeholder="9:16 · 1080×1920" /></Field>
            <Field label="推荐执行方式">
              <select aria-label="推荐执行方式" className={inputCls} value={plat.recommendedMode} onChange={(e) => setPlat({ ...plat, recommendedMode: e.target.value })}>
                {EXECUTION_MODES.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="官方接口能做什么 / 限制"><textarea aria-label="官方接口能力" {...FIELDS.savePlatform.apiCapability} className={inputCls} value={plat.apiCapability} onChange={(e) => setPlat({ ...plat, apiCapability: e.target.value })} /></Field>
            <Field label="审核 / 资质要求"><textarea aria-label="审核要求" {...FIELDS.savePlatform.reviewReq} className={inputCls} value={plat.reviewReq} onChange={(e) => setPlat({ ...plat, reviewReq: e.target.value })} /></Field>
            <Field label="账号安全与限频规则"><textarea aria-label="安全限频规则" {...FIELDS.savePlatform.safetyRules} className={inputCls} value={plat.safetyRules} onChange={(e) => setPlat({ ...plat, safetyRules: e.target.value })} /></Field>
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" className={`${btnCls} min-h-11`} disabled={busy || saving || readOnly} onClick={() => void savePlatform()}>{saving ? "正在保存…" : plat.id ? "保存修改" : "保存平台并绑定账号"}</button>
            <button type="button" className={ghostCls} onClick={() => setShowPlatForm(false)}>取消</button>
          </div>
        </section>
      )}

      <section ref={acctFormRef} className={`${cardCls} scroll-mt-4 border-[var(--accent)]`}>
        <h2 className="sec-title mb-1">{acct.id ? `修改账号绑定（${acct.platformName}）` : `绑定账号：${acct.platformName}（每个平台可绑多个）`}</h2>
        <p className="mb-3 text-xs leading-5 text-[var(--dim)]">
          执行方式按账号选：官方接口 / Ego浏览器 / Chrome/Edge / 云端浏览器 / 内置真机 / 云手机 / 人工操作。
          你在对应设备或浏览器里自己登录，系统只登记账号与状态，不存密码、不代替登录。
        </p>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="平台">
            <select aria-label="账号所属平台" className={`${inputCls} min-h-11 text-base md:text-sm`} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} value={acct.platformName} onChange={(e) => setAcct({ ...acct, platformName: e.target.value })}>
              {!enabled.some((pl) => pl.name === acct.platformName) && acct.platformName && (
                <option value={acct.platformName}>{acct.platformName}</option>
              )}
              {enabled.map((pl) => <option key={pl.name} value={pl.name}>{pl.name}</option>)}
            </select>
          </Field>
          <Field label="账号名（与账号ID至少填一个）"><input ref={acctNameRef} aria-label="账号名" {...FIELDS.savePlatformAccount.accountName} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={`${inputCls} min-h-11 text-base md:text-sm`} value={acct.accountName} onChange={(e) => setAcct({ ...acct, accountName: e.target.value })} placeholder="店铺/品牌账号名" /></Field>
          <Field label="账号ID（与账号名至少填一个）"><input aria-label="账号ID" {...FIELDS.savePlatformAccount.handle} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={`${inputCls} min-h-11 text-base md:text-sm`} value={acct.handle} onChange={(e) => setAcct({ ...acct, handle: e.target.value })} placeholder="@…" /></Field>
          <Field label="主页链接"><input aria-label="主页链接" {...FIELDS.savePlatformAccount.profileUrl} className={inputCls} value={acct.profileUrl} onChange={(e) => setAcct({ ...acct, profileUrl: e.target.value })} placeholder="https://…" /></Field>
          <Field label="国家 / 地区"><input aria-label="账号国家" {...FIELDS.savePlatformAccount.country} className={inputCls} value={acct.country} onChange={(e) => setAcct({ ...acct, country: e.target.value })} /></Field>
          <Field label="语言"><input aria-label="账号语言" {...FIELDS.savePlatformAccount.language} className={inputCls} value={acct.language} onChange={(e) => setAcct({ ...acct, language: e.target.value })} placeholder="中文 / English…" /></Field>
          <Field label="负责品类">
            <select aria-label="账号品类" className={inputCls} value={acct.categoryName} onChange={(e) => setAcct({ ...acct, categoryName: e.target.value })}>
              <option value="">全部品类</option>
              {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="负责人"><input aria-label="账号负责人" {...FIELDS.savePlatformAccount.owner} className={inputCls} value={acct.owner} onChange={(e) => setAcct({ ...acct, owner: e.target.value })} placeholder="老板 / 运营姓名" /></Field>
          <Field label="每日限频（条/天，0=按平台默认）">
            <input aria-label="每日限频" {...FIELDS.savePlatformAccount.dailyLimit} type="number" className={inputCls} value={acct.dailyLimit}
              onChange={(e) => setAcct({ ...acct, dailyLimit: Number(e.target.value) || 0 })} />
          </Field>
          <Field label="执行方式">
            <select aria-label="执行方式" className={inputCls} value={acct.executionMode} onChange={(e) => setAcct({ ...acct, executionMode: e.target.value })}>
              {EXECUTION_MODES.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="接入状态（如实标注）">
            <select aria-label="接入状态" className={inputCls} value={acct.connectionStatus} onChange={(e) => setAcct({ ...acct, connectionStatus: e.target.value })}>
              {CONNECTION_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="备注"><input aria-label="账号备注" {...FIELDS.savePlatformAccount.notes} className={inputCls} value={acct.notes} onChange={(e) => setAcct({ ...acct, notes: e.target.value })} placeholder="登录设备、审核进度…" /></Field>
        </div>
        {err && <p role="alert" className="mt-3 rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
        {okMsg && <p role="status" className="mt-3 rounded-lg bg-emerald-500/15 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">{okMsg}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={`${btnCls} min-h-11 w-full justify-center sm:w-auto`} disabled={busy || saving || readOnly} onClick={() => void saveAccount()}>
            {saving ? "正在保存…" : acct.id ? "保存修改" : `绑定到 ${acct.platformName} 并保存`}
          </button>
          {acct.id && <button type="button" className={ghostCls} onClick={() => setAcct(emptyAccount)}>取消编辑</button>}
          {readOnly && <span className="self-center text-sm text-amber-700 dark:text-amber-300">「{role}」角色不能绑定，请用老板或运营账号</span>}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-44 flex-1">
          <Search size={15} className="absolute left-2.5 top-2.5 text-[var(--dim)]" />
          <input aria-label="搜索平台" className={`${inputCls} pl-8`} placeholder="搜索平台" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select aria-label="按地区筛选平台" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" value={region} onChange={(e) => setRegion(e.target.value)}>
          <option value="">全部地区</option><option value="国内">国内</option><option value="海外">海外</option><option value="全球">全球</option>
        </select>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {list.map((pl) => {
          const accts = accountsOf(pl.name);
          return (
            <article key={pl.name} className={`${cardCls} ${pl.status !== "启用" ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold">{pl.name}</h3>
                <Badge text={pl.region || "全球"} tone="blue" />
                <Badge text={pl.status} tone={pl.status === "启用" ? "green" : "gray"} />
                {pl.isCustom && <Badge text="自定义" />}
                {accts.length === 0
                  ? <Badge text="待绑定账号" tone="amber" />
                  : CONNECTION_STATUSES.filter((x) => accts.some((a) => a.connectionStatus === x)).map((x) => (
                    <Badge key={x} text={`${x} ${accts.filter((a) => a.connectionStatus === x).length}`} tone={connTone(x)} />
                  ))}
              </div>
              <p className="mt-1 text-sm text-[var(--dim)]">
                {pl.contentTypes}{pl.defaultSize ? ` · 尺寸 ${pl.defaultSize}` : ""} · 推荐 {pl.recommendedMode}
              </p>
              <details className="mt-2 text-sm leading-6">
                <summary className="cursor-pointer font-medium">官方接口能力、审核要求与安全限频</summary>
                <p className="mt-1"><b>官方接口：</b>{pl.apiCapability || "待补充"}</p>
                <p><b>审核/资质：</b>{pl.reviewReq || "待补充"}</p>
                <p><b>安全限频：</b>{pl.safetyRules || "一账号一设备、严格限频、验证码转人工、不刷量不群发。"}</p>
                <p className="text-xs text-[var(--dim)]">平台政策经常变动，申请前以各平台官方最新说明为准。</p>
              </details>
              {accts.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {accts.map((a) => (
                    <li key={a.id} className="rounded-lg bg-[var(--surface-2)] px-3 py-2 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <b>{a.accountName || a.handle}</b>
                        {a.handle && a.accountName && <span className="text-[var(--dim)]">{a.handle}</span>}
                        <Badge text={a.executionMode} tone="blue" />
                        <Badge text={a.connectionStatus} tone={connTone(a.connectionStatus)} />
                        <Badge text={`健康：${a.healthStatus}`} tone={a.healthStatus === "正常" ? "green" : a.healthStatus === "未巡检" ? "gray" : "red"} />
                        {a.categoryName && <Badge text={a.categoryName} />}
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--dim)]">
                        {[a.country, a.language, a.owner && `负责人 ${a.owner}`, a.dailyLimit ? `限频 ${a.dailyLimit} 条/天` : "", a.notes].filter(Boolean).join(" · ")}
                        {a.profileUrl && <> · <a className="text-[var(--accent)] underline" href={a.profileUrl} target="_blank" rel="noreferrer">主页</a></>}
                      </p>
                      {(a.healthNote || a.lastCheckedAt) && (
                        <p className="mt-0.5 text-xs text-[var(--dim)]">巡检{a.lastCheckedAt ? ` ${a.lastCheckedAt.replace("T", " ")}` : ""}{a.healthNote ? `：${a.healthNote}` : ""}</p>
                      )}
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => editAccount(a)}>编辑账号</button>
                        <select aria-label={`巡检${a.accountName || a.handle}健康状态`} className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
                          value="" disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                          onChange={(e) => { if (e.target.value) run(() => api.saveAccountHealth({ id: a.id, healthStatus: e.target.value, healthNote: a.healthNote })); }}>
                          <option value="">记录健康巡检…</option>
                          {["正常", "警告", "限流", "封禁风险"].map((x) => <option key={x} value={x}>{x}</option>)}
                        </select>
                        <DeleteBtn label={`${pl.name}账号${a.accountName || a.handle}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                          onDelete={() => run(() => api.deletePlatformAccount({ id: a.id }))} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={`${btnCls} min-h-11`} aria-label={`绑定${pl.name}账号`}
                  onClick={() => openBind(pl)}>
                  <Plus size={15} />绑定{pl.name}账号
                </button>
                <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => editPlatform(pl)}>编辑平台说明</button>
                <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={() => togglePlatform(pl)}>
                  {pl.status === "启用" ? "停用平台" : "启用平台"}
                </button>
                {pl.isCustom && pl.id > 0 && (
                  <DeleteBtn label={`平台${pl.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deletePlatform({ id: pl.id }))} />
                )}
              </div>
            </article>
          );
        })}
      </div>
      {list.length === 0 && <Empty title="没有符合条件的平台" desc="换个关键词，或自定义新增一个平台。" />}
    </div>
  );
}

// ---------- 商品中心 + 品类管理 ----------
function ProductsView({ data, run, busy, readOnly, isOwner, go }: { data: State; run: Run; busy: boolean; readOnly: boolean; isOwner: boolean; go: Go }) {
  const [tab, setTab] = useState<"products" | "categories">(() => readIntent().tab === "categories" ? "categories" : "products");
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const emptyForm = { id: undefined as number | undefined, name: "", categoryName: "", sku: "", price: "", floorPrice: "", currency: "USD", specs: "", stock: "", sellingPoints: "", taboos: "", description: "", imageUrl: "", status: "在售", attributes: [] as { key: string; value: string }[], images: [] as { key: string; url: string }[] };
  const [form, setForm] = useState(emptyForm);
  const [formErr, setFormErr] = useState("");
  const [uploading, setUploading] = useState(false);
  const uploadImages = async (files: FileList | null) => {
    if (!files?.length) return;
    if (form.images.length + files.length > 8) { setFormErr("每个商品最多 8 张图"); return; }
    setUploading(true); setFormErr("");
    try {
      for (const file of Array.from(files)) {
        if (file.size > 12 * 1024 * 1024) throw new Error(`「${file.name}」超过 12MB，请换一张`);
        const bmp = await createImageBitmap(file);
        const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bmp.width * scale);
        canvas.height = Math.round(bmp.height * scale);
        canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.82));
        if (!blob) throw new Error("图片压缩失败，请换一张");
        const buf = new Uint8Array(await blob.arrayBuffer());
        const r = await api.uploadProductImage({ dataBase64: bytesToBase64(buf), mimeType: "image/jpeg" });
        setForm((f) => ({ ...f, images: [...f.images, { key: r.key, url: r.url }] }));
      }
    } catch (e) {
      setFormErr(e instanceof Error ? e.message : "图片上传失败，请重试");
    } finally { setUploading(false); }
  };
  const cats = data.categories.filter((c) => c.status === "启用");
  const list = data.products.filter((p) =>
    (!catFilter || p.categoryName === catFilter) &&
    (!search || `${p.name}${p.sku}${p.categoryName}`.toLowerCase().includes(search.toLowerCase())));

  const edit = (p: Product) => setForm({
    id: p.id, name: p.name, categoryName: p.categoryName, sku: p.sku, price: String(p.price),
    floorPrice: p.floorPrice === null ? "" : String(p.floorPrice), currency: p.currency, specs: p.specs,
    stock: String(p.stock), sellingPoints: p.sellingPoints, taboos: p.taboos, description: p.description,
    imageUrl: p.imageUrl, status: p.status, attributes: p.attributes, images: p.images,
  });
  const save = () => {
    if (!form.name.trim()) { setFormErr("请填写商品名称"); return; }
    setFormErr("");
    run(() => api.saveProduct({
      id: form.id, name: form.name, categoryName: form.categoryName, sku: form.sku,
      price: Number(form.price) || 0, floorPrice: isOwner ? Number(form.floorPrice) || 0 : 0,
      currency: form.currency, specs: form.specs, stock: Number(form.stock) || 0,
      sellingPoints: form.sellingPoints, taboos: form.taboos, description: form.description,
      imageUrl: form.imageUrl, status: form.status, attributes: form.attributes, imageKeys: form.images.map((i) => i.key), keepFloor: !isOwner,
    }).then((r) => { setForm(emptyForm); return r; }));
  };
  const importRows = (rows: Record<string, unknown>[]) => {
    const known = ["名称", "商品名", "name", "品类", "category", "SKU", "sku", "售价", "价格", "price", "底价", "floorPrice", "货币", "currency", "规格", "尺码", "specs", "库存", "stock", "卖点", "禁忌", "描述", "图片", "状态"];
    run(() => api.importProducts({
      items: rows.map((r) => ({
        name: pick(r, ["名称", "商品名", "name"]), categoryName: pick(r, ["品类", "category"]),
        sku: pick(r, ["SKU", "sku"]), price: pickNum(r, ["售价", "价格", "price"]),
        floorPrice: pickNum(r, ["底价", "floorPrice"]), currency: pick(r, ["货币", "currency"]) || "USD",
        specs: pick(r, ["规格", "尺码", "specs"]), stock: Math.round(pickNum(r, ["库存", "stock"])),
        sellingPoints: pick(r, ["卖点"]), taboos: pick(r, ["禁忌"]), description: pick(r, ["描述"]),
        imageUrl: pick(r, ["图片"]), status: pick(r, ["状态"]) || "在售",
        attributes: Object.entries(r).filter(([k, v]) => !known.includes(k) && String(v).trim())
          .map(([k, v]) => ({ key: k, value: String(v) })),
        imageKeys: [], keepFloor: false,
      })),
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={tab === "products" ? btnCls : ghostCls} onClick={() => setTab("products")}><Package size={15} />商品</button>
        <button type="button" className={tab === "categories" ? btnCls : ghostCls} onClick={() => setTab("categories")}><Tags size={15} />品类管理（自定义）</button>
      </div>
      {tab === "categories" ? (
        <CategoriesPanel data={data} run={run} busy={busy} readOnly={readOnly} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-44 flex-1">
              <Search size={15} className="absolute left-2.5 top-2.5 text-[var(--dim)]" />
              <input aria-label="搜索商品" className={`${inputCls} pl-8`} placeholder="搜索商品名 / SKU / 品类" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <select aria-label="按品类筛选" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
              <option value="">全部品类</option>
              {data.categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
            <ImportBox title="导入商品" templateName="商品导入模板.csv" busy={busy} onImport={importRows}
              template={"名称,品类,SKU,售价,底价,货币,规格,库存,卖点,禁忌,描述,状态\n示例商品（请改成你的）,你的品类,SKU001,29.9,18,USD,规格A/规格B,100,写真实卖点,写禁忌说明,,在售\n"} />
            {data.products.length > 0 && (
              <button type="button" className={ghostCls} onClick={() => downloadCsv("商品导出.csv",
                "名称,品类,SKU,售价,底价,货币,规格,库存,卖点,禁忌,状态\n" + data.products.map((p) =>
                  [p.name, p.categoryName, p.sku, p.price, p.floorPrice ?? "", p.currency, p.specs, p.stock, p.sellingPoints, p.taboos, p.status]
                    .map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n"))}>
                <Download size={15} />导出商品
              </button>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
            <section className={`${cardCls} h-fit`}>
              <h2 className="sec-title mb-3">{form.id ? "修改商品" : "新增商品"}</h2>
              <div className="space-y-3">
                <Field label="商品名称 *"><input aria-label="商品名称" {...FIELDS.saveProduct.name} className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="你的真实商品名" /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="品类">
                    <select aria-label="商品品类" className={inputCls} value={form.categoryName} onChange={(e) => setForm({ ...form, categoryName: e.target.value })}>
                      <option value="">未分类</option>
                      {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                    </select>
                  </Field>
                  <Field label="SKU"><input aria-label="SKU" {...FIELDS.saveProduct.sku} className={inputCls} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></Field>
                  <Field label="售价"><input aria-label="售价" {...FIELDS.saveProduct.price} type="number" className={inputCls} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
                  {isOwner
                    ? <Field label="底价（仅老板可见）" hint="回复议价不会低于底价"><input aria-label="底价" {...FIELDS.saveProduct.floorPrice} type="number" className={inputCls} value={form.floorPrice} onChange={(e) => setForm({ ...form, floorPrice: e.target.value })} /></Field>
                    : <Field label="底价"><input aria-label="底价已隐藏" className={inputCls} value="仅老板可见" disabled /></Field>}
                  <Field label="货币"><input aria-label="货币" {...FIELDS.saveProduct.currency} className={inputCls} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} /></Field>
                  <Field label="库存"><input aria-label="库存" {...FIELDS.saveProduct.stock} type="number" className={inputCls} value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} /></Field>
                </div>
                <Field label="规格 / 尺码" hint="如：35-44码；或 30ml/60ml，按你的产品写"><input aria-label="规格尺码" {...FIELDS.saveProduct.specs} className={inputCls} value={form.specs} onChange={(e) => setForm({ ...form, specs: e.target.value })} /></Field>
                <Field label="卖点"><textarea aria-label="卖点" {...FIELDS.saveProduct.sellingPoints} className={inputCls} value={form.sellingPoints} onChange={(e) => setForm({ ...form, sellingPoints: e.target.value })} placeholder="回复引擎会引用这里的真实卖点" /></Field>
                <Field label="禁忌 / 注意事项" hint="客户问到相关词会转人工"><textarea aria-label="禁忌" {...FIELDS.saveProduct.taboos} className={inputCls} value={form.taboos} onChange={(e) => setForm({ ...form, taboos: e.target.value })} /></Field>
                <Field label="商品描述"><textarea aria-label="商品描述" {...FIELDS.saveProduct.description} className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
                <Field label="图片链接（可选）"><input aria-label="图片链接" {...FIELDS.saveProduct.imageUrl} className={inputCls} value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://…" /></Field>
                <div>
                  <p className="mb-1 text-xs font-medium text-[var(--dim)]">商品图片（最多 8 张，第一张是封面；自动压缩）</p>
                  {form.images.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-2">
                      {form.images.map((img, i) => (
                        <div key={img.key} className="w-20">
                          <img src={img.url} alt={`商品图${i + 1}`} className="h-20 w-20 rounded-lg object-cover" />
                          <div className="mt-1 flex justify-between text-[11px]">
                            <button type="button" aria-label={`设为封面${i + 1}`} disabled={i === 0} className="disabled:opacity-40"
                              onClick={() => setForm({ ...form, images: [img, ...form.images.filter((_, j) => j !== i)] })}>
                              {i === 0 ? "封面" : "设封面"}
                            </button>
                            <button type="button" aria-label={`图片前移${i + 1}`} disabled={i === 0} className="disabled:opacity-40"
                              onClick={() => { const arr = [...form.images]; const a = arr[i - 1]; const b = arr[i]; if (a && b) { arr[i - 1] = b; arr[i] = a; } setForm({ ...form, images: arr }); }}>←</button>
                            <button type="button" aria-label={`图片后移${i + 1}`} disabled={i === form.images.length - 1} className="disabled:opacity-40"
                              onClick={() => { const arr = [...form.images]; const a = arr[i]; const b = arr[i + 1]; if (a && b) { arr[i] = b; arr[i + 1] = a; } setForm({ ...form, images: arr }); }}>→</button>
                            <button type="button" aria-label={`删除图片${i + 1}`} className="text-red-600"
                              onClick={() => setForm({ ...form, images: form.images.filter((_, j) => j !== i) })}>删</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <label className={`${ghostCls} cursor-pointer`}>
                      <Upload size={14} />{uploading ? "上传中…" : "上传图片"}
                      <input type="file" accept="image/*" multiple className="hidden" aria-label="上传商品图片" disabled={uploading || readOnly}
                        onChange={(e) => { void uploadImages(e.target.files); e.target.value = ""; }} />
                    </label>
                    <label className={`${ghostCls} cursor-pointer`}>
                      手机拍照
                      <input type="file" accept="image/*" capture="environment" className="hidden" aria-label="拍照上传商品图" disabled={uploading || readOnly}
                        onChange={(e) => { void uploadImages(e.target.files); e.target.value = ""; }} />
                    </label>
                  </div>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium text-[var(--dim)]">自定义属性（任意字段，如材质、保质期、产地）</p>
                  {form.attributes.map((a, i) => (
                    <div key={i} className="mb-1.5 flex gap-1.5">
                      <input aria-label={`属性名${i + 1}`} className={inputCls} placeholder="属性名" value={a.key}
                        onChange={(e) => setForm({ ...form, attributes: form.attributes.map((x, j) => j === i ? { ...x, key: e.target.value } : x) })} />
                      <input aria-label={`属性值${i + 1}`} className={inputCls} placeholder="属性值" value={a.value}
                        onChange={(e) => setForm({ ...form, attributes: form.attributes.map((x, j) => j === i ? { ...x, value: e.target.value } : x) })} />
                      <button type="button" aria-label={`删除属性${i + 1}`} className="shrink-0 rounded-lg border border-[var(--border)] px-2"
                        onClick={() => setForm({ ...form, attributes: form.attributes.filter((_, j) => j !== i) })}><X size={14} /></button>
                    </div>
                  ))}
                  <button type="button" className={ghostCls} onClick={() => setForm({ ...form, attributes: [...form.attributes, { key: "", value: "" }] })}>
                    <Plus size={14} />加一个自定义属性
                  </button>
                </div>
                <Field label="状态">
                  <select aria-label="商品状态" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                    {["在售", "下架", "预售", "缺货"].map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </Field>
                {formErr && <p className="text-sm text-red-600">{formErr}</p>}
                <div className="flex gap-2">
                  <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={save}>{form.id ? "保存修改" : "保存商品"}</button>
                  {form.id && <button type="button" className={ghostCls} onClick={() => setForm(emptyForm)}>取消编辑</button>}
                </div>
              </div>
            </section>

            <section className="space-y-3">
              {data.products.length === 0 ? (
                <Empty title="还没有商品" desc="先在「品类管理」建你的品类（或一键添加鞋子、纹身产品示例品类），再把真实商品录进来：售价、底价、规格、库存、卖点。回复引擎只用你录入的真实资料报价，不编造。"
                  action={<button type="button" className={btnCls} onClick={() => setTab("categories")}>去建品类</button>} />
              ) : list.length === 0 ? (
                <Empty title="没有符合条件的商品" desc="换个关键词或品类筛选试试。" />
              ) : list.map((p) => (
                <article key={p.id} className={cardCls}>
                  <div className="flex gap-3">
                    {(p.images[0]?.url || p.imageUrl)
                      ? <img src={p.images[0]?.url || p.imageUrl} alt={p.name} className="h-16 w-16 shrink-0 rounded-lg object-cover" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                      : <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)]/15 text-lg font-bold text-[var(--accent)]">{p.name.slice(0, 1)}</div>}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold">{p.name}</h3>
                        {p.categoryName && <Badge text={p.categoryName} tone="blue" />}
                        <Badge text={p.status} tone={p.status === "在售" ? "green" : "gray"} />
                        {p.stock === 0 && <Badge text="缺货" tone="red" />}
                        {!p.images.length && !p.imageUrl && <Badge text="缺图" tone="amber" />}
                        {p.price <= 0 && <Badge text="缺价" tone="red" />}
                        {p.stock > 0 && p.stock <= 10 && <Badge text={`低库存 ${p.stock}`} tone="amber" />}
                      </div>
                      <p className="num mt-1 text-sm">
                        售价 <b>{p.currency} {p.price}</b>
                        {isOwner && p.floorPrice !== null && <span className="text-[var(--dim)]"> · 底价 {p.currency} {p.floorPrice}</span>}
                        <span className="text-[var(--dim)]"> · 库存 {p.stock}{p.specs ? ` · 规格 ${p.specs}` : ""}{p.sku ? ` · SKU ${p.sku}` : ""}</span>
                      </p>
                      {p.sellingPoints && <p className="mt-1 text-sm text-[var(--dim)]">卖点：{p.sellingPoints}</p>}
                      {p.attributes.length > 0 && <p className="mt-1 text-sm text-[var(--dim)]">{p.attributes.map((a) => `${a.key}：${a.value}`).join("；")}</p>}
                      {p.taboos && <p className="mt-1 text-sm text-amber-600 dark:text-amber-400">禁忌：{p.taboos}</p>}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className={btnCls} onClick={() => go("creative", { productId: p.id })}>
                      <Sparkles size={14} />下一步：AI创作
                    </button>
                    <button type="button" className={ghostCls}
                      onClick={() => go("publish", { productName: p.name, categoryName: p.categoryName, title: p.name })}>
                      去发布队列
                    </button>
                    <button type="button" className={ghostCls} onClick={() => go("orders", { productId: p.id })}>
                      给客户建订单
                    </button>
                    <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => edit(p)}>编辑</button>
                    <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                      onClick={() => run(() => api.saveProduct({
                        id: p.id, name: p.name, categoryName: p.categoryName, sku: p.sku, price: p.price,
                        floorPrice: p.floorPrice ?? 0, currency: p.currency, specs: p.specs, stock: p.stock,
                        sellingPoints: p.sellingPoints, taboos: p.taboos, description: p.description,
                        imageUrl: p.imageUrl, attributes: p.attributes, imageKeys: p.images.map((i) => i.key), keepFloor: !isOwner,
                        status: p.status === "在售" ? "下架" : "在售",
                      }))}>
                      {p.status === "在售" ? "下架" : "上架"}
                    </button>
                    <DeleteBtn label={p.name} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteProduct({ id: p.id }))} />
                  </div>
                </article>
              ))}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function CategoriesPanel({ data, run, busy, readOnly }: { data: State; run: Run; busy: boolean; readOnly: boolean }) {
  const empty = { id: undefined as number | undefined, name: "", keywords: "", scriptTemplate: "", promptTemplate: "", handoffKeywords: "", status: "启用" };
  const [form, setForm] = useState(empty);
  const [err, setErr] = useState("");
  const edit = (c: Category) => setForm({ id: c.id, name: c.name, keywords: c.keywords, scriptTemplate: c.scriptTemplate, promptTemplate: c.promptTemplate, handoffKeywords: c.handoffKeywords, status: c.status });
  const save = () => {
    if (!form.name.trim()) { setErr("请填写品类名称"); return; }
    setErr("");
    run(() => api.saveCategory(form).then((r) => { setForm(empty); return r; }));
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
      <section className={`${cardCls} h-fit`}>
        <h2 className="sec-title mb-1">{form.id ? "修改品类" : "新增品类"}</h2>
        <p className="mb-3 text-xs leading-5 text-[var(--dim)]">品类完全自定义：话术、提示词、识别关键词、获客批次都按品类走。鞋子、纹身只是可删除的示例。</p>
        <div className="space-y-3">
          <Field label="品类名称 *"><input aria-label="品类名称" {...FIELDS.saveCategory.name} className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="如：鞋子 / 纹身产品 / 你的其他产品" /></Field>
          <Field label="识别关键词" hint="客户消息出现这些词就判定为该品类，逗号分隔"><input aria-label="识别关键词" {...FIELDS.saveCategory.keywords} className={inputCls} value={form.keywords} onChange={(e) => setForm({ ...form, keywords: e.target.value })} /></Field>
          <Field label="话术模板" hint="可用占位符：{商品名} {价格} {规格} {库存} {卖点}">
            <textarea aria-label="话术模板" {...FIELDS.saveCategory.scriptTemplate} className={inputCls} value={form.scriptTemplate} onChange={(e) => setForm({ ...form, scriptTemplate: e.target.value })}
              placeholder="您好！{商品名} 现在 {价格}，规格：{规格}。{卖点}" />
          </Field>
          <Field label="AI 提示词模板" hint="接入 AI Key 后按此提示词生成回复">
            <textarea aria-label="提示词模板" {...FIELDS.saveCategory.promptTemplate} className={inputCls} value={form.promptTemplate} onChange={(e) => setForm({ ...form, promptTemplate: e.target.value })} />
          </Field>
          <Field label="转人工关键词" hint="命中就转人工，逗号分隔"><input aria-label="转人工关键词" {...FIELDS.saveCategory.handoffKeywords} className={inputCls} value={form.handoffKeywords} onChange={(e) => setForm({ ...form, handoffKeywords: e.target.value })} /></Field>
          <Field label="状态">
            <select aria-label="品类状态" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="启用">启用</option><option value="停用">停用</option>
            </select>
          </Field>
          {err && <p className="text-sm text-red-600">{err}</p>}
          <div className="flex gap-2">
            <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={save}>{form.id ? "保存修改" : "保存品类"}</button>
            {form.id && <button type="button" className={ghostCls} onClick={() => setForm(empty)}>取消编辑</button>}
          </div>
        </div>
      </section>
      <section className="space-y-3">
        {data.categories.length === 0 ? (
          <Empty title="还没有品类" desc="品类不写死，你卖什么就建什么。可以先一键添加鞋子、纹身产品两个示例品类（带关键词和话术模板），之后随时改名、停用或删除；也可以直接在左侧新建你的品类。"
            action={<button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={() => run(() => api.addExampleCategories({}))}>一键添加示例品类（鞋子、纹身产品）</button>} />
        ) : data.categories.map((c) => (
          <article key={c.id} className={cardCls}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{c.name}</h3>
              <Badge text={c.status} tone={c.status === "启用" ? "green" : "gray"} />
              <span className="text-xs text-[var(--dim)]">商品 {data.products.filter((p) => p.categoryName === c.name).length} 个</span>
            </div>
            {c.keywords && <p className="mt-1 text-sm text-[var(--dim)]">识别词：{c.keywords}</p>}
            {c.scriptTemplate && <p className="mt-1 text-sm text-[var(--dim)]">话术：{c.scriptTemplate}</p>}
            {c.handoffKeywords && <p className="mt-1 text-sm text-amber-600 dark:text-amber-400">转人工词：{c.handoffKeywords}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => edit(c)}>编辑</button>
              <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                onClick={() => run(() => api.saveCategory({ ...c, status: c.status === "启用" ? "停用" : "启用" }))}>
                {c.status === "启用" ? "停用" : "启用"}
              </button>
              <DeleteBtn label={`品类${c.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteCategory({ id: c.id }))} />
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}

// ---------- 客户与对话 ----------
function ChatView({ data, run, busy, readOnly, go }: { data: State; run: Run; busy: boolean; readOnly: boolean; go: Go }) {
  const [intent] = useState(readIntent);
  const [selectedId, setSelectedId] = useState<number | null>(intent.customerId ?? null);
  const [platformFilter, setPlatformFilter] = useState("");
  const [incoming, setIncoming] = useState("");
  const [productId, setProductId] = useState("");
  const [draftEdits, setDraftEdits] = useState<Record<number, string>>({});
  const [copied, setCopied] = useState(0);
  const empty = { id: undefined as number | undefined, name: "", platform: "TikTok", handle: "", categoryName: "", country: "", language: "", notes: "", status: "跟进中" };
  const [form, setForm] = useState(() => (intent.customerName || intent.notes || intent.platform)
    ? { ...empty, name: intent.customerName ?? "", platform: intent.platform || "TikTok", categoryName: intent.categoryName ?? "", notes: intent.notes ?? "" }
    : empty);
  const [err, setErr] = useState("");
  const platformOptions = [...data.platforms.filter((pl) => pl.status === "启用").map((pl) => pl.name), "邮件", "其他"];
  const filteredCustomers = data.customers.filter((c) => !platformFilter || c.platform === platformFilter);
  const selected = data.customers.find((c) => c.id === selectedId && (!platformFilter || c.platform === platformFilter)) ?? filteredCustomers[0];
  const msgs = selected ? data.messages.filter((m) => m.customerId === selected.id) : [];
  const cats = data.categories.filter((c) => c.status === "启用");

  const saveCustomer = () => {
    if (!form.name.trim()) { setErr("请填写客户名称"); return; }
    setErr("");
    run(() => api.saveCustomer(form).then((r) => { setForm(empty); return r; }));
  };
  const importRows = (rows: Record<string, unknown>[]) => run(() => api.importCustomers({
    items: rows.map((r) => ({
      name: pick(r, ["名称", "客户名", "name"]), platform: pick(r, ["平台", "platform"]) || "TikTok",
      handle: pick(r, ["账号", "handle"]), categoryName: pick(r, ["品类", "category"]),
      country: pick(r, ["国家", "country"]), language: pick(r, ["语言", "language"]),
      notes: pick(r, ["备注", "notes"]), status: pick(r, ["状态"]) || "跟进中",
    })),
  }));

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--dim)]">
        回复引擎先读该客户全部历史，再按品类用真实商品资料生成草稿；分不清品类先澄清，退款/健康/大额批发/低于底价自动转人工。
        这是<b>全部平台的统一收件箱</b>：TikTok、抖音、快手、小红书、微信、Instagram、Facebook、WhatsApp、YouTube 等客户都在这里，按平台筛选后进入同一客服工作台。
        系统内置 AI 已接通（不用填 Key）：规则引擎先识别品类、匹配商品、校验底价和转人工，AI 再读历史按真实资料写草稿，价格不对会自动退回规则草稿。草稿确认后只记录，<b>不会自动发送到任何平台</b>，请复制到你登录的对应账号发送（待各平台官方接口授权后可自动发）。
      </p>
      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-4">
          <section className={cardCls}>
            <h2 className="sec-title mb-3">{form.id ? "修改客户" : "新增客户"}</h2>
            <div className="space-y-3">
              <Field label="客户名称 *"><input aria-label="客户名称" {...FIELDS.saveCustomer.name} className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="平台">
                  <select aria-label="客户平台" className={inputCls} value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })}>
                    {platformOptions.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </Field>
                <Field label="账号"><input aria-label="客户账号" {...FIELDS.saveCustomer.handle} className={inputCls} value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value })} placeholder="@…" /></Field>
                <Field label="咨询品类">
                  <select aria-label="客户品类" className={inputCls} value={form.categoryName} onChange={(e) => setForm({ ...form, categoryName: e.target.value })}>
                    <option value="">未确定</option>
                    {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                  </select>
                </Field>
                <Field label="国家"><input aria-label="客户国家" {...FIELDS.saveCustomer.country} className={inputCls} value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></Field>
                <Field label="语言"><input aria-label="客户语言" {...FIELDS.saveCustomer.language} className={inputCls} value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} placeholder="中文 / English…" /></Field>
                <Field label="状态">
                  <select aria-label="客户状态" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                    {["跟进中", "已成交", "已拒绝", "勿联系"].map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="备注"><textarea aria-label="客户备注" {...FIELDS.saveCustomer.notes} className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
              {err && <p className="text-sm text-red-600">{err}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveCustomer}>{form.id ? "保存修改" : "保存客户"}</button>
                {form.id && <button type="button" className={ghostCls} onClick={() => setForm(empty)}>取消编辑</button>}
              </div>
              <ImportBox title="导入客户" templateName="客户导入模板.csv" busy={busy} onImport={importRows}
                template={"名称,平台,账号,品类,国家,语言,备注,状态\n示例客户,Instagram,@example,你的品类,US,English,,跟进中\n示例客户2,小红书,小红书号,你的品类,CN,中文,,跟进中\n"} />
            </div>
          </section>

          <section className={cardCls}>
            <h2 className="sec-title mb-2">统一收件箱（{filteredCustomers.length}/{data.customers.length}）</h2>
            <div className="mb-2 flex flex-wrap gap-1.5">
              <button type="button" className={!platformFilter ? btnCls : ghostCls} onClick={() => setPlatformFilter("")}>全部平台</button>
              {platformOptions.filter((x) => data.customers.some((c) => c.platform === x)).map((x) => (
                <button key={x} type="button" className={platformFilter === x ? btnCls : ghostCls} onClick={() => setPlatformFilter(x)}>
                  {x} {data.customers.filter((c) => c.platform === x).length}
                </button>
              ))}
            </div>
            <select aria-label="按平台筛选收件箱" className={`${inputCls} mb-2`} value={platformFilter} onChange={(e) => setPlatformFilter(e.target.value)}>
              <option value="">全部平台</option>
              {platformOptions.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            {data.customers.length === 0
              ? <p className="text-sm text-[var(--dim)]">还没有客户。录入第一个真实客户后，就能粘贴他的消息生成回复草稿。</p>
              : (
                <ul className="space-y-1">
                  {filteredCustomers.map((c) => {
                    const handoff = data.messages.some((m) => m.customerId === c.id && m.status === "转人工");
                    return (
                      <li key={c.id}>
                        <button type="button" onClick={() => setSelectedId(c.id)}
                          className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm ${selected?.id === c.id ? "bg-[linear-gradient(120deg,#0891b2,#22d3ee)] font-bold text-white shadow-[0_8px_16px_-8px_#0891b2]" : "hover:bg-[var(--accent)]/10"}`}>
                          <span className="min-w-0 flex-1 truncate">{c.name}{c.handle ? `（${c.handle}）` : ""}</span>
                          <Badge text={c.platform} />
                          {c.categoryName && <Badge text={c.categoryName} tone="blue" />}
                          {handoff && <Badge text="转人工" tone="red" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
          </section>
        </div>

        <section className={cardCls}>
          {!selected ? (
            <Empty title={data.customers.length ? "该平台暂无客户" : "先录入一个客户"} desc="左侧填写客户名称、来源平台、账号和咨询品类保存后，这里会出现对话区。把客户在任意平台发来的消息粘贴进来，系统会读他的全部历史记录并生成回复草稿。" />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="sec-title">{selected.name}</h2>
                <Badge text={selected.platform} />
                {selected.categoryName && <Badge text={selected.categoryName} tone="blue" />}
                {selected.country && <span className="text-xs text-[var(--dim)]">{selected.country}{selected.language ? ` · ${selected.language}` : ""}</span>}
                <span className="ml-auto flex flex-wrap gap-2">
                  <button type="button" className={btnCls}
                    onClick={() => go("orders", { customerId: selected.id })}>
                    <ShoppingBag size={14} />下一步：建订单收款
                  </button>
                  <button type="button" className={ghostCls}
                    onClick={() => go("orders", { tab: "after", customerId: selected.id, customerName: selected.name })}>
                    建售后工单
                  </button>
                  <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
                    onClick={() => setForm({ id: selected.id, name: selected.name, platform: selected.platform, handle: selected.handle, categoryName: selected.categoryName, country: selected.country, language: selected.language, notes: selected.notes, status: selected.status })}>
                    编辑客户
                  </button>
                  <DeleteBtn label={`客户${selected.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteCustomer({ id: selected.id }))} />
                </span>
              </div>
              {selected.notes && <p className="mt-1 text-sm text-[var(--dim)]">备注：{selected.notes}</p>}

              <div className="mt-4 space-y-3">
                {msgs.length === 0 && <p className="text-sm text-[var(--dim)]">暂无对话记录。在下方粘贴客户的第一条消息即可开始。</p>}
                {msgs.map((m) => (
                  <div key={m.id} className={`flex ${m.direction === "out" ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-6 ${m.direction === "out" ? "border border-indigo-300 bg-indigo-500/14 dark:border-indigo-400/40" : "border border-[var(--border)] bg-[var(--surface-2)]"}`}>
                      <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--dim)]">
                        <span>{m.direction === "out" ? "回复" : "客户"}</span>
                        {m.categoryName && <Badge text={m.categoryName} tone="blue" />}
                        <Badge text={m.status} tone={m.status === "转人工" ? "red" : m.status === "草稿" ? "amber" : m.status === "已确认" ? "green" : "gray"} />
                        <span>{new Date(m.createdAt).toLocaleString("zh-CN")}</span>
                      </div>
                      {m.direction === "out" && (m.status === "草稿" || m.status === "转人工") ? (
                        <>
                          <textarea aria-label={`编辑回复草稿${m.id}`} {...FIELDS.confirmReply.body} className={`${inputCls} min-h-20`}
                            value={draftEdits[m.id] ?? m.body}
                            onChange={(e) => setDraftEdits({ ...draftEdits, [m.id]: e.target.value })} />
                          {m.reason && <p className="mt-1 text-xs text-[var(--dim)]">{m.reason}</p>}
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                              onClick={() => run(() => api.confirmReply({ messageId: m.id, body: draftEdits[m.id] ?? m.body }))}>
                              <CheckCircle2 size={15} />确认这条回复
                            </button>
                            <button type="button" className={ghostCls}
                              onClick={() => { void navigator.clipboard?.writeText(draftEdits[m.id] ?? m.body); setCopied(m.id); }}>
                              <Copy size={15} />{copied === m.id ? "已复制" : "复制去发送"}
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="whitespace-pre-wrap">{m.body}</p>
                          {m.reason && <p className="mt-1 text-xs text-[var(--dim)]">{m.reason}</p>}
                          {m.direction === "out" && (
                            <button type="button" className={`${ghostCls} mt-2`}
                              onClick={() => { void navigator.clipboard?.writeText(m.body); setCopied(m.id); }}>
                              <Copy size={15} />{copied === m.id ? "已复制" : "复制去发送"}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 border-t border-[var(--border)] pt-4">
                <Field label="客户刚发来的消息（粘贴进来）">
                  <textarea aria-label="客户新消息" {...FIELDS.generateReply.incoming} className={`${inputCls} min-h-20`} value={incoming}
                    onChange={(e) => setIncoming(e.target.value)} placeholder="如：这双鞋多少钱？有 42 码吗？ / How much is this?" />
                </Field>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select aria-label="指定商品（可选）" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
                    value={productId} onChange={(e) => setProductId(e.target.value)}>
                    <option value="">自动识别商品</option>
                    {data.products.filter((p) => p.status === "在售").map((p) => (
                      <option key={p.id} value={p.id}>{p.categoryName ? `[${p.categoryName}] ` : ""}{p.name}</option>
                    ))}
                  </select>
                  <button type="button" className={btnCls} disabled={busy || readOnly || !incoming.trim()}
                    onClick={() => run(() => api.generateReply({
                      customerId: selected.id, incoming,
                      productId: productId ? Number(productId) : undefined,
                    }).then((r) => { setIncoming(""); return { message: r.status === "转人工" ? `已转人工：${r.reason}` : `回复草稿已生成（${r.engine}）` }; }))}>
                    <Sparkles size={15} />AI 生成回复草稿
                  </button>
                  <button type="button" className={ghostCls} disabled={busy || readOnly || !incoming.trim()}
                    onClick={() => run(() => api.addMessage({ customerId: selected.id, direction: "in", body: incoming, categoryName: selected.categoryName }).then((r) => { setIncoming(""); return r; }))}>
                    只记录不回复
                  </button>
                </div>
                {data.products.length === 0 && (
                  <p className="mt-2 text-sm text-amber-600 dark:text-amber-400">提示：还没有录入商品，回复引擎无法报价。请先去商品中心录入真实商品。</p>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

// ---------- 线索与决策人 ----------
function ScoreBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-1.5 text-xs">
      <span className="w-12 shrink-0 text-[var(--dim)]">{label}</span>
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--surface-2)]">
        <span className={`block h-full rounded-full ${value >= 65 ? "bg-emerald-500" : value >= 42 ? "bg-amber-500" : "bg-red-400"}`} style={{ width: `${value}%` }} />
      </span>
      <span className="num">{value}</span>
    </div>
  );
}

function LeadsView({ data, run, busy, readOnly, go }: { data: State; run: Run; busy: boolean; readOnly: boolean; go: Go }) {
  const [batchFilter, setBatchFilter] = useState("");
  const [platformFilter, setPlatformFilter] = useState("");
  const [search, setSearch] = useState("");
  const empty = { id: undefined as number | undefined, company: "", contactName: "", roleTitle: "", categoryName: "", country: "", language: "", email: "", phone: "", website: "", source: "", platformName: "", notes: "", status: "待核实", nextDate: "" };
  const [form, setForm] = useState(empty);
  const [err, setErr] = useState("");
  const cats = data.categories.filter((c) => c.status === "启用");
  const batches = useMemo(() => [...new Set(data.leads.map((l) => l.batch))], [data.leads]);
  const list = data.leads.filter((l) =>
    (!platformFilter || l.platformName === platformFilter) &&
    (!batchFilter || l.batch === batchFilter) &&
    (!search || `${l.company}${l.contactName}${l.roleTitle}${l.country}`.toLowerCase().includes(search.toLowerCase())));
  const save = () => {
    if (!form.company.trim() && !form.contactName.trim()) { setErr("公司或联系人至少填一个"); return; }
    setErr("");
    run(() => api.saveLead(form).then((r) => { setForm(empty); return r; }));
  };
  const importRows = (rows: Record<string, unknown>[]) => run(() => api.importLeads({
    items: rows.map((r) => ({
      company: pick(r, ["公司", "company"]), contactName: pick(r, ["联系人", "姓名", "contact", "name"]),
      roleTitle: pick(r, ["职位", "职务", "role", "title"]), categoryName: pick(r, ["品类", "category"]),
      country: pick(r, ["国家", "country"]), language: pick(r, ["语言", "language"]),
      email: pick(r, ["邮箱", "email"]), phone: pick(r, ["电话", "phone"]),
      website: pick(r, ["官网", "网站", "website"]), source: pick(r, ["来源", "source"]),
      platformName: pick(r, ["来源平台", "平台", "platform"]),
      notes: pick(r, ["备注", "notes"]), status: pick(r, ["状态"]) || "待核实",
      nextDate: pick(r, ["下一步日期", "跟进日期", "nextDate"]),
    })),
  }));
  const edit = (l: Lead) => setForm({
    id: l.id, company: l.company, contactName: l.contactName, roleTitle: l.roleTitle, categoryName: l.categoryName,
    country: l.country, language: l.language, email: l.email, phone: l.phone, website: l.website,
    source: l.source, platformName: l.platformName, notes: l.notes, status: l.status, nextDate: l.nextDate,
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--dim)]">
        录入或导入公开商务线索后，系统自动识别决策人（老板/采购/店长优先，业务员/前台排除），按官网、企业邮箱、电话等算可信度，
        线索来源覆盖全部平台（TikTok、抖音、快手、小红书、微信、Instagram、Facebook、WhatsApp、YouTube、Pinterest、X、Telegram、LinkedIn 等），
        再按<b>品类 · 国家 · 语言 · 批次</b>分批。去信息采集建任务即可联网扫描公开渠道找决策人，每日自动运行也会按计划扫描；导入的真实名单同样自动分批跟进。
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-44 flex-1">
          <Search size={15} className="absolute left-2.5 top-2.5 text-[var(--dim)]" />
          <input aria-label="搜索线索" className={`${inputCls} pl-8`} placeholder="搜索公司 / 联系人 / 职位" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select aria-label="按来源平台筛选线索" className="min-h-9 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" value={platformFilter} onChange={(e) => setPlatformFilter(e.target.value)}>
          <option value="">全部来源平台</option>
          {data.platforms.map((pl) => <option key={pl.name} value={pl.name}>{pl.name}</option>)}
          <option value="邮件">邮件</option><option value="其他">其他</option>
        </select>
        <select aria-label="按批次筛选" className="min-h-9 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
          <option value="">全部批次</option>
          {batches.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <ImportBox title="导入线索" templateName="线索导入模板.csv" busy={busy} onImport={importRows}
          template={"公司,联系人,职位,品类,国家,语言,邮箱,电话,官网,来源平台,来源,备注,状态,下一步日期\nExample Store,Alex,Owner,你的品类,US,English,alex@example.com,,https://example.com,Instagram,主页公开信息,想了解批发价,待核实,\n"} />
        {data.leads.length > 0 && (
          <button type="button" className={ghostCls} onClick={() => downloadCsv("线索导出.csv",
            "公司,联系人,职位,品类,国家,语言,邮箱,电话,官网,来源平台,状态,下一步日期,批次,判断\n" + data.leads.map((l) =>
              [l.company, l.contactName, l.roleTitle, l.categoryName, l.country, l.language, l.email, l.phone, l.website, l.platformName, l.status, l.nextDate, l.batch, l.verdict]
                .map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n"))}>
            <Download size={15} />导出线索
          </button>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <section className={`${cardCls} h-fit`}>
          <h2 className="sec-title mb-3">{form.id ? "修改线索" : "新增线索"}</h2>
          <div className="space-y-3">
            <Field label="公司"><input aria-label="线索公司" {...FIELDS.saveLead.company} className={inputCls} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="联系人"><input aria-label="联系人" {...FIELDS.saveLead.contactName} className={inputCls} value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} /></Field>
              <Field label="职位" hint="老板/采购/店长优先"><input aria-label="职位" {...FIELDS.saveLead.roleTitle} className={inputCls} value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} placeholder="Owner / 采购负责人" /></Field>
              <Field label="品类">
                <select aria-label="线索品类" className={inputCls} value={form.categoryName} onChange={(e) => setForm({ ...form, categoryName: e.target.value })}>
                  <option value="">未分类</option>
                  {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="国家"><input aria-label="线索国家" {...FIELDS.saveLead.country} className={inputCls} value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></Field>
              <Field label="语言"><input aria-label="线索语言" {...FIELDS.saveLead.language} className={inputCls} value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} /></Field>
              <Field label="下一步日期"><input aria-label="下一步日期" {...FIELDS.saveLead.nextDate} type="date" className={inputCls} value={form.nextDate} onChange={(e) => setForm({ ...form, nextDate: e.target.value })} /></Field>
            </div>
            <Field label="企业邮箱"><input aria-label="线索邮箱" {...FIELDS.saveLead.email} className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="公开电话"><input aria-label="线索电话" {...FIELDS.saveLead.phone} className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="官网"><input aria-label="线索官网" {...FIELDS.saveLead.website} className={inputCls} value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://…" /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="来源平台">
                <select aria-label="线索来源平台" className={inputCls} value={form.platformName} onChange={(e) => setForm({ ...form, platformName: e.target.value })}>
                  <option value="">未标注</option>
                  {data.platforms.filter((pl) => pl.status === "启用").map((pl) => <option key={pl.name} value={pl.name}>{pl.name}</option>)}
                  <option value="邮件">邮件</option><option value="其他">其他</option>
                </select>
              </Field>
              <Field label="来源说明"><input aria-label="线索来源" {...FIELDS.saveLead.source} className={inputCls} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder="主页公开信息 / 展会…" /></Field>
            </div>
            <Field label="备注" hint="写批发/报价等意向词会提高意向分"><textarea aria-label="线索备注" {...FIELDS.saveLead.notes} className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            <Field label="跟进状态">
              <select aria-label="跟进状态" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {["待核实", "待联系", "已联系", "有意向", "已成交", "已拒绝", "勿联系"].map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex gap-2">
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={save}>{form.id ? "保存修改" : "保存并评分分批"}</button>
              {form.id && <button type="button" className={ghostCls} onClick={() => setForm(empty)}>取消编辑</button>}
            </div>
          </div>
        </section>

        <section className="space-y-3">
          {data.leads.length === 0 ? (
            <Empty title="还没有线索" desc="把你已有的客户名单、展会名片、官网找到的公开商务联系人导入进来，系统立刻帮你筛出能拍板的决策人、排除业务员，并按品类国家语言分批。只用公开商务信息，不抓私人隐私。" />
          ) : list.length === 0 ? (
            <Empty title="没有符合条件的线索" desc="换个批次或关键词试试。" />
          ) : list.map((l) => (
            <article key={l.id} className={cardCls}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{l.company || l.contactName}</h3>
                {l.contactName && l.company && <span className="text-sm text-[var(--dim)]">{l.contactName}</span>}
                {l.roleTitle && <Badge text={l.roleTitle} tone={l.decisionScore >= 90 ? "green" : l.decisionScore <= 5 ? "red" : "gray"} />}
                <Badge text={l.status} tone={l.status === "有意向" ? "green" : l.status === "勿联系" || l.status === "已拒绝" ? "red" : "amber"} />
                {l.platformName && <Badge text={`来自 ${l.platformName}`} tone="blue" />}
              </div>
              <p className="mt-1 text-sm text-[var(--dim)]">{l.batch}{l.nextDate ? ` · 下一步 ${l.nextDate}` : ""}</p>
              <p className="mt-1 text-sm">{l.verdict}</p>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                <ScoreBar label="决策权" value={l.decisionScore} />
                <ScoreBar label="可信度" value={l.credibilityScore} />
                <ScoreBar label="意向" value={l.intentScore} />
              </div>
              {(l.email || l.phone || l.website) && (
                <p className="mt-2 break-all text-sm text-[var(--dim)]">
                  {[l.email, l.phone, l.website].filter(Boolean).join(" · ")}
                </p>
              )}
              {l.notes && <p className="mt-1 text-sm text-[var(--dim)]">备注：{l.notes}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => edit(l)}>编辑</button>
                {l.status !== "已联系" && (
                  <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.saveLead({ ...l, status: "已联系" }))}>标记已联系</button>
                )}
                {!["勿联系", "已拒绝"].includes(l.status) && (
                  <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.convertLeadToCustomer({ id: l.id })
                      .then((r) => { go("chat", { customerId: r.id }); return r; }))}>
                    下一步：转为客户进收件箱
                  </button>
                )}
                <DeleteBtn label={`线索${l.company || l.contactName}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteLead({ id: l.id }))} />
              </div>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}

// ---------- 统一发布队列（一条内容适配多平台） ----------
type Variant = {
  platformName: string; title: string; caption: string; hashtags: string; coverUrl: string;
  sizeSpec: string; contentType: string; account: string; scheduledAt: string; status: string; notes: string;
};
// ---------- AI 创作中心：谁制作图片/广告视频/文案 ----------
// 分工：创作智能体负责制作（提取卖点、文案、脚本、分镜、生图/生视频提示词、防错检查）；
// 老板只需提供真实商品资料和图片，确认敏感内容。图片/视频走生成接口队列，未配置不冒充已生成。
function CheckList({ checks }: { checks: { level: string; label: string; detail: string }[] }) {
  if (!checks.length) return null;
  const tone = (l: string) => l === "高风险" ? "red" as const : l === "提醒" ? "amber" as const : "green" as const;
  return (
    <ul className="space-y-1 text-sm">
      {checks.map((c, i) => (
        <li key={i} className="flex gap-2"><Badge text={`${c.level}·${c.label}`} tone={tone(c.level)} /><span className="text-[var(--dim)]">{c.detail}</span></li>
      ))}
    </ul>
  );
}
function CopyBtn({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={ghostCls} disabled={!text}
      onClick={() => { void navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); }}>
      <Copy size={14} />{done ? "已复制" : label}
    </button>
  );
}

function CreativeView({ data, run, busy, readOnly, go }: { data: State; run: Run; busy: boolean; readOnly: boolean; go: Go }) {
  const [productId, setProductId] = useState(() => readIntent().productId ?? 0);
  const [goal, setGoal] = useState("种草转化");
  const [audience, setAudience] = useState("");
  const [language, setLanguage] = useState("中文");
  const [tone, setTone] = useState("真实种草");
  const [styles, setStyles] = useState<string[]>(["测评式", "开箱", "对比", "教程"]);
  const [ratio, setRatio] = useState("9:16");
  const [duration, setDuration] = useState(30);
  const [includePrice, setIncludePrice] = useState(true);
  const [includeMedia, setIncludeMedia] = useState(true);
  const [extra, setExtra] = useState("");
  const [err, setErr] = useState("");
  const [kindFilter, setKindFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<CreativeAsset | null>(null);
  const [sendFor, setSendFor] = useState(0);
  const [sendPlatforms, setSendPlatforms] = useState<string[]>([]);
  const [sendSchedule, setSendSchedule] = useState("");
  const [confirmSensitive, setConfirmSensitive] = useState(false);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploading, setUploading] = useState(false);
  const [channel, setChannel] = useState("muse");
  const [uploadFromMuse, setUploadFromMuse] = useState(true);

  const product = data.products.find((p) => p.id === productId) ?? data.products[0];
  const imgProvider = data.providers.find((x) => x.purpose === "图片生成" && x.status === "已配置（环境变量）");
  const vidProvider = data.providers.find((x) => x.purpose === "视频生成" && x.status === "已配置（环境变量）");
  const enabledPlatforms = data.platforms.filter((pl) => pl.status === "启用");
  const assets = data.creativeAssets.filter((a) =>
    (!kindFilter || a.kind === kindFilter) && (!statusFilter || a.status === statusFilter) &&
    (!search || `${a.title}${a.productName}${a.categoryName}${a.style}`.toLowerCase().includes(search.toLowerCase())));
  const statusTone = (x: string) => x === "已完成" || x === "已送发布队列" || x === "已确认" ? "green" as const
    : x === "待配置接口" || x === "生成失败" ? "red" as const
    : x === "待生成" || x === "生成中" || x === "待 Muse 制作" || x === "制作中" || x === "待上传结果" ? "blue" as const : "amber" as const;
  const isMuse = (a: CreativeAsset) => a.provider === "Muse 创作通道（本人制作）" || ["待 Muse 制作", "制作中", "待上传结果"].includes(a.status);
  const museWaiting = data.creativeAssets.filter((a) => ["待 Muse 制作", "制作中", "待上传结果"].includes(a.status)).length;
  const museBrief = (a: CreativeAsset) => [
    `Muse，帮我制作这条${a.kind === "文案方案" ? "文案（润色/重写）" : a.kind === "视频生成任务" ? "广告视频" : "图片"}，做完把文件发回给我。`,
    `商品：${a.productName}${a.categoryName ? `（品类：${a.categoryName}）` : ""}`,
    `任务：${a.title}${a.style ? ` · ${a.style}` : ""}${a.ratio ? ` · 比例 ${a.ratio}` : ""}${a.durationSecs ? ` · ${a.durationSecs}秒` : ""}`,
    a.goal ? `目标：${a.goal}${a.audience ? `，人群：${a.audience}` : ""}` : "",
    a.promptText ? `生成提示词：${a.promptText}` : "",
    a.negativePrompt ? `负面词：${a.negativePrompt}` : "",
    a.storyboard ? `分镜：\n${a.storyboard}` : "",
    a.script ? `脚本：\n${a.script}` : "",
    a.body ? `配套文案：\n${a.body}` : "",
    a.hashtags ? `话题：${a.hashtags}` : "",
    "注意：严格按我发的商品图保持实物外观、颜色和形状；价格/规格只用商品资料里的，不编造材质功效，不写底价。",
  ].filter(Boolean).join("\n");

  const generate = () => {
    if (!product) { setErr("请先在商品中心录入一款真实商品"); return; }
    if (!styles.length) { setErr("请至少选择一种文案风格"); return; }
    setErr("");
    run(() => api.generateCreative({
      productId: product.id, goal, audience, language, tone, styles, ratio,
      durationSecs: duration, includePrice, extra, includeMedia, channel,
    }));
  };
  const uploadFile = async (file: File | undefined, assetId: number) => {
    if (!file) return;
    if (file.size > 12.5 * 1024 * 1024) { setErr("文件超过约 12MB，请压缩后上传或回填外部链接"); return; }
    setUploading(true); setErr("");
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const mime = file.type || (file.name.endsWith(".mov") ? "video/quicktime" : file.name.endsWith(".mp4") ? "video/mp4" : "image/jpeg");
      run(() => api.uploadCreativeResult({
        id: assetId, title: uploadTitle, productId: product?.id ?? 0,
        dataBase64: bytesToBase64(buf), mimeType: mime, fileName: file.name,
        fromMuse: assetId ? false : uploadFromMuse,
      }).then((r) => { setUploadTitle(""); return r; }));
    } catch { setErr("读取文件失败，请重试"); } finally { setUploading(false); }
  };
  const send = (a: CreativeAsset) => {
    if (!sendPlatforms.length) { setErr("请至少选择一个要发布的平台"); return; }
    setErr("");
    run(() => api.sendCreativeToPublish({
      id: a.id, platformNames: sendPlatforms, scheduledAt: sendSchedule,
      confirmSensitive, captionOverride: "", titleOverride: "",
    }).then((r) => { setSendFor(0); setConfirmSensitive(false); return r; }));
  };

  return (
    <div className="space-y-4">
      <section className={`${cardCls} border-[var(--accent)]`}>
        <h2 className="sec-title"><Sparkles size={18} className="text-[var(--accent)]" />首选生成服务商：Muse 创作通道（本人制作）——已接通</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-6">
          <li><b>指派任务：</b>下面选商品一键生成整套素材，图片/视频（可选含文案润色）默认指派给 Muse，状态「待 Muse 制作」；已有任务也能点「指派给 Muse 制作」。</li>
          <li><b>去 Muse 对话制作：</b>在 Muse 对话里发商品图和你的要求（素材卡上有「复制给 Muse 的任务单」，粘贴过去即可），Muse 本人制作图片/广告视频/文案。</li>
          <li><b>交付回系统：</b>Muse 把文件发回后，在对应素材卡点「上传 Muse 制作结果」（或编辑填结果链接），状态变「已完成」，系统自动关联商品与文案话题。</li>
          <li><b>发布：</b>点「一键送发布队列」，标题/文案/话题/尺寸按各平台适配。</li>
        </ol>
        <p className="mt-2 rounded-lg bg-amber-500/15 px-3 py-2 text-sm leading-6 text-amber-700 dark:text-amber-300">
          如实说明：当前<b>没有可供商家软件自动调用的 Muse 官方接口</b>，这条通道是 Hu 个人使用时由 <b>Muse 本人制作交付</b>，不是自动 API；
          以后卖给商家，需官方接口或替换为其他生成服务商。其他生成服务商仍可选作降级（在「AI接口池」登记，Key 放服务器环境变量）。
          创作智能体仍负责提取卖点、写文案脚本分镜、出生图/生视频提示词和防错检查；你只需提供真实商品资料图片并确认敏感内容，底价绝不写进文案。
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge text={`Muse 本人制作：首选已接通${museWaiting ? ` · ${museWaiting} 个任务待制作/待上传` : ""}`} tone="green" />
          <Badge text={imgProvider ? `图片生成降级：${imgProvider.provider}${imgProvider.model ? ` / ${imgProvider.model}` : ""}（已配置）` : "图片生成降级：未配置其他服务商"} tone={imgProvider ? "green" : "amber"} />
          <Badge text={vidProvider ? `视频生成降级：${vidProvider.provider}${vidProvider.model ? ` / ${vidProvider.model}` : ""}（已配置）` : "视频生成降级：未配置其他服务商"} tone={vidProvider ? "green" : "amber"} />
          <button type="button" className={ghostCls} onClick={() => go("providers")}>去 AI 接口池看通道</button>
          <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={() => run(() => api.refreshCreativeQueue({}))}>刷新生成队列状态</button>
        </div>
      </section>

      {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}

      {data.products.length === 0 ? (
        <Empty title="还没有商品，创作智能体无从下手" desc="先去商品中心录入一款真实商品：品类、卖点、售价、规格、禁忌和图片写准，创作智能体才能生成不串品类、不报错价的文案和提示词。"
          action={<button type="button" className={btnCls} onClick={() => go("products")}>去商品中心录入</button>} />
      ) : (
        <section className={cardCls}>
          <h2 className="sec-title mb-3">选商品 → 一键生成整套素材</h2>
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="选择商品（任意自定义品类）">
              <select aria-label="创作商品" className={inputCls} value={product?.id ?? 0} onChange={(e) => setProductId(Number(e.target.value))}>
                {data.products.map((p) => <option key={p.id} value={p.id}>{p.categoryName ? `[${p.categoryName}] ` : ""}{p.name}</option>)}
              </select>
            </Field>
            <Field label="创作目标">
              <select aria-label="创作目标" className={inputCls} value={goal} onChange={(e) => setGoal(e.target.value)}>
                {["种草转化", "新品发布", "批发询盘", "直播引流", "清库存"].map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="目标人群"><input aria-label="目标人群" {...FIELDS.generateCreative.audience} className={inputCls} value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="如：海外批发商 / 年轻女生" /></Field>
            <Field label="语言">
              <select aria-label="创作语言" className={inputCls} value={language} onChange={(e) => setLanguage(e.target.value)}>
                {["中文", "English", "中英双语"].map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="语气">
              <select aria-label="创作语气" className={inputCls} value={tone} onChange={(e) => setTone(e.target.value)}>
                {["真实种草", "专业测评", "幽默口语", "高端大气", "批发商务"].map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="画面比例">
                <select aria-label="画面比例" className={inputCls} value={ratio} onChange={(e) => setRatio(e.target.value)}>
                  {["9:16", "3:4", "4:5", "1:1", "16:9"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </Field>
              <Field label="视频时长（秒）">
                <input aria-label="视频时长" {...FIELDS.generateCreative.durationSecs} type="number" className={inputCls} value={duration}
                  onChange={(e) => setDuration(Math.min(180, Math.max(10, Number(e.target.value) || 30)))} />
              </Field>
            </div>
            <Field label="补充角度（可选，你提供才写）">
              <input aria-label="补充角度" {...FIELDS.generateCreative.extra} className={inputCls} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="如：婚礼季主推款" />
            </Field>
            <div className="flex flex-wrap items-end gap-4 pb-1 text-sm">
              <label className="flex min-h-9 items-center gap-2">
                <input type="checkbox" className="h-4 w-4" checked={includePrice} onChange={(e) => setIncludePrice(e.target.checked)} />文案写售价
              </label>
              <label className="flex min-h-9 items-center gap-2">
                <input type="checkbox" className="h-4 w-4" checked={includeMedia} onChange={(e) => setIncludeMedia(e.target.checked)} />同时生成图片/视频任务
              </label>
            </div>
            <Field label="制作通道（首选 Muse 本人制作）">
              <select aria-label="制作通道" className={inputCls} value={channel} onChange={(e) => setChannel(e.target.value)}>
                <option value="muse">首选：Muse 本人制作（图片/视频指派 Muse）</option>
                <option value="museAll">Muse 本人制作（含文案润色，全部指派 Muse）</option>
                <option value="provider">其他生成服务商接口（降级 / 商家版）</option>
              </select>
            </Field>
          </div>
          <p className="mb-2 mt-4 text-sm font-medium">文案风格（可多选，每种一套）</p>
          <div className="flex flex-wrap gap-2">
            {["测评式", "开箱", "对比", "教程", "种草", "批发询盘"].map((st) => (
              <button key={st} type="button" aria-pressed={styles.includes(st)}
                className={styles.includes(st) ? btnCls : ghostCls}
                onClick={() => setStyles(styles.includes(st) ? styles.filter((x) => x !== st) : [...styles, st])}>
                {styles.includes(st) ? "✓ " : ""}{st}
              </button>
            ))}
          </div>
          {product && (
            <div className="mt-4 flex gap-3 rounded-xl bg-[var(--surface-2)] p-3 text-sm">
              {(product.images[0]?.url || product.imageUrl) && (
                <img src={product.images[0]?.url || product.imageUrl} alt={product.name} className="h-16 w-16 shrink-0 rounded-lg object-cover" />
              )}
              <div className="min-w-0 leading-6">
                <p><b>{product.name}</b>{product.categoryName && <Badge text={product.categoryName} tone="blue" />}</p>
                <p className="text-[var(--dim)]">
                  售价 {product.price ? `${product.currency} ${product.price}` : "未填"} · 规格 {product.specs || "未填"} · 库存 {product.stock} · 图片 {product.images.length} 张
                </p>
                <p className="text-[var(--dim)]">卖点：{product.sellingPoints || "未填（文案只能用名称/规格/属性，不编造）"}</p>
                {product.taboos && <p className="text-[var(--dim)]">禁忌：{product.taboos}（创作自动避开并检查）</p>}
                {product.images.length === 0 && !product.imageUrl && (
                  <p className="text-amber-600">⚠️ 还没有商品图：生图/图生视频没有真实参考，生成结果可能与实物不符，建议先去商品中心上传。</p>
                )}
              </div>
            </div>
          )}
          <button type="button" className={`${btnCls} mt-4`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={generate}>
            <Sparkles size={15} />生成整套素材{channel === "provider" ? "（走生成服务商）" : "并指派 Muse 制作"}
          </button>
          <span className="ml-2 text-xs text-[var(--dim)]">文案/脚本/分镜/提示词立即生成并保存；{channel === "provider" ? "图片/视频进入服务商生成队列" : "图片/视频指派 Muse 本人制作，去对话发商品图推进"}</span>
        </section>
      )}

      <section className={cardCls}>
        <h2 className="sec-title mb-1">Muse 制作交付后上传回素材库</h2>
        <p className="mb-3 text-sm text-[var(--dim)]">Muse 在对话里制作完成、把文件发回给你后，上传到这里（自动关联上面所选商品与该商品最新文案话题），再一键送发布队列。外部工具生成的文件也能传（图片 JPG/PNG/WebP，视频 MP4/WebM/MOV，约 12MB 内）。挂到具体任务上请用素材卡上的「上传 Muse 制作结果」。</p>
        <div className="flex flex-wrap gap-2">
          <input aria-label="上传素材标题" {...FIELDS.uploadCreativeResult.title} className={`${inputCls} max-w-xs`} value={uploadTitle}
            onChange={(e) => setUploadTitle(e.target.value)} placeholder="素材标题（可选）" />
          <label className="flex min-h-9 items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4" checked={uploadFromMuse} onChange={(e) => setUploadFromMuse(e.target.checked)} />
            这是 Muse 本人制作交付的
          </label>
          <label className={`${ghostCls} cursor-pointer`}>
            <Upload size={15} />{uploading ? "上传中…" : "上传图片/视频素材"}
            <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" className="hidden"
              aria-label="上传创作素材" disabled={uploading || readOnly}
              onChange={(e) => void uploadFile(e.target.files?.[0], 0)} />
          </label>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <h2 className="sec-title">素材库（{data.creativeAssets.length}）</h2>
        <label className="relative min-w-40 flex-1">
          <Search size={15} className="absolute left-2.5 top-2.5 text-[var(--dim)]" />
          <input aria-label="搜索素材" className={`${inputCls} pl-8`} placeholder="搜索素材 / 商品 / 品类" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select aria-label="按类型筛选素材" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}>
          <option value="">全部类型</option>
          {["文案方案", "图片生成任务", "视频生成任务", "上传素材"].map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <select aria-label="按状态筛选素材" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">全部状态</option>
          {["待 Muse 制作", "制作中", "待上传结果", "待确认", "已确认", "待配置接口", "待生成", "生成中", "已完成", "生成失败", "已送发布队列", "已归档"].map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>

      {data.creativeAssets.length === 0 ? (
        <Empty title="素材库还是空的" desc="选一款商品点「生成整套素材并指派 Muse 制作」，文案方案、脚本、分镜、提示词和指派给 Muse 的图片/视频任务会保存在这里，刷新不丢。" />
      ) : assets.length === 0 ? (
        <Empty title="没有符合条件的素材" desc="换个类型、状态或关键词试试。" />
      ) : assets.map((a) => {
        const high = a.checks.filter((c) => c.level === "高风险");
        return (
          <article key={a.id} className={cardCls}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{a.title}</h3>
              <Badge text={a.kind} tone="blue" />
              {a.style && <Badge text={a.style} />}
              <Badge text={a.status} tone={statusTone(a.status)} />
              {isMuse(a) && <Badge text="Muse 本人制作" tone="green" />}
              {a.categoryName && <Badge text={a.categoryName} />}
              {high.length > 0 && <Badge text={`防错高风险 ${high.length}`} tone="red" />}
              <span className="text-xs text-[var(--dim)]">{a.productName} · {a.source}{a.provider ? ` · ${a.provider}${a.model ? `/${a.model}` : ""}` : ""} · {new Date(a.createdAt).toLocaleString("zh-CN")}</span>
            </div>

            {a.hasResult && a.resultUrl && (
              a.resultMime.startsWith("video/") || a.kind === "视频生成任务"
                ? <video src={a.resultUrl} controls className="mt-3 max-h-72 w-full rounded-xl bg-black object-contain" />
                : <img src={a.resultUrl} alt={a.title} className="mt-3 max-h-72 rounded-xl object-contain" />
            )}

            {editing?.id === a.id ? (
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <Field label="标题"><input aria-label="素材标题" {...FIELDS.saveCreativeAsset.title} className={inputCls} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
                <Field label="封面字"><input aria-label="封面字" {...FIELDS.saveCreativeAsset.coverText} className={inputCls} value={editing.coverText} onChange={(e) => setEditing({ ...editing, coverText: e.target.value })} /></Field>
                <Field label="正文文案"><textarea aria-label="正文文案" {...FIELDS.saveCreativeAsset.body} className={`${inputCls} min-h-24`} value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} /></Field>
                <Field label="话题标签"><textarea aria-label="话题标签" {...FIELDS.saveCreativeAsset.hashtags} className={inputCls} value={editing.hashtags} onChange={(e) => setEditing({ ...editing, hashtags: e.target.value })} /></Field>
                <Field label="口播稿"><textarea aria-label="口播稿" {...FIELDS.saveCreativeAsset.voiceover} className={`${inputCls} min-h-20`} value={editing.voiceover} onChange={(e) => setEditing({ ...editing, voiceover: e.target.value })} /></Field>
                <Field label="广告脚本"><textarea aria-label="广告脚本" {...FIELDS.saveCreativeAsset.script} className={`${inputCls} min-h-24`} value={editing.script} onChange={(e) => setEditing({ ...editing, script: e.target.value })} /></Field>
                <Field label="分镜"><textarea aria-label="分镜" {...FIELDS.saveCreativeAsset.storyboard} className={`${inputCls} min-h-24`} value={editing.storyboard} onChange={(e) => setEditing({ ...editing, storyboard: e.target.value })} /></Field>
                <Field label="生成提示词"><textarea aria-label="生成提示词" {...FIELDS.saveCreativeAsset.promptText} className={`${inputCls} min-h-24`} value={editing.promptText} onChange={(e) => setEditing({ ...editing, promptText: e.target.value })} /></Field>
                <Field label="负面提示词"><textarea aria-label="负面提示词" {...FIELDS.saveCreativeAsset.negativePrompt} className={inputCls} value={editing.negativePrompt} onChange={(e) => setEditing({ ...editing, negativePrompt: e.target.value })} /></Field>
                <Field label="结果链接（Muse 交付/外部生成后回填）"><input aria-label="外部结果链接" {...FIELDS.saveCreativeAsset.resultUrl} className={inputCls} value={editing.resultUrl} onChange={(e) => setEditing({ ...editing, resultUrl: e.target.value })} placeholder="https://…" /></Field>
                <div className="flex gap-2 md:col-span-2">
                  <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.saveCreativeAsset({
                      id: editing.id, title: editing.title, body: editing.body, hashtags: editing.hashtags,
                      coverText: editing.coverText, voiceover: editing.voiceover, script: editing.script,
                      storyboard: editing.storyboard, promptText: editing.promptText, negativePrompt: editing.negativePrompt,
                      status: editing.status, resultUrl: editing.resultUrl.startsWith("http") ? editing.resultUrl : "", notes: editing.notes,
                    }).then((r) => { setEditing(null); return r; }))}>
                    保存并重跑防错检查
                  </button>
                  <button type="button" className={ghostCls} onClick={() => setEditing(null)}>取消编辑</button>
                </div>
              </div>
            ) : (
              <div className="mt-2 space-y-2 text-sm leading-6">
                {a.body && <p className="whitespace-pre-wrap">{a.body}</p>}
                {a.hashtags && <p className="text-[var(--accent)]">{a.hashtags}</p>}
                {a.coverText && <p><b>封面字：</b>{a.coverText}</p>}
                {a.voiceover && <details><summary className="cursor-pointer font-medium">口播稿</summary><p className="whitespace-pre-wrap text-[var(--dim)]">{a.voiceover}</p></details>}
                {a.script && <details><summary className="cursor-pointer font-medium">广告脚本</summary><p className="whitespace-pre-wrap text-[var(--dim)]">{a.script}</p></details>}
                {a.storyboard && <details><summary className="cursor-pointer font-medium">分镜</summary><p className="whitespace-pre-wrap text-[var(--dim)]">{a.storyboard}</p></details>}
                {a.promptText && (
                  <details open={a.status === "待配置接口" || a.status === "待 Muse 制作"}>
                    <summary className="cursor-pointer font-medium">生成提示词{a.ratio ? `（${a.ratio}${a.durationSecs ? ` · ${a.durationSecs}秒` : ""}）` : ""}</summary>
                    <p className="whitespace-pre-wrap rounded-lg bg-[var(--surface-2)] p-2 text-[var(--dim)]">{a.promptText}</p>
                    {a.negativePrompt && <p className="mt-1 text-[var(--dim)]"><b>负面词：</b>{a.negativePrompt}</p>}
                  </details>
                )}
                {a.notes && <p className="text-xs text-[var(--dim)]">{a.notes}</p>}
                <details>
                  <summary className="cursor-pointer font-medium">防错检查{high.length ? `（高风险 ${high.length} 项）` : ""}</summary>
                  <div className="mt-1"><CheckList checks={a.checks} /></div>
                </details>
              </div>
            )}

            {sendFor === a.id && (
              <div className="mt-3 rounded-xl border border-[var(--border)] p-3">
                <p className="mb-2 text-sm font-medium">送入统一发布队列：选择平台（标题/文案/话题/尺寸自动按平台适配）</p>
                <div className="flex flex-wrap gap-2">
                  {enabledPlatforms.map((pl) => (
                    <button key={pl.name} type="button" aria-pressed={sendPlatforms.includes(pl.name)}
                      className={sendPlatforms.includes(pl.name) ? btnCls : ghostCls}
                      onClick={() => setSendPlatforms(sendPlatforms.includes(pl.name) ? sendPlatforms.filter((x) => x !== pl.name) : [...sendPlatforms, pl.name])}>
                      {sendPlatforms.includes(pl.name) ? "✓ " : ""}{pl.name}
                    </button>
                  ))}
                  <button type="button" className={ghostCls} onClick={() => setSendPlatforms(enabledPlatforms.map((pl) => pl.name))}>全选全部平台</button>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Field label="排期（可选）">
                    <input aria-label="发布排期" type="datetime-local" className={inputCls} value={sendSchedule} onChange={(e) => setSendSchedule(e.target.value)} />
                  </Field>
                  {high.length > 0 && (
                    <label className="flex min-h-9 items-center gap-2 text-sm text-red-600">
                      <input type="checkbox" className="h-4 w-4" checked={confirmSensitive} onChange={(e) => setConfirmSensitive(e.target.checked)} />
                      我已确认敏感内容（防错高风险 {high.length} 项）
                    </label>
                  )}
                  <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={() => send(a)}>
                    <Send size={15} />确认送入发布队列（{sendPlatforms.length} 个平台）
                  </button>
                  <button type="button" className={ghostCls} onClick={() => setSendFor(0)}>取消</button>
                </div>
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              {a.kind === "文案方案" && a.status === "待确认" && (
                <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.saveCreativeAsset({ id: a.id, title: a.title, body: a.body, hashtags: a.hashtags, coverText: a.coverText, voiceover: a.voiceover, script: a.script, storyboard: a.storyboard, promptText: a.promptText, negativePrompt: a.negativePrompt, status: "已确认", resultUrl: "", notes: a.notes }))}>
                  确认敏感内容无误
                </button>
              )}
              {a.kind === "文案方案" && isMuse(a) && a.status === "待上传结果" && (
                <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.saveCreativeAsset({ id: a.id, title: a.title, body: a.body, hashtags: a.hashtags, coverText: a.coverText, voiceover: a.voiceover, script: a.script, storyboard: a.storyboard, promptText: a.promptText, negativePrompt: a.negativePrompt, status: "已确认", resultUrl: "", notes: a.notes }))}>
                  Muse 文案已回填，确认敏感内容
                </button>
              )}
              {!isMuse(a) && !["已完成", "已送发布队列", "已归档"].includes(a.status) && a.kind !== "上传素材" && (
                <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.advanceCreativeTask({ id: a.id, action: "指派给Muse" }))}>
                  <Sparkles size={15} />指派给 Muse 制作
                </button>
              )}
              {isMuse(a) && ["待 Muse 制作", "制作中", "待上传结果"].includes(a.status) && (
                <CopyBtn text={museBrief(a)} label="复制给 Muse 的任务单" />
              )}
              {isMuse(a) && a.status === "待 Muse 制作" && (
                <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.advanceCreativeTask({ id: a.id, action: "开始制作" }))}>标记 Muse 制作中</button>
              )}
              {isMuse(a) && a.status === "制作中" && (
                <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.advanceCreativeTask({ id: a.id, action: "待上传结果" }))}>制作完成，待上传结果</button>
              )}
              {isMuse(a) && ["待 Muse 制作", "制作中", "待上传结果"].includes(a.status) && (
                <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.advanceCreativeTask({ id: a.id, action: "改用生成服务商" }))}>改用生成服务商</button>
              )}
              {a.kind === "文案方案" && (
                <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.aiPolishCreative({ id: a.id }))}>
                  <Sparkles size={15} />AI 润色文案
                </button>
              )}
              {a.kind === "图片生成任务" && a.status !== "已完成" && a.status !== "已送发布队列" && (
                <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.aiGenerateImage({ id: a.id }))}>
                  <Sparkles size={15} />AI 直接生图
                </button>
              )}
              <button type="button" className={btnCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
                onClick={() => { setSendFor(sendFor === a.id ? 0 : a.id); setSendPlatforms(["TikTok", "抖音", "小红书", "Instagram"].filter((x) => enabledPlatforms.some((pl) => pl.name === x))); }}>
                <Send size={15} />一键送发布队列
              </button>
              {a.promptText && <CopyBtn text={a.promptText} label="复制提示词" />}
              {a.body && <CopyBtn text={`${a.title}\n${a.body}\n${a.hashtags}`} label="复制文案" />}
              {a.kind !== "文案方案" && a.status === "待生成" && (
                <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.advanceCreativeTask({ id: a.id, action: "开始生成" }))}>开始生成</button>
              )}
              {["待配置接口", "生成失败", "已取消"].includes(a.status) && (
                <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.advanceCreativeTask({ id: a.id, action: "重新排队" }))}>重新排队</button>
              )}
              {a.kind !== "文案方案" && a.status === "生成中" && (
                <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.advanceCreativeTask({ id: a.id, action: "标记失败" }))}>标记失败</button>
              )}
              {a.kind !== "文案方案" && !a.hasResult && (
                <label className={`${ghostCls} cursor-pointer`}>
                  <Upload size={14} />{isMuse(a) ? "上传 Muse 制作结果" : "上传生成结果"}
                  <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" className="hidden"
                    aria-label={`上传${a.title}的生成结果`} disabled={uploading || readOnly}
                    onChange={(e) => void uploadFile(e.target.files?.[0], a.id)} />
                </label>
              )}
              <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => setEditing(a)}>编辑素材</button>
              <DeleteBtn label={`素材${a.title}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteCreativeAsset({ id: a.id }))} />
            </div>
          </article>
        );
      })}
    </div>
  );
}

// ---------- 邮件中心：群发 + 客服邮件，合规优先 ----------
function EmailView({ data, run, busy, readOnly, canInbox, go }: { data: State; run: Run; busy: boolean; readOnly: boolean; canInbox: boolean; go: Go }) {
  const [tab, setTab] = useState<"campaigns" | "contacts" | "templates" | "inbox">("campaigns");
  const [err, setErr] = useState("");
  const provider = data.providers.find((x) => x.purpose === "邮件发送" && x.status === "已配置（环境变量）");
  const cats = data.categories.filter((c) => c.status === "启用");
  const groups = [...new Set(data.emailContacts.map((c) => c.groupName).filter(Boolean))];

  const emptyContact = { id: undefined as number | undefined, name: "", email: "", company: "", categoryName: "", groupName: "", language: "", country: "", source: "", status: "未确认", consentSource: "", consentAt: "", tags: "", notes: "" };
  const [contact, setContact] = useState(emptyContact);
  const [contactSearch, setContactSearch] = useState("");
  const [contactStatus, setContactStatus] = useState("");
  const emptyTemplate = { id: undefined as number | undefined, name: "", subject: "", body: "您好，\n\n{{正文}}\n\n—— {{公司名}}\n不想再收到这类邮件？点这里退订：{{退订链接}}", categoryName: "", language: "中文", status: "启用", notes: "" };
  const [template, setTemplate] = useState(emptyTemplate);
  const emptyCampaign = { id: undefined as number | undefined, name: "", templateId: 0, subject: "", body: "", groupName: "", categoryName: "", scheduledAt: "", notes: "" };
  const [campaign, setCampaign] = useState(emptyCampaign);
  const [metrics, setMetrics] = useState<Record<number, { sent: string; opened: string; clicked: string; replied: string; bounced: string; unsub: string }>>({});
  const emptyInbox = { fromName: "", fromEmail: "", subject: "", body: "", receivedAt: "", source: "手动录入" };
  const [inboxForm, setInboxForm] = useState(emptyInbox);
  const [inboxDrafts, setInboxDrafts] = useState<Record<number, string>>({});
  const [emailAccount, setEmailAccount] = useState("2036");
  const [gmailText, setGmailText] = useState("");

  const checkGmail = async () => {
    setErr("");
    setGmailText("正在检查…");
    try {
      const r = await api.gmailStatus({});
      setGmailText(r.accounts.map((a) => `${a.account}：${a.configured ? (a.email || a.error) : "未配置"}`).join(" ｜ "));
    } catch (e) {
      setGmailText(e instanceof Error ? e.message : "检查失败");
    }
  };
  const saveContact = () => {
    if (!contact.email.trim()) { setErr("请填写联系人邮箱"); return; }
    setErr(""); run(() => api.saveEmailContact(contact).then((r) => { setContact(emptyContact); return r; }));
  };
  const saveTemplate = () => {
    if (!template.name.trim() || !template.subject.trim()) { setErr("请填写模板名称和主题"); return; }
    setErr(""); run(() => api.saveEmailTemplate(template).then((r) => { setTemplate(emptyTemplate); return r; }));
  };
  const saveCampaign = () => {
    if (!campaign.name.trim() || !campaign.subject.trim()) { setErr("请填写活动名称和主题"); return; }
    setErr(""); run(() => api.saveEmailCampaign(campaign).then((r) => { setCampaign(emptyCampaign); return r; }));
  };
  const applyTemplate = (id: number) => {
    const tpl = data.emailTemplates.find((x) => x.id === id);
    setCampaign({ ...campaign, templateId: id, subject: tpl?.subject ?? campaign.subject, body: tpl?.body ?? campaign.body, categoryName: tpl?.categoryName ?? campaign.categoryName });
  };
  const saveInbox = () => {
    if (!inboxForm.subject.trim() && !inboxForm.body.trim()) { setErr("请填写邮件主题或正文"); return; }
    setErr(""); run(() => api.saveEmailInbox(inboxForm).then((r) => { setInboxForm(emptyInbox); return r; }));
  };
  const contacts = data.emailContacts.filter((c) =>
    (!contactStatus || c.status === contactStatus) &&
    (!contactSearch || `${c.name}${c.email}${c.company}${c.groupName}`.toLowerCase().includes(contactSearch.toLowerCase())));
  const subscribed = data.emailContacts.filter((c) => c.status === "已订阅").length;
  const campaignTone = (x: string) => x.startsWith("已发送") ? "green" as const : x === "待发送" || x === "发送中" ? "blue" as const : x === "待配置发送服务" ? "red" as const : "amber" as const;

  return (
    <div className="space-y-4">
      <section className={`${cardCls} border-[var(--accent)]`}>
        <h2 className="sec-title"><Mail size={18} className="text-[var(--accent)]" />邮件群发与客服邮件</h2>
        <p className="mt-1 text-sm leading-6 text-[var(--dim)]">
          合规红线：<b>只发给已订阅、主动留资或公开商务联系方式且可退订的人；不买名单、不批量骚扰。</b>
          每封群发必须带退订链接，已退订/勿联系/未确认自动跳过。
          {provider
            ? <>发送服务商已配置：<b>{provider.provider}</b>{provider.model ? ` / ${provider.model}` : ""}（Key 在服务器环境变量，不进页面）。</>
            : <>还没配置邮件发送服务商：活动可以建、可以入队，但会停在「待配置发送服务」，<b>不会冒充已发</b>。去「AI接口池」登记邮件发送服务商，Key 放服务器环境变量。</>}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Badge text={`联系人 ${data.emailContacts.length}`} tone="blue" />
          <Badge text={`已订阅 ${subscribed}`} tone={subscribed ? "green" : "amber"} />
          <Badge text={`已退订 ${data.emailContacts.filter((c) => c.status === "已退订").length}`} />
          <Badge text={`待处理客服邮件 ${data.summary.emailInboxPending}`} tone={data.summary.emailInboxPending ? "amber" : "green"} />
          <label className="inline-flex items-center gap-1.5 text-sm text-[var(--dim)]">
            发信账号
            <select aria-label="Gmail 发信账号" className={`${inputCls} w-auto py-1.5`} value={emailAccount} onChange={(e) => setEmailAccount(e.target.value)}>
              <option value="2036">2036</option>
              <option value="2038">2038</option>
            </select>
          </label>
          <button type="button" className={ghostCls} disabled={busy || readOnly} onClick={() => void checkGmail()}>
            检查 Gmail 连接
          </button>
          <button type="button" className={ghostCls} disabled={busy || readOnly}
            onClick={() => { setErr(""); setGmailText("正在拉取最近邮件…"); run(() => api.syncGmailInbox({ account: "", query: "in:inbox newer_than:7d", max: 20 })); }}>
            同步 Gmail 收件箱
          </button>
          {!provider && <button type="button" className={ghostCls} onClick={() => go("providers")}>去配置发送服务商</button>}
        </div>
        {gmailText && <p className="mt-2 text-xs leading-5 text-[var(--dim)]">{gmailText}</p>}
      </section>
      {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="邮件中心页签">
        {([["campaigns", "群发活动"], ["contacts", "联系人名单"], ["templates", "邮件模板"], ["inbox", "客服收件箱"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? btnCls : ghostCls} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      {tab === "campaigns" && (
        <div className="space-y-4">
          <section className={cardCls}>
            <h3 className="sec-title mb-3">{campaign.id ? "修改群发活动" : "新建群发活动"}</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="活动名称 *"><input aria-label="活动名称" {...FIELDS.saveEmailCampaign.name} className={inputCls} value={campaign.name} onChange={(e) => setCampaign({ ...campaign, name: e.target.value })} placeholder="如：新品上架通知-批发商" /></Field>
              <Field label="套用模板">
                <select aria-label="套用邮件模板" className={inputCls} value={campaign.templateId} onChange={(e) => applyTemplate(Number(e.target.value))}>
                  <option value={0}>不套用模板</option>
                  {data.emailTemplates.filter((x) => x.status === "启用").map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </Field>
              <Field label="排期发送"><input aria-label="群发排期" type="datetime-local" className={inputCls} value={campaign.scheduledAt} onChange={(e) => setCampaign({ ...campaign, scheduledAt: e.target.value })} /></Field>
              <Field label="目标分组">
                <select aria-label="目标分组" className={inputCls} value={campaign.groupName} onChange={(e) => setCampaign({ ...campaign, groupName: e.target.value })}>
                  <option value="">全部分组</option>
                  {groups.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </Field>
              <Field label="目标品类">
                <select aria-label="目标品类" className={inputCls} value={campaign.categoryName} onChange={(e) => setCampaign({ ...campaign, categoryName: e.target.value })}>
                  <option value="">全部品类</option>
                  {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="邮件主题 *"><input aria-label="邮件主题" {...FIELDS.saveEmailCampaign.subject} className={inputCls} value={campaign.subject} onChange={(e) => setCampaign({ ...campaign, subject: e.target.value })} /></Field>
            </div>
            <Field label="正文（必须含 {{退订链接}}，建议含 {{公司名}}）">
              <textarea aria-label="邮件正文" {...FIELDS.saveEmailCampaign.body} className={`${inputCls} mt-3 min-h-32`} value={campaign.body}
                onChange={(e) => setCampaign({ ...campaign, body: e.target.value })}
                placeholder={"您好，\n\n新品上架……\n\n—— {{公司名}}\n退订：{{退订链接}}"} />
            </Field>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveCampaign}>{campaign.id ? "保存修改" : "保存为草稿"}</button>
              {campaign.id && <button type="button" className={ghostCls} onClick={() => setCampaign(emptyCampaign)}>取消编辑</button>}
              <span className="text-xs leading-9 text-[var(--dim)]">保存后点活动卡上的「加入发送队列」，合规检查通过才会入队</span>
            </div>
          </section>

          {data.emailCampaigns.length === 0 ? (
            <Empty title="还没有群发活动" desc="先在「联系人名单」导入已订阅联系人，再建活动、过合规检查、入发送队列。未配置发送服务商时队列停在待配置，不冒充已发。" />
          ) : data.emailCampaigns.map((c: EmailCampaign) => {
            const m = metrics[c.id] ?? { sent: String(c.sentCount), opened: String(c.openedCount), clicked: String(c.clickedCount), replied: String(c.repliedCount), bounced: String(c.bouncedCount), unsub: String(c.unsubscribedCount) };
            const setM = (patch: Partial<typeof m>) => setMetrics({ ...metrics, [c.id]: { ...m, ...patch } });
            return (
              <article key={c.id} className={cardCls}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{c.name}</h3>
                  <Badge text={c.status} tone={campaignTone(c.status)} />
                  {c.groupName && <Badge text={`分组 ${c.groupName}`} tone="blue" />}
                  {c.categoryName && <Badge text={c.categoryName} />}
                  {c.provider && <span className="text-xs text-[var(--dim)]">服务商 {c.provider}</span>}
                  {c.scheduledAt && <span className="text-xs text-[var(--dim)]">排期 {c.scheduledAt.replace("T", " ")}</span>}
                </div>
                <p className="mt-1 text-sm"><b>主题：</b>{c.subject}</p>
                <details className="mt-1 text-sm">
                  <summary className="cursor-pointer font-medium">正文与合规检查</summary>
                  <p className="mt-1 whitespace-pre-wrap text-[var(--dim)]">{c.body}</p>
                  <div className="mt-2"><CheckList checks={c.compliance} /></div>
                </details>
                <div className="num mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--dim)]">
                  <span>队列 {c.totalCount}</span><span>已发送 {c.sentCount}</span>
                  <span>打开 {c.openedCount}{c.sentCount ? `（${Math.round(c.openedCount / c.sentCount * 100)}%）` : ""}</span>
                  <span>点击 {c.clickedCount}</span><span>回复 {c.repliedCount}</span>
                  <span>退信 {c.bouncedCount}</span><span>退订 {c.unsubscribedCount}</span>
                </div>
                {c.queue.length > 0 && (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer font-medium">发送队列（{c.queue.length} 封）</summary>
                    <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto text-[var(--dim)]">
                      {c.queue.map((q) => (
                        <li key={q.id}>{q.email} · {q.status}{q.opened ? " · 已打开" : ""}{q.clicked ? " · 已点击" : ""}{q.replied ? " · 已回复" : ""}</li>
                      ))}
                    </ul>
                  </details>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.queueEmailCampaign({ id: c.id }))}>
                    <Send size={15} />加入发送队列
                  </button>
                  {["待发送", "待配置发送服务", "发送中"].includes(c.status) && (
                    <button type="button" className={btnCls} disabled={busy || readOnly}
                      onClick={() => {
                        if (!window.confirm(`确认用 Gmail ${emailAccount} 真实发送「${c.name}」的待发邮件？发送后不可撤回。`)) return;
                        setErr("");
                        run(() => api.sendEmailCampaign({ id: c.id, account: emailAccount, limit: 20, confirm: true }));
                      }}>
                      <Send size={15} />Gmail 真实发送
                    </button>
                  )}
                  <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
                    onClick={() => setCampaign({ id: c.id, name: c.name, templateId: c.templateId, subject: c.subject, body: c.body, groupName: c.groupName, categoryName: c.categoryName, scheduledAt: c.scheduledAt, notes: c.notes })}>
                    编辑活动
                  </button>
                  {c.status === "待发送" && (
                    <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                      onClick={() => run(() => api.updateEmailCampaign({ id: c.id, status: "已发送（服务回执）", sentCount: c.totalCount, openedCount: -1, clickedCount: -1, repliedCount: -1, bouncedCount: -1, unsubscribedCount: -1, notes: "" }))}>
                      凭服务商回执标记已发送
                    </button>
                  )}
                  {!["已暂停", "已取消"].includes(c.status) && (
                    <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                      onClick={() => run(() => api.updateEmailCampaign({ id: c.id, status: "已暂停", sentCount: -1, openedCount: -1, clickedCount: -1, repliedCount: -1, bouncedCount: -1, unsubscribedCount: -1, notes: "" }))}>
                      暂停
                    </button>
                  )}
                  <DeleteBtn label={`群发活动${c.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteEmailCampaign({ id: c.id }))} />
                </div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium">录入/导入打开·点击·回复数据</summary>
                  <div className="mt-2 grid grid-cols-3 gap-2 md:grid-cols-6">
                    {([["sent", "已发送"], ["opened", "打开"], ["clicked", "点击"], ["replied", "回复"], ["bounced", "退信"], ["unsub", "退订"]] as const).map(([k, label]) => (
                      <Field key={k} label={label}>
                        <input aria-label={`${c.name}${label}数`} type="number" min={0} className={inputCls} value={m[k]}
                          onChange={(e) => setM({ [k]: e.target.value })} />
                      </Field>
                    ))}
                  </div>
                  <button type="button" className={`${ghostCls} mt-2`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.updateEmailCampaign({
                      id: c.id, status: "", sentCount: Number(m.sent) || 0, openedCount: Number(m.opened) || 0,
                      clickedCount: Number(m.clicked) || 0, repliedCount: Number(m.replied) || 0,
                      bouncedCount: Number(m.bounced) || 0, unsubscribedCount: Number(m.unsub) || 0, notes: "",
                    }))}>
                    保存统计数据
                  </button>
                  <div className="mt-2">
                    <ImportBox title="导入事件明细（邮箱,事件）" templateName="邮件事件导入模板.csv"
                      template={"邮箱,事件\nbuyer@example.com,打开\nbuyer@example.com,点击\nbuyer2@example.com,退订\n"}
                      busy={busy}
                      onImport={(rows) => run(() => api.importEmailMetrics({
                        campaignId: c.id,
                        items: rows.map((r) => ({ email: pick(r, ["邮箱", "email"]), event: pick(r, ["事件", "event", "类型"]) })),
                      }))} />
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      )}

      {tab === "contacts" && (
        <div className="space-y-4">
          <section className={cardCls}>
            <h3 className="sec-title mb-3">{contact.id ? "修改联系人" : "新增联系人"}</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="邮箱 *"><input aria-label="联系人邮箱" {...FIELDS.saveEmailContact.email} className={inputCls} value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} /></Field>
              <Field label="姓名"><input aria-label="联系人姓名" {...FIELDS.saveEmailContact.name} className={inputCls} value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} /></Field>
              <Field label="公司"><input aria-label="联系人公司" {...FIELDS.saveEmailContact.company} className={inputCls} value={contact.company} onChange={(e) => setContact({ ...contact, company: e.target.value })} /></Field>
              <Field label="分组"><input aria-label="联系人分组" {...FIELDS.saveEmailContact.groupName} className={inputCls} value={contact.groupName} onChange={(e) => setContact({ ...contact, groupName: e.target.value })} placeholder="如：批发商 / 老客户" /></Field>
              <Field label="品类">
                <select aria-label="联系人品类" className={inputCls} value={contact.categoryName} onChange={(e) => setContact({ ...contact, categoryName: e.target.value })}>
                  <option value="">未分类</option>
                  {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="订阅状态">
                <select aria-label="订阅状态" className={inputCls} value={contact.status} onChange={(e) => setContact({ ...contact, status: e.target.value })}>
                  {["已订阅", "未确认", "已退订", "勿联系", "无效"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </Field>
              <Field label="同意来源（已订阅必填）"><input aria-label="同意来源" {...FIELDS.saveEmailContact.consentSource} className={inputCls} value={contact.consentSource} onChange={(e) => setContact({ ...contact, consentSource: e.target.value })} placeholder="如：独立站订阅表单 / 展会留资" /></Field>
              <Field label="国家"><input aria-label="联系人国家" {...FIELDS.saveEmailContact.country} className={inputCls} value={contact.country} onChange={(e) => setContact({ ...contact, country: e.target.value })} /></Field>
              <Field label="语言"><input aria-label="联系人语言" {...FIELDS.saveEmailContact.language} className={inputCls} value={contact.language} onChange={(e) => setContact({ ...contact, language: e.target.value })} /></Field>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveContact}>{contact.id ? "保存修改" : "保存联系人"}</button>
              {contact.id && <button type="button" className={ghostCls} onClick={() => setContact(emptyContact)}>取消编辑</button>}
              <ImportBox title="批量导入联系人" templateName="邮件联系人导入模板.csv"
                template={"姓名,邮箱,公司,分组,品类,国家,语言,订阅状态,同意来源\nBuyer A,buyer@example.com,ABC Trading,批发商,,美国,English,已订阅,独立站订阅表单\n"}
                busy={busy}
                onImport={(rows) => run(() => api.importEmailContacts({
                  items: rows.map((r) => ({
                    name: pick(r, ["姓名", "name"]), email: pick(r, ["邮箱", "email"]), company: pick(r, ["公司", "company"]),
                    categoryName: pick(r, ["品类", "category"]), groupName: pick(r, ["分组", "group"]),
                    language: pick(r, ["语言", "language"]), country: pick(r, ["国家", "country"]),
                    source: pick(r, ["来源", "source"]), status: pick(r, ["订阅状态", "status"]),
                    consentSource: pick(r, ["同意来源", "consent"]), tags: pick(r, ["标签", "tags"]), notes: pick(r, ["备注", "notes"]),
                  })),
                }))} />
            </div>
          </section>
          <div className="flex flex-wrap gap-2">
            <label className="relative min-w-44 flex-1">
              <Search size={15} className="absolute left-2.5 top-2.5 text-[var(--dim)]" />
              <input aria-label="搜索邮件联系人" className={`${inputCls} pl-8`} placeholder="搜索姓名 / 邮箱 / 公司 / 分组" value={contactSearch} onChange={(e) => setContactSearch(e.target.value)} />
            </label>
            <select aria-label="按订阅状态筛选" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" value={contactStatus} onChange={(e) => setContactStatus(e.target.value)}>
              <option value="">全部状态</option>
              {["已订阅", "未确认", "已退订", "勿联系", "无效"].map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </div>
          {contacts.length === 0 ? (
            <Empty title="没有符合条件的联系人" desc="导入你已订阅/主动留资的联系人名单（不买名单），标注同意来源后才能进群发队列。" />
          ) : (
            <section className={cardCls}>
              <ul className="divide-y divide-[var(--border)]">
                {contacts.map((c: EmailContact) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                    <div className="min-w-0 flex-1">
                      <p><b>{c.name || c.company || c.email}</b> <span className="text-[var(--dim)]">{c.email}</span></p>
                      <p className="text-xs text-[var(--dim)]">
                        {[c.company, c.groupName && `分组 ${c.groupName}`, c.categoryName, c.country, c.language, c.consentSource && `同意来源：${c.consentSource}`].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <Badge text={c.status} tone={c.status === "已订阅" ? "green" : c.status === "已退订" || c.status === "勿联系" ? "red" : "amber"} />
                    <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => setContact({ ...c })}>编辑</button>
                    {c.status === "已订阅" && (
                      <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                        onClick={() => run(() => api.saveEmailContact({ ...c, status: "已退订" }))}>标记退订</button>
                    )}
                    <DeleteBtn label={`联系人${c.email}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteEmailContact({ id: c.id }))} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {tab === "templates" && (
        <div className="space-y-4">
          <section className={cardCls}>
            <h3 className="sec-title mb-3">{template.id ? "修改模板" : "新建邮件模板"}</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="模板名称 *"><input aria-label="模板名称" {...FIELDS.saveEmailTemplate.name} className={inputCls} value={template.name} onChange={(e) => setTemplate({ ...template, name: e.target.value })} placeholder="如：新品通知 / 批发报价跟进" /></Field>
              <Field label="主题 *"><input aria-label="模板主题" {...FIELDS.saveEmailTemplate.subject} className={inputCls} value={template.subject} onChange={(e) => setTemplate({ ...template, subject: e.target.value })} /></Field>
              <Field label="品类">
                <select aria-label="模板品类" className={inputCls} value={template.categoryName} onChange={(e) => setTemplate({ ...template, categoryName: e.target.value })}>
                  <option value="">通用</option>
                  {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </Field>
            </div>
            <Field label="正文（保留 {{退订链接}} 与 {{公司名}}）">
              <textarea aria-label="模板正文" {...FIELDS.saveEmailTemplate.body} className={`${inputCls} mt-3 min-h-32`} value={template.body}
                onChange={(e) => setTemplate({ ...template, body: e.target.value })} />
            </Field>
            <div className="mt-3 flex gap-2">
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveTemplate}>{template.id ? "保存修改" : "保存模板"}</button>
              {template.id && <button type="button" className={ghostCls} onClick={() => setTemplate(emptyTemplate)}>取消编辑</button>}
            </div>
          </section>
          {data.emailTemplates.length === 0 ? (
            <Empty title="还没有邮件模板" desc="建几个常用模板：新品通知、批发报价跟进、老客户唤醒、售后关怀。群发活动一键套用。" />
          ) : data.emailTemplates.map((x) => (
            <article key={x.id} className={cardCls}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{x.name}</h3>
                <Badge text={x.status} tone={x.status === "启用" ? "green" : "gray"} />
                {x.categoryName && <Badge text={x.categoryName} tone="blue" />}
              </div>
              <p className="mt-1 text-sm"><b>主题：</b>{x.subject}</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--dim)]">{x.body}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => setTemplate({ ...x })}>编辑模板</button>
                <button type="button" className={ghostCls} onClick={() => { applyTemplate(x.id); setTab("campaigns"); }}>用此模板建活动</button>
                <DeleteBtn label={`模板${x.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteEmailTemplate({ id: x.id }))} />
              </div>
            </article>
          ))}
        </div>
      )}

      {tab === "inbox" && (
        <div className="space-y-4">
          <section className={cardCls}>
            <h3 className="sec-title mb-1">录入客服邮件（机器人自动分类 + 回复草稿）</h3>
            <p className="mb-3 text-sm text-[var(--dim)]">把客户邮件粘进来：自动分询价/批发/订单/售后/合作，售后自动转人工，并按邮箱关联客户历史对话和线索。接通邮箱服务后可自动同步，现在先手动录入，不冒充已同步。</p>
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="发件人姓名"><input aria-label="发件人姓名" {...FIELDS.saveEmailInbox.fromName} className={inputCls} value={inboxForm.fromName} onChange={(e) => setInboxForm({ ...inboxForm, fromName: e.target.value })} /></Field>
              <Field label="发件人邮箱"><input aria-label="发件人邮箱" {...FIELDS.saveEmailInbox.fromEmail} className={inputCls} value={inboxForm.fromEmail} onChange={(e) => setInboxForm({ ...inboxForm, fromEmail: e.target.value })} /></Field>
              <Field label="收到时间"><input aria-label="收到时间" type="datetime-local" className={inputCls} value={inboxForm.receivedAt} onChange={(e) => setInboxForm({ ...inboxForm, receivedAt: e.target.value })} /></Field>
            </div>
            <Field label="主题"><input aria-label="来信主题" {...FIELDS.saveEmailInbox.subject} className={`${inputCls} mt-3`} value={inboxForm.subject} onChange={(e) => setInboxForm({ ...inboxForm, subject: e.target.value })} /></Field>
            <Field label="正文"><textarea aria-label="来信正文" {...FIELDS.saveEmailInbox.body} className={`${inputCls} mt-3 min-h-24`} value={inboxForm.body} onChange={(e) => setInboxForm({ ...inboxForm, body: e.target.value })} /></Field>
            <button type="button" className={`${btnCls} mt-3`} disabled={busy || !canInbox} onClick={saveInbox}>录入并自动分类</button>
          </section>
          {data.emailInbox.length === 0 ? (
            <Empty title="客服收件箱是空的" desc="录入第一封客户邮件，机器人会分类、生成回复草稿并关联客户历史。" />
          ) : data.emailInbox.map((x) => (
            <article key={x.id} className={cardCls}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{x.subject || "（无主题）"}</h3>
                <Badge text={x.category} tone={x.category === "售后" ? "red" : x.category === "批发询价" ? "blue" : "gray"} />
                <Badge text={x.status} tone={x.status === "已处理" ? "green" : x.status === "转人工" ? "red" : "amber"} />
                <span className="text-xs text-[var(--dim)]">{x.fromName} {x.fromEmail} · {x.receivedAt.replace("T", " ")}</span>
              </div>
              {(x.customerName || x.leadName) && (
                <p className="mt-1 text-sm text-[var(--dim)]">
                  {x.customerName && <>已关联客户「{x.customerName}」，历史对话 {x.historyCount} 条（去统一收件箱查看）</>}
                  {x.leadName && <>已关联线索「{x.leadName}」</>}
                </p>
              )}
              <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--dim)]">{x.body}</p>
              {x.replyDraft && (
                <div className="mt-3">
                  <Field label="回复草稿（确认后从你的邮箱发送）">
                    <textarea aria-label={`回复草稿${x.id}`} {...FIELDS.updateEmailInbox.replyDraft} className={`${inputCls} min-h-24`}
                      value={inboxDrafts[x.id] ?? x.replyDraft}
                      onChange={(e) => setInboxDrafts({ ...inboxDrafts, [x.id]: e.target.value })} />
                  </Field>
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {x.replyDraft && <CopyBtn text={inboxDrafts[x.id] ?? x.replyDraft} label="复制回复去发送" />}
                <button type="button" className={btnCls} disabled={busy || !canInbox}
                  onClick={() => run(() => api.aiDraftEmailReply({ id: x.id }).then((r) => { setInboxDrafts((d) => { const n = { ...d }; delete n[x.id]; return n; }); return r; }))}>
                  <Sparkles size={15} />AI 重写回复草稿
                </button>
                <button type="button" className={ghostCls} disabled={busy || !canInbox}
                  onClick={() => run(() => api.updateEmailInbox({ id: x.id, status: "已处理", replyDraft: inboxDrafts[x.id] ?? x.replyDraft }))}>
                  保存草稿并标记已处理
                </button>
                {x.status !== "转人工" && (
                  <button type="button" className={ghostCls} disabled={busy || !canInbox}
                    onClick={() => run(() => api.updateEmailInbox({ id: x.id, status: "转人工", replyDraft: inboxDrafts[x.id] ?? "" }))}>
                    转人工
                  </button>
                )}
                <DeleteBtn label={`邮件${x.subject}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteEmailInbox({ id: x.id }))} />
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- 信息采集中心：找决策人，验真去重，业务员排除 ----------
function CollectView({ data, run, busy, readOnly, go }: { data: State; run: Run; busy: boolean; readOnly: boolean; go: Go }) {
  const [err, setErr] = useState("");
  const cats = data.categories.filter((c) => c.status === "启用");
  const SOURCE_TYPES = ["公开官网", "商家目录", "展会名录", "招聘信息", "社交企业主页", "手动导入"];
  const emptyTask = { id: undefined as number | undefined, name: "", categoryName: "", country: "", language: "", companyType: "", keywords: "", sources: [] as string[], schedule: "每日", scheduleTime: "09:00", status: "", notes: "" };
  const [task, setTask] = useState(emptyTask);
  const emptySource = { id: undefined as number | undefined, name: "", type: "公开官网", url: "", categoryName: "", country: "", language: "", status: "待接入", notes: "" };
  const [source, setSource] = useState(emptySource);
  const [importTaskId, setImportTaskId] = useState(0);
  const [resultFilter, setResultFilter] = useState("");
  const [resultSearch, setResultSearch] = useState("");
  const [selected, setSelected] = useState<number[]>([]);

  const saveTask = () => {
    if (!task.name.trim()) { setErr("请填写采集任务名称"); return; }
    setErr(""); run(() => api.saveCollectionTask(task).then((r) => { setTask(emptyTask); return r; }));
  };
  const saveSource = () => {
    if (!source.name.trim()) { setErr("请填写来源名称"); return; }
    setErr(""); run(() => api.saveCollectionSource(source).then((r) => { setSource(emptySource); return r; }));
  };
  const results = data.collectionResults.filter((r) =>
    (!resultFilter || r.status === resultFilter) &&
    (!resultSearch || `${r.company}${r.contactName}${r.roleTitle}${r.email}${r.country}`.toLowerCase().includes(resultSearch.toLowerCase())));
  const decisionMakers = data.collectionResults.filter((r) => r.decisionScore >= 90 && r.status === "待核实").length;

  return (
    <div className="space-y-4">
      <section className={`${cardCls} border-[var(--accent)]`}>
        <h2 className="sec-title"><Radar size={18} className="text-[var(--accent)]" />每天扫描公开渠道，只留能拍板的决策人</h2>
        <p className="mt-1 text-sm leading-6 text-[var(--dim)]">
          采集目标：老板/负责人/采购/店长等<b>决策人</b>；业务员、前台、客服自动排除。
          每条结果做多来源验真评分（官网、企业邮箱、电话、来源链接、多来源交叉）和去重，核实后送线索池分批工作。
          <>系统内置联网搜索已接通（不用配数据服务）：点「运行一次扫描」立即搜索公开商务页面，AI 只抄原文里的公司和公开联系方式（没有就留空，不编造），自动验真、去重、筛决策人；每日自动运行时也会按计划扫描。也可以手动导入官网/目录/展会名单。</>
          合规：只采集公开商务信息，不买名单、不绕过平台限制批量抓取。
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge text={`采集任务 ${data.collectionTasks.length}`} tone="blue" />
          <Badge text={`结果池 ${data.collectionResults.length}`} tone="blue" />
          <Badge text={`待核实决策人 ${decisionMakers}`} tone={decisionMakers ? "green" : "amber"} />
          <Badge text={`已排除非决策人 ${data.collectionResults.filter((r) => r.status === "已排除").length}`} />
          <Badge text={`重复 ${data.collectionResults.filter((r) => r.status === "重复").length}`} />
          
        </div>
      </section>
      {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}

      <section className={cardCls}>
        <h3 className="sec-title mb-3">{task.id ? "修改采集任务" : "新建采集任务"}</h3>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="任务名称 *"><input aria-label="采集任务名称" {...FIELDS.saveCollectionTask.name} className={inputCls} value={task.name} onChange={(e) => setTask({ ...task, name: e.target.value })} placeholder="如：美国批发商决策人扫描" /></Field>
          <Field label="品类（不写死）">
            <select aria-label="采集品类" className={inputCls} value={task.categoryName} onChange={(e) => setTask({ ...task, categoryName: e.target.value })}>
              <option value="">全部品类</option>
              {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="目标公司类型"><input aria-label="目标公司类型" {...FIELDS.saveCollectionTask.companyType} className={inputCls} value={task.companyType} onChange={(e) => setTask({ ...task, companyType: e.target.value })} placeholder="如：批发商 / 连锁店 / 电商卖家" /></Field>
          <Field label="国家/地区"><input aria-label="采集国家" {...FIELDS.saveCollectionTask.country} className={inputCls} value={task.country} onChange={(e) => setTask({ ...task, country: e.target.value })} /></Field>
          <Field label="语言"><input aria-label="采集语言" {...FIELDS.saveCollectionTask.language} className={inputCls} value={task.language} onChange={(e) => setTask({ ...task, language: e.target.value })} placeholder="English / 中文…" /></Field>
          <Field label="关键词"><input aria-label="采集关键词" {...FIELDS.saveCollectionTask.keywords} className={inputCls} value={task.keywords} onChange={(e) => setTask({ ...task, keywords: e.target.value })} placeholder="wholesale, distributor, buyer…" /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="扫描计划">
              <select aria-label="扫描计划" className={inputCls} value={task.schedule} onChange={(e) => setTask({ ...task, schedule: e.target.value })}>
                {["每日", "每周", "手动"].map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="扫描时间"><input aria-label="扫描时间" type="time" className={inputCls} value={task.scheduleTime} onChange={(e) => setTask({ ...task, scheduleTime: e.target.value })} /></Field>
          </div>
        </div>
        <p className="mb-2 mt-4 text-sm font-medium">采集来源（可多选）</p>
        <div className="flex flex-wrap gap-2">
          {SOURCE_TYPES.map((st) => (
            <button key={st} type="button" aria-pressed={task.sources.includes(st)}
              className={task.sources.includes(st) ? btnCls : ghostCls}
              onClick={() => setTask({ ...task, sources: task.sources.includes(st) ? task.sources.filter((x) => x !== st) : [...task.sources, st] })}>
              {task.sources.includes(st) ? "✓ " : ""}{st}
            </button>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveTask}>{task.id ? "保存修改" : "保存采集任务"}</button>
          {task.id && <button type="button" className={ghostCls} onClick={() => setTask(emptyTask)}>取消编辑</button>}
        </div>
      </section>

      {data.collectionTasks.map((t) => (
        <article key={t.id} className={cardCls}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{t.name}</h3>
            <Badge text={t.status} tone={t.status === "可定时扫描" ? "green" : t.status === "已暂停" ? "gray" : "amber"} />
            {t.categoryName && <Badge text={t.categoryName} tone="blue" />}
            <span className="text-xs text-[var(--dim)]">
              {[t.companyType, t.country, t.language, t.keywords].filter(Boolean).join(" · ")}
              {t.sources.length ? ` · 来源：${t.sources.join("、")}` : ""}
            </span>
          </div>
          <p className="mt-1 text-sm text-[var(--dim)]">
            计划：{t.schedule}{t.schedule !== "手动" ? ` ${t.scheduleTime}` : ""} · 结果 {t.resultCount} 条
            {t.lastRunAt ? ` · 上次运行 ${t.lastRunAt.replace("T", " ")}` : " · 还没运行过"}
            {t.nextRunAt ? ` · 下次 ${t.nextRunAt}` : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={() => run(() => api.runCollectionTask({ id: t.id }))}>
              <Radar size={15} />运行一次扫描
            </button>
            <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
              onClick={() => run(() => api.pushCollectionToLeads({ ids: [], taskId: t.id }))}>
              本任务决策人送线索池
            </button>
            <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
              onClick={() => setTask({ id: t.id, name: t.name, categoryName: t.categoryName, country: t.country, language: t.language, companyType: t.companyType, keywords: t.keywords, sources: t.sources, schedule: t.schedule, scheduleTime: t.scheduleTime, status: t.status === "已暂停" ? "已暂停" : "", notes: t.notes })}>
              编辑任务
            </button>
            <DeleteBtn label={`采集任务${t.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteCollectionTask({ id: t.id }))} />
          </div>
        </article>
      ))}

      <section className={cardCls}>
        <h3 className="sec-title mb-1">导入采集结果（自动验真 · 去重 · 筛决策人）</h3>
        <p className="mb-3 text-sm text-[var(--dim)]">把公开官网、商家目录、展会名录、招聘页、社交企业主页收集到的公司与联系人导入：系统自动识别决策人、排除业务员、多来源验真评分并去重。</p>
        <div className="flex flex-wrap items-center gap-2">
          <Field label="归属采集任务">
            <select aria-label="导入归属任务" className={inputCls} value={importTaskId} onChange={(e) => setImportTaskId(Number(e.target.value))}>
              <option value={0}>不归属任务</option>
              {data.collectionTasks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <div className="pt-5">
            <ImportBox title="导入采集结果 CSV/JSON" templateName="采集结果导入模板.csv"
              template={"公司,联系人,职位,邮箱,电话,官网,国家,语言,品类,来源,来源链接,备注\nABC Trading,John Smith,Owner,john@abctrading.com,+1 555 0100,https://abctrading.com,美国,English,,商家目录,https://example.com/listing,批发询盘意向\n"}
              busy={busy}
              onImport={(rows) => run(() => api.importCollectionResults({
                taskId: importTaskId,
                items: rows.map((r) => ({
                  company: pick(r, ["公司", "company"]), contactName: pick(r, ["联系人", "contact", "姓名"]),
                  roleTitle: pick(r, ["职位", "role", "title"]), email: pick(r, ["邮箱", "email"]),
                  phone: pick(r, ["电话", "phone"]), website: pick(r, ["官网", "website"]),
                  country: pick(r, ["国家", "country"]), language: pick(r, ["语言", "language"]),
                  categoryName: pick(r, ["品类", "category"]), source: pick(r, ["来源", "source"]),
                  sourceUrl: pick(r, ["来源链接", "sourceUrl", "链接"]), rawNotes: pick(r, ["备注", "notes"]),
                })),
              }))} />
          </div>
        </div>
      </section>

      <section className={cardCls}>
        <h3 className="sec-title mb-3">来源配置</h3>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="来源名称 *"><input aria-label="来源名称" {...FIELDS.saveCollectionSource.name} className={inputCls} value={source.name} onChange={(e) => setSource({ ...source, name: e.target.value })} placeholder="如：某商家目录 / 某展会官网" /></Field>
          <Field label="来源类型">
            <select aria-label="来源类型" className={inputCls} value={source.type} onChange={(e) => setSource({ ...source, type: e.target.value })}>
              {SOURCE_TYPES.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="接入状态">
            <select aria-label="来源接入状态" className={inputCls} value={source.status} onChange={(e) => setSource({ ...source, status: e.target.value })}>
              {["待接入", "手动导入", "已配置"].map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="网址"><input aria-label="来源网址" {...FIELDS.saveCollectionSource.url} className={inputCls} value={source.url} onChange={(e) => setSource({ ...source, url: e.target.value })} placeholder="https://…" /></Field>
          <Field label="国家"><input aria-label="来源国家" {...FIELDS.saveCollectionSource.country} className={inputCls} value={source.country} onChange={(e) => setSource({ ...source, country: e.target.value })} /></Field>
          <Field label="备注"><input aria-label="来源备注" {...FIELDS.saveCollectionSource.notes} className={inputCls} value={source.notes} onChange={(e) => setSource({ ...source, notes: e.target.value })} /></Field>
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveSource}>{source.id ? "保存修改" : "保存来源"}</button>
          {source.id && <button type="button" className={ghostCls} onClick={() => setSource(emptySource)}>取消编辑</button>}
        </div>
        {data.collectionSources.length > 0 && (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {data.collectionSources.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <b>{x.name}</b><Badge text={x.type} tone="blue" />
                <Badge text={x.status} tone={x.status === "已配置" ? "green" : x.status === "手动导入" ? "blue" : "amber"} />
                {x.url && <a className="text-[var(--accent)] underline" href={x.url} target="_blank" rel="noreferrer">打开来源</a>}
                <span className="text-xs text-[var(--dim)]">{[x.country, x.categoryName, x.notes].filter(Boolean).join(" · ")}</span>
                <span className="ml-auto flex gap-2">
                  <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => setSource({ ...x })}>编辑</button>
                  <DeleteBtn label={`来源${x.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteCollectionSource({ id: x.id }))} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">结果池（{data.collectionResults.length}）</h3>
        <label className="relative min-w-40 flex-1">
          <Search size={15} className="absolute left-2.5 top-2.5 text-[var(--dim)]" />
          <input aria-label="搜索采集结果" className={`${inputCls} pl-8`} placeholder="搜索公司 / 联系人 / 职位 / 邮箱" value={resultSearch} onChange={(e) => setResultSearch(e.target.value)} />
        </label>
        <select aria-label="按状态筛选结果" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" value={resultFilter} onChange={(e) => setResultFilter(e.target.value)}>
          <option value="">全部状态</option>
          {["待核实", "已入线索池", "已排除", "重复"].map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <button type="button" className={btnCls} disabled={busy || readOnly || !selected.length}
          onClick={() => run(() => api.pushCollectionToLeads({ ids: selected, taskId: 0 }).then((r) => { setSelected([]); return r; }))}>
          选中 {selected.length} 条送线索池
        </button>
        <button type="button" className={ghostCls} onClick={() => go("leads")}>去线索决策人</button>
      </div>
      {results.length === 0 ? (
        <Empty title="结果池是空的" desc="建采集任务后点「运行一次扫描」联网搜索公开渠道，或手动导入结果。系统自动筛决策人、排除业务员、验真去重。" />
      ) : (
        <section className={cardCls}>
          <ul className="divide-y divide-[var(--border)]">
            {results.map((r: CollectionResult) => (
              <li key={r.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  {r.status === "待核实" && (
                    <input type="checkbox" className="h-4 w-4" aria-label={`选中${r.company || r.contactName}`}
                      checked={selected.includes(r.id)}
                      onChange={(e) => setSelected(e.target.checked ? [...selected, r.id] : selected.filter((x) => x !== r.id))} />
                  )}
                  <b>{r.company || r.contactName || r.email}</b>
                  {r.contactName && r.company && <span>{r.contactName}</span>}
                  {r.roleTitle && <Badge text={r.roleTitle} tone={r.decisionScore >= 90 ? "green" : "gray"} />}
                  <Badge text={r.status} tone={r.status === "已入线索池" ? "green" : r.status === "已排除" || r.status === "重复" ? "red" : "amber"} />
                  {r.categoryName && <Badge text={r.categoryName} tone="blue" />}
                  <span className="num text-xs text-[var(--dim)]">决策 {r.decisionScore} · 可信 {r.credibilityScore} · 意向 {r.intentScore}</span>
                </div>
                <p className="mt-1 text-[var(--dim)]">
                  {[r.email, r.phone, r.country, r.language, r.source && `来源：${r.source}`].filter(Boolean).join(" · ")}
                  {r.website && <> · <a className="text-[var(--accent)] underline" href={r.website.startsWith("http") ? r.website : `https://${r.website}`} target="_blank" rel="noreferrer">官网</a></>}
                  {r.sourceUrl && <> · <a className="text-[var(--accent)] underline" href={r.sourceUrl} target="_blank" rel="noreferrer">来源页</a></>}
                </p>
                <p className="text-[var(--dim)]">{r.verdict}{r.rawNotes ? `；${r.rawNotes}` : ""}</p>
                <div className="mt-1.5 flex gap-2">
                  {r.status === "待核实" && (
                    <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                      onClick={() => run(() => api.pushCollectionToLeads({ ids: [r.id], taskId: 0 }))}>送线索池</button>
                  )}
                  <DeleteBtn label={`采集结果${r.company || r.contactName}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteCollectionResult({ id: r.id }))} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// ---------- 自动回复与引流总控 ----------
const AUTO_MODES = ["关闭", "只生成草稿", "人工确认后发", "全自动发送"];
const AUTO_CHANNELS = [
  { key: "proactiveMode", label: "主动回复", desc: "主动触达新客户（只对主动触发/已同意的人，陌生人批量私信默认关闭防封号）" },
  { key: "passiveMode", label: "被动回复", desc: "客户先找上门时的统一回复策略" },
  { key: "dmMode", label: "私信自动回复", desc: "私信进来后识别品类、读历史、按话术回复" },
  { key: "commentMode", label: "评论自动回复", desc: "评论区公开回复（按下方评论分级处理）" },
  { key: "commentLeadMode", label: "评论区引流", desc: "关键词资料、置顶评论、主页链接把人引到私信/WhatsApp/独立站" },
  { key: "emailMode", label: "邮件自动发送", desc: "只发已订阅或公开商务邮箱，带退订链接，退订立即停" },
  { key: "salesMode", label: "销售跟进", desc: "按跟进序列谈单，拒绝/成交立即停止，敏感转人工" },
] as const;
type AutoChannelKey = (typeof AUTO_CHANNELS)[number]["key"];
type AutoRule = State["automationRules"][number];
const DEFAULT_AUTO_RULE = {
  enabled: true, proactiveMode: "关闭", passiveMode: "只生成草稿", dmMode: "人工确认后发",
  commentMode: "人工确认后发", commentLeadMode: "只生成草稿", emailMode: "关闭", salesMode: "人工确认后发", notes: "",
};
const COMMENT_GRADES_UI = [
  { grade: "询价", desc: "问价格/批发/报价 → 引到私信发报价单，公开区不报底价" },
  { grade: "尺码规格", desc: "问尺码/规格/库存 → 用真实商品资料回复，数字别和价格混淆" },
  { grade: "夸赞", desc: "好评夸赞 → 感谢回复草稿，顺势引导关注/私信" },
  { grade: "质疑", desc: "质疑真假/质量 → 转人工认真处理，不自动辩解" },
  { grade: "负面敏感", desc: "投诉/辱骂/敏感 → 必须转人工，禁止自动回复" },
  { grade: "垃圾广告", desc: "刷屏广告 → 隐藏建议，不回复不引流" },
];
const LEAD_METHODS_UI = [
  { name: "评论关键词", desc: "客户扣「报价/资料/链接」自动分流私信发资料" },
  { name: "置顶评论", desc: "置顶一条钩子评论：资料领取方式 + 私信入口" },
  { name: "主页链接", desc: "主页挂专属链接，带追踪码统计来源" },
  { name: "简介钩子", desc: "简介写清利益点和下一步动作" },
  { name: "直播口播", desc: "直播口播引导扣关键词/点主页，场控同步承接" },
  { name: "广告点击", desc: "广告落地页/私信入口承接，点击即进跟进序列" },
  { name: "独立站弃购", desc: "加购未付款自动提醒（邮件/私信），限频不骚扰" },
  { name: "邮件订阅", desc: "订阅后自动培育邮件，带退订链接" },
  { name: "公开商务邮箱", desc: "官网公开商务邮箱低频首封，表明身份可退订" },
];
const AUTO_FLOW = [
  ["内容发布", "视频/图文/直播/广告带钩子与专属链接"],
  ["触发", "评论、私信、邮件、链接点击、弃购"],
  ["识别", "判断品类、意向、评论分级，不串产品"],
  ["读历史", "读该客户全部咨询记录再回复"],
  ["回复或引流", "关键词资料、主页/专属链接、私信承接、WhatsApp/独立站/邮件培育"],
  ["谈单跟进", "按序列跟进，报价承诺人工确认"],
  ["成交/停止", "成交转订单；拒绝、退订立即停止"],
  ["数据回流", "回复率、转化、退订回流优化话术与开关"],
];

function AutomationView({ data, busy, readOnly, go, refresh, role }: {
  data: State; busy: boolean; readOnly: boolean;
  go: Go; refresh: () => void; role: string;
}) {
  const master = data.automationRules.find((r) => r.scopeType === "总控");
  const [scopeType, setScopeType] = useState("总控");
  const [scopeKey, setScopeKey] = useState("");
  const [form, setForm] = useState({ ...DEFAULT_AUTO_RULE });
  const [err, setErr] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [comment, setComment] = useState<Record<string, string>>({});
  const [leadMethods, setLeadMethods] = useState<Record<string, boolean>>({});
  const [email, setEmail] = useState({ ...data.automationPolicies.email });
  const [safety, setSafety] = useState({ ...data.automationPolicies.safety });
  const [sim, setSim] = useState({ platformName: "", accountKey: "", categoryName: "", channel: "dmMode" as AutoChannelKey, grade: "询价" });
  const input = `${inputCls} min-h-11 text-base md:text-sm`;
  const cats = data.categories.filter((c) => c.status === "启用");

  const ruleOf = (type: string, key: string) =>
    data.automationRules.find((r) => r.scopeType === type && r.scopeKey === key);
  const loadScope = (type: string, key: string) => {
    setScopeType(type); setScopeKey(key); setErr(""); setOkMsg("");
    const r = ruleOf(type, key);
    setForm(r ? {
      enabled: r.enabled, proactiveMode: r.proactiveMode, passiveMode: r.passiveMode, dmMode: r.dmMode,
      commentMode: r.commentMode, commentLeadMode: r.commentLeadMode, emailMode: r.emailMode,
      salesMode: r.salesMode, notes: r.notes,
    } : { ...DEFAULT_AUTO_RULE });
    if (!r && type !== "总控") setOkMsg(`「${key}」还没有独立开关，当前跟随总控；改好下面模式点保存，就为它单独控制`);
  };
  const saveRule = async () => {
    if (readOnly) { setErr(`当前账号是「${role}」，只能查看开关，不能修改；请用老板或运营账号登录`); return; }
    if (scopeType !== "总控" && !scopeKey) { setErr(`请先选择要单独控制的${scopeType}`); return; }
    setErr(""); setOkMsg(""); setSaving(true);
    try {
      const r = await api.saveAutomationRule({ scopeType, scopeKey, ...form });
      setOkMsg(`${r.message}。开关已真实保存，刷新页面不会丢。`);
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "开关保存失败，请检查网络后重试");
      handleSessionExpired(e);
    } finally { setSaving(false); }
  };
  const savePolicy = async (kind: string, value: unknown, label: string) => {
    if (readOnly) { setErr(`当前账号是「${role}」，只能查看，不能修改${label}；请用老板或运营账号登录`); return; }
    setErr(""); setOkMsg(""); setSaving(true);
    try {
      const r = await api.saveAutomationPolicy({ kind, valueJson: JSON.stringify(value) });
      setOkMsg(r.message);
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : `${label}保存失败，请检查网络后重试`);
      handleSessionExpired(e);
    } finally { setSaving(false); }
  };
  const commentVal = (g: string) => comment[g] ?? data.automationPolicies.comment[g] ?? "转人工";
  const leadVal = (m: string) => leadMethods[m] ?? data.automationPolicies.leadMethods[m] ?? true;

  // 效果模拟：按 总控 → 品类 → 平台 → 账号 优先级算最终处理方式
  const simulate = () => {
    const m = master ?? { ...DEFAULT_AUTO_RULE, scopeType: "总控", scopeKey: "", id: 0 };
    if (!m.enabled) return { mode: "关闭", why: "总开关已关闭：所有平台、账号、品类的自动回复与引流全部停止，只保留人工处理。" };
    const layers: { name: string; rule?: AutoRule }[] = [
      { name: "总控", rule: master },
      { name: `品类「${sim.categoryName}」`, rule: sim.categoryName ? ruleOf("品类", sim.categoryName) : undefined },
      { name: `平台「${sim.platformName}」`, rule: sim.platformName ? ruleOf("平台", sim.platformName) : undefined },
      { name: `账号「${sim.accountKey}」`, rule: sim.accountKey ? ruleOf("账号", sim.accountKey) : undefined },
    ];
    let mode = m[sim.channel];
    let from = "总控";
    for (const layer of layers.slice(1)) {
      if (!layer.rule) continue;
      if (!layer.rule.enabled) return { mode: "关闭", why: `${layer.name}的独立开关已关闭，这个范围不做自动回复与引流。` };
      mode = layer.rule[sim.channel];
      from = layer.name;
    }
    if (sim.channel === "commentMode" || sim.channel === "commentLeadMode") {
      const action = commentVal(sim.grade);
      if (action === "转人工") return { mode: "转人工", why: `评论分级「${sim.grade}」设为转人工，覆盖自动模式，先由真人处理。` };
      if (action === "隐藏建议") return { mode: "隐藏建议", why: `评论分级「${sim.grade}」设为隐藏建议，不回复、不引流。` };
      if (action === "忽略") return { mode: "忽略", why: `评论分级「${sim.grade}」设为忽略。` };
    }
    const acct = data.platformAccounts.find((a) => `${a.platformName} · ${a.accountName || a.handle}` === sim.accountKey);
    if (mode === "全自动发送" && sim.channel !== "emailMode" && acct && acct.connectionStatus !== "已配置") {
      return { mode: "全自动（排队待接通）", why: `模式来自${from}，但账号接入状态是「${acct.connectionStatus}」，还没真正接通：内容只会排队并标注待接通，绝不冒充已发送。接通官方接口或设备后才真发。` };
    }
    if (mode === "全自动发送" && sim.channel === "emailMode") {
      return { mode, why: `模式来自${from}。只发已订阅或公开商务邮箱，每日上限 ${data.automationPolicies.email.dailyCap} 封，带退订链接，退订立即停；发送服务未配置时停在待配置队列，不冒充已发。` };
    }
    const explain: Record<string, string> = {
      "关闭": "这个动作不自动处理，靠人工。",
      "只生成草稿": "系统读客户历史、识别品类后生成回复草稿，你看过再发。",
      "人工确认后发": "系统备好回复并排队，你点确认才发送，报价和承诺都过你的眼。",
      "全自动发送": "满足限频、夜间暂停和熔断规则时自动发送；出现验证码/警告立即熔断转人工。",
    };
    return { mode, why: `模式来自${from}。${explain[mode] ?? ""}` };
  };
  const simResult = simulate();
  const modeTone = (x: string) => x === "关闭" ? "gray" as const : x === "全自动发送" ? "green" as const
    : x.includes("排队") || x === "转人工" ? "amber" as const : "blue" as const;

  const scopeOptions = scopeType === "平台"
    ? data.platforms.filter((p) => p.status === "启用").map((p) => p.name)
    : scopeType === "账号"
      ? data.platformAccounts.map((a) => `${a.platformName} · ${a.accountName || a.handle}`)
      : scopeType === "品类" ? cats.map((c) => c.name) : [];

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-[var(--dim)]">
        自动回复与引流的全部开关都在这里：一个总开关，下面每平台、每账号、每品类可独立控制。
        每项四种模式——<b>关闭 / 只生成草稿 / 人工确认后发 / 全自动发送</b>。
        渠道还没接通时，全自动只会排队并标注「待接通」，绝不冒充已发送；账号登录由你本人完成，系统不保存平台密码。
      </p>
      {readOnly && (
        <p role="alert" className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
          当前账号是「{role}」，只能查看开关，不能修改；请用老板或运营账号登录后操作。
        </p>
      )}
      {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
      {okMsg && <p role="status" className="rounded-lg bg-emerald-500/15 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">{okMsg}</p>}

      <section className={cardCls}>
        <h2 className="sec-title mb-3">完整流程（每一步都受下面开关控制）</h2>
        <div className="flex flex-wrap items-stretch gap-2">
          {AUTO_FLOW.map(([title, desc], i) => (
            <Fragment key={title}>
              <div className="min-w-28 flex-1 rounded-xl bg-[var(--surface-2)] px-3 py-2">
                <p className="text-sm font-semibold">{i + 1}. {title}</p>
                <p className="mt-0.5 text-xs leading-5 text-[var(--dim)]">{desc}</p>
              </div>
              {i < AUTO_FLOW.length - 1 && <span className="self-center text-[var(--dim)]" aria-hidden="true">→</span>}
            </Fragment>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={ghostCls} onClick={() => go("robot")}>机器人引流规则与今日清单</button>
          <button type="button" className={ghostCls} onClick={() => go("chat")}>统一收件箱</button>
          <button type="button" className={ghostCls} onClick={() => go("email")}>邮件中心</button>
          <button type="button" className={ghostCls} onClick={() => go("channels")}>全平台渠道与账号</button>
        </div>
      </section>

      <section className={`${cardCls} border-[var(--accent)]`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="sec-title">开关控制</h2>
          <Badge text={master ? (master.enabled ? "总开关：开" : "总开关：关（全部停止）") : "总开关：未保存（按默认草稿/人工确认）"}
            tone={master && !master.enabled ? "red" : "green"} />
          <Badge text={`独立开关 ${data.automationRules.filter((r) => r.scopeType !== "总控").length} 个`} tone="blue" />
        </div>
        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="开关范围">
          {["总控", "平台", "账号", "品类"].map((x) => (
            <button key={x} type="button" aria-label={`${x}开关`}
              className={`${scopeType === x ? btnCls : ghostCls} min-h-11`}
              onClick={() => loadScope(x, x === "总控" ? "" : (x === "平台" ? (data.platforms.find((p) => p.status === "启用")?.name ?? "")
                : x === "账号" ? (data.platformAccounts[0] ? `${data.platformAccounts[0].platformName} · ${data.platformAccounts[0].accountName || data.platformAccounts[0].handle}` : "")
                : (cats[0]?.name ?? "")))}>
              {x === "总控" ? "总开关" : `每${x}独立开关`}
            </button>
          ))}
        </div>
        {scopeType !== "总控" && (
          scopeOptions.length === 0 ? (
            <p className="mt-3 rounded-lg bg-amber-500/15 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
              还没有可单独控制的{scopeType}：{scopeType === "账号" ? "先到「全平台渠道」绑定账号" : scopeType === "品类" ? "先到「商品中心」建品类" : "先启用平台"}，再回来设独立开关。
              <button type="button" className="ml-2 font-medium underline" onClick={() => go(scopeType === "品类" ? "products" : "channels")}>现在去</button>
            </p>
          ) : (
            <div className="mt-3">
              <Field label={`选择${scopeType}`}>
                <select aria-label={`选择${scopeType}`} className={input} value={scopeKey}
                  onChange={(e) => loadScope(scopeType, e.target.value)}>
                  {scopeOptions.map((x) => (
                    <option key={x} value={x}>{x}{ruleOf(scopeType, x) ? "（已设独立开关）" : "（跟随总控）"}</option>
                  ))}
                </select>
              </Field>
            </div>
          )
        )}
        <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-[var(--surface-2)] px-3 py-2">
          <input type="checkbox" className="h-6 w-6" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} checked={form.enabled}
            aria-label={scopeType === "总控" ? "自动回复与引流总开关" : `${scopeKey}独立开关`}
            onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
          <span className="text-sm">
            <b>{scopeType === "总控" ? "总开关" : `${scopeType}「${scopeKey || "未选择"}」开关`}：{form.enabled ? "开" : "关"}</b>
            <span className="block text-xs text-[var(--dim)]">
              {scopeType === "总控" ? "关掉后所有平台/账号/品类的自动回复、引流、邮件、跟进全部停止，只剩人工。"
                : "关掉后这个范围不做任何自动回复与引流，其他范围不受影响。"}
            </span>
          </span>
        </label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {AUTO_CHANNELS.map((ch) => (
            <Field key={ch.key} label={ch.label} hint={ch.desc}>
              <select aria-label={`${ch.label}模式`} disabled={readOnly || !form.enabled} className={input}
                value={form[ch.key]}
                onChange={(e) => setForm({ ...form, [ch.key]: e.target.value })}>
                {AUTO_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
          ))}
        </div>
        {form.emailMode === "全自动发送" && (
          <p className="mt-2 text-xs leading-5 text-amber-700 dark:text-amber-300">
            邮件全自动只发已订阅或公开商务邮箱，带退订链接、每日上限、退订立即停；发送服务未配置时停在待配置队列，不冒充已发。
          </p>
        )}
        {err && <p role="alert" className="mt-3 rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
        {okMsg && <p role="status" className="mt-3 rounded-lg bg-emerald-500/15 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">{okMsg}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={`${btnCls} min-h-11 w-full justify-center sm:w-auto`}
            disabled={busy || saving || readOnly || (scopeType !== "总控" && !scopeKey)} onClick={() => void saveRule()}>
            {saving ? "正在保存…" : scopeType === "总控" ? "保存总开关" : `保存${scopeType}独立开关`}
          </button>
          {scopeType !== "总控" && ruleOf(scopeType, scopeKey) && (
            <DeleteBtn label={`${scopeType}${scopeKey}独立开关`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
              onDelete={() => {
                const r = ruleOf(scopeType, scopeKey);
                if (!r) return;
                void (async () => {
                  try { const res = await api.deleteAutomationRule({ id: r.id }); setOkMsg(res.message); setForm({ ...DEFAULT_AUTO_RULE }); refresh(); }
                  catch (e) { setErr(e instanceof Error ? e.message : "删除失败，请重试"); }
                })();
              }} />
          )}
        </div>
        {data.automationRules.filter((r) => r.scopeType !== "总控").length > 0 && (
          <ul className="mt-3 space-y-1.5 border-t border-[var(--border)] pt-3 text-sm">
            {data.automationRules.filter((r) => r.scopeType !== "总控").map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2">
                <Badge text={r.scopeType} tone="blue" />
                <b>{r.scopeKey}</b>
                <Badge text={r.enabled ? "开" : "关"} tone={r.enabled ? "green" : "red"} />
                <span className="text-xs text-[var(--dim)]">
                  私信 {r.dmMode} · 评论 {r.commentMode} · 引流 {r.commentLeadMode} · 邮件 {r.emailMode} · 跟进 {r.salesMode}
                </span>
                <button type="button" className={ghostCls} onClick={() => loadScope(r.scopeType, r.scopeKey)}>编辑</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={cardCls}>
        <h2 className="sec-title mb-1">效果模拟（先看清开关实际会怎么处理）</h2>
        <p className="mb-3 text-xs leading-5 text-[var(--dim)]">按 总控 → 品类 → 平台 → 账号 的优先级计算，账号独立开关最优先；评论还要过分级规则。</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="平台">
            <select aria-label="模拟平台" className={input} value={sim.platformName}
              onChange={(e) => setSim({ ...sim, platformName: e.target.value, accountKey: "" })}>
              <option value="">不限平台</option>
              {data.platforms.filter((p) => p.status === "启用").map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="账号">
            <select aria-label="模拟账号" className={input} value={sim.accountKey}
              onChange={(e) => setSim({ ...sim, accountKey: e.target.value })}>
              <option value="">不限账号</option>
              {data.platformAccounts.filter((a) => !sim.platformName || a.platformName === sim.platformName)
                .map((a) => <option key={a.id} value={`${a.platformName} · ${a.accountName || a.handle}`}>{a.platformName} · {a.accountName || a.handle}（{a.connectionStatus}）</option>)}
            </select>
          </Field>
          <Field label="品类">
            <select aria-label="模拟品类" className={input} value={sim.categoryName}
              onChange={(e) => setSim({ ...sim, categoryName: e.target.value })}>
              <option value="">全部品类</option>
              {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="动作">
            <select aria-label="模拟动作" className={input} value={sim.channel}
              onChange={(e) => setSim({ ...sim, channel: e.target.value as AutoChannelKey })}>
              {AUTO_CHANNELS.map((ch) => <option key={ch.key} value={ch.key}>{ch.label}</option>)}
            </select>
          </Field>
          <Field label="评论分级（评论动作时）">
            <select aria-label="模拟评论分级" className={input} value={sim.grade}
              onChange={(e) => setSim({ ...sim, grade: e.target.value })}>
              {COMMENT_GRADES_UI.map((g) => <option key={g.grade} value={g.grade}>{g.grade}</option>)}
            </select>
          </Field>
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <b>最终处理：</b><Badge text={simResult.mode} tone={modeTone(simResult.mode)} />
          <span className="leading-6 text-[var(--dim)]">{simResult.why}</span>
        </p>
      </section>

      <section className={cardCls}>
        <h2 className="sec-title mb-3">评论区分级处理</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {COMMENT_GRADES_UI.map((g) => (
            <Field key={g.grade} label={g.grade} hint={g.desc}>
              <select aria-label={`${g.grade}评论处理方式`} disabled={readOnly || g.grade === "负面敏感"} className={input}
                value={commentVal(g.grade)}
                onChange={(e) => setComment({ ...comment, [g.grade]: e.target.value })}>
                {["回复草稿", "人工确认回复", "引流到私信", "转人工", "隐藏建议", "忽略"].map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
          ))}
        </div>
        <button type="button" className={`${btnCls} mt-3 min-h-11`} disabled={busy || saving || readOnly}
          onClick={() => void savePolicy("comment",
            Object.fromEntries(COMMENT_GRADES_UI.map((g) => [g.grade, commentVal(g.grade)])), "评论分级处理")}>
          保存评论分级
        </button>
      </section>

      <section className={cardCls}>
        <h2 className="sec-title mb-3">引流方式（全用上，可逐个开关）</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {LEAD_METHODS_UI.map((m) => (
            <label key={m.name} className="flex min-h-11 cursor-pointer items-start gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} checked={leadVal(m.name)}
                aria-label={`引流方式${m.name}`}
                onChange={(e) => setLeadMethods({ ...leadMethods, [m.name]: e.target.checked })} />
              <span><b>{m.name}</b><span className="block text-xs leading-5 text-[var(--dim)]">{m.desc}</span></span>
            </label>
          ))}
        </div>
        <button type="button" className={`${btnCls} mt-3 min-h-11`} disabled={busy || saving || readOnly}
          onClick={() => void savePolicy("leadMethods",
            Object.fromEntries(LEAD_METHODS_UI.map((m) => [m.name, leadVal(m.name)])), "引流方式开关")}>
          保存引流方式
        </button>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={cardCls}>
          <h2 className="sec-title mb-1">邮件合规（采集邮箱自动发信的底线）</h2>
          <p className="mb-3 text-xs leading-5 text-[var(--dim)]">
            采集到的邮箱只能在合规前提下自动发：已订阅或公开商务邮箱、低频首封、退订链接、每日上限、退订立即停。
            前三项是底线，系统不允许关掉。
          </p>
          <div className="space-y-2 text-sm">
            {([
              ["onlySubscribedOrPublic", "只发已订阅或公开商务邮箱（不买名单、不群发陌生人）", true],
              ["firstMailLowFreq", "首封低频：一封表明身份和来意，不连环轰炸", false],
              ["unsubscribeLink", "每封带退订链接", true],
              ["stopOnUnsubscribe", "退订立即停，永不再发", true],
              ["requireApprovalFirstBatch", "新分组第一批先人工审批再发", false],
            ] as const).map(([key, label, locked]) => (
              <label key={key} className="flex min-h-11 cursor-pointer items-center gap-2">
                <input type="checkbox" className="h-5 w-5" disabled={readOnly || locked} checked={email[key]}
                  aria-label={label}
                  onChange={(e) => setEmail({ ...email, [key]: e.target.checked })} />
                {label}{locked && <Badge text="合规底线" tone="amber" />}
              </label>
            ))}
            <Field label="每日发送上限（封，新邮箱建议 ≤50）">
              <input aria-label="邮件每日上限" type="number" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={input}
                value={email.dailyCap}
                onChange={(e) => setEmail({ ...email, dailyCap: Number(e.target.value) || 0 })} />
            </Field>
          </div>
          <button type="button" className={`${btnCls} mt-3 min-h-11`} disabled={busy || saving || readOnly}
            onClick={() => void savePolicy("email", email, "邮件合规")}>
            保存邮件合规
          </button>
        </section>

        <section className={cardCls}>
          <h2 className="sec-title mb-1">限频、随机间隔、夜间暂停与熔断</h2>
          <p className="mb-3 text-xs leading-5 text-[var(--dim)]">账号安全优先：宁可慢，不封号。验证码、平台警告一出现立即熔断停发并转人工。</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="每小时上限（条）">
              <input aria-label="每小时限频" type="number" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={input} value={safety.perHourLimit}
                onChange={(e) => setSafety({ ...safety, perHourLimit: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="每日上限（条）">
              <input aria-label="每日限频" type="number" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={input} value={safety.dailyLimit}
                onChange={(e) => setSafety({ ...safety, dailyLimit: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="随机间隔最小（秒）">
              <input aria-label="随机间隔最小秒" type="number" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={input} value={safety.randomDelayMinSecs}
                onChange={(e) => setSafety({ ...safety, randomDelayMinSecs: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="随机间隔最大（秒）">
              <input aria-label="随机间隔最大秒" type="number" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={input} value={safety.randomDelayMaxSecs}
                onChange={(e) => setSafety({ ...safety, randomDelayMaxSecs: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="夜间暂停开始">
              <input aria-label="夜间暂停开始" type="time" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={input} value={safety.nightPauseStart}
                onChange={(e) => setSafety({ ...safety, nightPauseStart: e.target.value })} />
            </Field>
            <Field label="夜间暂停结束">
              <input aria-label="夜间暂停结束" type="time" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={input} value={safety.nightPauseEnd}
                onChange={(e) => setSafety({ ...safety, nightPauseEnd: e.target.value })} />
            </Field>
          </div>
          <div className="mt-2 space-y-2 text-sm">
            {([
              ["circuitOnCaptcha", "出现验证码立即熔断停发，转人工处理"],
              ["circuitOnWarning", "收到平台警告/限流立即熔断，当天不再自动发"],
              ["anomalyToHuman", "异常（回复率骤降、投诉、敏感词）自动转人工"],
              ["stopOnReject", "客户明确拒绝/退订后立即停止一切跟进"],
            ] as const).map(([key, label]) => (
              <label key={key} className="flex min-h-11 cursor-pointer items-center gap-2">
                <input type="checkbox" className="h-5 w-5" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} checked={safety[key]}
                  aria-label={label}
                  onChange={(e) => setSafety({ ...safety, [key]: e.target.checked })} />
                {label}
              </label>
            ))}
          </div>
          <button type="button" className={`${btnCls} mt-3 min-h-11`} disabled={busy || saving || readOnly}
            onClick={() => void savePolicy("safety", safety, "限频与熔断")}>
            保存限频与熔断
          </button>
        </section>
      </div>
    </div>
  );
}

// ---------- 机器人引流与销售工作台 ----------
function RobotView({ data, run, busy, readOnly, go }: { data: State; run: Run; busy: boolean; readOnly: boolean; go: Go }) {
  const [tab, setTab] = useState<"today" | "rules" | "sequences" | "deals">("today");
  const [err, setErr] = useState("");
  const cats = data.categories.filter((c) => c.status === "启用");
  const enabledPlatforms = data.platforms.filter((pl) => pl.status === "启用");
  const today = new Date().toISOString().slice(0, 10);
  const TRIGGER_TYPES = ["评论关键词", "私信触发", "主页链接点击", "广告点击", "直播询问", "独立站弃购", "邮件回复"];
  const DESTINATIONS = ["私信", "WhatsApp", "独立站", "邮件", "人工接手"];
  const STAGES = ["新线索", "已触达", "已回复", "询价中", "谈判中", "待付款", "已成交", "已流失"];
  const WORK_STATUSES = ["待执行", "执行中", "待人工确认", "已完成", "已停止", "转人工"];

  const emptyRule = { id: undefined as number | undefined, name: "", triggerType: "评论关键词", platformName: "TikTok", categoryName: "", keywords: "", hookMaterial: "", destination: "私信", trackingCode: "", trackingLink: "", replyTemplate: "", status: "启用", dailyLimit: 30, stopConditions: "", notes: "" };
  const [rule, setRule] = useState(emptyRule);
  const [trigger, setTrigger] = useState<Record<number, { target: string; note: string; converted: boolean }>>({});
  const emptySeq = { id: undefined as number | undefined, name: "", categoryName: "", audience: "", steps: [{ day: 0, channel: "私信", script: "", condition: "客户主动咨询后" }], status: "启用", stopConditions: "", notes: "" };
  const [seq, setSeq] = useState(emptySeq);
  const [workFilter, setWorkFilter] = useState("");
  const [logTexts, setLogTexts] = useState<Record<number, string>>({});
  const emptyWork = { id: undefined as number | undefined, title: "", type: "跟进", targetName: "", platformName: "", categoryName: "", status: "待执行", dealStage: "新线索", script: "", dueAt: "", notes: "" };
  const [work, setWork] = useState(emptyWork);
  const [showWorkForm, setShowWorkForm] = useState(false);

  const saveRule = () => {
    if (!rule.name.trim()) { setErr("请填写引流规则名称"); return; }
    setErr(""); run(() => api.saveRobotRule(rule).then((r) => { setRule(emptyRule); return r; }));
  };
  const saveSeq = () => {
    if (!seq.name.trim()) { setErr("请填写销售序列名称"); return; }
    setErr(""); run(() => api.saveSalesSequence(seq).then((r) => { setSeq(emptySeq); return r; }));
  };
  const saveWork = () => {
    if (!work.title.trim()) { setErr("请填写工作项标题"); return; }
    setErr(""); run(() => api.saveRobotWorkItem(work).then((r) => { setWork(emptyWork); setShowWorkForm(false); return r; }));
  };
  const todayItems = data.robotWorkItems.filter((x) => x.workDate === today);
  const workList = (tab === "today" ? todayItems : data.robotWorkItems)
    .filter((x) => !workFilter || x.status === workFilter);
  const statusTone = (x: string) => x === "已完成" ? "green" as const : x === "转人工" ? "red" as const
    : x === "待人工确认" ? "amber" as const : x === "执行中" ? "blue" as const : "gray" as const;

  const renderWorkItem = (x: RobotWorkItem) => (
    <article key={x.id} className={cardCls}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">{x.title}</h3>
        <Badge text={x.type} tone="blue" />
        <Badge text={x.status} tone={statusTone(x.status)} />
        <Badge text={`谈单：${x.dealStage}`} tone={x.dealStage === "已成交" ? "green" : x.dealStage === "已流失" ? "red" : "gray"} />
        {x.platformName && <span className="text-xs text-[var(--dim)]">{x.platformName}</span>}
        {x.categoryName && <Badge text={x.categoryName} />}
        <span className="text-xs text-[var(--dim)]">{x.workDate}</span>
      </div>
      {x.script && (
        <div className="mt-2 rounded-lg bg-[var(--surface-2)] p-2.5 text-sm leading-6">
          <p className="whitespace-pre-wrap">{x.script}</p>
          <div className="mt-1"><CopyBtn text={x.script} label="复制话术去发送" /></div>
        </div>
      )}
      {x.notes && <p className="mt-1 text-sm text-[var(--dim)]">{x.notes}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select aria-label={`工作状态${x.id}`} className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
          value={x.status} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
          onChange={(e) => run(() => api.updateRobotWorkItem({ id: x.id, status: e.target.value, dealStage: "", logText: "" }))}>
          {WORK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select aria-label={`谈单阶段${x.id}`} className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
          value={x.dealStage} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
          onChange={(e) => run(() => api.updateRobotWorkItem({ id: x.id, status: "", dealStage: e.target.value, logText: "" }))}>
          {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {x.status !== "转人工" && (
          <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
            onClick={() => run(() => api.updateRobotWorkItem({ id: x.id, status: "转人工", dealStage: "", logText: "转人工接手（谈判/售后/敏感问题）" }))}>
            转人工
          </button>
        )}
        <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
          onClick={() => { setWork({ id: x.id, title: x.title, type: x.type, targetName: x.targetName, platformName: x.platformName, categoryName: x.categoryName, status: x.status, dealStage: x.dealStage, script: x.script, dueAt: x.dueAt, notes: x.notes }); setShowWorkForm(true); }}>
          编辑
        </button>
        <DeleteBtn label={`工作项${x.title}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteRobotWorkItem({ id: x.id }))} />
      </div>
      <div className="mt-2 flex gap-2">
        <input aria-label={`执行日志${x.id}`} {...FIELDS.updateRobotWorkItem.logText} className={inputCls} placeholder="记录执行结果，如：已私信，客户问批发价…"
          value={logTexts[x.id] ?? ""} onChange={(e) => setLogTexts({ ...logTexts, [x.id]: e.target.value })} />
        <button type="button" className={ghostCls} disabled={busy || readOnly || !(logTexts[x.id] ?? "").trim()}
          onClick={() => run(() => api.updateRobotWorkItem({ id: x.id, status: "", dealStage: "", logText: logTexts[x.id] ?? "" })
            .then((r) => { setLogTexts({ ...logTexts, [x.id]: "" }); return r; }))}>
          记录日志
        </button>
      </div>
      {x.logs.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-[var(--border)] pt-2 text-xs text-[var(--dim)]">
          {[...x.logs].reverse().slice(0, 5).map((l, i) => (
            <li key={i}>{new Date(l.at).toLocaleString("zh-CN")} · {l.text}</li>
          ))}
        </ul>
      )}
    </article>
  );

  return (
    <div className="space-y-4">
      <section className={`${cardCls} border-[var(--accent)]`}>
        <h2 className="sec-title"><Magnet size={18} className="text-[var(--accent)]" />机器人自动引流 + 工作销售</h2>
        <p className="mt-1 text-sm leading-6 text-[var(--dim)]">
          机器人只回应<b>主动触发</b>的客户：评论关键词、私信、主页链接、广告点击、直播询问、独立站弃购、邮件回复；
          用钩子物料和专属追踪链接把人分流到私信/WhatsApp/独立站/邮件，再按销售序列跟进谈单，谈判、售后、低于底价自动转人工。
          <b>不刷量、不批量骚扰、不买名单</b>，每条规则有每日限频和停止条件，账号安全优先。
          各平台自动执行需官方接口审核或 Ego/真机设备；现在规则、话术、追踪和工作清单真实运行，发送动作待你确认，不冒充已自动发送。
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge text={`启用引流规则 ${data.summary.robotRuleCount}`} tone="blue" />
          <Badge text={`今日待办 ${data.summary.robotTodayPending}`} tone={data.summary.robotTodayPending ? "amber" : "green"} />
          <Badge text={`转人工 ${data.summary.robotHandoff}`} tone={data.summary.robotHandoff ? "red" : "green"} />
          <Badge text={`累计触发 ${data.robotRules.reduce((n, r) => n + r.triggerCount, 0)} · 转化 ${data.robotRules.reduce((n, r) => n + r.conversionCount, 0)}`} tone="blue" />
        </div>
      </section>
      {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="机器人页签">
        {([["today", "今日工作清单"], ["rules", "引流规则"], ["sequences", "销售跟进序列"], ["deals", "谈单状态机"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? btnCls : ghostCls} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      {(tab === "today" || tab === "deals") && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {tab === "today" && (
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                onClick={() => run(() => api.generateRobotDailyTasks({}))}>
                <Bot size={15} />生成机器人今日工作清单
              </button>
            )}
            <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => { setWork(emptyWork); setShowWorkForm(!showWorkForm); }}>
              <Plus size={15} />手动加工作项/谈单
            </button>
            <select aria-label="按状态筛选工作项" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
              value={workFilter} onChange={(e) => setWorkFilter(e.target.value)}>
              <option value="">全部状态</option>
              {WORK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            {tab === "deals" && (
              <span className="flex flex-wrap gap-1.5">
                {STAGES.map((s) => (
                  <Badge key={s} text={`${s} ${data.robotWorkItems.filter((x) => x.dealStage === s).length}`}
                    tone={s === "已成交" ? "green" : s === "已流失" ? "red" : "gray"} />
                ))}
              </span>
            )}
          </div>
          {showWorkForm && (
            <section className={cardCls}>
              <h3 className="sec-title mb-3">{work.id ? "修改工作项" : "新增工作项/谈单"}</h3>
              <div className="grid gap-3 md:grid-cols-3">
                <Field label="标题 *"><input aria-label="工作项标题" {...FIELDS.saveRobotWorkItem.title} className={inputCls} value={work.title} onChange={(e) => setWork({ ...work, title: e.target.value })} /></Field>
                <Field label="对象"><input aria-label="工作对象" {...FIELDS.saveRobotWorkItem.targetName} className={inputCls} value={work.targetName} onChange={(e) => setWork({ ...work, targetName: e.target.value })} placeholder="客户/公司名" /></Field>
                <Field label="类型">
                  <select aria-label="工作类型" className={inputCls} value={work.type} onChange={(e) => setWork({ ...work, type: e.target.value })}>
                    {["引流", "跟进", "谈单", "巡检"].map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </Field>
                <Field label="平台">
                  <select aria-label="工作平台" className={inputCls} value={work.platformName} onChange={(e) => setWork({ ...work, platformName: e.target.value })}>
                    <option value="">未指定</option>
                    {enabledPlatforms.map((pl) => <option key={pl.name} value={pl.name}>{pl.name}</option>)}
                    <option value="邮件">邮件</option><option value="独立站">独立站</option>
                  </select>
                </Field>
                <Field label="品类">
                  <select aria-label="工作品类" className={inputCls} value={work.categoryName} onChange={(e) => setWork({ ...work, categoryName: e.target.value })}>
                    <option value="">未分类</option>
                    {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                  </select>
                </Field>
                <Field label="谈单阶段">
                  <select aria-label="谈单阶段" className={inputCls} value={work.dealStage} onChange={(e) => setWork({ ...work, dealStage: e.target.value })}>
                    {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="话术"><textarea aria-label="工作话术" {...FIELDS.saveRobotWorkItem.script} className={`${inputCls} mt-3 min-h-20`} value={work.script} onChange={(e) => setWork({ ...work, script: e.target.value })} /></Field>
              <div className="mt-3 flex gap-2">
                <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveWork}>{work.id ? "保存修改" : "保存工作项"}</button>
                <button type="button" className={ghostCls} onClick={() => setShowWorkForm(false)}>取消</button>
              </div>
            </section>
          )}
          {workList.length === 0 ? (
            <Empty title={tab === "today" ? "今日清单还是空的" : "还没有谈单记录"}
              desc={tab === "today"
                ? "点「生成机器人今日工作清单」：到期线索、转人工对话、待处理邮件、引流巡检、销售序列会自动汇成今天的待办。"
                : "引流触发和跟进工作项会进入谈单状态机：新线索→已触达→已回复→询价中→谈判中→待付款→已成交，敏感情形转人工。"}
              action={tab === "today" ? <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={() => run(() => api.generateRobotDailyTasks({}))}>立即生成今日清单</button> : undefined} />
          ) : workList.map(renderWorkItem)}
        </div>
      )}

      {tab === "rules" && (
        <div className="space-y-4">
          <section className={cardCls}>
            <h3 className="sec-title mb-3">{rule.id ? "修改引流规则" : "新建引流规则"}</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="规则名称 *"><input aria-label="规则名称" {...FIELDS.saveRobotRule.name} className={inputCls} value={rule.name} onChange={(e) => setRule({ ...rule, name: e.target.value })} placeholder="如：评论区扣1领报价单" /></Field>
              <Field label="触发方式">
                <select aria-label="触发方式" className={inputCls} value={rule.triggerType} onChange={(e) => setRule({ ...rule, triggerType: e.target.value })}>
                  {TRIGGER_TYPES.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </Field>
              <Field label="平台">
                <select aria-label="引流平台" className={inputCls} value={rule.platformName} onChange={(e) => setRule({ ...rule, platformName: e.target.value })}>
                  {enabledPlatforms.map((pl) => <option key={pl.name} value={pl.name}>{pl.name}</option>)}
                  <option value="独立站">独立站</option><option value="邮件">邮件</option>
                </select>
              </Field>
              <Field label="品类">
                <select aria-label="引流品类" className={inputCls} value={rule.categoryName} onChange={(e) => setRule({ ...rule, categoryName: e.target.value })}>
                  <option value="">全部品类</option>
                  {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="触发关键词"><input aria-label="触发关键词" {...FIELDS.saveRobotRule.keywords} className={inputCls} value={rule.keywords} onChange={(e) => setRule({ ...rule, keywords: e.target.value })} placeholder="报价,批发,price,wholesale" /></Field>
              <Field label="分流去向">
                <select aria-label="分流去向" className={inputCls} value={rule.destination} onChange={(e) => setRule({ ...rule, destination: e.target.value })}>
                  {DESTINATIONS.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </Field>
              <Field label="钩子物料（报价单/样品/优惠）"><input aria-label="钩子物料" {...FIELDS.saveRobotRule.hookMaterial} className={inputCls} value={rule.hookMaterial} onChange={(e) => setRule({ ...rule, hookMaterial: e.target.value })} placeholder="如：批发报价单 PDF" /></Field>
              <Field label="专属追踪链接"><input aria-label="追踪链接" {...FIELDS.saveRobotRule.trackingLink} className={inputCls} value={rule.trackingLink} onChange={(e) => setRule({ ...rule, trackingLink: e.target.value })} placeholder="https://…?src=追踪码" /></Field>
              <Field label="每日限频（次/天）">
                <input aria-label="每日限频" {...FIELDS.saveRobotRule.dailyLimit} type="number" className={inputCls} value={rule.dailyLimit}
                  onChange={(e) => setRule({ ...rule, dailyLimit: Number(e.target.value) || 30 })} />
              </Field>
            </div>
            <Field label="自动回复话术（触发后分流话术）">
              <textarea aria-label="引流回复话术" {...FIELDS.saveRobotRule.replyTemplate} className={`${inputCls} mt-3 min-h-20`} value={rule.replyTemplate}
                onChange={(e) => setRule({ ...rule, replyTemplate: e.target.value })}
                placeholder="您好，报价单在这里。请告诉我您需要的产品、数量和收货国家，我马上按您的情况报价。" />
            </Field>
            <Field label="停止条件">
              <input aria-label="停止条件" {...FIELDS.saveRobotRule.stopConditions} className={`${inputCls} mt-3`} value={rule.stopConditions}
                onChange={(e) => setRule({ ...rule, stopConditions: e.target.value })}
                placeholder="客户说不要/退订/投诉立即停止；同一人每天最多触达 1 次" />
            </Field>
            <div className="mt-3 flex gap-2">
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveRule}>{rule.id ? "保存修改" : "保存引流规则"}</button>
              {rule.id && <button type="button" className={ghostCls} onClick={() => setRule(emptyRule)}>取消编辑</button>}
            </div>
          </section>

          {data.robotRules.length === 0 ? (
            <Empty title="还没有引流规则" desc="建第一条：比如 TikTok 评论区客户扣「报价」→ 自动分流私信发报价单并问数量国家。只回应主动触发的客户，每日限频防封号。" />
          ) : data.robotRules.map((r: RobotRule) => {
            const tg = trigger[r.id] ?? { target: "", note: "", converted: false };
            const setTg = (patch: Partial<typeof tg>) => setTrigger({ ...trigger, [r.id]: { ...tg, ...patch } });
            return (
              <article key={r.id} className={cardCls}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{r.name}</h3>
                  <Badge text={r.status} tone={r.status === "启用" ? "green" : "gray"} />
                  <Badge text={r.triggerType} tone="blue" />
                  <span className="text-sm text-[var(--dim)]">{r.platformName} → {r.destination}</span>
                  {r.categoryName && <Badge text={r.categoryName} />}
                  <span className="num text-xs text-[var(--dim)]">触发 {r.triggerCount} · 转化 {r.conversionCount}{r.triggerCount ? `（${Math.round(r.conversionCount / r.triggerCount * 100)}%）` : ""} · 限频 {r.dailyLimit}/天</span>
                </div>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  关键词：{r.keywords || "—"} · 钩子：{r.hookMaterial || "—"} · 追踪码 <b>{r.trackingCode}</b>
                  {r.trackingLink && <> · <a className="text-[var(--accent)] underline" href={r.trackingLink} target="_blank" rel="noreferrer">专属链接</a></>}
                </p>
                {r.replyTemplate && <p className="mt-1 whitespace-pre-wrap rounded-lg bg-[var(--surface-2)] p-2.5 text-sm">{r.replyTemplate}</p>}
                <p className="mt-1 text-xs text-[var(--dim)]">停止条件：{r.stopConditions}</p>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <Field label="触发客户">
                    <input aria-label={`触发客户${r.id}`} {...FIELDS.recordRobotTrigger.targetName} className={inputCls} value={tg.target}
                      onChange={(e) => setTg({ target: e.target.value })} placeholder="客户名/账号" />
                  </Field>
                  <Field label="备注">
                    <input aria-label={`触发备注${r.id}`} {...FIELDS.recordRobotTrigger.note} className={inputCls} value={tg.note}
                      onChange={(e) => setTg({ note: e.target.value })} placeholder="问了什么" />
                  </Field>
                  <label className="flex min-h-9 items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4" checked={tg.converted} onChange={(e) => setTg({ converted: e.target.checked })} />
                    已转化（回复/询价）
                  </label>
                  <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.recordRobotTrigger({ ruleId: r.id, targetName: tg.target, platformName: r.platformName, note: tg.note, converted: tg.converted })
                      .then((res) => { setTrigger({ ...trigger, [r.id]: { target: "", note: "", converted: false } }); return res; }))}>
                    登记一次触发
                  </button>
                  <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => setRule({ ...r })}>编辑规则</button>
                  <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.saveRobotRule({ ...r, status: r.status === "启用" ? "停用" : "启用" }))}>
                    {r.status === "启用" ? "停用" : "启用"}
                  </button>
                  <DeleteBtn label={`引流规则${r.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteRobotRule({ id: r.id }))} />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {tab === "sequences" && (
        <div className="space-y-4">
          <section className={cardCls}>
            <h3 className="sec-title mb-3">{seq.id ? "修改销售序列" : "新建销售跟进序列"}</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="序列名称 *"><input aria-label="序列名称" {...FIELDS.saveSalesSequence.name} className={inputCls} value={seq.name} onChange={(e) => setSeq({ ...seq, name: e.target.value })} placeholder="如：批发询盘 7 天跟进" /></Field>
              <Field label="品类">
                <select aria-label="序列品类" className={inputCls} value={seq.categoryName} onChange={(e) => setSeq({ ...seq, categoryName: e.target.value })}>
                  <option value="">全部品类</option>
                  {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="适用人群"><input aria-label="序列人群" {...FIELDS.saveSalesSequence.audience} className={inputCls} value={seq.audience} onChange={(e) => setSeq({ ...seq, audience: e.target.value })} placeholder="如：已询价未下单的批发商" /></Field>
            </div>
            <p className="mb-2 mt-4 text-sm font-medium">跟进节奏（每一步：几天后、走什么渠道、说什么、什么条件触发）</p>
            <div className="space-y-2">
              {seq.steps.map((st, i) => (
                <div key={i} className="grid gap-2 rounded-xl border border-[var(--border)] p-3 md:grid-cols-[7rem_9rem_1fr_auto]">
                  <Field label={`第${i + 1}步·天数`}>
                    <input aria-label={`第${i + 1}步天数`} type="number" className={inputCls} value={st.day}
                      onChange={(e) => setSeq({ ...seq, steps: seq.steps.map((x, j) => j === i ? { ...x, day: Number(e.target.value) || 0 } : x) })} />
                  </Field>
                  <Field label="渠道">
                    <select aria-label={`第${i + 1}步渠道`} className={inputCls} value={st.channel}
                      onChange={(e) => setSeq({ ...seq, steps: seq.steps.map((x, j) => j === i ? { ...x, channel: e.target.value } : x) })}>
                      {["私信", "WhatsApp", "邮件", "独立站", "电话"].map((x) => <option key={x} value={x}>{x}</option>)}
                    </select>
                  </Field>
                  <Field label="话术版本">
                    <textarea aria-label={`第${i + 1}步话术`} className={inputCls} value={st.script}
                      onChange={(e) => setSeq({ ...seq, steps: seq.steps.map((x, j) => j === i ? { ...x, script: e.target.value } : x) })}
                      placeholder="这一步发什么（不写底价、不夸大）" />
                  </Field>
                  <div className="flex items-end">
                    <button type="button" aria-label={`删除第${i + 1}步`} className={ghostCls}
                      onClick={() => setSeq({ ...seq, steps: seq.steps.filter((_, j) => j !== i) })}>
                      <Trash2 size={14} />删步
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button type="button" className={`${ghostCls} mt-2`} disabled={seq.steps.length >= 12}
              onClick={() => setSeq({ ...seq, steps: [...seq.steps, { day: (seq.steps[seq.steps.length - 1]?.day ?? 0) + 2, channel: "私信", script: "", condition: "未回复时" }] })}>
              <Plus size={15} />加一步跟进
            </button>
            <Field label="停止条件">
              <input aria-label="序列停止条件" {...FIELDS.saveSalesSequence.stopConditions} className={`${inputCls} mt-3`} value={seq.stopConditions}
                onChange={(e) => setSeq({ ...seq, stopConditions: e.target.value })}
                placeholder="客户回复/成交/明确拒绝/退订即停止后续跟进" />
            </Field>
            <div className="mt-3 flex gap-2">
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveSeq}>{seq.id ? "保存修改" : "保存销售序列"}</button>
              {seq.id && <button type="button" className={ghostCls} onClick={() => setSeq(emptySeq)}>取消编辑</button>}
            </div>
          </section>

          {data.salesSequences.length === 0 ? (
            <Empty title="还没有销售跟进序列" desc="把跟进节奏定下来：询盘当天发报价、2 天后问考虑结果、5 天后发案例、7 天后最后提醒。客户回复/成交/拒绝立即停止，不骚扰。" />
          ) : data.salesSequences.map((sq) => (
            <article key={sq.id} className={cardCls}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{sq.name}</h3>
                <Badge text={sq.status} tone={sq.status === "启用" ? "green" : "gray"} />
                {sq.categoryName && <Badge text={sq.categoryName} tone="blue" />}
                {sq.audience && <span className="text-sm text-[var(--dim)]">{sq.audience}</span>}
              </div>
              <ol className="mt-2 space-y-1.5 text-sm leading-6">
                {sq.steps.map((st, i) => (
                  <li key={i}><b>第 {st.day} 天 · {st.channel}</b>{st.condition ? `（${st.condition}）` : ""}：{st.script || "（话术待补）"}</li>
                ))}
              </ol>
              <p className="mt-1 text-xs text-[var(--dim)]">停止条件：{sq.stopConditions}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
                  onClick={() => setSeq({ id: sq.id, name: sq.name, categoryName: sq.categoryName, audience: sq.audience, steps: sq.steps.length ? sq.steps : emptySeq.steps, status: sq.status, stopConditions: sq.stopConditions, notes: sq.notes })}>
                  编辑序列
                </button>
                <button type="button" className={ghostCls} onClick={() => go("leads")}>去线索池选人跟进</button>
                <DeleteBtn label={`销售序列${sq.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteSalesSequence({ id: sq.id }))} />
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function PublishView({ data, run, busy, readOnly, go }: { data: State; run: Run; busy: boolean; readOnly: boolean; go: Go }) {
  const [err, setErr] = useState("");
  const [platformFilter, setPlatformFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [base, setBase] = useState(() => {
    const intent = readIntent();
    return { title: intent.title ?? "", caption: "", hashtags: "", categoryName: intent.categoryName ?? "", productName: intent.productName ?? "", contentType: "视频" };
  });
  const [variants, setVariants] = useState<Record<string, Variant>>({});
  const [editing, setEditing] = useState<PublishItem | null>(null);
  const cats = data.categories.filter((c) => c.status === "启用");
  const enabled = data.platforms.filter((pl) => pl.status === "启用");
  const selected = Object.keys(variants);

  const togglePlatform = (pl: Platform) => {
    if (variants[pl.name]) {
      const next = { ...variants }; delete next[pl.name]; setVariants(next);
    } else {
      const acct = data.platformAccounts.find((a) => a.platformName === pl.name);
      setVariants({
        ...variants,
        [pl.name]: {
          platformName: pl.name, title: base.title, caption: base.caption, hashtags: base.hashtags,
          coverUrl: "", sizeSpec: pl.defaultSize, contentType: base.contentType,
          account: acct ? (acct.handle || acct.accountName) : "", scheduledAt: "", status: "待授权", notes: "",
        },
      });
    }
  };
  const syncBase = () => {
    const next: Record<string, Variant> = {};
    for (const [name, v] of Object.entries(variants)) {
      next[name] = { ...v, title: base.title || v.title, caption: base.caption, hashtags: base.hashtags, contentType: base.contentType };
    }
    setVariants(next);
  };
  const saveMulti = () => {
    if (!base.title.trim() && selected.every((n) => !variants[n]?.title.trim())) { setErr("请先填写基础标题"); return; }
    if (!selected.length) { setErr("请至少勾选一个要发布的平台"); return; }
    setErr("");
    run(() => api.savePublishMulti({
      variants: selected.map((n) => {
        const v = variants[n] as Variant;
        return {
          platformName: v.platformName, groupId: "", coverUrl: v.coverUrl, sizeSpec: v.sizeSpec,
          contentType: v.contentType, publishUrl: "", title: v.title || base.title, caption: v.caption,
          hashtags: v.hashtags, categoryName: base.categoryName, productName: base.productName,
          account: v.account, scheduledAt: v.scheduledAt, status: v.status, notes: v.notes,
        };
      }),
    }).then((r) => { setVariants({}); setBase({ ...base, title: "", caption: "", hashtags: "" }); return r; }));
  };
  const saveEdit = () => {
    if (!editing) return;
    if (!editing.title.trim()) { setErr("标题不能为空"); return; }
    setErr("");
    run(() => api.savePublish(editing).then((r) => { setEditing(null); return r; }));
  };
  const statusTone = (x: string) => x === "已发布（人工确认）" ? "green" as const : x === "待发布" ? "blue" as const : "amber" as const;
  const filtered = data.publishItems.filter((p) =>
    (!platformFilter || p.platformName === platformFilter) &&
    (!statusFilter || p.status === statusFilter) &&
    (!search || `${p.title}${p.caption}${p.platformName}${p.account}`.toLowerCase().includes(search.toLowerCase())));
  const groups = useMemo(() => {
    const map = new Map<string, PublishItem[]>();
    for (const p of filtered) {
      const key = p.groupId || `single-${p.id}`;
      map.set(key, [...(map.get(key) ?? []), p]);
    }
    return [...map.values()];
  }, [filtered]);

  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm leading-6 text-amber-700 dark:text-amber-300">
        一条内容适配全部平台：每个平台的标题、文案、话题、封面、尺寸、账号、排期、状态分别保存。
        各平台官方发布接口需你用自己的账号申请审核；在授权完成前真实保存队列，你登录对应账号手动发布后回来标记「已发布（人工确认）」并填发布链接——系统不会冒充已自动发布。
      </p>
      {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}

      {editing ? (
        <section className={cardCls}>
          <h2 className="sec-title mb-3">修改{editing.platformName}版本</h2>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="平台">
              <select aria-label="编辑发布平台" className={inputCls} value={editing.platformName}
                onChange={(e) => setEditing({ ...editing, platformName: e.target.value })}>
                {enabled.map((pl) => <option key={pl.name} value={pl.name}>{pl.name}</option>)}
              </select>
            </Field>
            <Field label="标题 *"><input aria-label="编辑发布标题" {...FIELDS.savePublish.title} className={inputCls} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
            <Field label="文案"><textarea aria-label="编辑发布文案" {...FIELDS.savePublish.caption} className={inputCls} value={editing.caption} onChange={(e) => setEditing({ ...editing, caption: e.target.value })} /></Field>
            <Field label="话题标签"><input aria-label="编辑话题标签" {...FIELDS.savePublish.hashtags} className={inputCls} value={editing.hashtags} onChange={(e) => setEditing({ ...editing, hashtags: e.target.value })} /></Field>
            <Field label="封面图链接"><input aria-label="编辑封面链接" {...FIELDS.savePublish.coverUrl} className={inputCls} value={editing.coverUrl} onChange={(e) => setEditing({ ...editing, coverUrl: e.target.value })} placeholder="https://…" /></Field>
            <Field label="尺寸"><input aria-label="编辑尺寸" {...FIELDS.savePublish.sizeSpec} className={inputCls} value={editing.sizeSpec} onChange={(e) => setEditing({ ...editing, sizeSpec: e.target.value })} /></Field>
            <Field label="账号"><input aria-label="编辑发布账号" {...FIELDS.savePublish.account} className={inputCls} value={editing.account} onChange={(e) => setEditing({ ...editing, account: e.target.value })} /></Field>
            <Field label="排期"><input aria-label="编辑排期" {...FIELDS.savePublish.scheduledAt} type="datetime-local" className={inputCls} value={editing.scheduledAt} onChange={(e) => setEditing({ ...editing, scheduledAt: e.target.value })} /></Field>
            <Field label="状态">
              <select aria-label="编辑发布状态" className={inputCls} value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>
                {PUBLISH_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="发布后链接"><input aria-label="发布后链接" {...FIELDS.savePublish.publishUrl} className={inputCls} value={editing.publishUrl} onChange={(e) => setEditing({ ...editing, publishUrl: e.target.value })} placeholder="发布成功后粘贴作品链接" /></Field>
            <Field label="备注"><textarea aria-label="编辑发布备注" {...FIELDS.savePublish.notes} className={inputCls} value={editing.notes} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} /></Field>
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveEdit}>保存修改</button>
            <button type="button" className={ghostCls} onClick={() => setEditing(null)}>取消编辑</button>
          </div>
        </section>
      ) : (
        <section className={cardCls}>
          <h2 className="sec-title mb-3">新建一条内容 → 适配多平台</h2>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="基础标题 *"><input aria-label="基础标题" {...FIELDS.savePublish.title} className={inputCls} value={base.title} onChange={(e) => setBase({ ...base, title: e.target.value })} placeholder="这条内容的核心标题" /></Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="品类">
                <select aria-label="发布品类" className={inputCls} value={base.categoryName} onChange={(e) => setBase({ ...base, categoryName: e.target.value })}>
                  <option value="">未分类</option>
                  {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="关联商品">
                <select aria-label="关联商品" className={inputCls} value={base.productName} onChange={(e) => setBase({ ...base, productName: e.target.value })}>
                  <option value="">不关联</option>
                  {data.products.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                </select>
              </Field>
              <Field label="内容类型">
                <select aria-label="内容类型" className={inputCls} value={base.contentType} onChange={(e) => setBase({ ...base, contentType: e.target.value })}>
                  {["视频", "图文", "直播预告", "文章", "商品卡"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </Field>
            </div>
            <Field label="基础文案"><textarea aria-label="基础文案" {...FIELDS.savePublish.caption} className={inputCls} value={base.caption} onChange={(e) => setBase({ ...base, caption: e.target.value })} /></Field>
            <Field label="基础话题"><input aria-label="基础话题" {...FIELDS.savePublish.hashtags} className={inputCls} value={base.hashtags} onChange={(e) => setBase({ ...base, hashtags: e.target.value })} placeholder="#wholesale #newarrival" /></Field>
          </div>
          <p className="mb-2 mt-4 text-sm font-medium">选择要发布的平台（可全选，每个平台单独适配）</p>
          <div className="flex flex-wrap gap-2">
            {enabled.map((pl) => (
              <button key={pl.name} type="button" aria-pressed={!!variants[pl.name]} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
                className={variants[pl.name] ? btnCls : ghostCls} onClick={() => togglePlatform(pl)}>
                {variants[pl.name] ? "✓ " : ""}{pl.name}
                {pl.accountCount > 0 && <span className="text-xs opacity-80">({pl.accountCount}账号)</span>}
              </button>
            ))}
            <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
              onClick={() => {
                const next = { ...variants };
                for (const pl of enabled) {
                  if (!next[pl.name]) {
                    const acct = data.platformAccounts.find((a) => a.platformName === pl.name);
                    next[pl.name] = {
                      platformName: pl.name, title: base.title, caption: base.caption, hashtags: base.hashtags,
                      coverUrl: "", sizeSpec: pl.defaultSize, contentType: base.contentType,
                      account: acct ? (acct.handle || acct.accountName) : "", scheduledAt: "", status: "待授权", notes: "",
                    };
                  }
                }
                setVariants(next);
              }}>
              全选全部平台
            </button>
            {selected.length > 0 && (
              <button type="button" className={ghostCls} onClick={syncBase}>用基础内容同步到各平台</button>
            )}
          </div>

          {selected.length > 0 && (
            <div className="mt-4 space-y-3">
              {selected.map((name) => {
                const v = variants[name] as Variant;
                const accts = data.platformAccounts.filter((a) => a.platformName === name);
                const set = (patch: Partial<Variant>) => setVariants({ ...variants, [name]: { ...v, ...patch } });
                return (
                  <div key={name} className="rounded-xl border border-[var(--border)] p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <b>{name}</b>
                      <Badge text={v.sizeSpec || "尺寸待定"} tone="blue" />
                      {accts.length === 0 && <Badge text="未绑定账号" tone="amber" />}
                    </div>
                    <div className="grid gap-2 md:grid-cols-2">
                      <Field label={`${name}标题`}><input aria-label={`${name}标题`} {...FIELDS.savePublish.title} className={inputCls} value={v.title} onChange={(e) => set({ title: e.target.value })} /></Field>
                      <Field label={`${name}话题`}><input aria-label={`${name}话题`} {...FIELDS.savePublish.hashtags} className={inputCls} value={v.hashtags} onChange={(e) => set({ hashtags: e.target.value })} /></Field>
                      <Field label={`${name}文案`}><textarea aria-label={`${name}文案`} {...FIELDS.savePublish.caption} className={inputCls} value={v.caption} onChange={(e) => set({ caption: e.target.value })} /></Field>
                      <div className="grid grid-cols-2 gap-2">
                        <Field label="封面图链接"><input aria-label={`${name}封面`} {...FIELDS.savePublish.coverUrl} className={inputCls} value={v.coverUrl} onChange={(e) => set({ coverUrl: e.target.value })} placeholder="https://…" /></Field>
                        <Field label="尺寸"><input aria-label={`${name}尺寸`} {...FIELDS.savePublish.sizeSpec} className={inputCls} value={v.sizeSpec} onChange={(e) => set({ sizeSpec: e.target.value })} /></Field>
                        <Field label="发布账号">
                          {accts.length > 0 ? (
                            <select aria-label={`${name}发布账号`} className={inputCls} value={v.account} onChange={(e) => set({ account: e.target.value })}>
                              <option value="">未指定</option>
                              {accts.map((a) => <option key={a.id} value={a.handle || a.accountName}>{a.accountName || a.handle}{a.handle && a.accountName ? `（${a.handle}）` : ""}</option>)}
                            </select>
                          ) : (
                            <input aria-label={`${name}发布账号`} {...FIELDS.savePublish.account} className={inputCls} value={v.account} onChange={(e) => set({ account: e.target.value })} placeholder="先去渠道页绑定账号" />
                          )}
                        </Field>
                        <Field label="排期"><input aria-label={`${name}排期`} {...FIELDS.savePublish.scheduledAt} type="datetime-local" className={inputCls} value={v.scheduledAt} onChange={(e) => set({ scheduledAt: e.target.value })} /></Field>
                        <Field label="状态">
                          <select aria-label={`${name}状态`} className={inputCls} value={v.status} onChange={(e) => set({ status: e.target.value })}>
                            {PUBLISH_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
                          </select>
                        </Field>
                        <Field label="备注"><input aria-label={`${name}备注`} {...FIELDS.savePublish.notes} className={inputCls} value={v.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="素材位置…" /></Field>
                      </div>
                    </div>
                  </div>
                );
              })}
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveMulti}>
                <Send size={15} />加入发布队列（{selected.length} 个平台版本）
              </button>
            </div>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-44 flex-1">
          <Search size={15} className="absolute left-2.5 top-2.5 text-[var(--dim)]" />
          <input aria-label="搜索发布内容" className={`${inputCls} pl-8`} placeholder="搜索标题 / 平台 / 账号" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select aria-label="按平台筛选发布" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" value={platformFilter} onChange={(e) => setPlatformFilter(e.target.value)}>
          <option value="">全部平台</option>
          {data.platforms.map((pl) => <option key={pl.name} value={pl.name}>{pl.name}</option>)}
        </select>
        <select aria-label="按状态筛选发布" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">全部状态</option>
          {PUBLISH_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>

      {data.publishItems.length === 0 ? (
        <Empty title="发布队列是空的" desc="写一条基础内容，勾选要发的平台（可以全选），每个平台的标题、文案、话题、封面、尺寸和排期单独适配后一次入队。等各平台接口审核通过，这个队列就能对接自动发布；现在手动发布后回来标记即可。" />
      ) : groups.length === 0 ? (
        <Empty title="没有符合条件的发布内容" desc="换个平台、状态或关键词试试。" />
      ) : groups.map((group) => {
        const head = group[0] as PublishItem;
        return (
          <section key={head.groupId || head.id} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 px-1">
              <h3 className="font-semibold">{head.title}</h3>
              {head.categoryName && <Badge text={head.categoryName} tone="blue" />}
              {head.productName && <span className="text-xs text-[var(--dim)]">商品 {head.productName}</span>}
              <span className="text-xs text-[var(--dim)]">{group.length} 个平台版本 · 已发布 {group.filter((x) => x.status === "已发布（人工确认）").length}</span>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              {group.map((p) => (
                <article key={p.id} className={cardCls}>
                  <div className="flex gap-3">
                    {p.coverUrl && <img src={p.coverUrl} alt={`${p.platformName}封面`} className="h-16 w-12 shrink-0 rounded-lg object-cover" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <b>{p.platformName}</b>
                        <Badge text={p.status} tone={statusTone(p.status)} />
                        <Badge text={p.contentType} />
                        {p.sizeSpec && <span className="text-xs text-[var(--dim)]">{p.sizeSpec}</span>}
                      </div>
                      <p className="mt-1 font-medium">{p.title}</p>
                      {p.caption && <p className="mt-0.5 whitespace-pre-wrap text-sm text-[var(--dim)]">{p.caption}</p>}
                      {p.hashtags && <p className="mt-0.5 text-sm text-[var(--accent)]">{p.hashtags}</p>}
                      <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-[var(--dim)]">
                        <CalendarClock size={13} />
                        {p.scheduledAt ? `排期 ${p.scheduledAt.replace("T", " ")}` : "未排期"}
                        {p.account ? ` · 账号 ${p.account}` : " · 未指定账号"}
                      </p>
                      {p.publishUrl && <a className="text-sm text-[var(--accent)] underline" href={p.publishUrl} target="_blank" rel="noreferrer">查看已发布作品</a>}
                      {p.notes && <p className="mt-1 text-sm text-[var(--dim)]">备注：{p.notes}</p>}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => setEditing(p)}>编辑</button>
                    <button type="button" className={ghostCls}
                      onClick={() => void navigator.clipboard?.writeText(`${p.title}\n${p.caption}\n${p.hashtags}`)}>
                      <Copy size={14} />复制文案去发布
                    </button>
                    {p.status !== "已发布（人工确认）" && (
                      <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                        onClick={() => run(() => api.savePublish({ ...p, status: "已发布（人工确认）" }))}>
                        我已在{p.platformName}发布
                      </button>
                    )}
                    <button type="button" className={ghostCls}
                      onClick={() => go("chat", {
                        customerName: "", platform: p.platformName, categoryName: p.categoryName,
                        notes: `来自${p.platformName}发布内容「${p.title}」的评论/私信${p.productName ? `，咨询商品：${p.productName}` : ""}`,
                      })}>
                      评论/私信进收件箱
                    </button>
                    <DeleteBtn label={`${p.platformName}发布内容${p.title}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deletePublish({ id: p.id }))} />
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ---------- Agent 任务 ----------
const TASK_TEMPLATES = [
  { key: "每日获客", owner: "获客智能体", priority: "高", schedule: "每天", goal: "每日获客：找到新的决策人客户并分批跟进", desc: "扫描公开渠道，核实决策人、排除业务员，评分分批后人工确认再跟进。" },
  { key: "内容创作发布", owner: "创作智能体", priority: "高", schedule: "一次", goal: "为商品准备一套全平台发布内容", desc: "生成文案、脚本、分镜与图片/视频提示词，防错检查后适配各平台送发布队列。" },
  { key: "客服跟进", owner: "客服智能体", priority: "普通", schedule: "每天", goal: "跟进待回复客户与转人工对话", desc: "先读客户历史和品类，用真实商品资料生成回复草稿，报价承诺人工确认。" },
  { key: "决策人扫描", owner: "获客智能体", priority: "普通", schedule: "每周", goal: "扫描目标行业的决策人名单", desc: "只保留老板/负责人/采购等决策人，排除业务员，验真去重后分批。" },
  { key: "邮件群发", owner: "运营智能体", priority: "普通", schedule: "一次", goal: "给订阅客户发送一轮邮件", desc: "只发订阅/老客户/公开商务联系人，带退订链接，发送前人工审批名单与内容。" },
  { key: "数据复盘", owner: "复盘智能体", priority: "普通", schedule: "每周", goal: "复盘本周发布、询盘、线索与成交数据", desc: "对比平台/品类/账号表现，列出异常与下周期重点。" },
  { key: "自定义", owner: "总智能体", priority: "普通", schedule: "一次", goal: "", desc: "" },
];
const TASK_STATUSES = ["待审批", "待执行", "执行中", "已暂停", "失败", "已完成", "已取消"];

function TasksView({ data, busy, readOnly, go, refresh, role }: {
  data: State; run: Run; busy: boolean; readOnly: boolean;
  go: Go; refresh: () => void; role: string;
}) {
  const emptyForm = {
    id: undefined as number | undefined, goal: "", description: "", templateKey: "自定义",
    categoryName: "", ownerAgent: "总智能体", assigneeName: "", productId: 0, productName: "",
    platformName: "", accountName: "", priority: "普通", dueAt: "", scheduleType: "一次",
    scheduleTime: "", approvalRequired: false, resultUrl: "", resultNote: "", status: "待执行",
  };
  const [form, setForm] = useState(emptyForm);
  const [err, setErr] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [logTexts, setLogTexts] = useState<Record<number, string>>({});
  const [subTexts, setSubTexts] = useState<Record<number, string>>({});
  const [resultTexts, setResultTexts] = useState<Record<number, { url: string; note: string }>>({});
  const formRef = useRef<HTMLElement | null>(null);
  const goalRef = useRef<HTMLInputElement | null>(null);
  const cats = data.categories.filter((c) => c.status === "启用");
  const products = data.products.filter((p) => !form.categoryName || p.categoryName === form.categoryName);
  const accounts = data.platformAccounts.filter((a) => !form.platformName || a.platformName === form.platformName);
  const taskInput = `${inputCls} min-h-11 text-base md:text-sm`;

  const scrollToForm = () => window.setTimeout(() => {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => goalRef.current?.focus({ preventScroll: true }), 350);
  }, 50);

  const applyTemplate = (key: string) => {
    const tpl = TASK_TEMPLATES.find((x) => x.key === key);
    if (!tpl) return;
    setErr(""); setOkMsg(`已套用「${key}」模板：目标和说明已预填，可改成你的真实要求，再点「创建并拆解子任务」`);
    setForm((f) => ({
      ...f, templateKey: key, ownerAgent: tpl.owner, priority: tpl.priority, scheduleType: tpl.schedule,
      goal: tpl.goal || f.goal, description: tpl.desc || f.description,
      approvalRequired: ["每日获客", "邮件群发", "内容创作发布"].includes(key) ? true : f.approvalRequired,
    }));
    scrollToForm();
  };

  const save = async () => {
    if (readOnly) { setErr(`当前账号是「${role}」，只能查看 Agent 任务，不能创建；请用老板或运营账号登录`); return; }
    if (!form.goal.trim()) { setErr("请先填写任务目标：这个任务要完成什么？填好后再点创建"); goalRef.current?.focus(); return; }
    if (form.resultUrl && !/^https?:\/\//i.test(form.resultUrl)) { setErr("结果链接要以 http:// 或 https:// 开头，请检查后重试"); return; }
    setErr(""); setOkMsg(""); setSaving(true);
    try {
      const r = await api.saveTask({ ...form, goal: form.goal.trim() });
      setOkMsg(`${r.message}。任务已保存到下方列表，刷新页面不会丢。`);
      setForm(emptyForm);
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "任务保存失败，请检查网络后重试"); handleSessionExpired(e);
    } finally { setSaving(false); }
  };

  const edit = (t: Task) => {
    setErr(""); setOkMsg(`正在编辑任务「${t.goal}」：改完点「保存修改」`);
    setForm({
      id: t.id, goal: t.goal, description: t.description, templateKey: t.templateKey,
      categoryName: t.categoryName, ownerAgent: t.ownerAgent, assigneeName: t.assigneeName,
      productId: t.productId, productName: t.productName, platformName: t.platformName,
      accountName: t.accountName, priority: t.priority, dueAt: t.dueAt, scheduleType: t.scheduleType,
      scheduleTime: t.scheduleTime, approvalRequired: t.approvalRequired,
      resultUrl: t.resultUrl, resultNote: t.resultNote, status: t.status,
    });
    scrollToForm();
  };

  const act = async (fn: () => Promise<{ message: string }>) => {
    if (readOnly) { setErr(`当前账号是「${role}」，只能查看，不能操作任务；请用老板或运营账号登录`); return; }
    setErr(""); setOkMsg("");
    try {
      const r = await fn();
      setOkMsg(r.message);
      refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "操作失败，请检查网络后重试"); handleSessionExpired(e);
    }
  };
  const upd = (t: Task, patch: Partial<{ status: string; action: string; subtaskIndex: number; newSubtask: string; logText: string; resultUrl: string; resultNote: string }>) =>
    act(() => api.updateTask({ id: t.id, status: "", action: "", subtaskIndex: -1, newSubtask: "", logText: "", resultUrl: "", resultNote: "", ...patch }));

  const list = data.tasks.filter((t) =>
    (!filter || t.status === filter) &&
    (!search || `${t.goal}${t.description}${t.categoryName}${t.productName}${t.platformName}${t.ownerAgent}${t.assigneeName}`.toLowerCase().includes(search.toLowerCase())));
  const overdue = (t: Task) => !!t.dueAt && t.dueAt < new Date().toISOString().slice(0, 16) && !["已完成", "已取消"].includes(t.status);
  const statusTone = (x: string) => x === "已完成" ? "green" as const : x === "执行中" ? "blue" as const
    : x === "失败" ? "red" as const : x === "待审批" || x === "已暂停" ? "amber" as const : "gray" as const;
  const linkLabel: Record<string, string> = { robot: "机器人工作项", publish: "发布草稿", creative: "创作素材" };
  const linkView: Record<string, ViewKey> = { robot: "robot", publish: "publish", creative: "creative" };

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-[var(--dim)]">
        给智能体定目标，系统按模板自动拆解子任务并全程记录日志。涉及对外发送、发布、报价的任务请勾选「需要人工审批」，
        审批通过前不能开始执行——账号安全优先，不自动乱发。平台账号登录由你本人完成，系统不保存平台密码。
      </p>
      {readOnly && (
        <p role="alert" className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
          当前账号是「{role}」，只能查看 Agent 任务，不能创建或修改；请用老板或运营账号登录后操作。
        </p>
      )}
      {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
      {okMsg && <p role="status" className="rounded-lg bg-emerald-500/15 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">{okMsg}</p>}

      <section className={cardCls}>
        <h2 className="sec-title mb-2">任务模板（一键预填，再改成你的要求）</h2>
        <div className="flex flex-wrap gap-2">
          {TASK_TEMPLATES.map((tpl) => (
            <button key={tpl.key} type="button" aria-label={`使用${tpl.key}模板`}
              className={`${form.templateKey === tpl.key ? btnCls : ghostCls} min-h-11`}
              onClick={() => applyTemplate(tpl.key)}>
              {tpl.key}
            </button>
          ))}
        </div>
      </section>

      <section ref={formRef} className={`${cardCls} scroll-mt-4 border-[var(--accent)]`}>
        <h2 className="sec-title mb-3">{form.id ? "编辑 Agent 任务" : "新建 Agent 任务"}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="任务目标 *（要完成什么）">
              <input ref={goalRef} aria-label="任务目标" {...FIELDS.saveTask.goal} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
                className={taskInput} value={form.goal}
                onChange={(e) => setForm({ ...form, goal: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Enter") void save(); }}
                placeholder="如：为新品准备一周全平台发布内容" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="任务说明（背景、要求、交付标准）">
              <textarea aria-label="任务说明" {...FIELDS.saveTask.description} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
                className={`${taskInput} min-h-20`} value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="如：目标国家美国，英文文案；只找批发商决策人；价格不能低于底价；交付一份名单和首触话术" />
            </Field>
          </div>
          <Field label="负责智能体">
            <select aria-label="负责智能体" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={taskInput} value={form.ownerAgent}
              onChange={(e) => setForm({ ...form, ownerAgent: e.target.value })}>
              {["总智能体", "客服智能体", "创作智能体", "发布智能体", "获客智能体", "运营智能体", "订单智能体", "复盘智能体"].map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="负责人（真人，可填姓名）">
            <input aria-label="任务负责人" {...FIELDS.saveTask.assigneeName} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={taskInput}
              list="task-assignees" value={form.assigneeName}
              onChange={(e) => setForm({ ...form, assigneeName: e.target.value })} placeholder="如：Hu / 运营小王" />
            <datalist id="task-assignees">
              {data.members.map((m) => <option key={m.id} value={m.name} />)}
            </datalist>
          </Field>
          <Field label="品类">
            <select aria-label="任务品类" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={taskInput} value={form.categoryName}
              onChange={(e) => setForm({ ...form, categoryName: e.target.value, productId: 0, productName: "" })}>
              <option value="">全部品类</option>
              {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="关联商品">
            <select aria-label="关联商品" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={taskInput} value={String(form.productId)}
              onChange={(e) => {
                const p = data.products.find((x) => x.id === Number(e.target.value));
                setForm({ ...form, productId: p?.id ?? 0, productName: p?.name ?? "", categoryName: p?.categoryName || form.categoryName });
              }}>
              <option value="0">不关联商品</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}{p.categoryName ? `（${p.categoryName}）` : ""}</option>)}
            </select>
          </Field>
          <Field label="平台">
            <select aria-label="任务平台" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={taskInput} value={form.platformName}
              onChange={(e) => setForm({ ...form, platformName: e.target.value, accountName: "" })}>
              <option value="">全部平台</option>
              {data.platforms.filter((pl) => pl.status === "启用").map((pl) => <option key={pl.name} value={pl.name}>{pl.name}</option>)}
            </select>
          </Field>
          <Field label="平台账号">
            <select aria-label="任务平台账号" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={taskInput} value={form.accountName}
              onChange={(e) => setForm({ ...form, accountName: e.target.value })}>
              <option value="">不指定账号</option>
              {accounts.map((a) => <option key={a.id} value={a.accountName || a.handle}>{a.platformName} · {a.accountName || a.handle}</option>)}
            </select>
          </Field>
          <Field label="优先级">
            <select aria-label="任务优先级" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={taskInput} value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              {["高", "普通", "低"].map((x) => <option key={x} value={x}>{x}优先级</option>)}
            </select>
          </Field>
          <Field label="截止时间">
            <input aria-label="截止时间" type="datetime-local" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={taskInput}
              value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} />
          </Field>
          <Field label="定时 / 重复">
            <select aria-label="重复周期" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={taskInput} value={form.scheduleType}
              onChange={(e) => setForm({ ...form, scheduleType: e.target.value })}>
              {["一次", "每天", "每周", "每月"].map((x) => <option key={x} value={x}>{x === "一次" ? "只做一次" : `${x}重复`}</option>)}
            </select>
          </Field>
          <Field label="执行时间（重复任务）">
            <input aria-label="执行时间" type="time" disabled={readOnly || form.scheduleType === "一次"} className={taskInput}
              value={form.scheduleTime} onChange={(e) => setForm({ ...form, scheduleTime: e.target.value })} />
          </Field>
          <Field label="结果链接 / 附件链接">
            <input aria-label="结果链接" {...FIELDS.saveTask.resultUrl} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={taskInput}
              value={form.resultUrl} onChange={(e) => setForm({ ...form, resultUrl: e.target.value })}
              placeholder="https://…（成品、名单、发布链接）" />
          </Field>
          <Field label="结果说明">
            <input aria-label="结果说明" {...FIELDS.saveTask.resultNote} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} className={taskInput}
              value={form.resultNote} onChange={(e) => setForm({ ...form, resultNote: e.target.value })}
              placeholder="如：已交付 20 个决策人名单" />
          </Field>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="h-5 w-5" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} checked={form.approvalRequired}
              aria-label="需要人工审批"
              onChange={(e) => setForm({ ...form, approvalRequired: e.target.checked })} />
            需要人工审批（对外发送/发布/报价前必须先审批通过，才能开始执行）
          </label>
        </div>
        {cats.length === 0 && (
          <p className="mt-2 text-xs text-[var(--dim)]">
            还没有品类：可先到「商品中心」建品类和商品，任务就能关联品类与商品。
            <button type="button" className="ml-2 font-medium text-[var(--accent)] underline" onClick={() => go("products")}>去商品中心</button>
          </p>
        )}
        {err && <p role="alert" className="mt-3 rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
        {okMsg && <p role="status" className="mt-3 rounded-lg bg-emerald-500/15 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">{okMsg}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={`${btnCls} min-h-11 w-full justify-center sm:w-auto`}
            disabled={busy || saving || readOnly} onClick={() => void save()}>
            <Plus size={15} />{saving ? "正在保存…" : form.id ? "保存修改" : "创建并拆解子任务"}
          </button>
          {form.id && (
            <button type="button" className={`${ghostCls} min-h-11`} onClick={() => { setForm(emptyForm); setOkMsg(""); }}>
              取消编辑，新建任务
            </button>
          )}
          {readOnly && <span className="self-center text-sm text-amber-700 dark:text-amber-300">「{role}」角色不能创建，请用老板或运营账号</span>}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Badge text={`任务 ${data.tasks.length} 个`} tone="blue" />
        <Badge text={`待审批 ${data.tasks.filter((t) => t.status === "待审批").length}`} tone="amber" />
        <Badge text={`执行中 ${data.tasks.filter((t) => t.status === "执行中").length}`} tone="blue" />
        <Badge text={`失败 ${data.tasks.filter((t) => t.status === "失败").length}`} tone="red" />
        <label className="relative min-w-40 flex-1">
          <Search size={15} className="absolute left-2.5 top-3 text-[var(--dim)]" />
          <input aria-label="搜索任务" className={`${taskInput} pl-8`} placeholder="搜索任务目标、商品、平台…"
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select aria-label="按状态筛选任务" className={`${taskInput} w-auto`} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">全部状态</option>
          {TASK_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>

      {list.length === 0 ? (
        <Empty title={data.tasks.length === 0 ? "还没有 Agent 任务" : "没有符合条件的任务"}
          desc="点上方模板（如「每日获客」「内容创作发布」）一键预填，或直接填写任务目标后点「创建并拆解子任务」。任务会真实保存，刷新不丢。" />
      ) : list.map((t: Task) => {
        const doneCount = t.subtasks.filter((x) => x.done).length;
        const res = resultTexts[t.id] ?? { url: t.resultUrl, note: t.resultNote };
        return (
          <article key={t.id} className={cardCls}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{t.goal}</h3>
              <Badge text={t.status} tone={statusTone(t.status)} />
              <Badge text={`${t.priority}优先级`} tone={t.priority === "高" ? "red" : "gray"} />
              <Badge text={t.templateKey} />
              <Badge text={t.ownerAgent} tone="blue" />
              {t.assigneeName && <Badge text={`负责人 ${t.assigneeName}`} />}
              {t.categoryName && <Badge text={t.categoryName} tone="blue" />}
              {t.productName && <Badge text={t.productName} />}
              {t.platformName && <Badge text={t.accountName ? `${t.platformName} · ${t.accountName}` : t.platformName} />}
              {t.scheduleType !== "一次" && <Badge text={`${t.scheduleType}重复${t.scheduleTime ? ` ${t.scheduleTime}` : ""}`} tone="blue" />}
              {t.approvalRequired && <Badge text={`审批：${t.approvalStatus}`} tone={t.approvalStatus === "已批准" ? "green" : "amber"} />}
              {t.retryCount > 0 && <Badge text={`已重试 ${t.retryCount} 次`} tone="amber" />}
            </div>
            {t.description && <p className="mt-1.5 text-sm leading-6 text-[var(--dim)]">{t.description}</p>}
            <p className="mt-1 text-xs text-[var(--dim)]">
              创建于 {new Date(t.createdAt).toLocaleString("zh-CN")}
              {t.dueAt && <> · <span className={overdue(t) ? "font-semibold text-red-600" : ""}>截止 {t.dueAt.replace("T", " ")}{overdue(t) ? "（已逾期）" : ""}</span></>}
              {t.subtasks.length > 0 && <> · 子任务进度 {doneCount}/{t.subtasks.length}</>}
            </p>
            {t.lastError && t.status === "失败" && (
              <p role="alert" className="mt-2 rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">
                失败原因：{t.lastError}。处理后点「失败重试」重新执行。
              </p>
            )}
            {t.resultUrl && (
              <p className="mt-2 text-sm">
                结果：<a className="break-all text-[var(--accent)] underline" href={t.resultUrl} target="_blank" rel="noreferrer">{t.resultUrl}</a>
                {t.resultNote && <span className="text-[var(--dim)]"> · {t.resultNote}</span>}
              </p>
            )}
            {t.links.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-[var(--dim)]">已联动生成：</span>
                {t.links.map((l, i) => (
                  <button key={i} type="button" className={ghostCls} onClick={() => go(linkView[l.kind] ?? "tasks")}>
                    {linkLabel[l.kind] ?? l.kind} #{l.id}，去查看
                  </button>
                ))}
              </div>
            )}

            <ul className="mt-3 space-y-1.5">
              {t.subtasks.map((st, i) => (
                <li key={i}>
                  <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" className="h-5 w-5 shrink-0" checked={st.done} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                      aria-label={`子任务：${st.title}`}
                      onChange={() => void upd(t, { subtaskIndex: i })} />
                    <span className={st.done ? "text-[var(--dim)] line-through" : ""}>{st.title}</span>
                    <span className="shrink-0 text-xs text-[var(--dim)]">{st.owner}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex gap-2">
              <input aria-label={`给任务${t.id}新增子任务`} className={taskInput} placeholder="新增一个子任务…"
                disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
                value={subTexts[t.id] ?? ""} onChange={(e) => setSubTexts({ ...subTexts, [t.id]: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (subTexts[t.id] ?? "").trim()) {
                    void upd(t, { newSubtask: subTexts[t.id] ?? "" }).then(() => setSubTexts({ ...subTexts, [t.id]: "" }));
                  }
                }} />
              <button type="button" className={`${ghostCls} min-h-11 shrink-0`} disabled={busy || readOnly || !(subTexts[t.id] ?? "").trim()}
                onClick={() => void upd(t, { newSubtask: subTexts[t.id] ?? "" }).then(() => setSubTexts({ ...subTexts, [t.id]: "" }))}>
                加子任务
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={`${ghostCls} min-h-11`} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => edit(t)}>编辑任务</button>
              {t.status === "待审批" && (
                <>
                  <button type="button" className={`${btnCls} min-h-11`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => void upd(t, { action: "approve" })}>审批通过</button>
                  <button type="button" className={`${ghostCls} min-h-11`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => void upd(t, { action: "reject", logText: logTexts[t.id] ?? "" })}>审批驳回</button>
                </>
              )}
              {t.status !== "执行中" && t.status !== "已完成" && t.status !== "待审批" && (
                <button type="button" className={`${btnCls} min-h-11`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => void upd(t, { status: "执行中" })}>开始执行</button>
              )}
              {t.status === "执行中" && (
                <button type="button" className={`${ghostCls} min-h-11`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => void upd(t, { status: "已暂停" })}>暂停</button>
              )}
              {t.status !== "已完成" && (
                <button type="button" className={`${ghostCls} min-h-11`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => void upd(t, { status: "已完成" })}>标记完成{t.scheduleType !== "一次" ? "（自动生成下一期）" : ""}</button>
              )}
              {t.status === "失败" ? (
                <button type="button" className={`${btnCls} min-h-11`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => void upd(t, { action: "retry" })}>失败重试</button>
              ) : t.status !== "已完成" && (
                <button type="button" className={`${ghostCls} min-h-11`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => void upd(t, { action: "fail", logText: logTexts[t.id] ?? "" })}>标记失败</button>
              )}
              {t.status !== "已取消" && t.status !== "已完成" && (
                <button type="button" className={`${ghostCls} min-h-11`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => void upd(t, { status: "已取消" })}>取消任务</button>
              )}
              <DeleteBtn label={`任务${t.goal}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                onDelete={() => void act(() => api.deleteTask({ id: t.id }))} />
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <span className="self-center text-xs font-medium text-[var(--dim)]">联动生成：</span>
              <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                onClick={() => void act(() => api.createTaskLinkedItem({ id: t.id, kind: "robot" }))}>机器人工作项</button>
              <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                onClick={() => void act(() => api.createTaskLinkedItem({ id: t.id, kind: "creative" }))}>创作素材</button>
              <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                onClick={() => void act(() => api.createTaskLinkedItem({ id: t.id, kind: "publish" }))}>发布草稿</button>
              <button type="button" className={ghostCls} onClick={() => go("leads")}>去线索决策人</button>
              <button type="button" className={ghostCls} onClick={() => go("collect")}>去信息采集</button>
              <button type="button" className={ghostCls} onClick={() => go("email")}>去邮件中心</button>
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input aria-label={`任务${t.id}结果链接`} className={taskInput} placeholder="结果/附件链接 https://…"
                disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} value={res.url}
                onChange={(e) => setResultTexts({ ...resultTexts, [t.id]: { ...res, url: e.target.value } })} />
              <input aria-label={`任务${t.id}结果说明`} className={taskInput} placeholder="结果说明"
                disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} value={res.note}
                onChange={(e) => setResultTexts({ ...resultTexts, [t.id]: { ...res, note: e.target.value } })} />
              <button type="button" className={`${ghostCls} min-h-11`} disabled={busy || readOnly || (!res.url.trim() && !res.note.trim())}
                onClick={() => void upd(t, { resultUrl: res.url.trim(), resultNote: res.note.trim() })}>
                保存结果
              </button>
            </div>

            <div className="mt-3 flex gap-2">
              <input aria-label={`给任务${t.id}加执行日志`} {...FIELDS.updateTask.logText} className={taskInput}
                placeholder="记录一条执行日志（标记失败/驳回时这里填原因）…" disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined}
                value={logTexts[t.id] ?? ""} onChange={(e) => setLogTexts({ ...logTexts, [t.id]: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (logTexts[t.id] ?? "").trim()) {
                    void upd(t, { logText: logTexts[t.id] ?? "" }).then(() => setLogTexts({ ...logTexts, [t.id]: "" }));
                  }
                }} />
              <button type="button" className={`${ghostCls} min-h-11 shrink-0`} disabled={busy || readOnly || !(logTexts[t.id] ?? "").trim()}
                onClick={() => void upd(t, { logText: logTexts[t.id] ?? "" }).then(() => setLogTexts({ ...logTexts, [t.id]: "" }))}>
                记录日志
              </button>
            </div>
            {t.logs.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-[var(--border)] pt-2 text-xs leading-5 text-[var(--dim)]">
                {[...t.logs].reverse().slice(0, 8).map((l, i) => (
                  <li key={i}>{new Date(l.at).toLocaleString("zh-CN")} · {l.text}</li>
                ))}
              </ul>
            )}
          </article>
        );
      })}
    </div>
  );
}

// ---------- AI 接口池 ----------
function ProvidersView({ data, run, busy, readOnly }: { data: State; run: Run; busy: boolean; readOnly: boolean }) {
  const empty = { id: undefined as number | undefined, provider: "", model: "", purpose: "客服回复", keyMask: "", envName: "", status: "未配置Key", priority: 1, notes: "" };
  const [form, setForm] = useState(empty);
  const [err, setErr] = useState("");
  const save = () => {
    if (!form.provider.trim()) { setErr("请填写服务商"); return; }
    if (/sk-[A-Za-z0-9]{16,}/.test(form.keyMask)) { setErr("不要填明文 Key！只填掩码如 sk-****1234"); return; }
    setErr("");
    run(() => api.saveProvider(form).then((r) => { setForm(empty); return r; }));
  };
  const edit = (p: Provider) => setForm({ id: p.id, provider: p.provider, model: p.model, purpose: p.purpose, keyMask: p.keyMask, envName: p.envName, status: p.status, priority: p.priority, notes: p.notes });
  return (
    <div className="space-y-4">
      <section className={`${cardCls} border-[var(--accent)]`}>
        <h2 className="sec-title">首选生成服务商：Muse 创作通道（本人制作）</h2>
        <p className="mt-1 text-sm leading-6">
          图片、视频、文案任务首选指派给 Muse：状态流转「待 Muse 制作 → 制作中 → 待上传结果 → 已完成」。
          操作：在 AI 创作中心指派任务 → 去 Muse 对话里发商品图和要求（可复制任务单）→ Muse 本人制作后把文件发回 →
          上传回素材库或填结果链接 → 系统自动关联商品与文案话题，一键送发布队列。
        </p>
        <p className="mt-2 rounded-lg bg-amber-500/15 px-3 py-2 text-sm leading-6 text-amber-700 dark:text-amber-300">
          如实标注：当前<b>没有可供商家软件自动调用的 Muse 官方接口</b>，此通道是 Hu 个人使用时由 Muse 本人制作交付，
          不是自动 API、不用配 Key；以后卖给商家，需官方接口或替换为下方其他生成服务商（每位商家填自己的 Key）。
        </p>
      </section>
      <p className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm leading-6 text-amber-700 dark:text-amber-300">
        其他服务商安全规则：<b>真实 API Key 绝不保存在页面里</b>，应放在服务器环境变量中。这里只登记服务商、模型、Key 掩码（如 sk-****1234）、环境变量名和状态，用于多 Key 轮换与降级。
        客服回复、文案润色、商品生图、邮件草稿已由<b>系统内置 AI</b> 直接提供（不用填 Key）；这里登记的外部服务商只作降级和商家版扩展。
      </p>
      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <section className={`${cardCls} h-fit`}>
          <h2 className="sec-title mb-3">{form.id ? "修改接口配置" : "登记接口配置"}</h2>
          <div className="space-y-3">
            <Field label="服务商 *"><input aria-label="服务商" {...FIELDS.saveProvider.provider} className={inputCls} value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} placeholder="如 OpenAI / DeepSeek / 通义（Muse 通道已在上方首选，无需登记）" /></Field>
            <Field label="模型"><input aria-label="模型" {...FIELDS.saveProvider.model} className={inputCls} value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="用途">
                <select aria-label="接口用途" className={inputCls} value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })}>
                  {["客服回复", "内容创作", "图片生成", "视频生成", "邮件发送", "数据采集", "数据分析"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </Field>
              <Field label="轮换优先级" hint="数字越小越先用">
                <input aria-label="优先级" {...FIELDS.saveProvider.priority} type="number" className={inputCls} value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: Number(e.target.value) || 1 })} />
              </Field>
            </div>
            <Field label="Key 掩码（不要填明文）"><input aria-label="Key掩码" {...FIELDS.saveProvider.keyMask} className={inputCls} value={form.keyMask} onChange={(e) => setForm({ ...form, keyMask: e.target.value })} placeholder="sk-****1234" /></Field>
            <Field label="服务器环境变量名"><input aria-label="环境变量名" {...FIELDS.saveProvider.envName} className={inputCls} value={form.envName} onChange={(e) => setForm({ ...form, envName: e.target.value })} placeholder="如 AI_KEY_1" /></Field>
            <Field label="状态">
              <select aria-label="接口状态" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {["未配置Key", "已配置（环境变量）", "本人制作通道（非API）", "已停用", "额度不足"].map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
            <Field label="备注"><textarea aria-label="接口备注" {...FIELDS.saveProvider.notes} className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex gap-2">
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={save}>{form.id ? "保存修改" : "保存配置"}</button>
              {form.id && <button type="button" className={ghostCls} onClick={() => setForm(empty)}>取消编辑</button>}
            </div>
          </div>
        </section>
        <section className="space-y-3">
          {data.providers.length === 0 ? (
            <Empty title="还没有登记外部 AI 接口" desc="系统内置 AI 和 Muse 本人制作通道已可用。外部服务商只作降级：准备好 Key 放服务器环境变量，再来这里登记掩码。" />
          ) : data.providers.map((p) => (
            <article key={p.id} className={cardCls}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{p.provider}{p.model ? ` / ${p.model}` : ""}</h3>
                <Badge text={p.status} tone={p.status === "已配置（环境变量）" || p.status === "本人制作通道（非API）" ? "green" : "amber"} />
                <Badge text={p.purpose} tone="blue" />
                {p.id <= 0
                  ? <Badge text="首选" tone="green" />
                  : <span className="text-xs text-[var(--dim)]">优先级 {p.priority}</span>}
              </div>
              {p.id > 0 && (
                <p className="mt-1 text-sm text-[var(--dim)]">
                  {p.keyMask ? `Key 掩码 ${p.keyMask}` : "未登记掩码"}{p.envName ? ` · 环境变量 ${p.envName}` : ""}
                </p>
              )}
              {p.notes && <p className="mt-1 text-sm text-[var(--dim)]">{p.notes}</p>}
              {p.id > 0 && (
                <div className="mt-3 flex gap-2">
                  <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => edit(p)}>编辑</button>
                  <DeleteBtn label={`接口${p.provider}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteProvider({ id: p.id }))} />
                </div>
              )}
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}

// ---------- 账号权限 / 备份 / 通知 ----------
function MembersView({ data, run, busy, readOnly, currentUser, onLogout }: {
  data: State; run: Run; busy: boolean; readOnly: boolean;
  currentUser: { id: number; name: string; username: string; role: string }; onLogout: () => void;
}) {
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwErr, setPwErr] = useState("");
  const changePw = () => {
    if (!pw.current) { setPwErr("请填写当前密码"); return; }
    if (pw.next.length < 8) { setPwErr("新密码至少 8 位"); return; }
    if (pw.next !== pw.confirm) { setPwErr("两次输入的新密码不一致"); return; }
    setPwErr("");
    run(() => api.changePassword({ currentPassword: pw.current, newPassword: pw.next })
      .then((r) => { localStorage.setItem(TOKEN_KEY, r.token); setPw({ current: "", next: "", confirm: "" }); return r; }));
  };
  const empty = { id: undefined as number | undefined, name: "", username: "", password: "", role: "客服", status: "启用", notes: "" };
  const [form, setForm] = useState(empty);
  const [err, setErr] = useState("");
  const [notify, setNotify] = useState({ email: data.settings.notifyEmail, telegram: data.settings.notifyTelegram, whatsapp: data.settings.notifyWhatsapp });
  const save = () => {
    if (!form.name.trim()) { setErr("请填写成员名称"); return; }
    setErr("");
    run(() => api.saveMember(form).then((r) => { setForm(empty); return r; }));
  };
  const edit = (m: Member) => setForm({ id: m.id, name: m.name, username: m.username, password: "", role: m.role, status: m.status, notes: m.notes });
  const exportBackup = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `专业客服系统备份-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    URL.revokeObjectURL(url);
  };
  const permRows: [string, string][] = [
    ["老板", "全部功能，唯一能看和改底价"],
    ["运营", "全平台渠道、商品、发布队列、线索、任务（看不到底价）"],
    ["客服", "统一收件箱、回复确认、订单与售后（看不到底价）"],
    ["财务", "订单、售后、财务对账（看不到底价）"],
    ["只读", "只能看，不能修改任何数据"],
  ];
  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--dim)]">
        真登录已启用：用户名密码由服务端校验，角色以账号记录为准，不再靠前端下拉框切换。
        老板登录后全部功能菜单完整显示；员工账号由老板在这里开通、设密码、停用。
        停用、改密、改角色后，该成员的旧登录立即失效。密码只存带盐加密哈希，不存明文。
      </p>
      <section className={cardCls}>
        <h2 className="sec-title mb-1">当前账号</h2>
        <p className="text-sm text-[var(--dim)]">{currentUser.name} · {currentUser.role} · 用户名 {currentUser.username}</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <Field label="当前密码"><input aria-label="当前密码" {...FIELDS.changePassword.currentPassword} type="password" autoComplete="current-password" className={inputCls} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
          <Field label="新密码（至少 8 位）"><input aria-label="新密码" {...FIELDS.changePassword.newPassword} type="password" autoComplete="new-password" className={inputCls} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
          <Field label="再次输入新密码"><input aria-label="确认新密码" type="password" autoComplete="new-password" className={inputCls} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
        </div>
        {pwErr && <p className="mt-2 text-sm text-red-600">{pwErr}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btnCls} disabled={busy} onClick={changePw}>修改我的密码</button>
          <button type="button" className={ghostCls} onClick={onLogout}>退出登录</button>
        </div>
        <p className="mt-2 text-xs text-[var(--dim)]">改密后其他设备上的旧登录会全部失效，本机自动换新会话不用重新登录。</p>
      </section>
      <section className={cardCls}>
        <h2 className="sec-title mb-2">角色权限说明</h2>
        <ul className="space-y-1 text-sm">
          {permRows.map(([r, d]) => <li key={r}><b>{r}</b>：{d}</li>)}
        </ul>
        <p className="mt-2 text-sm text-[var(--dim)]">敏感操作（删除、改底价、停用成员）都需要二次确认，并写入操作记录。</p>
      </section>

      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <section className={`${cardCls} h-fit`}>
          <h2 className="sec-title mb-3">{form.id ? "修改成员 / 改密" : "新增成员"}</h2>
          <div className="space-y-3">
            <Field label="成员名称 *"><input aria-label="成员名称" {...FIELDS.saveMember.name} className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="登录用户名"><input aria-label="登录用户名" {...FIELDS.saveMember.username} className={inputCls} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
            <Field label={form.id ? "新密码（留空不改）" : "初始密码"} hint="只保存加密哈希，页面不显示明文">
              <input aria-label="成员密码" {...FIELDS.saveMember.password} type="password" className={inputCls} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="角色">
                <select aria-label="成员角色" className={inputCls} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </Field>
              <Field label="状态">
                <select aria-label="成员状态" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="启用">启用</option><option value="停用">停用</option>
                </select>
              </Field>
            </div>
            <Field label="备注"><textarea aria-label="成员备注" {...FIELDS.saveMember.notes} className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex gap-2">
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={save}>{form.id ? "保存修改" : "保存成员"}</button>
              {form.id && <button type="button" className={ghostCls} onClick={() => setForm(empty)}>取消编辑</button>}
            </div>
          </div>
        </section>

        <div className="space-y-4">
          <section className="space-y-3">
            {data.members.length === 0 ? (
              <Empty title="还没有员工成员" desc="老板账号已在首次登录时创建。以后招客服/运营时，在这里给他们建账号、设角色和密码，底价只有老板能看。" />
            ) : data.members.map((m) => (
              <article key={m.id} className={cardCls}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{m.name}</h3>
                  <Badge text={m.role} tone="blue" />
                  <Badge text={m.status} tone={m.status === "启用" ? "green" : "red"} />
                  {m.username && <span className="text-xs text-[var(--dim)]">用户名 {m.username}</span>}
                  <span className="text-xs text-[var(--dim)]">{m.hasPassword ? "已设密码" : "未设密码"}</span>
                </div>
                {m.notes && <p className="mt-1 text-sm text-[var(--dim)]">{m.notes}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => edit(m)}>编辑 / 改密</button>
                  <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.saveMember({ id: m.id, name: m.name, username: m.username, password: "", role: m.role, status: m.status === "启用" ? "停用" : "启用", notes: m.notes }))}>
                    {m.status === "启用" ? "停用" : "启用"}
                  </button>
                  <DeleteBtn label={`成员${m.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteMember({ id: m.id }))} />
                </div>
              </article>
            ))}
          </section>

          <section className={cardCls}>
            <h2 className="sec-title mb-1">数据备份</h2>
            <p className="mb-3 text-sm text-[var(--dim)]">一键导出全部真实数据（品类、商品、客户、对话、线索、发布队列、任务）为 JSON 文件，自己留底。</p>
            <button type="button" className={btnCls} onClick={exportBackup}><Download size={15} />导出全部数据备份</button>
          </section>

          <section className={cardCls}>
            <h2 className="sec-title mb-1">通知渠道（不用 App 推送）</h2>
            <p className="mb-3 text-sm text-[var(--dim)]">每日汇总和异常提醒走邮件 / Telegram / WhatsApp。先保存你的接收方式，发送通道接通后自动推送；现在不会假装已发送。</p>
            <div className="space-y-3">
              <Field label="通知邮箱"><input aria-label="通知邮箱" {...FIELDS.saveSettings.notifyEmail} className={inputCls} value={notify.email} onChange={(e) => setNotify({ ...notify, email: e.target.value })} /></Field>
              <Field label="Telegram"><input aria-label="Telegram通知" {...FIELDS.saveSettings.notifyTelegram} className={inputCls} value={notify.telegram} onChange={(e) => setNotify({ ...notify, telegram: e.target.value })} placeholder="@用户名 或 Chat ID" /></Field>
              <Field label="WhatsApp"><input aria-label="WhatsApp通知" {...FIELDS.saveSettings.notifyWhatsapp} className={inputCls} value={notify.whatsapp} onChange={(e) => setNotify({ ...notify, whatsapp: e.target.value })} placeholder="+国家码 号码" /></Field>
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                onClick={() => run(() => api.saveSettings({ notifyEmail: notify.email, notifyTelegram: notify.telegram, notifyWhatsapp: notify.whatsapp }))}>
                保存通知设置
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}


// ---------- 全局搜索 ----------
function GlobalSearch({ data, query, go }: { data: State; query: string; go: Go }) {
  const q = query.toLowerCase();
  const hits: { label: string; sub: string; view: ViewKey }[] = [];
  const add = (label: string, sub: string, view: ViewKey, hay: string) => {
    if (hay.toLowerCase().includes(q) && hits.length < 30) hits.push({ label, sub, view });
  };
  data.products.forEach((x) => add(x.name, `商品 · ${x.categoryName} · ${x.currency} ${x.price}`, "products", `${x.name}${x.sku}${x.categoryName}`));
  data.customers.forEach((x) => add(x.name, `客户 · ${x.platform} ${x.handle}`, "chat", `${x.name}${x.handle}${x.platform}`));
  data.leads.forEach((x) => add(x.company || x.contactName, `线索 · ${x.roleTitle} · ${x.batch}`, "leads", `${x.company}${x.contactName}${x.email}`));
  data.orders.forEach((x) => add(`${x.orderNo} ${x.customerName}`, `订单 · ${x.productName} · ${x.status}`, "orders", `${x.orderNo}${x.customerName}${x.productName}${x.trackingNo}`));
  data.publishItems.forEach((x) => add(x.title, `发布 · ${x.platformName} · ${x.status}`, "publish", `${x.title}${x.productName}`));
  data.creativeAssets.forEach((x) => add(x.title, `素材 · ${x.kind} · ${x.status}`, "creative", `${x.title}${x.productName}`));
  data.emailContacts.forEach((x) => add(x.name || x.email, `邮件联系人 · ${x.status}`, "email", `${x.name}${x.email}${x.company}`));
  data.tasks.forEach((x) => add(x.goal, `Agent任务 · ${x.status}`, "tasks", x.goal));
  data.adCampaigns.forEach((x) => add(x.name, `广告 · ${x.platformName} · ${x.status}`, "ads", `${x.name}${x.productName}`));
  data.agentNotes.forEach((x) => add(x.title, `智能体${x.kind}`, "memory", `${x.title}${x.content}`));
  return (
    <section className={`${cardCls} mb-4`}>
      <h2 className="sec-title mb-2">搜索「{query}」：{hits.length} 条结果</h2>
      {hits.length === 0 ? <p className="text-sm text-[var(--dim)]">没有找到。换个关键词试试，商品、客户、线索、订单、素材、任务都能搜。</p> : (
        <ul className="divide-y divide-[var(--border)]">
          {hits.map((h, i) => (
            <li key={`${h.label}-${i}`}>
              <button type="button" className="flex w-full flex-wrap items-center gap-2 py-2 text-left text-sm" onClick={() => go(h.view)}>
                <span className="font-medium">{h.label}</span>
                <span className="text-xs text-[var(--dim)]">{h.sub}</span>
                <span className="ml-auto text-[var(--accent)]">打开</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const ORDER_STATUSES = ["待付款", "已付款", "已发货", "已完成", "已取消", "已退款"];
const orderTone = (x: string) => x === "已完成" ? "green" as const : x === "已付款" ? "blue" as const
  : x === "待付款" ? "amber" as const : x === "已取消" || x === "已退款" ? "red" as const : "gray" as const;

// ---------- 订单与售后 ----------
function OrdersView({ data, run, busy, readOnly, go }: { data: State; run: Run; busy: boolean; readOnly: boolean; go: Go }) {
  const [intent] = useState(readIntent);
  const [tab, setTab] = useState<"orders" | "after">(intent.tab === "after" ? "after" : "orders");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [err, setErr] = useState("");
  const emptyOrder = {
    id: undefined as number | undefined, customerId: 0, customerName: "", productId: 0, productName: "",
    categoryName: "", platformName: "", spec: "", qty: 1, unitPrice: 0, shippingFee: 0, discount: 0,
    currency: "USD", status: "待付款", payMethod: "", trackingNo: "", address: "", source: "", notes: "",
  };
  const [form, setForm] = useState(() => {
    const cust = data.customers.find((c) => c.id === intent.customerId);
    const prod = data.products.find((x) => x.id === intent.productId);
    return {
      ...emptyOrder,
      customerId: cust?.id ?? 0, customerName: cust?.name ?? intent.customerName ?? "",
      platformName: cust?.platform ?? "", categoryName: cust?.categoryName ?? prod?.categoryName ?? "",
      productId: prod?.id ?? 0, productName: prod?.name ?? "",
      unitPrice: prod?.price ?? 0, currency: prod?.currency ?? "USD",
    };
  });
  const emptyAfter = {
    id: undefined as number | undefined, orderId: 0, customerName: "", productName: "", type: "退款",
    reason: "", refundAmount: 0, currency: "USD", status: "待处理", resolution: "", notes: "",
  };
  const [after, setAfter] = useState(() => ({
    ...emptyAfter, customerName: intent.customerName ?? "",
  }));
  const total = Math.max(0, form.unitPrice * form.qty + form.shippingFee - form.discount);
  const orders = data.orders.filter((o) =>
    (!statusFilter || o.status === statusFilter)
    && (!search || `${o.orderNo}${o.customerName}${o.productName}${o.trackingNo}`.toLowerCase().includes(search.toLowerCase())));
  const saveOrder = () => {
    if (!form.customerId && !form.customerName.trim()) { setErr("请选择客户或填写客户名称"); return; }
    if (!form.productId && !form.productName.trim()) { setErr("请选择商品或填写商品名称"); return; }
    setErr("");
    run(() => api.saveOrder(form).then((r) => { setForm(emptyOrder); return r; }));
  };
  const editOrder = (o: Order) => setForm({
    id: o.id, customerId: o.customerId, customerName: o.customerName, productId: o.productId,
    productName: o.productName, categoryName: o.categoryName, platformName: o.platformName, spec: o.spec,
    qty: o.qty, unitPrice: o.unitPrice, shippingFee: o.shippingFee, discount: o.discount,
    currency: o.currency, status: o.status, payMethod: o.payMethod, trackingNo: o.trackingNo,
    address: o.address, source: o.source, notes: o.notes,
  });
  const saveAfter = () => {
    if (!after.orderId && !after.customerName.trim()) { setErr("请关联订单或填写客户名称"); return; }
    setErr("");
    run(() => api.saveAfterSale(after).then((r) => { setAfter(emptyAfter); return r; }));
  };
  const editAfter = (x: AfterSale) => setAfter({
    id: x.id, orderId: x.orderId, customerName: x.customerName, productName: x.productName, type: x.type,
    reason: x.reason, refundAmount: x.refundAmount, currency: x.currency, status: x.status,
    resolution: x.resolution, notes: x.notes,
  });
  const exportOrders = () => downloadCsv("订单导出.csv",
    "订单号,客户,商品,品类,平台,规格,数量,单价,运费,优惠,总价,币种,状态,物流单号,创建时间\n"
    + data.orders.map((o) => [o.orderNo, o.customerName, o.productName, o.categoryName, o.platformName, o.spec, o.qty, o.unitPrice, o.shippingFee, o.discount, o.total, o.currency, o.status, o.trackingNo, o.createdAt.slice(0, 10)]
      .map((x) => `"${String(x).replaceAll('"', '""')}"`).join(",")).join("\n"));
  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-[var(--dim)]">
        咨询成交后在这里建单：选客户和商品自动带出价格，<b>已付款自动扣库存并记财务收入</b>，取消/退款自动恢复库存并记支出；
        单价低于底价会被拦截，需老板确认。售后工单完成退款后自动记账，全额退款订单自动标已退款。
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={tab === "orders" ? btnCls : ghostCls} onClick={() => setTab("orders")}>
          订单（{data.orders.length}）
        </button>
        <button type="button" className={tab === "after" ? btnCls : ghostCls} onClick={() => setTab("after")}>
          售后工单（{data.afterSales.filter((x) => ["待处理", "处理中"].includes(x.status)).length} 待处理）
        </button>
        {tab === "orders" && (
          <button type="button" className={`${ghostCls} ml-auto`} onClick={exportOrders}><Download size={15} />导出订单 CSV</button>
        )}
      </div>
      {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
      {tab === "orders" ? (
        <div className="grid gap-4 lg:grid-cols-[24rem_1fr]">
          <section className={`${cardCls} h-fit`}>
            <h2 className="sec-title mb-3">{form.id ? "修改订单" : "新建订单"}</h2>
            <div className="space-y-3">
              <Field label="已有客户（可选）">
                <select aria-label="订单客户" className={inputCls} value={form.customerId}
                  onChange={(e) => setForm({ ...form, customerId: Number(e.target.value) })}>
                  <option value={0}>手动填客户名</option>
                  {data.customers.map((c) => <option key={c.id} value={c.id}>{c.name}（{c.platform}）</option>)}
                </select>
              </Field>
              <Field label="客户名称"><input aria-label="订单客户名称" {...FIELDS.saveOrder.customerName} className={inputCls} value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} /></Field>
              <Field label="已有商品（可选，自动带价）">
                <select aria-label="订单商品" className={inputCls} value={form.productId}
                  onChange={(e) => {
                    const pid = Number(e.target.value);
                    const prod = data.products.find((x) => x.id === pid);
                    setForm({ ...form, productId: pid, productName: prod?.name ?? form.productName, categoryName: prod?.categoryName ?? form.categoryName, unitPrice: prod?.price ?? form.unitPrice, currency: prod?.currency ?? form.currency });
                  }}>
                  <option value={0}>手动填商品名</option>
                  {data.products.map((x) => <option key={x.id} value={x.id}>{x.name}（{x.currency} {x.price} · 库存 {x.stock}）</option>)}
                </select>
              </Field>
              <Field label="商品名称"><input aria-label="订单商品名称" {...FIELDS.saveOrder.productName} className={inputCls} value={form.productName} onChange={(e) => setForm({ ...form, productName: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="规格/尺码颜色"><input aria-label="订单规格" {...FIELDS.saveOrder.spec} className={inputCls} value={form.spec} onChange={(e) => setForm({ ...form, spec: e.target.value })} placeholder="如 42码 黑色" /></Field>
                <Field label="平台">
                  <select aria-label="订单平台" className={inputCls} value={form.platformName} onChange={(e) => setForm({ ...form, platformName: e.target.value })}>
                    <option value="">未填</option>
                    {data.platforms.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
                  </select>
                </Field>
                <Field label="数量"><input aria-label="订单数量" {...FIELDS.saveOrder.qty} type="number" className={inputCls} value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) || 1 })} /></Field>
                <Field label="单价"><input aria-label="订单单价" {...FIELDS.saveOrder.unitPrice} type="number" className={inputCls} value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: Number(e.target.value) || 0 })} /></Field>
                <Field label="运费"><input aria-label="订单运费" {...FIELDS.saveOrder.shippingFee} type="number" className={inputCls} value={form.shippingFee} onChange={(e) => setForm({ ...form, shippingFee: Number(e.target.value) || 0 })} /></Field>
                <Field label="优惠"><input aria-label="订单优惠" {...FIELDS.saveOrder.discount} type="number" className={inputCls} value={form.discount} onChange={(e) => setForm({ ...form, discount: Number(e.target.value) || 0 })} /></Field>
                <Field label="币种"><input aria-label="订单币种" {...FIELDS.saveOrder.currency} className={inputCls} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} /></Field>
                <Field label="状态">
                  <select aria-label="订单状态" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                    {ORDER_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </Field>
                <Field label="付款方式"><input aria-label="付款方式" {...FIELDS.saveOrder.payMethod} className={inputCls} value={form.payMethod} onChange={(e) => setForm({ ...form, payMethod: e.target.value })} placeholder="PayPal / 银行转账…" /></Field>
                <Field label="物流单号"><input aria-label="物流单号" {...FIELDS.saveOrder.trackingNo} className={inputCls} value={form.trackingNo} onChange={(e) => setForm({ ...form, trackingNo: e.target.value })} /></Field>
              </div>
              <Field label="收货地址"><textarea aria-label="收货地址" {...FIELDS.saveOrder.address} className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
              <Field label="订单来源"><input aria-label="订单来源" {...FIELDS.saveOrder.source} className={inputCls} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder="如 评论关键词引流 / 广告 / 老客户复购" /></Field>
              <p className="text-sm">总价：<b className="num">{form.currency} {total.toFixed(2)}</b></p>
              <div className="flex gap-2">
                <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveOrder}>{form.id ? "保存修改" : "创建订单"}</button>
                {form.id && <button type="button" className={ghostCls} onClick={() => setForm(emptyOrder)}>取消编辑</button>}
              </div>
            </div>
          </section>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <label className="relative min-w-44 flex-1">
                <Search size={15} className="absolute left-2.5 top-2.5 text-[var(--dim)]" />
                <input aria-label="搜索订单" className={`${inputCls} pl-8`} placeholder="搜订单号/客户/商品/物流单号"
                  value={search} onChange={(e) => setSearch(e.target.value)} />
              </label>
              <select aria-label="按状态筛选订单" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
                value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">全部状态</option>
                {ORDER_STATUSES.map((x) => <option key={x} value={x}>{x}（{data.orders.filter((o) => o.status === x).length}）</option>)}
              </select>
            </div>
            {orders.length === 0 ? (
              <Empty title="还没有订单" desc="客户确认购买后，在左侧选客户和商品建单；标记已付款后系统自动扣库存、记财务收入，发货时填物流单号。" />
            ) : orders.map((o) => (
              <article key={o.id} className={cardCls}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{o.orderNo}</h3>
                  <Badge text={o.status} tone={orderTone(o.status)} />
                  {o.platformName && <Badge text={o.platformName} />}
                  {o.categoryName && <Badge text={o.categoryName} tone="blue" />}
                  <span className="ml-auto num font-bold">{o.currency} {o.total.toFixed(2)}</span>
                </div>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  {o.customerName} · {o.productName}{o.spec ? `（${o.spec}）` : ""} × {o.qty} · 单价 {o.unitPrice}
                  {o.shippingFee ? ` · 运费 ${o.shippingFee}` : ""}{o.discount ? ` · 优惠 ${o.discount}` : ""}
                  {o.payMethod ? ` · ${o.payMethod}` : ""}{o.trackingNo ? ` · 物流 ${o.trackingNo}` : ""}
                  {o.source ? ` · 来源 ${o.source}` : ""} · {o.createdAt.slice(0, 10)}
                </p>
                {o.address && <p className="mt-0.5 text-xs text-[var(--dim)]">地址：{o.address}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {o.status === "待付款" && (
                    <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                      onClick={() => run(() => api.updateOrderStatus({ id: o.id, status: "已付款", trackingNo: o.trackingNo }))}>标记已付款</button>
                  )}
                  {o.status === "已付款" && (
                    <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={() => editOrder(o)}>填物流并发货</button>
                  )}
                  {o.status === "已发货" && (
                    <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                      onClick={() => run(() => api.updateOrderStatus({ id: o.id, status: "已完成", trackingNo: o.trackingNo }))}>标记已完成</button>
                  )}
                  {o.customerId > 0 && (
                    <button type="button" className={ghostCls} onClick={() => go("chat", { customerId: o.customerId })}>
                      联系客户
                    </button>
                  )}
                  <button type="button" className={ghostCls} onClick={() => go("finance")}>看财务利润</button>
                  <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => editOrder(o)}>编辑</button>
                  <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => { setTab("after"); setAfter({ ...emptyAfter, orderId: o.id, customerName: o.customerName, productName: o.productName, currency: o.currency }); }}>
                    建售后工单
                  </button>
                  <DeleteBtn label={`订单${o.orderNo}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteOrder({ id: o.id }))} />
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[24rem_1fr]">
          <section className={`${cardCls} h-fit`}>
            <h2 className="sec-title mb-3">{after.id ? "修改售后工单" : "新建售后工单"}</h2>
            <div className="space-y-3">
              <Field label="关联订单（可选）">
                <select aria-label="售后关联订单" className={inputCls} value={after.orderId}
                  onChange={(e) => {
                    const oid = Number(e.target.value);
                    const ord = data.orders.find((x) => x.id === oid);
                    setAfter({ ...after, orderId: oid, customerName: ord?.customerName ?? after.customerName, productName: ord?.productName ?? after.productName, currency: ord?.currency ?? after.currency });
                  }}>
                  <option value={0}>不关联订单</option>
                  {data.orders.map((o) => <option key={o.id} value={o.id}>{o.orderNo} · {o.customerName} · {o.currency} {o.total}</option>)}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="客户名称"><input aria-label="售后客户" {...FIELDS.saveAfterSale.customerName} className={inputCls} value={after.customerName} onChange={(e) => setAfter({ ...after, customerName: e.target.value })} /></Field>
                <Field label="商品名称"><input aria-label="售后商品" {...FIELDS.saveAfterSale.productName} className={inputCls} value={after.productName} onChange={(e) => setAfter({ ...after, productName: e.target.value })} /></Field>
                <Field label="售后类型">
                  <select aria-label="售后类型" className={inputCls} value={after.type} onChange={(e) => setAfter({ ...after, type: e.target.value })}>
                    {["退款", "退货", "换货", "维修", "咨询"].map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </Field>
                <Field label="状态">
                  <select aria-label="售后状态" className={inputCls} value={after.status} onChange={(e) => setAfter({ ...after, status: e.target.value })}>
                    {["待处理", "处理中", "已完成", "已拒绝"].map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </Field>
                <Field label="退款金额"><input aria-label="退款金额" {...FIELDS.saveAfterSale.refundAmount} type="number" className={inputCls} value={after.refundAmount} onChange={(e) => setAfter({ ...after, refundAmount: Number(e.target.value) || 0 })} /></Field>
                <Field label="币种"><input aria-label="售后币种" {...FIELDS.saveAfterSale.currency} className={inputCls} value={after.currency} onChange={(e) => setAfter({ ...after, currency: e.target.value })} /></Field>
              </div>
              <Field label="客户反馈/原因"><textarea aria-label="售后原因" {...FIELDS.saveAfterSale.reason} className={inputCls} value={after.reason} onChange={(e) => setAfter({ ...after, reason: e.target.value })} /></Field>
              <Field label="处理结果"><textarea aria-label="售后处理结果" {...FIELDS.saveAfterSale.resolution} className={inputCls} value={after.resolution} onChange={(e) => setAfter({ ...after, resolution: e.target.value })} placeholder="如：已原路退款，预计 3-5 天到账" /></Field>
              <div className="flex gap-2">
                <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveAfter}>{after.id ? "保存修改" : "创建工单"}</button>
                {after.id && <button type="button" className={ghostCls} onClick={() => setAfter(emptyAfter)}>取消编辑</button>}
              </div>
            </div>
          </section>
          <div className="space-y-3">
            {data.afterSales.length === 0 ? (
              <Empty title="还没有售后工单" desc="客户要退款、退货、换货时在这里建工单，关联订单后处理进度和退款金额都可查，完成自动记财务。" />
            ) : data.afterSales.map((x) => (
              <article key={x.id} className={cardCls}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{x.customerName || x.orderNo}</h3>
                  <Badge text={x.type} tone="amber" />
                  <Badge text={x.status} tone={x.status === "已完成" ? "green" : x.status === "已拒绝" ? "red" : "amber"} />
                  {x.orderNo && <span className="text-xs text-[var(--dim)]">订单 {x.orderNo}</span>}
                  {x.refundAmount > 0 && <span className="ml-auto num font-bold">退款 {x.currency} {x.refundAmount.toFixed(2)}</span>}
                </div>
                <p className="mt-1 text-sm text-[var(--dim)]">{x.productName}{x.reason ? ` · ${x.reason}` : ""}</p>
                {x.resolution && <p className="mt-0.5 text-sm">处理结果：{x.resolution}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {x.status === "待处理" && (
                    <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                      onClick={() => run(() => api.saveAfterSale({ ...x, status: "处理中" }))}>开始处理</button>
                  )}
                  {x.status !== "已完成" && (
                    <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={() => editAfter({ ...x, status: "已完成" })}>完成工单</button>
                  )}
                  <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => editAfter(x)}>编辑</button>
                  <DeleteBtn label="售后工单" disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteAfterSale({ id: x.id }))} />
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- 财务对账 ----------
function FinanceView({ data, run, busy, readOnly, role }: { data: State; run: Run; busy: boolean; readOnly: boolean; role: string }) {
  const [month, setMonth] = useState("");
  const [err, setErr] = useState("");
  const empty = {
    id: undefined as number | undefined, entryDate: new Date().toISOString().slice(0, 10), type: "支出",
    category: "", amount: 0, currency: "USD", channel: "", expectedAmount: 0, actualAmount: 0,
    reconciled: false, notes: "",
  };
  const [form, setForm] = useState(empty);
  const entries = data.financeEntries.filter((f) => !month || f.entryDate.startsWith(month));
  const income = entries.filter((f) => f.type === "收入").reduce((s, f) => s + f.amount, 0);
  const expense = entries.filter((f) => f.type === "支出").reduce((s, f) => s + f.amount, 0);
  const unreconciled = entries.filter((f) => !f.reconciled && f.expectedAmount > 0 && Math.abs(f.expectedAmount - f.actualAmount) > 0.01);
  const save = () => {
    if (!form.category.trim()) { setErr("请填写分类，如广告费、运费、平台佣金"); return; }
    setErr("");
    run(() => api.saveFinanceEntry(form).then((r) => { setForm(empty); return r; }));
  };
  const edit = (f: FinanceEntry) => setForm({
    id: f.id, entryDate: f.entryDate, type: f.type, category: f.category, amount: f.amount,
    currency: f.currency, channel: f.channel, expectedAmount: f.expectedAmount,
    actualAmount: f.actualAmount, reconciled: f.reconciled, notes: f.notes,
  });
  const exportCsv = () => downloadCsv("财务流水.csv",
    "日期,类型,分类,金额,币种,渠道,订单号,应收,实收,已对账,备注\n"
    + entries.map((f) => [f.entryDate, f.type, f.category, f.amount, f.currency, f.channel, f.orderNo, f.expectedAmount, f.actualAmount, f.reconciled ? "是" : "否", f.notes]
      .map((x) => `"${String(x).replaceAll('"', '""')}"`).join(",")).join("\n"));
  if (!["老板", "运营", "财务"].includes(role)) {
    return <Empty title="财务数据仅老板、运营、财务可见" desc="你的角色看不到财务流水。需要对账请联系老板或财务账号。" />;
  }
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {[
          { label: "收入", value: income, tone: "emerald" as TileTone, icon: TrendingUp },
          { label: "支出", value: expense, tone: "rose" as TileTone, icon: TrendingDown },
          { label: "净额", value: income - expense, tone: "teal" as TileTone, icon: Wallet },
          { label: "待对账差异笔数", value: unreconciled.length, tone: "amber" as TileTone, icon: ClipboardList },
        ].map((m) => (
          <StatTile key={m.label} label={`${m.label}${month ? `（${month}）` : ""}`}
            value={m.value.toFixed(m.label.includes("笔数") ? 0 : 2)}
            tone={m.tone} icon={m.icon} alert={m.label.includes("笔数") && m.value > 0} />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[24rem_1fr]">
        <section className={`${cardCls} h-fit`}>
          <h2 className="sec-title mb-3">{form.id ? "修改财务流水" : "补录财务流水"}</h2>
          <p className="mb-3 text-sm text-[var(--dim)]">订单付款、取消、售后退款会自动记账；这里补录广告费、运费、平台佣金、进货成本等。</p>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="日期"><input aria-label="财务日期" type="date" className={inputCls} value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} /></Field>
              <Field label="类型">
                <select aria-label="财务类型" className={inputCls} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  <option value="收入">收入</option><option value="支出">支出</option>
                </select>
              </Field>
              <Field label="分类 *"><input aria-label="财务分类" {...FIELDS.saveFinanceEntry.category} className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="广告费/运费/佣金…" /></Field>
              <Field label="金额"><input aria-label="财务金额" {...FIELDS.saveFinanceEntry.amount} type="number" className={inputCls} value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) || 0 })} /></Field>
              <Field label="币种"><input aria-label="财务币种" {...FIELDS.saveFinanceEntry.currency} className={inputCls} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} /></Field>
              <Field label="渠道"><input aria-label="财务渠道" {...FIELDS.saveFinanceEntry.channel} className={inputCls} value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })} placeholder="PayPal/银行/TikTok…" /></Field>
              <Field label="应收金额"><input aria-label="应收金额" {...FIELDS.saveFinanceEntry.expectedAmount} type="number" className={inputCls} value={form.expectedAmount} onChange={(e) => setForm({ ...form, expectedAmount: Number(e.target.value) || 0 })} /></Field>
              <Field label="实收金额"><input aria-label="实收金额" {...FIELDS.saveFinanceEntry.actualAmount} type="number" className={inputCls} value={form.actualAmount} onChange={(e) => setForm({ ...form, actualAmount: Number(e.target.value) || 0 })} /></Field>
            </div>
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={form.reconciled} onChange={(e) => setForm({ ...form, reconciled: e.target.checked })} />
              已对账（应收实收核对无误）
            </label>
            <Field label="备注"><textarea aria-label="财务备注" {...FIELDS.saveFinanceEntry.notes} className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex gap-2">
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={save}>{form.id ? "保存修改" : "保存流水"}</button>
              {form.id && <button type="button" className={ghostCls} onClick={() => setForm(empty)}>取消编辑</button>}
            </div>
          </div>
        </section>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Field label="按月查看">
              <input aria-label="财务月份" type="month" className={inputCls} value={month} onChange={(e) => setMonth(e.target.value)} />
            </Field>
            {month && <button type="button" className={ghostCls} onClick={() => setMonth("")}>看全部</button>}
            <button type="button" className={`${ghostCls} ml-auto`} onClick={exportCsv}><Download size={15} />导出财务 CSV</button>
          </div>
          {entries.length === 0 ? (
            <Empty title="还没有财务流水" desc="订单标记已付款后会自动记一笔收入；广告费、运费等支出在左侧补录，月底按月导出对账。" />
          ) : entries.map((f) => {
            const diff = Math.round((f.expectedAmount - f.actualAmount) * 100) / 100;
            return (
              <article key={f.id} className={cardCls}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge text={f.type} tone={f.type === "收入" ? "green" : "red"} />
                  <h3 className="font-semibold">{f.category}</h3>
                  <span className="text-xs text-[var(--dim)]">{f.entryDate}{f.channel ? ` · ${f.channel}` : ""}{f.orderNo ? ` · 订单 ${f.orderNo}` : ""}</span>
                  <span className={`ml-auto num font-bold ${f.type === "收入" ? "text-emerald-600" : "text-red-600"}`}>
                    {f.type === "收入" ? "+" : "-"}{f.currency} {f.amount.toFixed(2)}
                  </span>
                </div>
                {f.expectedAmount > 0 && (
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    应收 {f.expectedAmount.toFixed(2)} · 实收 {f.actualAmount.toFixed(2)}
                    {diff !== 0 ? <span className="font-medium text-amber-600"> · 差 {diff.toFixed(2)} 待核对</span> : " · 无差异"}
                    {f.reconciled ? " · 已对账" : ""}
                  </p>
                )}
                {f.notes && <p className="mt-0.5 text-xs text-[var(--dim)]">{f.notes}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {!f.reconciled && (
                    <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                      onClick={() => run(() => api.saveFinanceEntry({ ...f, reconciled: true }))}>标记已对账</button>
                  )}
                  <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => edit(f)}>编辑</button>
                  <DeleteBtn label="财务流水" disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteFinanceEntry({ id: f.id }))} />
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ---------- 广告与推广 ----------
function AdsView({ data, run, busy, readOnly }: { data: State; run: Run; busy: boolean; readOnly: boolean }) {
  const [tab, setTab] = useState<"ads" | "links">("ads");
  const [err, setErr] = useState("");
  const emptyAd = {
    id: undefined as number | undefined, name: "", platformName: "TikTok", categoryName: "", productName: "",
    startDate: "", endDate: "", spend: 0, currency: "USD", impressions: 0, clicks: 0, conversions: 0,
    revenue: 0, status: "投放中", notes: "",
  };
  const [ad, setAd] = useState(emptyAd);
  const emptyLink = {
    id: undefined as number | undefined, name: "", url: "", platformName: "", categoryName: "",
    clicks: 0, conversions: 0, revenue: 0, status: "启用", notes: "",
  };
  const [link, setLink] = useState(emptyLink);
  const saveAd = () => {
    if (!ad.name.trim()) { setErr("请填写广告计划名称"); return; }
    setErr(""); run(() => api.saveAdCampaign(ad).then((r) => { setAd(emptyAd); return r; }));
  };
  const saveLink = () => {
    if (!link.name.trim()) { setErr("请填写推广链接名称"); return; }
    setErr(""); run(() => api.savePromoLink(link).then((r) => { setLink(emptyLink); return r; }));
  };
  const editAd = (a: AdCampaign) => setAd({ ...a });
  const editLink = (x: PromoLink) => setLink({
    id: x.id, name: x.name, url: x.url, platformName: x.platformName, categoryName: x.categoryName,
    clicks: x.clicks, conversions: x.conversions, revenue: x.revenue, status: x.status, notes: x.notes,
  });
  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-[var(--dim)]">
        把各平台广告后台的花费、曝光、点击、转化、收入回填进来，系统自动算<b>点击率、单次点击成本、获客成本、投产比</b>；
        推广链接带追踪码，独立站、落地页、主页链接的点击转化分开统计。广告账户自动同步需各平台广告接口授权，先用回填数据做决策。
      </p>
      <div className="flex gap-2">
        <button type="button" className={tab === "ads" ? btnCls : ghostCls} onClick={() => setTab("ads")}>广告投放（{data.adCampaigns.length}）</button>
        <button type="button" className={tab === "links" ? btnCls : ghostCls} onClick={() => setTab("links")}>推广链接（{data.promoLinks.length}）</button>
      </div>
      {err && <p role="alert" className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
      {tab === "ads" ? (
        <div className="grid gap-4 lg:grid-cols-[24rem_1fr]">
          <section className={`${cardCls} h-fit`}>
            <h2 className="sec-title mb-3">{ad.id ? "修改广告计划" : "登记广告计划"}</h2>
            <div className="space-y-3">
              <Field label="计划名称 *"><input aria-label="广告计划名称" {...FIELDS.saveAdCampaign.name} className={inputCls} value={ad.name} onChange={(e) => setAd({ ...ad, name: e.target.value })} placeholder="如：金色鞋 TikTok 测款" /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="平台">
                  <select aria-label="广告平台" className={inputCls} value={ad.platformName} onChange={(e) => setAd({ ...ad, platformName: e.target.value })}>
                    {data.platforms.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
                  </select>
                </Field>
                <Field label="状态">
                  <select aria-label="广告状态" className={inputCls} value={ad.status} onChange={(e) => setAd({ ...ad, status: e.target.value })}>
                    {["投放中", "已暂停", "已结束"].map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </Field>
                <Field label="商品"><input aria-label="广告商品" {...FIELDS.saveAdCampaign.productName} className={inputCls} value={ad.productName} onChange={(e) => setAd({ ...ad, productName: e.target.value })} /></Field>
                <Field label="品类"><input aria-label="广告品类" {...FIELDS.saveAdCampaign.categoryName} className={inputCls} value={ad.categoryName} onChange={(e) => setAd({ ...ad, categoryName: e.target.value })} /></Field>
                <Field label="花费"><input aria-label="广告花费" {...FIELDS.saveAdCampaign.spend} type="number" className={inputCls} value={ad.spend} onChange={(e) => setAd({ ...ad, spend: Number(e.target.value) || 0 })} /></Field>
                <Field label="收入"><input aria-label="广告收入" {...FIELDS.saveAdCampaign.revenue} type="number" className={inputCls} value={ad.revenue} onChange={(e) => setAd({ ...ad, revenue: Number(e.target.value) || 0 })} /></Field>
                <Field label="曝光"><input aria-label="广告曝光" {...FIELDS.saveAdCampaign.impressions} type="number" className={inputCls} value={ad.impressions} onChange={(e) => setAd({ ...ad, impressions: Number(e.target.value) || 0 })} /></Field>
                <Field label="点击"><input aria-label="广告点击" {...FIELDS.saveAdCampaign.clicks} type="number" className={inputCls} value={ad.clicks} onChange={(e) => setAd({ ...ad, clicks: Number(e.target.value) || 0 })} /></Field>
                <Field label="转化（下单/私信）"><input aria-label="广告转化" {...FIELDS.saveAdCampaign.conversions} type="number" className={inputCls} value={ad.conversions} onChange={(e) => setAd({ ...ad, conversions: Number(e.target.value) || 0 })} /></Field>
                <Field label="币种"><input aria-label="广告币种" {...FIELDS.saveAdCampaign.currency} className={inputCls} value={ad.currency} onChange={(e) => setAd({ ...ad, currency: e.target.value })} /></Field>
                <Field label="开始日期"><input aria-label="广告开始日期" type="date" className={inputCls} value={ad.startDate} onChange={(e) => setAd({ ...ad, startDate: e.target.value })} /></Field>
                <Field label="结束日期"><input aria-label="广告结束日期" type="date" className={inputCls} value={ad.endDate} onChange={(e) => setAd({ ...ad, endDate: e.target.value })} /></Field>
              </div>
              <div className="flex gap-2">
                <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveAd}>{ad.id ? "保存修改" : "保存广告计划"}</button>
                {ad.id && <button type="button" className={ghostCls} onClick={() => setAd(emptyAd)}>取消编辑</button>}
              </div>
            </div>
          </section>
          <div className="space-y-3">
            {data.adCampaigns.length === 0 ? (
              <Empty title="还没有广告记录" desc="投第一条广告后，把花费和转化回填进来，系统帮你算投产比，亏的及时停、赚的加预算。" />
            ) : data.adCampaigns.map((a) => {
              const ctr = a.impressions > 0 ? (a.clicks / a.impressions * 100).toFixed(2) : "—";
              const cpc = a.clicks > 0 ? (a.spend / a.clicks).toFixed(2) : "—";
              const cpa = a.conversions > 0 ? (a.spend / a.conversions).toFixed(2) : "—";
              const roas = a.spend > 0 ? a.revenue / a.spend : 0;
              return (
                <article key={a.id} className={cardCls}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{a.name}</h3>
                    <Badge text={a.platformName} />
                    <Badge text={a.status} tone={a.status === "投放中" ? "green" : "gray"} />
                    <span className={`ml-auto num font-bold ${roas >= 1 ? "text-emerald-600" : "text-red-600"}`}>ROAS {a.spend > 0 ? roas.toFixed(2) : "—"}</span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    花费 {a.currency} {a.spend} · 收入 {a.revenue} · 曝光 {a.impressions} · 点击 {a.clicks} · 转化 {a.conversions}
                    <br />点击率 {ctr}% · 单次点击 {cpc} · 获客成本 {cpa}
                    {a.productName ? ` · ${a.productName}` : ""}{a.startDate ? ` · ${a.startDate}${a.endDate ? ` 至 ${a.endDate}` : ""}` : ""}
                  </p>
                  {a.spend > 0 && roas < 1 && <p className="mt-1 text-sm text-amber-600">还在亏：先换素材/落地页或收窄人群，不要直接加预算。</p>}
                  <div className="mt-3 flex gap-2">
                    <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => editAd(a)}>编辑/回填数据</button>
                    <DeleteBtn label={`广告${a.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteAdCampaign({ id: a.id }))} />
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[24rem_1fr]">
          <section className={`${cardCls} h-fit`}>
            <h2 className="sec-title mb-3">{link.id ? "修改推广链接" : "新建推广链接"}</h2>
            <div className="space-y-3">
              <Field label="名称 *"><input aria-label="推广链接名称" {...FIELDS.savePromoLink.name} className={inputCls} value={link.name} onChange={(e) => setLink({ ...link, name: e.target.value })} placeholder="如：独立站金色鞋落地页" /></Field>
              <Field label="链接网址"><input aria-label="推广链接网址" {...FIELDS.savePromoLink.url} className={inputCls} value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} placeholder="https://…" /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="投放平台"><input aria-label="推广平台" {...FIELDS.savePromoLink.platformName} className={inputCls} value={link.platformName} onChange={(e) => setLink({ ...link, platformName: e.target.value })} /></Field>
                <Field label="品类"><input aria-label="推广品类" {...FIELDS.savePromoLink.categoryName} className={inputCls} value={link.categoryName} onChange={(e) => setLink({ ...link, categoryName: e.target.value })} /></Field>
                <Field label="点击数"><input aria-label="推广点击" {...FIELDS.savePromoLink.clicks} type="number" className={inputCls} value={link.clicks} onChange={(e) => setLink({ ...link, clicks: Number(e.target.value) || 0 })} /></Field>
                <Field label="转化数"><input aria-label="推广转化" {...FIELDS.savePromoLink.conversions} type="number" className={inputCls} value={link.conversions} onChange={(e) => setLink({ ...link, conversions: Number(e.target.value) || 0 })} /></Field>
                <Field label="收入"><input aria-label="推广收入" {...FIELDS.savePromoLink.revenue} type="number" className={inputCls} value={link.revenue} onChange={(e) => setLink({ ...link, revenue: Number(e.target.value) || 0 })} /></Field>
                <Field label="状态">
                  <select aria-label="推广链接状态" className={inputCls} value={link.status} onChange={(e) => setLink({ ...link, status: e.target.value })}>
                    <option value="启用">启用</option><option value="停用">停用</option>
                  </select>
                </Field>
              </div>
              <div className="flex gap-2">
                <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={saveLink}>{link.id ? "保存修改" : "保存链接"}</button>
                {link.id && <button type="button" className={ghostCls} onClick={() => setLink(emptyLink)}>取消编辑</button>}
              </div>
            </div>
          </section>
          <div className="space-y-3">
            {data.promoLinks.length === 0 ? (
              <Empty title="还没有推广链接" desc="独立站、落地页、主页链接都登记在这里，自动生成追踪码，哪个渠道带来订单一清二楚。" />
            ) : data.promoLinks.map((x) => (
              <article key={x.id} className={cardCls}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{x.name}</h3>
                  <Badge text={x.status} tone={x.status === "启用" ? "green" : "gray"} />
                  <Badge text={`追踪码 ${x.trackingCode}`} tone="blue" />
                  {x.platformName && <Badge text={x.platformName} />}
                </div>
                {x.url && <p className="mt-1 break-all text-sm"><a className="text-[var(--accent)] underline" href={x.url} target="_blank" rel="noreferrer">{x.url}</a></p>}
                <p className="mt-1 text-sm text-[var(--dim)]">
                  点击 {x.clicks} · 转化 {x.conversions} · 收入 {x.revenue}
                  {x.clicks > 0 ? ` · 转化率 ${(x.conversions / x.clicks * 100).toFixed(1)}%` : ""}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <CopyBtn text={x.url ? `${x.url}${x.url.includes("?") ? "&" : "?"}utm_source=${x.trackingCode}` : x.trackingCode} label="复制带追踪码链接" />
                  <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.recordPromoClick({ id: x.id, kind: "点击", revenue: 0 }))}>登记一次点击</button>
                  <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.recordPromoClick({ id: x.id, kind: "转化", revenue: 0 }))}>登记一次转化</button>
                  <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => editLink(x)}>编辑</button>
                  <DeleteBtn label={`推广链接${x.name}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deletePromoLink({ id: x.id }))} />
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- 数据复盘 ----------
function AnalyticsView({ data, go, run, busy, readOnly }: { data: State; go: Go; run: Run; busy: boolean; readOnly: boolean }) {
  const s = data.summary;
  const funnel = [
    { label: "采集结果", value: data.collectionResults.length, view: "collect" as ViewKey },
    { label: "线索/决策人", value: data.leads.length, view: "leads" as ViewKey },
    { label: "客户", value: data.customers.length, view: "chat" as ViewKey },
    { label: "订单", value: data.orders.length, view: "orders" as ViewKey },
    { label: "已付款订单", value: data.orders.filter((o) => ["已付款", "已发货", "已完成"].includes(o.status)).length, view: "orders" as ViewKey },
  ];
  const maxFunnel = Math.max(1, ...funnel.map((f) => f.value));
  const byCategory = [...new Set([
    ...data.orders.map((o) => o.categoryName), ...data.leads.map((l) => l.categoryName),
    ...data.products.map((x) => x.categoryName),
  ].filter(Boolean))].map((cat) => ({
    cat,
    products: data.products.filter((x) => x.categoryName === cat).length,
    leads: data.leads.filter((l) => l.categoryName === cat).length,
    orders: data.orders.filter((o) => o.categoryName === cat).length,
    revenue: data.orders.filter((o) => o.categoryName === cat && ["已付款", "已发货", "已完成"].includes(o.status))
      .reduce((sum, o) => sum + o.total, 0),
  })).sort((a, b) => b.revenue - a.revenue);
  const tiers = data.customers.map((c) => {
    const paidOrders = data.orders.filter((o) => o.customerId === c.id && ["已付款", "已发货", "已完成"].includes(o.status));
    const revenue = paidOrders.reduce((sum, o) => sum + o.total, 0);
    const lastOrder = paidOrders.map((o) => o.createdAt).sort().at(-1) ?? "";
    const daysSince = lastOrder ? Math.floor((Date.now() - new Date(lastOrder).getTime()) / 86400000) : 9999;
    const tier = paidOrders.length >= 3 || revenue >= 500 ? "高价值"
      : paidOrders.length >= 2 ? "复购客户"
      : paidOrders.length === 1 && daysSince > 60 ? "沉睡待唤醒"
      : paidOrders.length === 1 ? "已成交"
      : data.messages.some((m) => m.customerId === c.id) ? "咨询中" : "新客户";
    return { customer: c, orderCount: paidOrders.length, revenue, lastOrder, daysSince, tier };
  }).sort((a, b) => b.revenue - a.revenue);
  const tierCounts = ["高价值", "复购客户", "已成交", "咨询中", "沉睡待唤醒", "新客户"]
    .map((tier) => ({ tier, count: tiers.filter((x) => x.tier === tier).length }));
  const report = [
    `数据复盘（${new Date().toISOString().slice(0, 10)}）`,
    `漏斗：采集 ${funnel[0]?.value} → 线索 ${funnel[1]?.value} → 客户 ${funnel[2]?.value} → 订单 ${funnel[3]?.value} → 已付款 ${funnel[4]?.value}`,
    `已付订单额 ${s.revenueTotal}，财务收入 ${s.financeIncome}，支出 ${s.financeExpense}，净额 ${(s.financeIncome - s.financeExpense).toFixed(2)}`,
    `广告花费 ${s.adSpend}，广告收入 ${s.adRevenue}${s.adSpend > 0 ? `，ROAS ${(s.adRevenue / s.adSpend).toFixed(2)}` : ""}`,
    `发布：待发布 ${s.publishWaiting}，已发布 ${s.publishDone}；创作素材 ${s.creativeCount}，待确认 ${s.creativePendingConfirm}`,
    `客服：转人工 ${s.handoffCount}，邮件待处理 ${s.emailInboxPending}；售后待处理 ${s.afterSalePending}`,
  ].join("\n");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-[var(--dim)]">全部由真实保存的数据计算：看漏斗卡在哪一层、哪个品类和平台真正赚钱。</p>
        <span className="ml-auto"><CopyBtn text={report} label="复制复盘报告" /></span>
      </div>
      <section className={cardCls}>
        <h2 className="sec-title mb-3">获客到成交漏斗</h2>
        <div className="space-y-2">
          {funnel.map((f, i) => (
            <button key={f.label} type="button" onClick={() => go(f.view)} className="block w-full text-left">
              <span className="mb-1 flex justify-between text-sm">
                <span>{f.label}</span>
                <span className="num font-semibold">{f.value}
                  {i > 0 && (funnel[i - 1]?.value ?? 0) > 0 ? `（转化 ${(f.value / (funnel[i - 1]?.value ?? 1) * 100).toFixed(0)}%）` : ""}
                </span>
              </span>
              <span className="block h-3.5 overflow-hidden rounded-full bg-[var(--surface-2)] ring-1 ring-inset ring-[var(--border)]">
                <span className="funnel-bar block h-full transition-all"
                  style={{ width: `${Math.max(2, f.value / maxFunnel * 100)}%`,
                    background: ["#0891b2", "#2563eb", "#7c3aed", "#db2777", "#059669"][i % 5] }} />
              </span>
            </button>
          ))}
        </div>
        {funnel.every((f) => f.value === 0) && (
          <p className="mt-2 text-sm text-[var(--dim)]">还没有数据：先录商品、采集线索、录客户，漏斗会自动长出来。</p>
        )}
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={cardCls}>
          <h2 className="sec-title mb-2">按品类复盘</h2>
          {byCategory.length === 0 ? <p className="text-sm text-[var(--dim)]">暂无品类数据。</p> : (
            <ul className="space-y-2 text-sm">
              {byCategory.map((c) => (
                <li key={c.cat} className="flex flex-wrap gap-2">
                  <b>{c.cat}</b>
                  <span className="text-[var(--dim)]">商品 {c.products} · 线索 {c.leads} · 订单 {c.orders}</span>
                  <span className="ml-auto num font-semibold">已付 {c.revenue.toFixed(2)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={cardCls}>
          <h2 className="sec-title mb-2">按平台复盘</h2>
          <ul className="space-y-2 text-sm">
            {s.platformStats.filter((x) => x.accounts + x.publishWaiting + x.publishDone + x.messages + x.leads > 0).map((x) => (
              <li key={x.name} className="flex flex-wrap gap-2">
                <b>{x.name}</b>
                <span className="text-[var(--dim)]">账号 {x.accounts} · 已发布 {x.publishDone} · 对话 {x.messages} · 线索 {x.leads}</span>
                {x.handoffs > 0 && <Badge text={`转人工 ${x.handoffs}`} tone="red" />}
              </li>
            ))}
          </ul>
          {s.platformStats.every((x) => x.accounts + x.publishWaiting + x.publishDone + x.messages + x.leads === 0) && (
            <p className="text-sm text-[var(--dim)]">暂无平台数据：先绑定账号、发内容、录客户。</p>
          )}
        </section>
      </div>
      <section className={cardCls}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="sec-title">客户分层与复购</h2>
          {tierCounts.map((x) => <Badge key={x.tier} text={`${x.tier} ${x.count}`} tone={x.tier === "高价值" ? "green" : x.tier === "沉睡待唤醒" ? "amber" : "gray"} />)}
        </div>
        {tiers.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">还没有客户。客户成交建单后，这里自动按订单数和消费分层，沉睡客户可一键生成复购跟进。</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {tiers.slice(0, 20).map((x) => (
              <li key={x.customer.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                <button type="button" className="font-medium" onClick={() => go("chat", { customerId: x.customer.id })}>{x.customer.name}</button>
                <Badge text={x.tier} tone={x.tier === "高价值" ? "green" : x.tier === "沉睡待唤醒" ? "amber" : "blue"} />
                <span className="text-xs text-[var(--dim)]">
                  {x.customer.platform}{x.customer.categoryName ? ` · ${x.customer.categoryName}` : ""} · 已付订单 {x.orderCount} · 消费 {x.revenue.toFixed(2)}
                  {x.lastOrder ? ` · 最近下单 ${x.daysSince} 天前` : ""}
                </span>
                <span className="ml-auto flex gap-2">
                  <button type="button" className={ghostCls} onClick={() => go("orders", { customerId: x.customer.id })}>建复购订单</button>
                  <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.saveRobotWorkItem({
                      title: `复购跟进：${x.customer.name}（${x.tier}）`, type: "跟进",
                      targetName: x.customer.name, platformName: x.customer.platform,
                      categoryName: x.customer.categoryName, status: "待人工确认", dealStage: "已触达",
                      script: `您好，之前买的${x.customer.categoryName || "产品"}用得怎么样？最近有新款/老客户优惠，需要我发您看看吗？`,
                      dueAt: "", notes: `客户分层：${x.tier}，已付订单 ${x.orderCount}，消费 ${x.revenue.toFixed(2)}`,
                    }))}>
                    生成复购跟进
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={cardCls}>
        <h2 className="sec-title mb-2">经营总览</h2>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <StatTile label="已付订单额" value={s.revenueTotal.toFixed(2)} tone="emerald" icon={CircleDollarSign} onClick={() => go("orders")} />
          <StatTile label="财务净额" value={(s.financeIncome - s.financeExpense).toFixed(2)} tone="teal" icon={Wallet} onClick={() => go("finance")} />
          <StatTile label="广告 ROAS" value={s.adSpend > 0 ? (s.adRevenue / s.adSpend).toFixed(2) : "—"} tone="orange" icon={Megaphone} onClick={() => go("ads")} />
          <StatTile label="机器人引流转化" tone="violet" icon={Magnet} onClick={() => go("robot")}
            value={data.robotRules.reduce((sum, r) => sum + r.conversionCount, 0)}
            sub={`触发 ${data.robotRules.reduce((sum, r) => sum + r.triggerCount, 0)} 次`} />
          <StatTile label="邮件已订阅" value={s.emailSubscribed} tone="blue" icon={Mail} onClick={() => go("email")} />
          <StatTile label="创作素材完成" value={s.creativeDone} sub={`共 ${s.creativeCount} 套`} tone="pink" icon={Sparkles} onClick={() => go("creative")} />
          <StatTile label="决策人线索" value={s.decisionMakerCount} sub={`线索共 ${s.leadCount}`} tone="cyan" icon={Target} onClick={() => go("leads")} />
          <StatTile label="售后待处理" value={s.afterSalePending} tone="amber" icon={ShoppingBag}
            alert={s.afterSalePending > 0} onClick={() => go("orders")} />
        </div>
      </section>
    </div>
  );
}

// ---------- 通知中心与日报 ----------
function NotificationsView({ data, run, busy, readOnly, go }: { data: State; run: Run; busy: boolean; readOnly: boolean; go: Go }) {
  const unread = data.notifications.filter((n) => !n.isRead).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-[var(--dim)]">
          每日自动运行会生成日报并把转人工、待发货、售后、到期线索、账号风险等推到这里。
          站外邮件/Telegram/WhatsApp 推送需接发送通道，先在账号权限里保存接收方式。
        </p>
        <span className="ml-auto flex gap-2">
          <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
            onClick={() => run(() => api.dailyRun({ force: true }))}>
            <Bot size={15} />立即运行今日自动化
          </button>
          {unread > 0 && (
            <button type="button" className={ghostCls} disabled={busy}
              onClick={() => run(() => api.markNotificationRead({ id: 0 }))}>全部标为已读（{unread}）</button>
          )}
        </span>
      </div>
      {data.dailyReports.length > 0 && (
        <section className={`${cardCls} border-[var(--accent)]`}>
          <h2 className="sec-title mb-2">每日汇总报告</h2>
          <div className="space-y-3">
            {data.dailyReports.slice(0, 7).map((r) => (
              <details key={r.id} open={r.id === data.dailyReports[0]?.id}>
                <summary className="cursor-pointer text-sm font-medium">{r.title}</summary>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[var(--dim)]">{r.body}</p>
                <span className="mt-1 inline-block"><CopyBtn text={r.body} label="复制这份日报" /></span>
              </details>
            ))}
          </div>
        </section>
      )}
      {data.notifications.length === 0 ? (
        <Empty title="还没有通知" desc="点上方「立即运行今日自动化」，系统会生成机器人清单、扫描采集任务、巡检异常并把日报和提醒推到这里；之后每天定时自动运行。" />
      ) : data.notifications.map((n) => (
        <article key={n.id} className={`${cardCls} ${n.isRead ? "opacity-70" : "border-[var(--accent)]"}`}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge text={n.kind} tone={n.isRead ? "gray" : "blue"} />
            <h3 className="font-semibold">{n.title}</h3>
            <span className="text-xs text-[var(--dim)]">{new Date(n.createdAt).toLocaleString("zh-CN")}</span>
            {!n.isRead && <Badge text="未读" tone="red" />}
          </div>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[var(--dim)]">{n.body}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className={ghostCls} onClick={() => go(n.viewKey as ViewKey)}>去处理</button>
            {!n.isRead && (
              <button type="button" className={ghostCls} disabled={busy}
                onClick={() => run(() => api.markNotificationRead({ id: n.id }))}>标为已读</button>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

// ---------- 智能体记忆与技能 ----------
function MemoryView({ data, run, busy, readOnly }: { data: State; run: Run; busy: boolean; readOnly: boolean }) {
  const [err, setErr] = useState("");
  const empty = { id: undefined as number | undefined, kind: "记忆", title: "", content: "", categoryName: "", ownerAgent: "总智能体", status: "启用" };
  const [form, setForm] = useState(empty);
  const save = () => {
    if (!form.title.trim() || !form.content.trim()) { setErr("标题和内容都要填"); return; }
    setErr(""); run(() => api.saveAgentNote(form).then((r) => { setForm(empty); return r; }));
  };
  const edit = (n: AgentNote) => setForm({
    id: n.id, kind: n.kind, title: n.title, content: n.content,
    categoryName: n.categoryName, ownerAgent: n.ownerAgent, status: n.status,
  });
  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-[var(--dim)]">
        Hermes 式长期记忆：把你的生意规则、客户偏好、成功话术、避坑经验写在这里，
        <b>启用的记忆会自动注入 AI 客服回复、文案润色和邮件草稿</b>，越用越懂你的生意。
        例：「批发客户先问数量和国家再报价」「金色款主推婚礼场景」「不要承诺 3 天必达」。
      </p>
      <div className="grid gap-4 lg:grid-cols-[24rem_1fr]">
        <section className={`${cardCls} h-fit`}>
          <h2 className="sec-title mb-3">{form.id ? "修改记忆" : "新增记忆/技能/规则"}</h2>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="类型">
                <select aria-label="记忆类型" className={inputCls} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                  {["记忆", "技能", "规则", "话术经验"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </Field>
              <Field label="状态">
                <select aria-label="记忆状态" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="启用">启用</option><option value="停用">停用</option>
                </select>
              </Field>
              <Field label="适用品类（留空=全部）">
                <select aria-label="记忆品类" className={inputCls} value={form.categoryName} onChange={(e) => setForm({ ...form, categoryName: e.target.value })}>
                  <option value="">全部品类</option>
                  {data.categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="归属智能体">
                <select aria-label="归属智能体" className={inputCls} value={form.ownerAgent} onChange={(e) => setForm({ ...form, ownerAgent: e.target.value })}>
                  {["总智能体", "客服智能体", "创作智能体", "获客智能体", "销售智能体", "运营智能体"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </Field>
            </div>
            <Field label="标题 *"><input aria-label="记忆标题" {...FIELDS.saveAgentNote.title} className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="如：批发报价规则" /></Field>
            <Field label="内容 *（AI 会照着做）"><textarea aria-label="记忆内容" {...FIELDS.saveAgentNote.content} className={`${inputCls} min-h-28`} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="写清楚规则和原因，越具体 AI 执行越准" /></Field>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex gap-2">
              <button type="button" className={btnCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onClick={save}>{form.id ? "保存修改" : "保存记忆"}</button>
              {form.id && <button type="button" className={ghostCls} onClick={() => setForm(empty)}>取消编辑</button>}
            </div>
          </div>
        </section>
        <div className="space-y-3">
          {data.agentNotes.length === 0 ? (
            <Empty title="智能体还没有记忆" desc="先写三条最重要的规则：怎么报价、主推什么、什么不能承诺。之后 AI 回复和文案都会自动遵守。" />
          ) : data.agentNotes.map((n) => (
            <article key={n.id} className={cardCls}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{n.title}</h3>
                <Badge text={n.kind} tone="blue" />
                <Badge text={n.status} tone={n.status === "启用" ? "green" : "gray"} />
                {n.categoryName && <Badge text={n.categoryName} />}
                <span className="text-xs text-[var(--dim)]">{n.ownerAgent}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{n.content}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" className={ghostCls} disabled={readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : undefined} onClick={() => edit(n)}>编辑</button>
                <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onClick={() => run(() => api.saveAgentNote({ ...n, status: n.status === "启用" ? "停用" : "启用" }))}>
                  {n.status === "启用" ? "停用" : "启用"}
                </button>
                <DeleteBtn label={`记忆${n.title}`} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined} onDelete={() => run(() => api.deleteAgentNote({ id: n.id }))} />
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- 功能总清单与实现状态（完整清单，如实标注） ----------
type FeatureStatus = "已真实可用" | "手动可用" | "待官方审核" | "待设备" | "待用户资料" | "未做";
type FeatureRow = {
  group: string; name: string; status: FeatureStatus; missing: string;
  who: string; accept: string; phase: string; view?: ViewKey;
};
// 每行：[名称, 状态, 还缺什么, 需要谁提供, 怎么验收, 期次, 跳转菜单]
type RawRow = [string, FeatureStatus, string, string, string, string, ViewKey?];

// ---------- 全自动工作流：状态机/自动推进/重试/超时/校验/日志 ----------
type WStepView = { key: string; label: string; mode: string; status: string; attempts: number; lastError: string; doneAt: string; verifyNote: string };
function parseSteps(json: string): WStepView[] { try { return JSON.parse(json) as WStepView[]; } catch { return []; } }
function parseLogs(json: string): { at: string; text: string }[] { try { return JSON.parse(json) as { at: string; text: string }[]; } catch { return []; } }
const wfTone = (x: string) => x === "已完成" ? "green" as const : x === "失败待处理" ? "red" as const
  : ["待人工确认", "待连接", "重试中"].includes(x) ? "amber" as const : x === "执行中" ? "blue" as const : "gray" as const;

function WorkflowView({ data, go, run, busy, readOnly }: { data: State; go: Go; run: Run; busy: boolean; readOnly: boolean }) {
  const [templateKey, setTemplateKey] = useState("商品上新全流程");
  const [productId, setProductId] = useState(0);
  const [customerId, setCustomerId] = useState(0);
  const [orderId, setOrderId] = useState(0);
  const [mode, setMode] = useState("关键步人工确认");
  const [retryLimit, setRetryLimit] = useState(3);
  const [filter, setFilter] = useState("全部");
  const [openLogs, setOpenLogs] = useState(0);
  const today = new Date().toISOString().slice(0, 10);
  const runs = data.workflowRuns;
  const doneToday = runs.filter((w) => w.status === "已完成" && w.updatedAt.startsWith(today)).length;
  const running = runs.filter((w) => ["待执行", "执行中", "重试中"].includes(w.status)).length;
  const stuck = runs.filter((w) => ["待人工确认", "待连接", "失败待处理"].includes(w.status));
  const shown = filter === "全部" ? runs : runs.filter((w) => w.status === filter);
  const stepGo: Record<string, ViewKey> = {
    product_ready: "products", creative_generate: "creative", creative_confirm: "creative",
    publish_queue: "publish", platform_publish: "publish", inbox_reply: "chat", reply_draft: "chat",
    order_paid: "orders", order_create: "orders", order_confirm: "orders", payment: "orders",
    ship: "orders", aftercare: "orders", finance_reconcile: "finance",
    collect_scan: "collect", leads_push: "leads", lead_follow: "leads",
  };
  return (
    <div className="space-y-4">
      <section className={cardCls}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="sec-title">今日工作流进度</h2>
          <button type="button" className={`${btnCls} ml-auto`} disabled={busy || readOnly}
            title={readOnly ? "当前角色不能运行工作流引擎" : "推进所有自动步、处理到期重试、超时卡住转人工"}
            onClick={() => run(() => api.runWorkflowEngineNow({}))}>
            <Bot size={15} />立即推进全部工作流
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          <StatTile label="今日已完成" value={doneToday} tone="emerald" icon={CheckCircle2} />
          <StatTile label="进行中（含重试中）" value={running} tone="blue" icon={Activity} />
          <StatTile label="卡住待处理" value={stuck.length} tone="amber" icon={AlertTriangle} alert={stuck.length > 0} />
          <StatTile label="全部工作流" value={runs.length} tone="violet" icon={CalendarClock} />
        </div>
        <p className="mt-2 text-xs leading-5 text-[var(--dim)]">
          自动步会真正执行并校验结果（生成素材、送发布队列、联网扫描、送线索池）；人工步必须处理完真实业务再确认，
          系统校验订单真付款、真发货才标完成；平台接口未接通的步停在「待连接」不假装发布。失败自动重试（限次数+间隔），
          超时卡住转人工待办并推送通知。自动化总开关关闭时，自动步降级为人工确认。
        </p>
      </section>

      <section className={cardCls}>
        <h2 className="sec-title mb-3">启动一条流水线</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="流水线模板">
            <select aria-label="流水线模板" className={inputCls} value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
              <option>商品上新全流程</option><option>每日获客全流程</option><option>订单履约全流程</option>
            </select>
          </Field>
          <Field label="关联商品（商品上新必填）">
            <select aria-label="关联商品" className={inputCls} value={productId} onChange={(e) => setProductId(Number(e.target.value))}>
              <option value={0}>不选商品</option>
              {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}（{p.categoryName}）</option>)}
            </select>
          </Field>
          <Field label="关联客户（可选）">
            <select aria-label="关联客户" className={inputCls} value={customerId} onChange={(e) => setCustomerId(Number(e.target.value))}>
              <option value={0}>不选客户</option>
              {data.customers.map((c) => <option key={c.id} value={c.id}>{c.name}（{c.platform}）</option>)}
            </select>
          </Field>
          <Field label="关联订单（订单履约必填）">
            <select aria-label="关联订单" className={inputCls} value={orderId} onChange={(e) => setOrderId(Number(e.target.value))}>
              <option value={0}>不选订单</option>
              {data.orders.map((o) => <option key={o.id} value={o.id}>{o.orderNo} · {o.customerName} · {o.status}</option>)}
            </select>
          </Field>
          <Field label="自动化模式">
            <select aria-label="自动化模式" className={inputCls} value={mode} onChange={(e) => setMode(e.target.value)}>
              <option>关键步人工确认</option><option>全自动（付款/发货/发布仍人工）</option><option>全人工确认</option>
            </select>
          </Field>
          <Field label="失败最多自动重试次数">
            <input aria-label="失败最多自动重试次数" {...FIELDS.createWorkflow.retryLimit} className={inputCls}
              value={retryLimit} onChange={(e) => setRetryLimit(Number(e.target.value) || 3)} />
          </Field>
        </div>
        <button type="button" className={`${btnCls} mt-3`} disabled={busy || readOnly}
          title={readOnly ? "当前角色不能启动工作流" : "创建后立即自动推进自动步"}
          onClick={() => run(() => api.createWorkflow({ templateKey, productId, customerId, orderId, mode, retryLimit }))}>
          <Bot size={15} />启动工作流并自动推进
        </button>
      </section>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="按状态筛选工作流">
        {["全部", "待执行", "执行中", "待人工确认", "待连接", "重试中", "已完成", "失败待处理", "已取消"].map((x) => (
          <button key={x} type="button" onClick={() => setFilter(x)}
            className={`min-h-9 rounded-full border px-3.5 text-sm transition ${filter === x ? "border-[var(--accent)] bg-[var(--accent)] font-semibold text-[var(--on-accent)] shadow-[0_6px_16px_-8px_var(--accent)]" : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]"}`}>
            {x}{x !== "全部" ? ` ${runs.filter((w) => w.status === x).length}` : ""}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Empty title="还没有工作流" desc="选一条流水线模板启动：商品上新会校验商品、自动生成素材、送发布队列，平台未接通停在待连接；每日获客会联网扫描并送线索池；订单履约盯付款发货和财务对账。" />
      ) : shown.map((w) => {
        const steps = parseSteps(w.stepsJson);
        const logs = parseLogs(w.logsJson);
        const current = steps[w.currentStep];
        const doneCount = steps.filter((x) => x.status === "已完成").length;
        return (
          <article key={w.id} className={cardCls}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{w.title}</h3>
              <Badge text={w.status} tone={wfTone(w.status)} />
              <Badge text={w.mode} />
              <span className="text-xs text-[var(--dim)]">进度 {doneCount}/{steps.length} · 截止 {w.dueAt.slice(0, 16).replace("T", " ")}</span>
              {w.nextRetryAt && w.status === "重试中" && (
                <span className="text-xs text-amber-600">下次自动重试 {w.nextRetryAt.slice(11, 16)}</span>
              )}
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[var(--surface-2)] ring-1 ring-inset ring-[var(--border)]" aria-label={`完成进度 ${doneCount}/${steps.length}`}>
              <div className="h-full rounded-full bg-gradient-to-r from-teal-500 to-cyan-500 transition-all" style={{ width: `${steps.length ? (doneCount / steps.length) * 100 : 0}%` }} />
            </div>
            {w.lastError && w.status !== "已完成" && (
              <p className="mt-2 rounded-lg bg-amber-500/15 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">{w.lastError}</p>
            )}
            <ol className="mt-3 space-y-1.5">
              {steps.map((st, i) => (
                <li key={st.key} className={`flex flex-wrap items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm ${i === w.currentStep && w.status !== "已完成" ? "bg-[var(--surface-2)] font-medium" : ""}`}>
                  <span className="num text-xs text-[var(--dim)]">{i + 1}</span>
                  <span>{st.label}</span>
                  <Badge text={st.mode} tone={st.mode === "自动" ? "blue" : st.mode === "待连接" ? "amber" : "gray"} />
                  <Badge text={st.status} tone={wfTone(st.status)} />
                  {st.attempts > 0 && st.status !== "已完成" && <span className="text-xs text-[var(--dim)]">已尝试 {st.attempts} 次</span>}
                  {st.verifyNote && <span className="w-full text-xs text-[var(--dim)]">校验：{st.verifyNote}</span>}
                </li>
              ))}
            </ol>
            <div className="mt-3 flex flex-wrap gap-2">
              {current && w.status !== "已完成" && w.status !== "已取消" && (
                <>
                  <button type="button" className={ghostCls} onClick={() => go(stepGo[current.key] ?? "summary")}>
                    去处理这一步：{current.label}
                  </button>
                  <button type="button" className={btnCls} disabled={busy || readOnly}
                    title={readOnly ? "当前角色不能推进工作流" : "系统会校验真实数据，没真正完成不会标完成"}
                    onClick={() => run(() => api.advanceWorkflowRun({ id: w.id, action: "人工确认完成" }))}>
                    <CheckCircle2 size={15} />人工确认完成（系统校验）
                  </button>
                  <button type="button" className={ghostCls} disabled={busy || readOnly}
                    title="只推进自动步，人工步会停下等确认"
                    onClick={() => run(() => api.advanceWorkflowRun({ id: w.id, action: "执行下一步" }))}>
                    执行下一步（自动）
                  </button>
                  {["失败待处理", "重试中", "待连接"].includes(w.status) && (
                    <button type="button" className={ghostCls} disabled={busy || readOnly}
                      title="处理完失败原因后重新执行这一步"
                      onClick={() => run(() => api.advanceWorkflowRun({ id: w.id, action: "重试这一步" }))}>
                      重试这一步
                    </button>
                  )}
                  <button type="button" className={ghostCls} disabled={busy || readOnly}
                    title="卡住时转成人工待办并推送通知"
                    onClick={() => run(() => api.advanceWorkflowRun({ id: w.id, action: "转人工" }))}>
                    卡住转人工
                  </button>
                  <button type="button" className={ghostCls} disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onClick={() => run(() => api.advanceWorkflowRun({ id: w.id, action: "取消" }))}>
                    取消工作流
                  </button>
                </>
              )}
              <button type="button" className={ghostCls} aria-expanded={openLogs === w.id}
                onClick={() => setOpenLogs(openLogs === w.id ? 0 : w.id)}>
                {openLogs === w.id ? "收起日志" : `查看全程日志（${logs.length}）`}
              </button>
              <DeleteBtn label="删除工作流" disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                onDelete={() => run(() => api.deleteWorkflow({ id: w.id }))} />
            </div>
            {openLogs === w.id && (
              <div className="mt-3 space-y-1 rounded-xl bg-[var(--surface-2)] p-3 text-xs leading-5">
                {logs.map((l, i) => (
                  <p key={i}><span className="num text-[var(--dim)]">{l.at.slice(0, 16).replace("T", " ")}</span> {l.text}</p>
                ))}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}

// ---------- 数据监控中心：粉丝/互动/转化，来源诚实标注 ----------
function MonitorView({ data, run, busy, readOnly, go }: { data: State; run: Run; busy: boolean; readOnly: boolean; go: Go }) {
  const today = new Date().toISOString().slice(0, 10);
  const [period, setPeriod] = useState("日");
  const [csv, setCsv] = useState("");
  const [form, setForm] = useState({
    id: 0, platformName: data.platforms[0]?.name ?? "TikTok", accountName: "", snapshotDate: today,
    followers: 0, newFollowers: 0, views: 0, likes: 0, comments: 0, shares: 0, profileVisits: 0,
    dmInquiries: 0, leadsCount: 0, ordersCount: 0, revenue: 0, currency: "USD", source: "手动录入", notes: "",
  });
  const [content, setContent] = useState({
    id: 0, publishId: 0, title: "", platformName: "", accountName: "", metricDate: today,
    views: 0, likes: 0, comments: 0, shares: 0, dmInquiries: 0, leadsCount: 0, ordersCount: 0,
    revenue: 0, source: "手动录入", notes: "",
  });
  const snaps = data.metricSnapshots;
  // 每账号最新 + 上一条，算涨跌和环比
  const byAccount = useMemo(() => {
    const map = new Map<string, typeof snaps>();
    for (const x of snaps) {
      const k = `${x.platformName}|${x.accountName}`;
      map.set(k, [...(map.get(k) ?? []), x]);
    }
    return [...map.entries()].map(([k, rows]) => {
      const sorted = [...rows].sort((a, b) => b.snapshotDate.localeCompare(a.snapshotDate));
      return { key: k, latest: sorted[0]!, prev: sorted[1], rows: [...rows].sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate)) };
    }).sort((a, b) => b.latest.followers - a.latest.followers);
  }, [snaps]);
  const totalFollowers = byAccount.reduce((sum, a) => sum + a.latest.followers, 0);
  const todayNew = snaps.filter((x) => x.snapshotDate === today).reduce((sum, x) => sum + x.newFollowers, 0);
  const todayViews = snaps.filter((x) => x.snapshotDate === today).reduce((sum, x) => sum + x.views, 0);
  const alerts = byAccount.flatMap((a) => {
    const out: string[] = [];
    if (a.prev && a.latest.followers < a.prev.followers) {
      out.push(`${a.latest.platformName} ${a.latest.accountName} 掉粉 ${a.prev.followers - a.latest.followers}（${a.prev.followers} → ${a.latest.followers}）`);
    }
    if (a.prev) {
      const pi = a.prev.likes + a.prev.comments + a.prev.shares;
      const ci = a.latest.likes + a.latest.comments + a.latest.shares;
      if (pi >= 20 && ci < pi * 0.5) out.push(`${a.latest.platformName} ${a.latest.accountName} 互动骤降 ${pi} → ${ci}，检查限流/内容`);
    }
    const health = data.platformAccounts.find((x) => x.platformName === a.latest.platformName
      && (x.handle === a.latest.accountName || x.accountName === a.latest.accountName));
    if (health && ["警告", "限流", "封禁风险"].includes(health.healthStatus)) {
      out.push(`${a.latest.platformName} ${a.latest.accountName} 账号健康：${health.healthStatus}，暂停自动化人工检查`);
    }
    return out;
  });
  // 趋势：按日汇总全部账号粉丝/播放；周/月聚合新增与播放
  const trend = useMemo(() => {
    const bucket = (d: string) => {
      if (period === "月") return d.slice(0, 7);
      if (period === "周") {
        const date = new Date(`${d}T00:00:00`);
        const day = (date.getDay() + 6) % 7;
        date.setDate(date.getDate() - day);
        return date.toISOString().slice(0, 10);
      }
      return d;
    };
    const map = new Map<string, { label: string; newFollowers: number; views: number; likes: number; dm: number; leads: number; orders: number; revenue: number }>();
    for (const x of snaps) {
      const k = bucket(x.snapshotDate);
      const cur = map.get(k) ?? { label: k, newFollowers: 0, views: 0, likes: 0, dm: 0, leads: 0, orders: 0, revenue: 0 };
      cur.newFollowers += x.newFollowers; cur.views += x.views; cur.likes += x.likes;
      cur.dm += x.dmInquiries; cur.leads += x.leadsCount; cur.orders += x.ordersCount; cur.revenue += x.revenue;
      map.set(k, cur);
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label)).slice(-14);
  }, [snaps, period]);
  const maxViews = Math.max(1, ...trend.map((x) => x.views));
  const numField = (label: string, key: keyof typeof form) => (
    <Field label={label}>
      <input aria-label={label} type="number" className={inputCls} value={Number(form[key])}
        onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) || 0 })} />
    </Field>
  );
  const pct = (cur: number, prev?: number) => prev ? `${cur >= prev ? "+" : ""}${(((cur - prev) / prev) * 100).toFixed(1)}%` : "—";
  return (
    <div className="space-y-4">
      <section className={cardCls}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="sec-title">全平台数据总览</h2>
          <Badge text="来源：手动录入 / CSV导入（官方接口接通后自动同步）" tone="amber" />
          <button type="button" className={`${ghostCls} ml-auto`} onClick={() => go("channels")}>去绑定平台账号</button>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          <StatTile label="总粉丝" value={totalFollowers.toLocaleString()} tone="teal" icon={Users}
            sub={`覆盖 ${byAccount.length} 个账号`} />
          <StatTile label="今日新增粉丝" tone={todayNew < 0 ? "rose" : "emerald"} icon={UserPlus}
            value={`${todayNew > 0 ? "+" : ""}${todayNew.toLocaleString()}`}
            sub={todayNew < 0 ? "今天在掉粉，检查内容与账号状态" : todayNew > 0 ? "今天在涨粉" : "今天还没有新增记录"} />
          <StatTile label="今日播放/曝光" value={todayViews.toLocaleString()} tone="blue" icon={Eye}
            sub={todayViews > 0 && totalFollowers > 0 ? `播放/粉丝 ${(todayViews / totalFollowers).toFixed(2)} 倍` : "录入今天数据后自动计算"} />
          <StatTile label="监控账号" value={byAccount.length} tone="violet" icon={Radar}
            sub={alerts.length ? `${alerts.length} 条异常预警` : "暂无异常预警"} alert={alerts.length > 0} />
        </div>
        {alerts.length > 0 && (
          <div className="mt-3 space-y-1.5 rounded-2xl border border-rose-500/30 bg-rose-500/8 p-3.5 text-sm text-rose-700 dark:text-rose-300">
            <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle size={15} />异常预警（{alerts.length}）</p>
            {alerts.map((a) => <p key={a} className="leading-6">· {a}</p>)}
          </div>
        )}
      </section>

      <section className={cardCls}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="sec-title">趋势与环比</h2>
          <div className="ml-auto flex gap-1.5" role="tablist" aria-label="趋势周期">
            {["日", "周", "月"].map((x) => (
              <button key={x} type="button" onClick={() => setPeriod(x)}
                className={`min-h-9 rounded-full border px-3.5 text-sm transition ${period === x ? "border-[var(--accent)] bg-[var(--accent)] font-semibold text-[var(--on-accent)] shadow-[0_6px_16px_-8px_var(--accent)]" : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]"}`}>
                按{x}
              </button>
            ))}
          </div>
        </div>
        {trend.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">还没有数据快照：在下方录入每个账号今天的粉丝和播放，或用 CSV 批量导入，趋势图会自动生成。</p>
        ) : (
          <>
            <div className="flex h-36 items-end gap-1.5 rounded-2xl bg-[var(--surface-2)] px-3 pb-2 pt-3 ring-1 ring-inset ring-[var(--border)]" aria-label="播放量趋势柱状图">
              {trend.map((x) => (
                <div key={x.label} className="flex min-w-0 flex-1 flex-col items-center gap-1"
                  title={`${x.label}：播放 ${x.views.toLocaleString()} · 新增粉丝 ${x.newFollowers} · 私信 ${x.dm} · 线索 ${x.leads} · 订单 ${x.orders}`}>
                  <span className={`num text-[10px] font-medium ${x.views === maxViews && x.views > 0 ? "font-bold text-orange-600 dark:text-orange-400" : "text-[var(--dim)]"}`}>{x.views.toLocaleString()}</span>
                  <div className={`trend-bar w-full max-w-10 ${x.views === maxViews && x.views > 0 ? "trend-bar-peak" : ""}`}
                    style={{ height: `${Math.max(4, (x.views / maxViews) * 88)}px` }} />
                  <span className="num w-full truncate text-center text-[10px] text-[var(--dim)]">{x.label.slice(5)}</span>
                </div>
              ))}
            </div>
            <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-[var(--dim)]">
              <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-teal-600" />播放/曝光</span>
              <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm bg-orange-500" />最高一期</span>
              <span>把鼠标停在柱子上看当期新增粉丝、私信、线索和订单</span>
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead><tr className="bg-[var(--surface-2)] text-left text-xs text-[var(--dim)]">
                  <th className="py-1 pr-2">{period === "日" ? "日期" : period === "周" ? "周（周一）" : "月份"}</th>
                  <th className="py-1 pr-2">新增粉丝</th><th className="py-1 pr-2">播放/曝光</th>
                  <th className="py-1 pr-2">点赞</th><th className="py-1 pr-2">私信咨询</th>
                  <th className="py-1 pr-2">线索</th><th className="py-1 pr-2">订单</th>
                  <th className="py-1 pr-2">收入</th><th className="py-1">播放环比</th>
                </tr></thead>
                <tbody>
                  {trend.map((x, i) => (
                    <tr key={x.label} className={`border-t border-[var(--border)] ${i % 2 ? "bg-[var(--surface-2)]/60" : ""}`}>
                      <td className="num py-1.5 pr-2 font-medium">{x.label}</td>
                      <td className={`num py-1.5 pr-2 font-semibold ${x.newFollowers > 0 ? "text-emerald-600 dark:text-emerald-400" : x.newFollowers < 0 ? "text-rose-600 dark:text-rose-400" : ""}`}>{x.newFollowers > 0 ? `+${x.newFollowers}` : x.newFollowers}</td>
                      <td className="num py-1.5 pr-2">{x.views.toLocaleString()}</td>
                      <td className="num py-1.5 pr-2">{x.likes}</td>
                      <td className="num py-1.5 pr-2">{x.dm}</td>
                      <td className="num py-1.5 pr-2">{x.leads}</td>
                      <td className="num py-1.5 pr-2">{x.orders}</td>
                      <td className="num py-1.5 pr-2">{x.revenue.toFixed(2)}</td>
                      <td className={`num py-1.5 font-semibold ${i > 0 && x.views > (trend[i - 1]?.views ?? 0) ? "text-emerald-600 dark:text-emerald-400" : i > 0 && x.views < (trend[i - 1]?.views ?? 0) ? "text-rose-600 dark:text-rose-400" : ""}`}>{pct(x.views, trend[i - 1]?.views)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="sec-title">每个平台每个账号</h2>
        {byAccount.length === 0 ? (
          <Empty title="还没有账号数据" desc="平台官方接口未接通前，每天把各账号粉丝数、播放、点赞等录入一次（或 CSV 导入），系统自动算涨粉、环比和异常预警，日报也会带上粉丝增长。" />
        ) : byAccount.map((a) => {
          const x = a.latest;
          const interact = x.likes + x.comments + x.shares;
          const conv = x.views ? ((x.ordersCount / x.views) * 100).toFixed(2) : "0";
          const dmConv = x.dmInquiries ? ((x.ordersCount / x.dmInquiries) * 100).toFixed(1) : "0";
          return (
            <article key={a.key} className={cardCls}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="tile-chip tone-violet !h-9 !w-9 !rounded-xl"><Radar size={17} /></span>
                <h3 className="font-semibold">{x.platformName} · {x.accountName || "主账号"}</h3>
                <Badge text={x.source} tone={x.source === "官方接口" ? "green" : "amber"} />
                <span className="text-xs text-[var(--dim)]">最新 {x.snapshotDate}</span>
                <button type="button" className={`${ghostCls} ml-auto`}
                  onClick={() => setForm({ ...x, snapshotDate: today, newFollowers: 0 })}>
                  录入今天数据
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
                <MiniTile label="粉丝" value={x.followers.toLocaleString()} tone="teal" icon={Users}
                  sub={a.prev ? `环比 ${pct(x.followers, a.prev.followers)}` : "首次记录"}
                  trend={a.prev ? (x.followers > a.prev.followers ? "up" : x.followers < a.prev.followers ? "down" : "") : ""} />
                <MiniTile label="新增粉丝" tone={x.newFollowers < 0 ? "rose" : "emerald"} icon={UserPlus}
                  value={`${x.newFollowers > 0 ? "+" : ""}${x.newFollowers}`}
                  sub={x.newFollowers < 0 ? "在掉粉" : x.newFollowers > 0 ? "在涨粉" : "无变化"}
                  trend={x.newFollowers > 0 ? "up" : x.newFollowers < 0 ? "down" : ""} />
                <MiniTile label="播放/曝光" value={x.views.toLocaleString()} tone="blue" icon={Eye}
                  sub={a.prev ? `环比 ${pct(x.views, a.prev.views)}` : "首次记录"}
                  trend={a.prev ? (x.views > a.prev.views ? "up" : x.views < a.prev.views ? "down" : "") : ""} />
                <MiniTile label="点赞/评论/分享" value={`${x.likes}/${x.comments}/${x.shares}`} tone="pink" icon={Heart}
                  sub={`互动合计 ${interact}${x.views ? ` · 互动率 ${((interact / x.views) * 100).toFixed(1)}%` : ""}`} />
                <MiniTile label="主页访问/私信" value={`${x.profileVisits}/${x.dmInquiries}`} tone="violet" icon={MessageCircle}
                  sub={x.profileVisits ? `访问转私信 ${((x.dmInquiries / x.profileVisits) * 100).toFixed(1)}%` : "暂无主页访问"} />
                <MiniTile label="线索/订单/收入" value={`${x.leadsCount}/${x.ordersCount}/${x.revenue.toFixed(0)}`} tone="orange" icon={CircleDollarSign}
                  sub={`播放转化 ${conv}% · 私信转化 ${dmConv}%`} />
              </div>
            </article>
          );
        })}
      </section>

      <section className={cardCls}>
        <h2 className="sec-title mb-3">{form.id ? "编辑数据快照" : "手动录入账号数据快照"}</h2>
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="平台">
            <select aria-label="数据平台" className={inputCls} value={form.platformName}
              onChange={(e) => setForm({ ...form, platformName: e.target.value })}>
              {data.platforms.map((p) => <option key={p.name}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="账号">
            <input aria-label="数据账号" {...FIELDS.saveMetricSnapshot.accountName} className={inputCls} value={form.accountName}
              onChange={(e) => setForm({ ...form, accountName: e.target.value })} placeholder="@账号名" />
          </Field>
          <Field label="数据日期">
            <input aria-label="数据日期" type="date" className={inputCls} value={form.snapshotDate}
              onChange={(e) => setForm({ ...form, snapshotDate: e.target.value })} />
          </Field>
          <Field label="数据来源">
            <select aria-label="数据来源" className={inputCls} value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}>
              <option>手动录入</option><option>CSV导入</option><option>官方接口</option>
            </select>
          </Field>
          {numField("粉丝总数", "followers")}{numField("新增粉丝（可负数=掉粉）", "newFollowers")}
          {numField("播放/曝光", "views")}{numField("点赞", "likes")}
          {numField("评论", "comments")}{numField("分享", "shares")}
          {numField("主页访问", "profileVisits")}{numField("私信咨询", "dmInquiries")}
          {numField("线索数", "leadsCount")}{numField("订单数", "ordersCount")}
          {numField("收入", "revenue")}
          <Field label="币种">
            <input aria-label="收入币种" {...FIELDS.saveMetricSnapshot.currency} className={inputCls} value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })} />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btnCls} disabled={busy || readOnly}
            title={readOnly ? "当前角色不能录入数据" : "同平台同账号同日期重复录入会自动更新"}
            onClick={() => run(() => api.saveMetricSnapshot(form))}>
            保存数据快照
          </button>
          {form.id > 0 && (
            <button type="button" className={ghostCls}
              onClick={() => setForm({ ...form, id: 0, snapshotDate: today })}>
              取消编辑
            </button>
          )}
        </div>
        <Field label="CSV 批量导入（表头：日期,平台,账号,粉丝,新增粉丝,播放,点赞,评论,分享,主页访问,私信咨询,线索,订单,收入）">
          <textarea aria-label="CSV批量导入数据" {...FIELDS.importMetricCsv.csv} className={`${inputCls} mt-3 min-h-24`} value={csv}
            onChange={(e) => setCsv(e.target.value)}
            placeholder={"日期,平台,账号,粉丝,新增粉丝,播放,点赞,评论,分享,主页访问,私信咨询,线索,订单,收入\n2026-12-15,TikTok,@shop,12000,85,45000,3200,210,150,900,42,12,3,299"} />
        </Field>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={ghostCls} disabled={busy || readOnly || !csv.trim()}
            title={!csv.trim() ? "先粘贴 CSV 内容再导入" : readOnly ? "当前角色不能导入" : "导入后来源标注为 CSV导入"}
            onClick={() => run(async () => { const r = await api.importMetricCsv({ csv }); setCsv(""); return r; })}>
            <Upload size={15} />导入 CSV 快照
          </button>
          <label className={`${ghostCls} cursor-pointer`}>
            <Upload size={15} />选择 CSV 文件
            <input aria-label="选择CSV文件" type="file" accept=".csv,text/csv" className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void f.text().then(setCsv);
              }} />
          </label>
        </div>
        {snaps.length > 0 && (
          <div className="mt-4 space-y-1.5">
            <p className="text-sm font-medium">最近快照</p>
            {snaps.slice(0, 10).map((x) => (
              <div key={x.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm ring-1 ring-inset ring-[var(--border)]">
                <span className="num">{x.snapshotDate}</span>
                <span>{x.platformName} {x.accountName}</span>
                <span className="num text-[var(--dim)]">粉丝 {x.followers.toLocaleString()}（+{x.newFollowers}）· 播放 {x.views.toLocaleString()}</span>
                <Badge text={x.source} tone={x.source === "官方接口" ? "green" : "amber"} />
                <span className="ml-auto flex gap-1.5">
                  <button type="button" className={ghostCls} onClick={() => setForm({ ...x })}>编辑</button>
                  <DeleteBtn label="删除快照" disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                    onDelete={() => run(() => api.deleteMetricSnapshot({ id: x.id }))} />
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={cardCls}>
        <h2 className="sec-title mb-3">内容单条数据排行</h2>
        {data.contentMetrics.length === 0 ? (
          <p className="mb-3 text-sm text-[var(--dim)]">还没有单条内容数据：把每条视频/帖子的播放、点赞、私信、线索录进来，就能看出哪类内容最能带客户。</p>
        ) : (
          <div className="mb-4 space-y-1.5">
            {[...data.contentMetrics].sort((a, b) => b.leadsCount - a.leadsCount || b.views - a.views).slice(0, 15).map((x, i) => (
              <div key={x.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm ring-1 ring-inset ring-[var(--border)]">
                <span className={`num flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${i === 0 ? "bg-orange-500" : i === 1 ? "bg-slate-400" : i === 2 ? "bg-amber-600" : "bg-[var(--dim)]"}`}>{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{x.title}</span>
                <Badge text={x.platformName} /><Badge text={x.source} tone={x.source === "官方接口" ? "green" : "amber"} />
                <span className="num text-xs text-[var(--dim)]">
                  播放 {x.views.toLocaleString()} · 赞 {x.likes} · 评 {x.comments} · 分享 {x.shares} ·
                  私信 {x.dmInquiries} · 线索 {x.leadsCount} · 订单 {x.ordersCount} · 收入 {x.revenue.toFixed(0)}
                  {x.views ? ` · 播放转化 ${((x.ordersCount / x.views) * 100).toFixed(2)}%` : ""}
                </span>
                <DeleteBtn label="删除内容数据" disabled={busy || readOnly} title={readOnly ? "当前角色没有这一项的操作权限" : busy ? "正在处理中，请稍等" : undefined}
                  onDelete={() => run(() => api.deleteContentMetric({ id: x.id }))} />
              </div>
            ))}
          </div>
        )}
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="已发布内容（自动带标题/平台/账号）">
            <select aria-label="已发布内容" className={inputCls} value={content.publishId}
              onChange={(e) => setContent({ ...content, publishId: Number(e.target.value) })}>
              <option value={0}>手动填标题</option>
              {data.publishItems.filter((x) => x.status === "已发布（人工确认）").map((x) => (
                <option key={x.id} value={x.id}>{x.platformName} · {x.title}</option>
              ))}
            </select>
          </Field>
          <Field label="内容标题">
            <input aria-label="内容标题" {...FIELDS.saveContentMetric.title} className={inputCls} value={content.title}
              onChange={(e) => setContent({ ...content, title: e.target.value })} placeholder="选了已发布内容可不填" />
          </Field>
          <Field label="平台">
            <select aria-label="内容平台" className={inputCls} value={content.platformName}
              onChange={(e) => setContent({ ...content, platformName: e.target.value })}>
              <option value="">跟随已发布内容</option>
              {data.platforms.map((p) => <option key={p.name}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="数据日期">
            <input aria-label="内容数据日期" type="date" className={inputCls} value={content.metricDate}
              onChange={(e) => setContent({ ...content, metricDate: e.target.value })} />
          </Field>
          {([["播放/曝光", "views"], ["点赞", "likes"], ["评论", "comments"], ["分享", "shares"],
            ["私信咨询", "dmInquiries"], ["线索数", "leadsCount"], ["订单数", "ordersCount"], ["收入", "revenue"]] as const).map(([label, key]) => (
            <Field key={key} label={label}>
              <input aria-label={`内容${label}`} type="number" className={inputCls} value={content[key]}
                onChange={(e) => setContent({ ...content, [key]: Number(e.target.value) || 0 })} />
            </Field>
          ))}
        </div>
        <button type="button" className={`${btnCls} mt-3`} disabled={busy || readOnly}
          title={readOnly ? "当前角色不能录入内容数据" : "保存后进入内容排行"}
          onClick={() => run(() => api.saveContentMetric(content))}>
          保存内容数据
        </button>
      </section>
    </div>
  );
}


const FEATURE_GROUPS: { group: string; rows: RawRow[] }[] = [
  { group: "演示版54项 · 系统与账号", rows: [
    ["真登录（用户名密码+会话）", "已真实可用", "无；停用/改密后旧会话失效", "老板首次自设密码", "未登录打不开数据；错密码进不去；刷新不掉线", "第一期", "members"],
    ["员工账号/角色权限/改密停用", "已真实可用", "无；服务端按角色拦截底价与写操作", "老板开通员工账号", "客服账号看不到底价、改不了商品；只读改不了数据", "第一期", "members"],
    ["每日汇总（真实数据计算）", "已真实可用", "自动发送未接（见通知项）", "录入真实数据", "数字与各模块记录一致，无演示数据", "第一期", "summary"],
    ["异常提醒（缺货/转人工/到期）", "已真实可用", "站内通知中心已推送；站外推送待发送通道", "录入真实数据", "每日自动运行后通知中心出现提醒", "第一期", "notifications"],
    ["操作记录审计", "已真实可用", "无", "无", "增删改后汇总页有记录", "第一期", "summary"],
    ["数据备份导出", "已真实可用", "自动定时备份到云端未做", "老板定期导出", "导出 JSON 能打开且含全部模块", "第一期", "members"],
  ]},
  { group: "演示版54项 · 商品与品类", rows: [
    ["自定义品类（不写死）", "已真实可用", "无；鞋子/纹身只是可删示例", "老板建自己的品类", "新建任意品类，话术/批次自动适配", "第一期", "products"],
    ["商品增删改/上下架", "已真实可用", "无", "老板录真实商品", "上新改价上下架刷新不丢", "第一期", "products"],
    ["多图上传/封面/排序/压缩", "已真实可用", "无；手机可拍照上传", "老板传商品图", "传 8 张图设封面排序，列表显示封面", "第一期", "products"],
    ["商品自定义属性", "已真实可用", "无", "按产品自填字段", "加任意属性并在回复中引用", "第一期", "products"],
    ["底价保护（仅老板）", "已真实可用", "无；服务端拦截", "老板填底价", "客服/运营账号看不到底价，出价低于底价转人工", "第一期", "products"],
    ["商品导入导出（CSV/JSON）", "已真实可用", "无", "老板提供表格", "按模板导入后商品齐全", "第一期", "products"],
    ["库存与低库存预警", "已真实可用", "无", "老板维护库存", "库存 0/低库存有标记与提醒", "第一期", "products"],
    ["多商品精准匹配+尺码价格区分", "已真实可用", "无", "商品资料填颜色/规格", "问红色不报金色；38码不当38元", "第一期", "chat"],
  ]},
  { group: "演示版54项 · 客服会话", rows: [
    ["统一收件箱（全平台汇总）", "手动可用", "各平台消息自动同步未接，需手动录入/粘贴", "各平台接口审核或设备", "录入客户后按平台筛选对话", "第一期", "chat"],
    ["客户档案与全部对话历史", "已真实可用", "无", "录入/导入客户", "回复前能看到该客户全部历史", "第一期", "chat"],
    ["回复草稿引擎（读历史+真实商品）", "已真实可用", "系统内置 AI 已接通不用填 Key；规则先校验底价/转人工，草稿需人工确认后复制发送", "录入真实商品", "粘贴消息生成 AI 草稿，价格规格与商品一致", "第一期", "chat"],
    ["分不清品类先澄清", "已真实可用", "无", "品类关键词维护", "模糊消息先问品类不乱报价", "第一期", "chat"],
    ["转人工规则（退款/健康/批发/底价）", "已真实可用", "无", "品类转人工词维护", "命中规则自动转人工并说明原因", "第一期", "chat"],
    ["品类话术/提示词模板", "已真实可用", "提示词等 AI 接入后生效", "老板维护模板", "改模板后草稿随之变化", "第一期", "products"],
    ["AI 大模型生成回复（不用填 Key）", "已真实可用", "系统内置 AI 直接生成，规则引擎校验价格与转人工，失败自动退回规则草稿；外部多 Key 只作商家版降级登记", "无", "粘贴客户消息，AI 读历史按真实商品生成草稿", "第一期", "chat"],
    ["回复自动发送到平台", "待官方审核", "各平台消息接口未授权", "老板逐平台申请审核/接设备", "授权后草稿确认即自动发出", "第二期", "chat"],
  ]},
  { group: "演示版54项 · 全平台渠道", rows: [
    ["16个平台目录+自定义新增", "已真实可用", "无", "缺平台可自加", "渠道页能看到全部16平台并新增", "第一期", "channels"],
    ["每平台多账号绑定登记", "手动可用", "只登记账号与状态，登录由本人完成", "老板自己登录各账号", "一平台绑多个账号并标注状态", "第一期", "channels"],
    ["执行方式选择（接口/Ego/真机等）", "手动可用", "仅登记选择，执行器未接", "选定设备/浏览器方案", "每账号可改执行方式并保存", "第一期", "channels"],
    ["接入状态如实标注", "已真实可用", "无；不冒充已接通", "老板如实更新状态", "状态为待授权/待审核/待设备/人工确认/已配置", "第一期", "channels"],
    ["各平台官方接口申请", "待官方审核", "尚未逐平台提交申请", "老板账号类型/注册国家/资质", "拿到审核通过的接口权限", "第二期", "channels"],
    ["Ego/云端浏览器视觉执行", "待设备", "未接 Ego/云浏览器执行器", "老板选定并登录浏览器", "能在浏览器里限频点选并转人工接管", "第二期", "channels"],
    ["内置真机/云手机", "待设备", "未接真机或云手机", "老板决定闲置安卓/云手机/不用", "手机在系统内登录操作、验证码转人工", "第二期", "channels"],
  ]},
  { group: "演示版54项 · 内容创作与发布", rows: [
    ["统一发布队列", "手动可用", "队列真实保存；发布需手动到平台操作后确认", "各平台接口审核", "入队排期、手动发布后标记并填链接", "第一期", "publish"],
    ["一条内容适配多平台", "已真实可用", "无；各平台标题文案话题尺寸分别存", "老板写基础内容", "勾选多平台一次生成各版本", "第一期", "publish"],
    ["AI创作中心分工与素材库", "已真实可用", "创作智能体负责制作，老板只提供真实资料图片并确认敏感内容；素材真实保存", "老板录商品资料", "生成素材在素材库可编辑/复制/删除", "第一期", "creative"],
    ["创作防错检查", "已真实可用", "价格尺码一致、底价不泄露、敏感词、夸大宣称、禁忌、品类不串自动检查", "商品资料写准", "改错价格/敏感词后保存被高风险拦截提示", "第一期", "creative"],
    ["素材一键送发布队列", "已真实可用", "按平台适配标题文案话题尺寸；高风险需确认敏感内容", "老板选平台确认", "素材送入多平台发布队列", "第一期", "creative"],
    ["邮件联系人订阅/退订与分组", "已真实可用", "只发已订阅，退订自动跳过；不买名单", "老板导入已订阅名单", "退订者不进群发队列", "第一期", "email"],
    ["邮件合规检查与发送队列", "已真实可用", "无退订链接拦截入队；未配置发送服务停在待配置", "发送服务商配置", "合规活动入队、违规活动被拦", "第一期", "email"],
    ["客服邮件分类与回复草稿", "手动可用", "自动分类+草稿+关联客户历史，系统内置 AI 可重写草稿；邮箱自动同步待接服务，当前手动录入", "邮箱服务配置（可选）", "录入邮件后点 AI 重写回复草稿", "第一期", "email"],
    ["信息采集任务与来源配置", "已真实可用", "品类不写死、国家语言、公司类型、六类来源、定时计划", "老板建任务", "任务与来源真实保存", "第一期", "collect"],
    ["采集结果验真去重筛决策人", "已真实可用", "决策人识别、业务员排除、多来源评分、去重、送线索池", "导入公开渠道结果", "导入后决策人/排除/重复自动分开", "第一期", "collect"],
    ["机器人引流规则与追踪", "已真实可用", "六类触发、钩子物料、专属追踪码/链接、分流去向、限频停止条件", "老板建规则放链接", "登记触发自动生成跟进并计数转化", "第一期", "robot"],
    ["销售跟进序列", "已真实可用", "节奏/渠道/话术版本/停止条件真实保存", "老板定跟进节奏", "序列推进进入今日清单", "第一期", "robot"],
    ["谈单状态机与转人工", "已真实可用", "新线索到已成交八阶段，执行日志全程记录", "逐项确认执行", "阶段流转与转人工可查", "第一期", "robot"],
    ["自动回复与引流总控（开关/模式/熔断）", "手动可用", "总开关+每平台/账号/品类独立开关、七类动作四种模式、评论分级、九种引流方式、邮件合规、限频随机间隔夜间暂停与验证码/警告熔断均真实保存并可模拟效果；未接通渠道全自动只排队标注待接通，不冒充已发", "老板设开关与模式", "改开关保存刷新不丢，模拟器算出最终处理方式", "第一期", "automation"],
    ["机器人每日工作清单", "已真实可用", "到期线索/转人工/邮件/引流巡检/序列自动汇总去重", "每天点生成", "今日清单生成且不重复", "第一期", "robot"],
    ["AI 选题与文案生成", "已真实可用", "整套文案/脚本/分镜生成保存素材库，系统内置 AI 可再润色不用填 Key，发布前人工确认", "老板录真实商品资料并确认敏感内容", "生成文案后点 AI 润色", "第一期", "creative"],
    ["Muse 创作通道（本人制作，首选）", "手动可用", "已接通为首选生成服务商：文案/图片/视频可指派 Muse，状态待 Muse 制作→制作中→待上传结果→已完成；但没有可供商家软件自动调用的 Muse 官方接口，Hu 个人使用由 Muse 本人制作交付，卖给商家需官方接口或替换其他服务商", "老板在 Muse 对话发商品图和要求，制作发回后上传结果", "指派任务→复制任务单去对话→上传 Muse 交付文件→自动关联商品文案→送发布队列", "第一期", "creative"],
    ["AI 商品图生成", "已真实可用", "系统内置 AI 可直接生宣传图存回素材库；精修图仍可指派 Muse 本人制作，发布前核对实物", "选商品生成图片任务", "点 AI 直接生图→核对→送发布队列", "第一期", "creative"],
    ["AI 短视频（文生/图生视频）", "手动可用", "首选 Muse 本人制作广告视频已接通（提示词/分镜/任务单齐备）；其他视频生成服务商未配置时停在待配置接口，不冒充自动生成", "老板发商品图和要求给 Muse，或配置视频生成服务商", "视频任务指派 Muse→对话制作→上传交付→一键送发布队列", "第一期", "creative"],
    ["多平台自动发布", "待官方审核", "接口未授权，当前手动发布", "老板逐平台审核", "到排期自动发出并回填链接", "第二期", "publish"],
    ["评论互动（自动回复评论）", "待官方审核", "评论接口/设备未接", "平台审核或设备", "新评论进收件箱并可回复", "第二期", "chat"],
    ["账号健康巡检", "手动可用", "可记录正常/警告/限流/封禁风险并自动通知；平台自动检测警告需接口或设备", "老板人工巡检各账号", "标为风险后通知中心出现提醒", "第一期", "channels"],
  ]},
  { group: "演示版54项 · 获客线索", rows: [
    ["线索录入与导入", "已真实可用", "无", "老板提供名单/导入", "导入后逐条保存不丢", "第一期", "leads"],
    ["决策人识别评分", "已真实可用", "无；老板/采购优先", "线索填职位", "决策人高分排前", "第一期", "leads"],
    ["业务员/前台排除", "已真实可用", "无", "线索填职位", "业务员被标不联系", "第一期", "leads"],
    ["按品类/国家/语言分批跟进", "已真实可用", "无", "线索填品类国家语言", "批次筛选与到期提醒可用", "第一期", "leads"],
    ["每日扫描公开渠道找决策人", "已真实可用", "系统内置联网搜索已接通，AI 只抄公开原文联系方式不编造；联系方式完整度取决于公开页面", "建采集任务填关键词国家", "建任务→运行扫描→决策人入线索池分批", "第一期", "collect"],
    ["线索自动触达与跟进", "手动可用", "机器人销售序列、每日工作清单、谈单状态机已就绪；对外发送待平台接口/设备授权，当前话术备好待人工确认", "平台接口审核或设备", "生成今日清单→按序列话术跟进→阶段流转", "第一期", "robot"],
  ]},
  { group: "演示版54项 · 订单财务推广", rows: [
    ["订单管理", "已真实可用", "咨询成交后建单，付款自动扣库存记财务；店铺订单自动同步待店铺接口", "成交后建单", "建单→付款→发货→完成全程可查", "第一期", "orders"],
    ["售后与退款处理", "已真实可用", "售后工单关联订单，完成退款自动记财务、全额退款订单自动标已退款", "填售后政策与退款规则", "建工单→处理→完成闭环", "第一期", "orders"],
    ["财务对账", "已真实可用", "订单/售后自动记账，应收实收差异提醒，按月导出；银行/支付渠道自动同步未接", "财务补录支出并核对实收", "付款后财务自动多一笔收入", "第一期", "finance"],
    ["广告投放管理", "手动可用", "回填花费曝光点击转化收入，自动算 CTR/CPC/获客成本/ROAS；广告账户自动同步待授权", "从广告后台回填数据", "回填后投产比自动算出", "第一期", "ads"],
    ["独立站推广", "手动可用", "推广链接带追踪码统计点击转化收入；独立站商品/订单自动同步待店铺接口", "填独立站/落地页链接", "复制带追踪码链接投放并登记转化", "第一期", "ads"],
    ["邮件营销/群发", "待用户资料", "邮件中心已就绪：联系人订阅/退订、分组、模板、群发队列、合规检查、打开点击回复统计；未配置发送服务商停在待配置", "老板配置邮件发送服务商（Key放环境变量）+已订阅名单", "建活动→合规检查→入队→回执标记已发送→导入数据", "第一期", "email"],
  ]},
  { group: "演示版54项 · Agent与通知", rows: [
    ["Agent 任务：模板/审批/重试/联动", "手动可用", "模板拆解、指派、优先级、截止、重复、审批、失败重试、结果链接、联动机器人/创作/发布均真实保存；对外自动执行仍待平台审核或设备", "老板定目标并审批敏感动作", "建任务自动拆子任务，状态流转与日志全程记录", "第一期", "tasks"],
    ["多智能体协作（Hermes式核心）", "手动可用", "智能体记忆/技能/规则已接通并注入 AI 回复与文案，任务可拆解指派审批；对外自主多步执行待平台接口/设备", "老板写记忆规则并定目标", "写一条规则后 AI 回复自动遵守", "第一期", "memory"],
    ["定时自动运行", "已真实可用", "每天定时自动运行：机器人清单、采集扫描、异常巡检、日报与通知；也可手动立即运行", "无", "到点自动生成日报，或手动点立即运行", "第一期", "notifications"],
    ["每日汇总自动生成与推送", "手动可用", "日报每天自动生成并推站内通知，可复制发送；邮件/Telegram/WhatsApp 站外推送待发送通道", "保存通知接收方式", "打开通知中心看当日日报", "第一期", "notifications"],
    ["异常通知（站内+站外）", "手动可用", "站内通知已推送转人工/待发货/售后/账号风险；邮件/Telegram/WhatsApp 发送未接通", "老板填接收方式+发送服务", "异常后通知中心有未读提醒", "第一期", "notifications"],
  ]},
  { group: "全自动营销补全14项", rows: [
    ["每日全渠道扫描", "已真实可用", "每日自动运行按计划联网扫描公开渠道，产出决策人结果池；也可手动立即扫描", "建采集任务", "每日运行后结果池有新结果", "第一期", "collect"],
    ["线索真实性核验", "已真实可用", "多来源验真评分：官网/企业邮箱/电话/来源链接/多来源交叉，去重判重", "导入时带来源链接", "假信息低分、重复被标记、决策人高分", "第一期", "collect"],
    ["决策人分批触达", "手动可用", "分批+销售序列+机器人每日清单已就绪；发送待通道授权", "发送通道授权", "按批次生成跟进工作项并记录阶段", "第一期", "robot"],
    ["评论区互动获客", "手动可用", "引流规则（评论关键词→私信分流、钩子物料、追踪链接、限频）已就绪；自动监听评论待平台接口/设备", "平台审核或设备", "登记触发→生成跟进工作项→转化统计", "第一期", "robot"],
    ["私信自动回复", "待官方审核", "消息接口未授权", "平台审核或设备", "私信自动草稿/发送", "第二期", "chat"],
    ["AI 选题与标题文案", "手动可用", "创作智能体生成多套标题/正文/话题/封面字/口播稿，素材一键适配多平台进发布队列", "老板确认敏感内容", "一键生成并送多平台发布队列", "第一期", "creative"],
    ["AI 商品图与封面", "手动可用", "首选 Muse 本人制作：生图提示词+指派+上传交付已接通；其他服务商作降级待配置", "老板发商品图给 Muse 或配生成服务商 Key", "Muse 交付/上传封面后送发布队列", "第一期", "creative"],
    ["AI 短视频生成", "手动可用", "首选 Muse 本人制作广告视频：提示词+分镜+任务单+上传交付已接通；其他服务商作降级待配置", "老板发商品图要求给 Muse 或配生成服务商 Key", "Muse 交付/上传视频后送发布队列", "第一期", "creative"],
    ["多平台自动发布", "待官方审核", "当前手动发布确认", "逐平台审核", "排期到点自动发布", "第二期", "publish"],
    ["账号健康与限频巡检", "手动可用", "巡检状态可记录，风险自动通知并在汇总告警；自动检测平台警告待接口/设备", "人工巡检账号", "标限流后通知中心提醒", "第一期", "channels"],
    ["线索自动跟进提醒", "手动可用", "到期提醒在汇总页，站外推送未接", "通知渠道", "到期线索自动提醒", "第一期", "leads"],
    ["订单售后闭环", "已真实可用", "咨询→订单→付款扣库存→发货→售后退款记财务全闭环", "成交建单", "走完一单全流程数据一致", "第一期", "orders"],
    ["数据复盘报表", "已真实可用", "获客漏斗、按品类/平台复盘、经营总览、复盘报告一键复制", "真实运营数据", "打开数据复盘看漏斗与品类收入", "第一期", "analytics"],
    ["异常告警与每日推送", "手动可用", "站内通知与日报已自动推送；站外发送通道待接", "保存接收方式", "每天打开通知中心看日报告警", "第一期", "notifications"],
  ]},
  { group: "纯网页版P0八项", rows: [
    ["P0-1 商品新增编辑删除上下架", "已真实可用", "无", "老板录商品", "全流程刷新不丢", "第一期", "products"],
    ["P0-2 多图上传封面排序压缩", "已真实可用", "无", "老板传图", "手机拍照上传自动压缩", "第一期", "products"],
    ["P0-3 可自定义行业类目", "已真实可用", "无写死逻辑", "老板建类目", "任意新品类全系统适配", "第一期", "products"],
    ["P0-4 多商品匹配防报错价", "已真实可用", "无", "商品填属性", "问红色婚鞋不报金色款", "第一期", "chat"],
    ["P0-5 尺码与价格区分", "已真实可用", "无", "规格填尺码范围", "38码不当38元", "第一期", "chat"],
    ["P0-6 客服会话工作台", "手动可用", "收件箱/档案/人工接管已就绪，平台消息需手动录入", "平台接口或设备", "粘贴消息生成草稿并确认", "第一期", "chat"],
    ["P0-7 员工账号改密停用权限", "已真实可用", "无；真登录服务端校验", "老板开通账号", "停用后立即登不进", "第一期", "members"],
    ["P0-8 数据层备份与大小限制", "已真实可用", "云端自动备份未做", "老板定期导出", "图片限大小、数据可导出", "第一期", "members"],
  ]},
  { group: "本轮补全 · 全功能可用", rows: [
    ["系统内置 AI（回复/文案/生图/邮件）", "已真实可用", "不用填 Key；视频仍指派 Muse 本人制作或外部服务商", "录真实商品资料", "四处 AI 按钮都能生成并保存", "第一期", "creative"],
    ["订单售后财务联动", "已真实可用", "付款扣库存记收入、退款恢复记支出、底价拦截", "成交建单", "走完一单库存财务自动对上", "第一期", "orders"],
    ["广告与推广链接", "手动可用", "回填数据算投产比，追踪码分渠道；账户自动同步待授权", "回填广告数据", "ROAS 与转化率自动算出", "第一期", "ads"],
    ["数据复盘与全局搜索", "已真实可用", "漏斗/品类/平台复盘，顶部搜商品客户线索订单素材", "真实数据", "搜一个客户名能直达", "第一期", "analytics"],
    ["通知中心与每日自动化", "已真实可用", "每天定时生成清单/扫描/巡检/日报/通知，可手动立即运行", "无", "点立即运行后通知中心有日报", "第一期", "notifications"],
    ["智能体记忆技能", "已真实可用", "记忆规则自动注入 AI 回复、文案、邮件草稿", "老板写规则", "写规则后生成回复看是否遵守", "第一期", "memory"],
    ["完整流水线老板工作台", "已真实可用", "12 步流水线状态与下一步按钮，异常待办集中点直达处理页", "录真实数据", "工作台看流水线和待办并逐项处理", "第一期", "summary"],
    ["模块间数据自动带入", "已真实可用", "商品带入创作/发布/订单，客户带入订单/售后，订单带入财务/售后，线索转客户，评论私信进收件箱", "无", "点各页下一步按钮看表单已预填", "第一期", "summary"],
    ["快捷新建与成功后引导", "已真实可用", "顶部快捷新建 12 项，操作成功后按流水线给出下一步入口", "无", "点快捷新建和成功提示的下一步", "第一期", "summary"],
    ["客户分层与复购", "已真实可用", "按已付订单与消费自动分高价值/复购/沉睡，一键生成复购跟进工作项", "客户成交建单", "数据复盘看分层并生成跟进", "第一期", "analytics"],
    ["全自动工作流引擎", "已真实可用", "状态机/自动推进/失败重试限次间隔/超时转人工/完成校验/全程日志；平台未接通停待连接不假装完成", "启动流水线", "启动商品上新看自动生成素材并停在人工确认", "第一期", "workflow"],
    ["数据监控中心", "手动可用", "每平台每账号粉丝/新增/播放/互动/私信/线索/订单/收入/转化，日周月趋势环比、内容排行、掉粉与互动骤降预警；官方接口自动同步待授权，手动录入与 CSV 导入已可用，来源标注", "每天录入或导入", "录两天数据看涨粉与环比，日报带粉丝增长", "第一期", "monitor"],
    ["全站按钮审计", "已真实可用", "262+ 按钮中文标注、点击有反馈或直达、禁用说明原因、无死按钮；手机端全局搜索入口已补", "无", "逐页点按钮都有反应，禁用按钮悬停看原因", "第一期", "summary"],
  ]},
  { group: "16个平台接入状态", rows: [
    ["TikTok", "待官方审核", "可登记账号/入队；自动发布私信等 Content Posting 等接口审核", "老板账号类型与注册国家", "审核通过后自动发布", "第二期", "channels"],
    ["抖音", "待官方审核", "可登记/入队；开放平台能力逐项申请", "企业资质", "授权后自动发布", "第二期", "channels"],
    ["快手", "待官方审核", "可登记/入队；开放平台审核", "开发者资质", "授权后自动发布", "第二期", "channels"],
    ["小红书", "手动可用", "无通用自动发布/私信接口，人工或浏览器辅助", "老板自己登录", "手动发布后回填链接", "第一期", "channels"],
    ["微信（公众号/企业微信）", "待官方审核", "公众号/企业微信接口需主体认证；个人微信禁止外挂", "主体认证资料", "客服消息接口接通", "第二期", "channels"],
    ["Instagram", "待官方审核", "Graph API 需 Meta 应用审核", "专业账号+主页绑定", "授权后发布与私信", "第二期", "channels"],
    ["Facebook", "待官方审核", "Graph/Messenger 权限审核", "主页管理员授权", "授权后发布与消息", "第二期", "channels"],
    ["WhatsApp", "待官方审核", "Business Platform 需企业验证与模板审核", "企业验证+专用号码", "模板消息合规发送", "第二期", "channels"],
    ["YouTube", "待官方审核", "Data API 配额与应用审核", "Google 开发者项目", "授权后自动上传", "第二期", "channels"],
    ["Pinterest", "待官方审核", "API 应用审核", "商业账号", "授权后自动发 Pin", "第二期", "channels"],
    ["X", "待官方审核", "API 付费层级与限额", "开发者账号与预算", "授权后自动发帖", "第二期", "channels"],
    ["Telegram", "待用户资料", "Bot API 免审核，等机器人 Token", "老板建 Bot 提供 Token（放安全位置）", "机器人自动发频道/客服", "第二期", "channels"],
    ["LinkedIn", "手动可用", "个人自动化能力极有限，人工运营主页", "老板自己登录", "手动发布回填", "第一期", "channels"],
    ["微博", "待官方审核", "开放平台认证与应用审核", "开发者认证", "授权后自动发博", "第二期", "channels"],
    ["B站", "手动可用", "普通 UP 主人工投稿为主", "老板自己登录", "手动投稿回填", "第一期", "channels"],
    ["Threads", "待官方审核", "Meta Threads API 审核", "绑定 Instagram 授权", "授权后自动发布", "第二期", "channels"],
  ]},
];
const FEATURES: FeatureRow[] = FEATURE_GROUPS.flatMap((g) =>
  g.rows.map(([name, status, missing, who, accept, phase, view]) =>
    ({ group: g.group, name, status, missing, who, accept, phase, view })));
const STATUS_ORDER: FeatureStatus[] = ["已真实可用", "手动可用", "待官方审核", "待设备", "待用户资料", "未做"];

function StatusView({ data, go }: { data: State; go: Go }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [phaseFilter, setPhaseFilter] = useState("");
  const tone = (x: FeatureStatus) =>
    x === "已真实可用" ? "green" as const : x === "手动可用" ? "blue" as const
    : x === "未做" ? "red" as const : "amber" as const;
  const list = FEATURES.filter((f) =>
    (!statusFilter || f.status === statusFilter) &&
    (!groupFilter || f.group === groupFilter) &&
    (!phaseFilter || f.phase === phaseFilter) &&
    (!search || `${f.name}${f.group}${f.missing}${f.who}`.toLowerCase().includes(search.toLowerCase())));
  const count = (x: FeatureStatus) => FEATURES.filter((f) => f.status === x).length;
  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-[var(--dim)]">
        全部功能逐项列在这里：演示版 54 项、全自动营销补全 14 项、纯网页 P0 八项、本轮补全、16 个平台，共 <b>{FEATURES.length} 项</b>。
        状态按六档如实标注——登记和手动操作不算自动接通；系统内能真跑的标「已真实可用」，还等平台审核、设备或你的资料的如实标明，不冒充。
        当前真实数据：品类 {data.summary.categoryCount}、商品 {data.summary.productCount}、客户 {data.summary.customerCount}、
        线索 {data.summary.leadCount}、启用平台 {data.summary.platformCount}、已绑定账号 {data.summary.platformAccountCount}。
      </p>
      <div className="flex flex-wrap gap-2">
        {STATUS_ORDER.map((x) => (
          <button key={x} type="button" aria-pressed={statusFilter === x}
            className={statusFilter === x ? btnCls : ghostCls}
            onClick={() => setStatusFilter(statusFilter === x ? "" : x)}>
            {x} {count(x)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-44 flex-1">
          <Search size={15} className="absolute left-2.5 top-2.5 text-[var(--dim)]" />
          <input aria-label="搜索功能清单" className={`${inputCls} pl-8`} placeholder="搜索功能 / 缺什么 / 需要谁"
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select aria-label="按分组筛选清单" className="min-h-9 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
          value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
          <option value="">全部分组</option>
          {FEATURE_GROUPS.map((g) => <option key={g.group} value={g.group}>{g.group}（{g.rows.length}）</option>)}
        </select>
        <select aria-label="按期次筛选清单" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
          value={phaseFilter} onChange={(e) => setPhaseFilter(e.target.value)}>
          <option value="">全部期次</option>
          {["第一期", "第二期", "第三期"].map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>
      <p className="text-sm text-[var(--dim)]">当前显示 {list.length} / {FEATURES.length} 项</p>
      {list.length === 0 ? (
        <Empty title="没有符合条件的功能" desc="换个关键词或筛选条件试试。" />
      ) : (
        <section className={cardCls}>
          <ul className="divide-y divide-[var(--border)]">
            {list.map((f) => (
              <li key={`${f.group}-${f.name}`} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{f.name}</p>
                  <Badge text={f.status} tone={tone(f.status)} />
                  <Badge text={f.phase} />
                  <span className="text-xs text-[var(--dim)]">{f.group}</span>
                  {f.view && (
                    <button type="button" className="ml-auto text-sm text-[var(--accent)] underline" onClick={() => go(f.view as ViewKey)}>
                      去核对
                    </button>
                  )}
                </div>
                <p className="mt-1 text-sm text-[var(--dim)]"><b className="text-[var(--text)]">还缺：</b>{f.missing}</p>
                <p className="text-sm text-[var(--dim)]"><b className="text-[var(--text)]">需要谁：</b>{f.who}</p>
                <p className="text-sm text-[var(--dim)]"><b className="text-[var(--text)]">验收：</b>{f.accept}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className={cardCls}>
        <h2 className="sec-title mb-2">修复顺序（按审计）</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm leading-6">
          <li><b>本轮已补</b>：系统内置 AI 接通（回复/文案润色/生图/邮件草稿不用填 Key）、联网采集真扫描、订单售后财务联动、广告推广、数据复盘、通知中心与每日自动运行、账号健康巡检、智能体记忆、全局搜索。</li>
          <li><b>下一步</b>：录入真实商品和客户跑通第一单；配置邮件发送服务与站外通知通道；逐平台申请官方接口。</li>
          <li><b>再下一步</b>：逐平台申请官方接口、接 Ego/真机设备，跑通一个渠道咨询到订单闭环。</li>
          <li><b>第三期</b>：多商家可售版本，每位用户填自己的 AI Key 多 Key 轮换，商家隔离与套餐支付。</li>
        </ol>
      </section>
    </div>
  );
}
