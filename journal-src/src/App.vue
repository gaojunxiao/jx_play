<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { NButton, NConfigProvider, NDatePicker, NInput, NInputNumber, NSelect, darkTheme } from "naive-ui";

import OverviewParticles from "./OverviewParticles.vue";
import { example, importSnapshot, parseClosedTrades } from "./local-data.js";

const sections = [
  { id: "overview", label: "总览", icon: "◫", hint: "账户表现与风险概览" },
  { id: "challenge", label: "挑战计划", icon: "◎", hint: "目标进度与阶段节奏" },
  {
    id: "vault",
    label: "利润金库",
    icon: "▣",
    hint: "现货持仓与利润分配",
  },
  { id: "trades", label: "交易记录", icon: "⇄", hint: "平仓记录与执行复盘" },
  { id: "review", label: "复盘分析", icon: "⌁", hint: "交易质量与执行复盘" },
];
const active = ref(
  sections.find(({ id }) => id === new URLSearchParams(location.search).get("tab"))?.id ?? "overview",
);
const journal = ref(null);
const challenge = ref(null);
const challengeDraft = ref({ startCapital: 0, targetCapital: 0, startedAt: null });
const vault = ref(null);
const demo = ref(true);
const pasted = ref("");
const sourceOptions = [
  "自己开单",
  "KOL 舒琴",
  "KOL 三马",
  "KOL mansoor",
  "KOL 陈哥",
  "KOL 峰哥",
  "KOL titan",
  "KOL gauls",
  "KOL raizelxbt",
  "KOL soul",
];
const legacySourceOptions = Array.from(
  { length: 9 },
  (_, i) => `外部来源 ${i + 1}`,
);
const setupOptions = [
  "1H 顺势回抽",
  "15m 突破回踩",
  "关键位反转",
  "流动性扫单后反转",
  "区间边缘交易",
  "结构延续 / 二次入场",
  "非计划 / 追单",
];
const exitOptions = [
  "到止盈",
  "提前止盈",
  "移动止损",
  "保本退出",
  "结构失效",
  "时间止损",
  "硬止损",
  "主观犹豫 / 未按计划",
];
const toOptions = (values) => values.map((value) => ({ label: value, value }));
const sourceSelectOptions = computed(() => toOptions(sourceOptions));
const setupSelectOptions = [
  { label: "待补充", value: "" },
  ...toOptions(setupOptions),
];
const exitSelectOptions = [
  { label: "待补充", value: "" },
  ...toOptions(exitOptions),
];
const planSelectOptions = [
  { label: "待补充", value: "" },
  { label: "是", value: "是" },
  { label: "否", value: "否" },
];
const naiveTheme = darkTheme;
const naiveThemeOverrides = {
  common: {
    primaryColor: "#60d9b0",
    primaryColorHover: "#7ae6c5",
    primaryColorPressed: "#46bd98",
    borderRadius: "8px",
    fontSize: "12px",
    inputColor: "#0b1b29",
    inputColorFocus: "#0d2131",
    inputBorder: "1px solid #2b4052",
    inputBorderHover: "1px solid #4d7b8b",
    inputBorderFocus: "1px solid #60d9b0",
    textColorBase: "#e8eff7",
  },
};
const error = ref("");
const query = ref("");
const direction = ref("全部");
const tradeDates = ref(null);
const trades = computed(() =>
  (journal.value?.trades || []).filter(
    (t) =>
      (!query.value ||
        (t.pair || "").toLowerCase().includes(query.value.toLowerCase())) &&
      (direction.value === "全部" || t.direction === direction.value) &&
      (!tradeDates.value || (beijingDay(t) >= tradeDates.value[0] && beijingDay(t) <= tradeDates.value[1])),
  ),
);
const net = computed(() =>
  (journal.value?.trades || []).reduce((s, t) => s + Number(t.net || 0), 0),
);
const accountSnapshot = computed(() => journal.value?.account || {});
const openPositionPnl = computed(() =>
  (journal.value?.openPositions || []).reduce((sum, position) => sum + Number(position.unrealized ?? 0), 0),
);
const transferIn = computed(() =>
  (journal.value?.transfers || [])
    .filter((t) => t.type === "in")
    .reduce((s, t) => s + Number(t.amount || 0), 0),
);
const transferOut = computed(() =>
  (journal.value?.transfers || [])
    .filter((t) => t.type === "out")
    .reduce((s, t) => s + Number(t.amount || 0), 0),
);
const netCapital = computed(() => transferIn.value - transferOut.value);
const principal = computed(() =>
  Number(challenge.value?.startCapital || 0) > 0
    ? Number(challenge.value.startCapital)
    : null,
);
const reportStart = computed(
  () =>
    challenge.value?.startedAt ||
    journal.value?.transfers
      ?.map((t) => t.date)
      .sort()
      .at(0)
      ?.slice(0, 10) ||
    journal.value?.trades
      ?.map((t) => t.openedAt)
      .sort()
      .at(0)
      ?.slice(0, 10) ||
    "待设置",
);
const wins = computed(
  () => (journal.value?.trades || []).filter((t) => Number(t.net) > 0).length,
);
const losses = computed(
  () => (journal.value?.trades || []).filter((t) => Number(t.net) < 0).length,
);
const breakeven = computed(
  () => (journal.value?.trades || []).filter((t) => Number(t.net) === 0).length,
);
const winRate = computed(() =>
  wins.value + losses.value
    ? (wins.value / (wins.value + losses.value)) * 100
    : 0,
);
const qualityLabel = computed(() => {
  const total = journal.value?.trades?.length || 0;
  if (total < 5) return "样本不足";
  if (winRate.value >= 50 && reviewStats.value?.planComplete / total >= 0.7) return "稳定";
  return "观察";
});
const beijingDayParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const beijingDay = (trade) => {
  const timestamp = Number(trade.closedAtUnix);
  if (Number.isFinite(timestamp) && timestamp > 0) {
    const parts = Object.fromEntries(
      beijingDayParts
        .formatToParts(new Date(timestamp * 1000))
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, part.value]),
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  return String(trade.closedAt || "未记录日期").slice(0, 10);
};
const dailyPerformance = computed(() => {
  const days = new Map();
  (journal.value?.trades || []).forEach((trade) => {
    const date = beijingDay(trade);
    const item = days.get(date) || { date, net: 0, count: 0, wins: 0, cumulative: 0 };
    const netValue = Number(trade.net || 0);
    item.net += netValue;
    item.count += 1;
    if (netValue > 0) item.wins += 1;
    days.set(date, item);
  });
  const validDates = [...days.keys()].filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  const syncedAt = journal.value?.sync?.lastSyncedAt;
  const syncedDate = syncedAt && !Number.isNaN(new Date(syncedAt).getTime())
    ? Object.fromEntries(
        beijingDayParts
          .formatToParts(new Date(syncedAt))
          .filter((part) => part.type !== "literal")
          .map((part) => [part.type, part.value]),
      )
    : null;
  const endDate = syncedDate ? `${syncedDate.year}-${syncedDate.month}-${syncedDate.day}` : validDates.at(-1);
  if (validDates.length && endDate && endDate >= validDates[0]) {
    for (let cursor = new Date(`${validDates[0]}T00:00:00+08:00`); cursor <= new Date(`${endDate}T00:00:00+08:00`); cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const parts = Object.fromEntries(
        beijingDayParts
          .formatToParts(cursor)
          .filter((part) => part.type !== "literal")
          .map((part) => [part.type, part.value]),
      );
      const date = `${parts.year}-${parts.month}-${parts.day}`;
      if (!days.has(date)) days.set(date, { date, net: 0, count: 0, wins: 0, cumulative: 0 });
    }
  }
  let cumulative = 0;
  return [...days.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((item) => ({ ...item, cumulative: (cumulative += item.net) }));
});
const dailyPerformanceNewestFirst = computed(() => [...dailyPerformance.value].reverse());
const cumulativeChartElement = ref(null);
const dailyChartElement = ref(null);
let cumulativeChart;
let dailyChart;
let chartResizeObserver;
let echartsModule;
let chartModulePromise;
const signedAmount = (value) => `${value >= 0 ? "+" : ""}${Number(value || 0).toFixed(2)}`;
async function loadChartModule() {
  if (echartsModule) return echartsModule;
  chartModulePromise ||= Promise.all([
    import("echarts/core"),
    import("echarts/charts"),
    import("echarts/components"),
    import("echarts/renderers"),
  ]).then(([core, charts, components, renderers]) => {
    core.use([charts.LineChart, charts.BarChart, components.GridComponent, components.TooltipComponent, renderers.CanvasRenderer]);
    echartsModule = core;
    return core;
  });
  return chartModulePromise;
}
function chartTooltip(params) {
  const row = dailyPerformance.value[params[0]?.dataIndex];
  if (!row) return "";
  return `<div class="echarts-tip"><b>${row.date}</b><span>累计收益 <strong class="${row.cumulative >= 0 ? "up" : "down"}">${signedAmount(row.cumulative)} USDT</strong></span><span>当日盈亏 <strong class="${row.net >= 0 ? "up" : "down"}">${signedAmount(row.net)} USDT</strong></span><small>${row.count} 笔 · 胜 ${row.wins} 笔</small></div>`;
}
async function renderCharts() {
  const rows = dailyPerformance.value;
  if (!cumulativeChartElement.value || !dailyChartElement.value) return;
  const echarts = await loadChartModule();
  if (!cumulativeChartElement.value || !dailyChartElement.value) return;
  chartResizeObserver?.observe(cumulativeChartElement.value);
  chartResizeObserver?.observe(dailyChartElement.value);
  cumulativeChart ||= echarts.init(cumulativeChartElement.value, null, { renderer: "canvas" });
  dailyChart ||= echarts.init(dailyChartElement.value, null, { renderer: "canvas" });
  const labels = rows.map((row) => row.date.slice(5));
  const common = {
    animation: false,
    textStyle: { fontFamily: "Manrope, sans-serif" },
    tooltip: { trigger: "axis", confine: true, backgroundColor: "#071b28", borderColor: "#477284", borderWidth: 1, padding: 10, textStyle: { color: "#dceff3", fontSize: 11 }, axisPointer: { type: "line", lineStyle: { color: "#6e9aac", type: "dashed" } }, formatter: chartTooltip },
    grid: { left: 48, right: 20, top: 28, bottom: 30, containLabel: false },
    xAxis: { type: "category", data: labels, boundaryGap: false, axisLine: { lineStyle: { color: "#284052" } }, axisTick: { show: false }, axisLabel: { color: "#8198a8", fontSize: 10, interval: 0 } },
    yAxis: { type: "value", splitNumber: 3, axisLabel: { color: "#8198a8", fontSize: 10, formatter: (value) => `${value >= 0 ? "+" : ""}${Number(value).toFixed(0)}` }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: "#1d3444", type: "dashed" } } },
  };
  cumulativeChart.setOption({ ...common, xAxis: { ...common.xAxis, axisLabel: { ...common.xAxis.axisLabel, interval: rows.length > 9 ? Math.ceil(rows.length / 6) - 1 : 0 } }, series: [{ type: "line", data: rows.map((row) => row.cumulative), smooth: 0.22, showSymbol: true, symbol: "circle", symbolSize: 7, lineStyle: { color: "#60d9b0", width: 3 }, itemStyle: { color: "#60d9b0", borderColor: "#0b2430", borderWidth: 2 }, areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: "rgba(96,217,176,.34)" }, { offset: 1, color: "rgba(96,217,176,.02)" }]) } }] }, true);
  dailyChart.setOption({ ...common, xAxis: { ...common.xAxis, boundaryGap: true, axisLabel: { ...common.xAxis.axisLabel, interval: rows.length > 9 ? Math.ceil(rows.length / 6) - 1 : 0 } }, yAxis: { ...common.yAxis, axisLabel: { ...common.yAxis.axisLabel, formatter: (value) => `${value >= 0 ? "+" : ""}${Number(value).toFixed(0)}` } }, series: [{ type: "bar", data: rows.map((row) => { const profit = row.net >= 0; return { value: row.net, itemStyle: { color: profit ? "#53c9a9" : "#ee7185", borderRadius: profit ? [5, 5, 0, 0] : [0, 0, 5, 5] }, emphasis: { itemStyle: { color: profit ? "#78e5c4" : "#ff98a8" } } }; }), barMaxWidth: 42 }] }, true);
  cumulativeChart.resize();
  dailyChart.resize();
}
const latest = computed(() => journal.value?.trades?.slice(0, 8) || []);
const pairPerformance = computed(() => {
  const pairs = new Map();
  (journal.value?.trades || []).forEach((t) => {
    const name = t.pair || "未识别交易对";
    const row = pairs.get(name) || { name, count: 0, net: 0, wins: 0 };
    row.count++;
    row.net += Number(t.net || 0);
    if (Number(t.net || 0) > 0) row.wins++;
    pairs.set(name, row);
  });
  return [...pairs.values()].sort((a, b) => b.net - a.net).slice(0, 5);
});
const sourceBreakdown = computed(() => {
  const buckets = new Map();
  (journal.value?.trades || []).forEach((t) => {
    const raw = journal.value?.sources?.[t.id] || "";
    const name = sourceLabel(raw);
    const row = buckets.get(name) || { name, count: 0 };
    row.count++;
    buckets.set(name, row);
  });
  return [...buckets.values()].sort((a, b) => b.count - a.count);
});
const reviewStats = computed(() => {
  const items = journal.value?.trades || [];
  const sourceComplete = items.filter((t) => Boolean(journal.value?.sources?.[t.id])).length;
  const modelComplete = items.filter((t) => Boolean(reviewFor(t).setup)).length;
  const exitComplete = items.filter((t) => Boolean(reviewFor(t).exitReason)).length;
  const planComplete = items.filter((t) => ["是", "否"].includes(reviewFor(t).followedPlan)).length;
  const annotated = items.filter((t) => {
    const r = reviewFor(t);
    return Boolean(journal.value?.sources?.[t.id]) && Boolean(r.setup) && Boolean(r.exitReason) && ["是", "否"].includes(r.followedPlan);
  });
  const unplanned = items.filter((t) => reviewFor(t).followedPlan === "否");
  const models = new Map();
  items.forEach((t) => {
    const setup = reviewFor(t).setup;
    if (!setup) return;
    const row = models.get(setup) || { name: setup, count: 0, net: 0, wins: 0 };
    row.count++;
    row.net += Number(t.net || 0);
    if (Number(t.net) > 0) row.wins++;
    models.set(setup, row);
  });
  const withExit = items.filter((t) => reviewFor(t).exitReason).length;
  const planned = items.filter(
    (t) => reviewFor(t).followedPlan === "是",
  ).length;
  return {
    annotated: annotated.length,
    sourceComplete,
    modelComplete,
    exitComplete,
    planComplete,
    withExit,
    planned,
    unplanned,
    models: [...models.values()].sort((a, b) => b.net - a.net),
    highLeverage: items.filter((t) => Number(t.leverage || 0) > 50).length,
    giveback: items.filter(
      (t) => Number(t.confirmedMfe ?? NaN) > 0 && Number(t.net || 0) < 0,
    ).length,
  };
});
const sourceLabel = (value) => {
  if (value === "自己开单") return "自己信号";
  if (legacySourceOptions.includes(value)) return "待分类";
  return value || "待分类";
};
const dayLabel = computed(() =>
  new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    timeZone: "Asia/Shanghai",
  }).format(new Date()),
);
function resetExample() {
  useSnapshot(importSnapshot(structuredClone(example)), true);
}
function useSnapshot(snapshot, isDemo = false) {
  journal.value = snapshot.journal;
  vault.value = snapshot.vault;
  challenge.value = snapshot.challenge;
  challengeDraft.value = {
    startCapital: Number(challenge.value.startCapital || 0),
    targetCapital: Number(challenge.value.targetCapital || 0),
    startedAt: challenge.value.startedAt ? Date.parse(challenge.value.startedAt + "T00:00:00+08:00") : null,
  };
  demo.value = isDemo;
  error.value = "";
}
async function openFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  try { useSnapshot(importSnapshot(JSON.parse(await file.text()))); }
  catch (cause) { error.value = cause.message; }
  finally { event.target.value = ""; }
}
function openPasted() {
  try { useSnapshot(parseClosedTrades(pasted.value)); pasted.value = ""; }
  catch (cause) { error.value = cause.message; }
}
function exportSnapshot() {
  downloadFile("gate-ledger-snapshot.json", "application/json", JSON.stringify({
    journal: journal.value, vault: vault.value, challenge: challenge.value,
  }, null, 2));
}
function switchSection(id) {
  active.value = id;
  const url = new URL(location.href);
  url.searchParams.set("tab", id);
  history.replaceState(null, "", url);
}
function saveSource(trade, value) {
  journal.value.sources = { ...journal.value.sources, [trade.id]: value || "" };
}
function reviewFor(trade) {
  return (
    journal.value?.reviews?.[trade.noteKey] ||
    journal.value?.reviews?.[trade.id] ||
    {}
  );
}
function saveReview(trade, field, value) {
  const key = trade.noteKey || trade.id;
  journal.value.reviews = {
    ...journal.value.reviews,
    [key]: { ...reviewFor(trade), [field]: value || null },
  };
}
function saveChallenge() {
  const { startCapital, targetCapital, startedAt } = challengeDraft.value;
  challenge.value = {
    startCapital: Number(startCapital || 0),
    targetCapital: Number(targetCapital || 0),
    startedAt: startedAt ? beijingDay({ closedAtUnix: startedAt / 1000 }) : "",
  };
}
function reviewExportRows() {
  return (journal.value?.trades || []).map((trade) => {
    const review = reviewFor(trade);
    return {
      id: trade.id,
      pair: trade.pair,
      direction: trade.direction,
      openedAt: trade.openedAt,
      closedAt: trade.closedAt,
      openedAtUnix: trade.openedAtUnix,
      closedAtUnix: trade.closedAtUnix,
      netUsdt: Number(trade.net || 0),
      realizedUsdt: Number(trade.realized ?? trade.net ?? 0),
      leverage: trade.leverage,
      quantity: trade.quantity,
      entry: trade.entry,
      exit: trade.exit,
      duration: trade.duration,
      source: journal.value?.sources?.[trade.id] || journal.value?.sources?.[trade.noteKey] || "",
      setup: review.setup || "",
      exitReason: review.exitReason || "",
      followedPlan: review.followedPlan || "",
      initialTp: review.initialTp ?? trade.tp ?? null,
      initialSl: review.initialSl ?? trade.sl ?? null,
      mfe: trade.mfe ?? null,
      confirmedMfe: trade.confirmedMfe ?? null,
      mae: trade.mae ?? null,
      mfeStatus: trade.mfeStatus || "",
      maeStatus: trade.maeStatus || "",
      mfeMethod: trade.mfeMethod || "",
    };
  });
}
function downloadReviewExport(format) {
  const rows = reviewExportRows();
  const generatedAt = new Date().toISOString();
  const summary = {
    generatedAt,
    timezone: "Asia/Shanghai",
    totalTrades: rows.length,
    netUsdt: rows.reduce((sum, row) => sum + row.netUsdt, 0),
    wins: rows.filter((row) => row.netUsdt > 0).length,
    losses: rows.filter((row) => row.netUsdt < 0).length,
    breakeven: rows.filter((row) => row.netUsdt === 0).length,
    reviewCoverage: rows.filter((row) => row.source && row.setup && row.exitReason && ["是", "否"].includes(row.followedPlan)).length,
    missingMfe: rows.filter((row) => row.confirmedMfe == null).length,
  };
  let body;
  let extension;
  let mime;
  if (format === "json") {
    body = JSON.stringify({ summary, trades: rows, modelStats: reviewStats.value.models, dataNotes: ["confirmedMfe 为空表示没有足够的已确认 15 分钟收盘样本。", "所有时间均按 Asia/Shanghai 展示。"] }, null, 2);
    extension = "json";
    mime = "application/json;charset=utf-8";
  } else {
    const columns = ["交易ID", "交易对", "方向", "开仓时间", "平仓时间", "净盈亏(USDT)", "来源", "交易模型", "退出逻辑", "按计划", "入场价", "出场价", "杠杆", "数量", "最大MFE", "确认MFE", "MAE", "MFE状态", "MAE状态"];
    const escape = (value) => String(value ?? "").replaceAll("|", "\\|").replaceAll("\n", " ");
    body = `# Gate Ledger 交易复盘数据\n\n- 导出时间：${generatedAt}\n- 时区：Asia/Shanghai\n- 交易总数：${summary.totalTrades}\n- 累计净盈亏：${summary.netUsdt.toFixed(2)} USDT\n- 盈利 / 亏损 / 平局：${summary.wins} / ${summary.losses} / ${summary.breakeven}\n- 核心复盘完成：${summary.reviewCoverage}/${summary.totalTrades}\n- 缺少确认 MFE：${summary.missingMfe} 笔\n\n## 交易明细\n\n| ${columns.join(" | ")} |\n| ${columns.map(() => "---").join(" | ")} |\n${rows.map((row) => `| ${[row.id, row.pair, row.direction, row.openedAt, row.closedAt, row.netUsdt.toFixed(2), row.source, row.setup, row.exitReason, row.followedPlan, row.entry, row.exit, row.leverage, row.quantity, row.mfe, row.confirmedMfe, row.mae, row.mfeStatus, row.maeStatus].map(escape).join(" | ")} |`).join("\n")}\n\n## 数据说明\n\n- confirmedMfe 为空表示没有足够的已确认 15 分钟收盘样本。\n- 最大 MFE 与 MAE 是复盘证据，不等于实际止盈或止损成交。\n- 请基于以上事实分析，不要补猜缺失字段。\n`;
    extension = "md";
    mime = "text/markdown;charset=utf-8";
  }
  downloadFile(`gate-ledger-review-${new Date().toISOString().slice(0, 10)}.${extension}`, mime, body);
}
function downloadFile(name, mime, body) {
  const url = URL.createObjectURL(new Blob([body], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
resetExample();
onMounted(() => {
  chartResizeObserver = new ResizeObserver(() => { cumulativeChart?.resize(); dailyChart?.resize(); });
  renderCharts();
});
watch([dailyPerformance, active], async ([, section]) => {
  if (section !== "overview") {
    cumulativeChart?.dispose();
    dailyChart?.dispose();
    cumulativeChart = undefined;
    dailyChart = undefined;
    return;
  }
  await nextTick();
  renderCharts();
}, { deep: true });
onUnmounted(() => {
  chartResizeObserver?.disconnect();
  cumulativeChart?.dispose();
  dailyChart?.dispose();
});
</script>

<template>
  <n-config-provider :theme="naiveTheme" :theme-overrides="naiveThemeOverrides">
    <div class="shell">
      <aside class="sidebar">
        <a class="brand" href="./" aria-label="Gate Ledger 首页"
          ><span class="brand-mark">G</span
          ><span><b>GATE LEDGER</b><small>TRADING JOURNAL</small></span></a
        >
        <p class="nav-caption">工作区</p>
        <nav aria-label="主导航">
          <button
            v-for="item in sections"
            :key="item.id"
            class="nav-item"
            :class="{ selected: active === item.id }"
            @click="switchSection(item.id)"
          >
            <span class="nav-icon" aria-hidden="true">{{ item.icon }}</span
            ><span>{{ item.label }}</span
            >
          </button>
        </nav>
        <div class="side-bottom">
          <a class="quiet-button" href="../">返回我的一角</a>
        </div>
      </aside>
      <main>
        <header class="topbar">
          <div>
            <span class="crumb"
              >TRADING JOURNAL <i>/</i>
              {{ sections.find((s) => s.id === active)?.label }}</span
            >
            <h1>{{ sections.find((s) => s.id === active)?.label }}</h1>
          </div>
          <div class="top-meta">
            <span class="live-status">{{ demo ? "示例数据" : "本地数据" }} · API 已关闭</span>
            <span class="today">{{ dayLabel }} · 北京时间</span>
          </div>
        </header>
        <div class="content">
          <details class="panel snapshot-tools">
            <summary>导入与备份</summary>
            <p>支持旧版复盘 JSON、日志快照和合约平仓文本。数据保留在当前页面，刷新前请导出备份。</p>
            <div class="snapshot-actions">
              <label>导入 JSON <input type="file" accept=".json,application/json" @change="openFile"></label>
              <n-button @click="exportSnapshot">导出完整快照</n-button>
              <n-button v-if="!demo" @click="resetExample">载入示例</n-button>
            </div>
            <n-input v-model:value="pasted" type="textarea" placeholder="粘贴合约平仓记录" aria-label="合约平仓记录" />
            <n-button secondary @click="openPasted">导入文本</n-button>
          </details>
          <div v-if="error" class="alert" role="alert">
            <b>导入失败</b><span>{{ error }}</span
            ><button @click="error = ''" aria-label="关闭">×</button>
          </div>
          <template v-if="active === 'overview'">
            <section class="welcome">
              <OverviewParticles />
              <div>
                <p class="eyebrow">历史交易 / TRADE OVERVIEW</p>
                <h2>交易表现总览</h2>
                <p>
                  本金只按挑战起始资金统计；合约与资金账户间的来回划转不会改变本金口径。
                </p>
              </div>
              <div class="period">
                统计起点 <b>{{ reportStart }}</b>
              </div>
            </section>
            <section class="metric-grid">
              <article class="metric-card primary-metric">
                <span>累计净收益 <small>REALIZED NET</small></span
                ><strong :class="net >= 0 ? 'positive' : 'negative'"
                  >{{ net >= 0 ? "+" : "" }}{{ net.toFixed(2)
                  }}<i>USDT</i></strong
                ><small class="metric-foot">仅统计已平仓交易净额</small>
                <small class="metric-foot">累计走势见下方收益曲线</small>
              </article>
              <article class="metric-card">
                <span>交易笔数 <small>COMPLETED</small></span
                ><strong>{{ journal?.trades?.length ?? "—" }}<i>笔</i></strong
                ><small class="metric-foot"
                  >当前持仓
                  {{ journal?.openPositions?.length ?? 0 }} 笔，单独列示</small
                >
                <div class="metric-icon">⇄</div>
              </article>
              <article class="metric-card">
                <span>胜率 <small>WIN RATE</small></span
                ><strong>{{ winRate.toFixed(1) }}<i>%</i></strong
                ><small class="metric-foot"
                  >{{ wins }} 胜 · {{ losses }} 负 · {{ breakeven }} 平</small
                >
                <div class="rate-track">
                  <i :style="{ width: winRate + '%' }"></i>
                </div>
              </article>
              <article class="metric-card">
                <span>挑战起始本金 <small>CHALLENGE PRINCIPAL</small></span
                ><strong>{{ principal == null ? "未设置" : principal.toFixed(2) }}<i v-if="principal != null">USDT</i></strong
                ><small class="metric-foot"
                  >挑战起始本金；账户划转仅作记录：转入 {{ transferIn.toFixed(2) }} · 转出
                  {{ transferOut.toFixed(2) }}</small
                >
                <div class="metric-icon">⇄</div>
              </article>
            </section>
            <section v-if="journal?.account || journal?.openPositions?.length" class="panel open-positions-panel">
              <div class="panel-heading"><div><p class="eyebrow">ACCOUNT SNAPSHOT</p><h3>账户快照与未平仓持仓</h3></div><span class="subtle">快照标记价 · 未实现盈亏不计入累计收益</span></div>
              <div class="live-account-grid">
                <div><span>账户权益</span><b>{{ Number(accountSnapshot.equity || 0).toFixed(2) }} <small>USDT</small></b></div>
                <div><span>账户未实现盈亏</span><b :class="Number(accountSnapshot.unrealizedPnl ?? openPositionPnl) >= 0 ? 'positive' : 'negative'">{{ Number(accountSnapshot.unrealizedPnl ?? openPositionPnl) >= 0 ? '+' : '' }}{{ Number(accountSnapshot.unrealizedPnl ?? openPositionPnl).toFixed(2) }} <small>USDT</small></b></div>
                <div><span>可用保证金</span><b>{{ Number(accountSnapshot.available || 0).toFixed(2) }} <small>USDT</small></b></div>
                <div><span>未平仓数量</span><b>{{ journal?.openPositions?.length || 0 }} <small>笔</small></b></div>
              </div>
              <div class="table-scroll"><table><thead><tr><th>交易对</th><th>方向</th><th>数量</th><th>开仓价</th><th>标记价</th><th>盈亏平衡价</th><th>未实现盈亏</th><th>杠杆</th><th>TP / SL</th></tr></thead><tbody><tr v-for="position in journal?.openPositions || []" :key="position.id"><td class="pair">{{ position.pair }}</td><td :class="position.direction === '多' ? 'positive' : 'negative'">{{ position.direction }}</td><td class="number">{{ position.quantity == null ? '—' : Number(position.quantity).toFixed(4) }}</td><td class="number">{{ Number(position.entry || 0).toFixed(4) }}</td><td class="number">{{ Number(position.mark) > 0 ? Number(position.mark).toFixed(4) : '—' }}</td><td class="number">{{ Number(position.breakEvenPrice) > 0 ? Number(position.breakEvenPrice).toFixed(4) : '—' }}</td><td class="number" :class="position.unrealized == null ? '' : Number(position.unrealized) >= 0 ? 'positive' : 'negative'">{{ position.unrealized == null ? '—' : (Number(position.unrealized) >= 0 ? '+' : '') + Number(position.unrealized).toFixed(2) }}</td><td>{{ Number(position.leverage) > 0 ? Number(position.leverage) + '×' : '—' }}</td><td>{{ position.tp || '—' }} / {{ position.sl || '—' }}</td></tr><tr v-if="!(journal?.openPositions || []).length"><td colspan="9" class="empty-row">当前没有未平仓持仓。</td></tr></tbody></table></div>
              <p class="subtle">— 表示 Gate 未提供有效数据；全仓杠杆为 0 时不等同于 0 倍，盈亏平衡价仅显示接口返回值。</p>
            </section>
            <section class="dashboard-grid">
              <article class="panel chart-panel">
                <div class="panel-heading">
                  <div>
                    <p class="eyebrow">PERFORMANCE</p>
                    <h3>收益走势</h3>
                  </div>
                  <span class="subtle">按北京时间平仓日累计</span>
                </div>
                <div class="chart-wrap">
                  <div v-if="dailyPerformance.length" ref="cumulativeChartElement" class="echarts-canvas" role="img" aria-label="按北京时间累计的收益走势；悬停可查看日期、累计收益及当日盈亏"></div>
                  <p v-else class="empty-chart">导入交易后显示收益曲线</p>
                </div>
                <div class="chart-legend">
                  <span><i></i>累计净收益</span
                  ><span>悬停查看数值 · {{ dailyPerformance.length }} 个自然日</span>
                </div>
              </article>
              <article class="panel allocation-panel">
                <div class="panel-heading">
                  <div>
                    <p class="eyebrow">RISK SNAPSHOT</p>
                    <h3>盈亏与记录质量</h3>
                  </div>
                  <span class="quality-score">{{ qualityLabel }}</span>
                </div>
                <div
                  class="outcome-bar"
                  role="img"
                  :aria-label="`盈利 ${wins} 笔，亏损 ${losses} 笔，平局 ${breakeven} 笔`"
                >
                  <i
                    class="win"
                    :style="{
                      width:
                        (wins + losses + breakeven
                          ? (wins / (wins + losses + breakeven)) * 100
                          : 0) + '%',
                    }"
                  ></i
                  ><i
                    class="loss"
                    :style="{
                      width:
                        (wins + losses + breakeven
                          ? (losses / (wins + losses + breakeven)) *
                            100
                          : 0) + '%',
                    }"
                  ></i><i class="breakeven" :style="{ width: (wins + losses + breakeven ? (breakeven / (wins + losses + breakeven)) * 100 : 0) + '%' }"></i>
                </div>
                <div class="outcome-legend">
                  <span><i class="win-dot"></i>盈利 {{ wins }} 笔</span
                  ><span
                    ><i class="loss-dot"></i>亏损 {{ losses }} 笔</span
                  ><span><i class="breakeven-dot"></i>平局 {{ breakeven }} 笔</span
                  >
                </div>
                <div class="quality-row">
                  <span>已补充复盘</span
                  ><b
                    >{{ reviewStats.annotated }}
                    <small>/ {{ journal?.trades?.length || 0 }} 笔</small></b
                  >
                </div>
                <div class="quality-row">
                  <span>未实现持仓</span
                  ><b
                    >{{ journal?.openPositions?.length || 0 }}
                    <small>笔</small></b
                  >
                </div>
                <button class="text-link" @click="switchSection('review')">
                  查看复盘建议 <span>→</span>
                </button>
              </article>
            </section>
            <section class="data-visual-grid">
              <article class="panel bar-panel">
                <div class="panel-heading">
                  <div>
                    <p class="eyebrow">PAIR PERFORMANCE</p>
                    <h3>交易对表现</h3>
                  </div>
                  <span class="subtle"
                    >前 {{ pairPerformance.length }} 个交易对</span
                  >
                </div>
                <div v-if="pairPerformance.length" class="bar-list">
                  <div
                    v-for="row in pairPerformance"
                    :key="row.name"
                    class="bar-row"
                  >
                    <div class="bar-meta">
                      <b>{{ row.name }}</b
                      ><span
                        >{{ row.count }} 笔 · 胜率
                        {{
                          row.count
                            ? ((row.wins / row.count) * 100).toFixed(0)
                            : 0
                        }}%</span
                      >
                    </div>
                    <div class="bar-track">
                      <i
                        :class="row.net >= 0 ? 'bar-positive' : 'bar-negative'"
                        :style="{
                          width:
                            (Math.abs(row.net) /
                              Math.max(
                                1,
                                ...pairPerformance.map((x) => Math.abs(x.net)),
                              )) *
                              100 +
                            '%',
                        }"
                      ></i>
                    </div>
                    <strong :class="row.net >= 0 ? 'positive' : 'negative'"
                      >{{ row.net >= 0 ? "+" : ""
                      }}{{ row.net.toFixed(2) }}</strong
                    >
                  </div>
                </div>
                <p v-else class="empty-row">导入交易后显示交易对表现。</p>
              </article>
              <article class="panel daily-panel">
                <div class="panel-heading">
                  <div>
                    <p class="eyebrow">DAILY PERFORMANCE</p>
                    <h3>每日盈亏</h3>
                  </div>
                  <span class="subtle">北京时间 · 已平仓净额</span>
                </div>
                <div v-if="dailyPerformance.length" ref="dailyChartElement" class="daily-echarts" role="img" aria-label="每日盈亏柱状图；盈利为绿色，亏损为红色，悬停可查看明细"></div>
                <div v-if="dailyPerformanceNewestFirst.length" class="daily-list">
                  <div v-for="row in dailyPerformanceNewestFirst.slice(0, 5)" :key="row.date">
                    <span>{{ row.date }}</span><small>{{ row.count }} 笔 · 胜 {{ row.wins }}</small><b :class="row.net >= 0 ? 'positive' : 'negative'">{{ row.net >= 0 ? '+' : '' }}{{ row.net.toFixed(2) }}</b>
                  </div>
                </div>
                <p v-else class="empty-row">导入交易后显示每日盈亏。</p>
              </article>
            </section>
            <section class="panel recent-panel">
              <div class="panel-heading">
                <div>
                  <p class="eyebrow">LATEST ACTIVITY</p>
                  <h3>最近交易</h3>
                </div>
                <button class="text-link" @click="switchSection('trades')">
                  全部记录 →
                </button>
              </div>
              <div class="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>交易对</th>
                      <th>方向</th>
                      <th>开仓时间</th>
                      <th>平仓时间</th>
                      <th>净收益</th>
                      <th>交易来源</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="t in latest" :key="t.id">
                      <td class="pair">{{ t.pair }}</td>
                      <td>
                        <span
                          class="direction"
                          :class="t.direction === '多' ? 'long' : 'short'"
                          >{{ t.direction }}</span
                        >
                      </td>
                      <td>{{ t.openedAt }}</td>
                      <td>{{ t.closedAt }}</td>
                      <td
                        class="number"
                        :class="Number(t.net) >= 0 ? 'positive' : 'negative'"
                      >
                        {{ Number(t.net) >= 0 ? "+" : ""
                        }}{{ Number(t.net || 0).toFixed(2) }}
                      </td>
                      <td>{{ sourceLabel(journal?.sources?.[t.id]) }}</td>
                    </tr>
                    <tr v-if="!latest.length">
                      <td colspan="6" class="empty-row">
                        暂无交易记录，可在上方导入。
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </template>
          <template v-else-if="active === 'trades'"
            ><section class="page-intro">
              <p class="eyebrow">TRADE JOURNAL</p>
              <h2>交易记录</h2>
              <p>
                先看清一笔交易的结果，再展开补充“来源、模型、退出逻辑、是否按计划”。来源仅保留“自己开单”和固定 KOL 名单；历史编号不再显示或可选。
              </p>
            </section>
            <section class="panel">
              <div class="filters">
                <n-date-picker v-model:formatted-value="tradeDates" type="daterange" value-format="yyyy-MM-dd" clearable start-placeholder="平仓开始日期" end-placeholder="平仓结束日期" />
                <n-input v-model:value="query" class="journal-search" placeholder="搜索交易对，例如 BTC" aria-label="搜索交易对"><template #prefix>⌕</template></n-input>
                <div class="segmented">
                  <button
                    v-for="d in ['全部', '多', '空']"
                    :key="d"
                    :class="{ on: direction === d }"
                    @click="direction = d"
                  >
                    {{ d === "全部" ? "全部方向" : d }}
                  </button>
                </div>
                <span class="result-count">已平仓 <b>{{ trades.length }}</b> 笔</span>
              </div>
              <div class="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>交易对</th>
                      <th>方向 / 杠杆</th>
                      <th>开仓</th>
                      <th>平仓</th>
                      <th>持仓时长</th>
                      <th>净收益</th>
                      <th>来源 / 信号</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="t in trades" :key="t.id">
                      <td class="pair">{{ t.pair }}</td>
                      <td>{{ t.direction }} · {{ t.leverage }}×</td>
                      <td>{{ t.openedAt }}</td>
                      <td>{{ t.closedAt }}</td>
                      <td>{{ t.duration || "—" }}</td>
                      <td
                        class="number"
                        :class="Number(t.net) >= 0 ? 'positive' : 'negative'"
                      >
                        {{ Number(t.net) >= 0 ? "+" : ""
                        }}{{ Number(t.net || 0).toFixed(2) }}
                      </td>
                      <td>{{ sourceLabel(journal?.sources?.[t.id]) }}</td>
                    </tr>
                    <tr v-if="!trades.length">
                      <td colspan="7" class="empty-row">
                        没有符合条件的交易。
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
            <section class="trade-notes">
              <details
                v-for="t in trades"
                :key="t.id + '-note'"
                class="trade-note"
              >
                <summary>
                  <span class="trade-summary-identity"><b>{{ t.pair }}</b><small>{{ t.openedAt }} → {{ t.closedAt }}</small></span>
                  <span class="trade-summary-meta" aria-label="交易摘要">
                    <span><small>方向 / 杠杆</small><b :class="t.direction === '多' ? 'positive' : 'negative'">{{ t.direction }} · {{ t.leverage }}×</b></span>
                    <span><small>持仓时长</small><b>{{ t.duration || "—" }}</b></span>
                    <span><small>交易来源</small><b>{{ sourceLabel(journal?.sources?.[t.id]) }}</b></span>
                    <span><small>交易模型</small><b>{{ reviewFor(t).setup || "待补充" }}</b></span>
                  </span>
                  <span class="trade-summary-result" :class="Number(t.net) >= 0 ? 'positive' : 'negative'"><small>净收益</small><b>{{ Number(t.net) >= 0 ? "+" : "" }}{{ Number(t.net).toFixed(2) }} <i>USDT</i></b></span>
                  <span class="trade-expand" aria-hidden="true">⌄</span>
                </summary>
                <div class="review-fields">
                  <label>交易来源<n-select :value="journal?.sources?.[t.id] || ''" :options="sourceSelectOptions" :menu-props="{ style: { maxHeight: '440px' } }" :consistent-menu-width="false" placeholder="待分类" @update:value="saveSource(t, $event)" /></label>
                  <label>交易模型<n-select :value="reviewFor(t).setup || ''" :options="setupSelectOptions" :menu-props="{ style: { maxHeight: '420px' } }" placeholder="待补充" @update:value="saveReview(t, 'setup', $event)" /></label>
                  <label>退出逻辑<n-select :value="reviewFor(t).exitReason || ''" :options="exitSelectOptions" :menu-props="{ style: { maxHeight: '420px' } }" placeholder="待补充" @update:value="saveReview(t, 'exitReason', $event)" /></label>
                  <label>是否按计划<n-select :value="reviewFor(t).followedPlan || ''" :options="planSelectOptions" :menu-props="{ style: { maxHeight: '260px' } }" placeholder="待补充" @update:value="saveReview(t, 'followedPlan', $event)" /></label>
                </div>
                <div class="trade-facts">
                  <span>入场 {{ t.entry }}</span
                  ><span>出场 {{ t.exit }}</span
                  ><span>初始 TP {{ t.tp ?? "历史未留档" }}</span
                  ><span>初始 SL {{ t.sl ?? "历史未留档" }}</span
                  ><span>最大浮盈 {{ t.mfe ?? "—" }}</span
                  ><span>最大浮亏 {{ t.mae ?? "—" }}</span>
                </div>
              </details>
            </section></template
          >
          <template v-else-if="active === 'challenge'"
            ><section class="page-intro">
              <p class="eyebrow">CHALLENGE PLAN</p>
              <h2>挑战计划</h2>
              <p>将资金目标、当前进度和实际交易结果放在同一视图中。</p>
            </section>
            <section class="metric-grid compact">
              <article class="metric-card">
                <span>起始资金</span
                ><strong
                  >{{ Number(challenge?.startCapital || 0).toFixed(2)
                  }}<i>USDT</i></strong
                >
              </article>
              <article class="metric-card">
                <span>目标资金</span
                ><strong
                  >{{ Number(challenge?.targetCapital || 0).toFixed(2)
                  }}<i>USDT</i></strong
                >
              </article>
              <article class="metric-card">
                <span>挑战开始</span
                ><strong class="date-metric">{{
                  challenge?.startedAt || "—"
                }}</strong>
              </article>
              <article class="metric-card">
                <span>累计已实现</span
                ><strong :class="net >= 0 ? 'positive' : 'negative'"
                  >{{ net.toFixed(2) }}<i>USDT</i></strong
                >
              </article>
            </section>
            <section class="panel settings-panel">
              <div class="panel-heading">
                <div>
                  <p class="eyebrow">PLAN SETTINGS</p>
                  <h3>计划参数</h3>
                </div>
              </div>
              <form class="settings-form" @submit.prevent="saveChallenge">
                <label>起始资金（USDT）<n-input-number v-model:value="challengeDraft.startCapital" :precision="2" :min="0" :show-button="false" placeholder="例如 425.00"><template #suffix>USDT</template></n-input-number></label>
                <label>目标资金（USDT）<n-input-number v-model:value="challengeDraft.targetCapital" :precision="2" :min="0" :show-button="false" placeholder="例如 4000.00"><template #suffix>USDT</template></n-input-number></label>
                <label>开始日期<n-date-picker v-model:value="challengeDraft.startedAt" type="date" clearable :is-date-disabled="() => false" /></label>
                <n-button class="plan-save" attr-type="submit" type="primary">保存计划</n-button>
              </form>
            </section></template
          >
          <template v-else-if="active === 'vault'"
            ><section class="page-intro">
              <p class="eyebrow">CASH & SPOT LEDGER</p>
              <h2>提现与现货收益</h2>
              <p>只看真正影响资产结果的数据：已完成提现、现货已实现收益、当前现货浮盈与每笔现货成交。内部账户划转不再参与这里的统计。</p>
            </section>
            <section class="metric-grid compact">
              <article class="metric-card">
                <span>累计提现</span><strong>{{ (vault?.withdrawals || []).reduce((sum, item) => sum + (item.currency === 'USDT' ? Number(item.amount || 0) : 0), 0).toFixed(2) }}<i>USDT</i></strong><small class="metric-foot">仅统计 Gate 提现历史中的 USDT</small>
              </article>
              <article v-if="vault?.matching" class="metric-card">
                <span>现货已实现收益</span><strong :class="Number(vault?.matching?.realizedPnl || 0) >= 0 ? 'positive' : 'negative'">{{ Number(vault?.matching?.realizedPnl || 0) >= 0 ? '+' : '' }}{{ Number(vault?.matching?.realizedPnl || 0).toFixed(2) }}<i>USDT</i></strong><small class="metric-foot">快照记录的 FIFO 已实现收益</small>
              </article>
              <article v-if="vault?.matching" class="metric-card">
                <span>现货持仓市值</span><strong>{{ Number(vault?.matching?.currentValue || 0).toFixed(2) }}<i>USDT</i></strong><small class="metric-foot">以导入快照的估值为准</small>
              </article>
              <article v-if="vault?.matching" class="metric-card">
                <span>现货浮动盈亏</span><strong :class="Number(vault?.matching?.unrealized || 0) >= 0 ? 'positive' : 'negative'">{{ Number(vault?.matching?.unrealized || 0) >= 0 ? '+' : '' }}{{ Number(vault?.matching?.unrealized || 0).toFixed(2) }}<i>USDT</i></strong><small class="metric-foot">以快照报价和 FIFO 成本为准</small>
              </article>
            </section>
            <section class="panel vault-simple">
              <div class="panel-heading">
                <div>
                  <p class="eyebrow">WITHDRAWAL HISTORY</p>
                  <h3>提现记录</h3>
                </div>
              </div>
              <p class="ai-description">展示快照中的历史提现。非 USDT 提现保留原币种和金额。</p>
              <div class="table-scroll"><table><thead><tr><th>时间（北京时间）</th><th>币种</th><th>提现金额</th><th>手续费</th><th>状态</th></tr></thead><tbody><tr v-for="item in vault?.withdrawals || []" :key="item.id"><td>{{ new Date(item.withdrawnAt * 1000).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) }}</td><td class="pair">{{ item.currency }}</td><td class="number">{{ Number(item.amount).toFixed(6) }}</td><td class="number">{{ Number(item.fee).toFixed(6) }}</td><td>{{ item.status }}</td></tr><tr v-if="!(vault?.withdrawals || []).length"><td colspan="5" class="empty-row">快照中暂无提现记录。</td></tr></tbody></table></div>
            </section>
            <section class="panel vault-simple">
              <div class="panel-heading">
                <div>
                  <p class="eyebrow">SPOT PORTFOLIO</p>
                  <h3>现货持仓与收益</h3>
                </div>
                <span class="subtle">全量现货成交 FIFO 成本</span>
              </div>
              <div class="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>资产</th>
                      <th>持有数量</th>
                      <th>投入成本</th>
                      <th>当前市值</th>
                      <th>已实现</th><th>浮动盈亏</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="asset in vault?.matching?.assets || []"
                      :key="asset.asset"
                    >
                      <td class="pair">{{ asset.asset }}</td>
                      <td>{{ Number(asset.heldAmount || 0).toFixed(6) }}</td>
                      <td>{{ Number(asset.heldCost || 0).toFixed(2) }}</td>
                      <td>{{ Number(asset.currentValue || 0).toFixed(2) }}</td>
                      <td :class="Number(asset.realizedPnl || 0) >= 0 ? 'positive' : 'negative'">{{ Number(asset.realizedPnl || 0) >= 0 ? '+' : '' }}{{ Number(asset.realizedPnl || 0).toFixed(2) }}</td>
                      <td
                        :class="
                          Number(asset.unrealized || 0) >= 0
                            ? 'positive'
                            : 'negative'
                        "
                      >
                        {{ Number(asset.unrealized || 0) >= 0 ? "+" : ""
                        }}{{ Number(asset.unrealized || 0).toFixed(2) }}
                      </td>
                    </tr>
                    <tr v-if="!(vault?.matching?.assets || []).length">
                      <td colspan="6" class="empty-row">快照中暂无 FIFO 持仓数据。</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
            <section class="panel vault-simple">
              <div class="panel-heading"><div><p class="eyebrow">SPOT TRADE LEDGER</p><h3>现货成交明细</h3></div><span class="subtle">买入与卖出 · 北京时间</span></div>
              <div class="table-scroll"><table><thead><tr><th>时间</th><th>交易对</th><th>方向</th><th>数量</th><th>成交价</th><th>成交额</th><th>手续费</th></tr></thead><tbody><tr v-for="item in [...(vault?.trades || [])].reverse()" :key="item.id"><td>{{ new Date(item.tradedAt * 1000).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) }}</td><td class="pair">{{ item.pair }}</td><td :class="item.side === 'buy' ? 'positive' : 'negative'">{{ item.side === 'buy' ? '买入' : '卖出' }}</td><td class="number">{{ Number(item.baseAmount).toFixed(6) }}</td><td class="number">{{ Number(item.price).toFixed(6) }}</td><td class="number">{{ Number(item.quoteValue).toFixed(2) }} USDT</td><td class="number">{{ Number(item.fee).toFixed(6) }} {{ item.feeCurrency }}</td></tr><tr v-if="!(vault?.trades || []).length"><td colspan="7" class="empty-row">快照中暂无现货成交。</td></tr></tbody></table></div>
            </section></template
          >
          <template v-else
            ><section class="page-intro">
              <p class="eyebrow">TRADE REVIEW</p>
              <h2>复盘分析</h2>
              <p>
                先用已记录的事实定位执行偏差；需要进一步分析时，导出资料后交给你的 GPT。
              </p>
            </section>
            <section class="metric-grid compact">
              <article class="metric-card">
                <span>复盘完成度</span
                ><strong
                  >{{ reviewStats.annotated
                  }}<i>/ {{ journal?.trades?.length || 0 }} 笔</i></strong
                >
                <div class="rate-track">
                  <i
                    :style="{
                      width:
                        (journal?.trades?.length
                          ? (reviewStats.annotated / journal.trades.length) *
                            100
                          : 0) + '%',
                    }"
                  ></i>
                </div>
              </article>
              <article class="metric-card">
                <span>已补退出逻辑</span
                ><strong>{{ reviewStats.withExit }}<i>笔</i></strong
                ><small class="metric-foot">用于判断止盈、止损和提前离场</small>
              </article>
              <article class="metric-card">
                <span>未按计划</span
                ><strong
                  :class="
                    reviewStats.unplanned.length ? 'negative' : 'positive'
                  "
                  >{{ reviewStats.unplanned.length }}<i>笔</i></strong
                ><small class="metric-foot">仅统计手动标记为“否”的交易</small>
              </article>
              <article class="metric-card">
                <span>浮盈转亏</span
                ><strong :class="reviewStats.giveback ? 'negative' : 'positive'"
                  >{{ reviewStats.giveback }}<i>笔</i></strong
                ><small class="metric-foot">曾有正 MFE 但最终亏损</small>
              </article>
            </section>
            <section class="review-grid">
              <article class="panel review-panel">
                <div class="panel-heading">
                  <div>
                    <p class="eyebrow">LOCAL DIAGNOSIS</p>
                    <h3>下一步该处理什么</h3>
                  </div>
                  <span class="subtle">基于交易日志即时计算</span>
                </div>
                <div class="action-list">
                  <div
                    v-if="!journal?.trades?.length"
                    class="action-item neutral"
                  >
                    <b>等待交易样本</b
                    ><span
                      >导入平仓记录后，可按交易模型和退出原因复盘。</span
                    >
                  </div>
                  <div
                    v-else-if="reviewStats.annotated < journal.trades.length"
                    class="action-item"
                  >
                    <b
                      >先补
                      {{
                        journal.trades.length - reviewStats.annotated
                      }}
                      笔复盘字段</b
                    ><span
                      >优先补“交易模型、退出逻辑、是否按计划”，模型表现才有比较价值。</span
                    ><button class="text-link" @click="switchSection('trades')">
                      去补交易记录 →
                    </button>
                  </div>
                  <div
                    v-if="reviewStats.unplanned.length"
                    class="action-item warn"
                  >
                    <b>检查 {{ reviewStats.unplanned.length }} 笔计划外离场</b
                    ><span
                      >筛选对应交易，确认是结构失效、提前止盈，还是主观犹豫。</span
                    >
                  </div>
                  <div v-if="reviewStats.highLeverage" class="action-item warn">
                    <b>复核 {{ reviewStats.highLeverage }} 笔高杠杆交易</b
                    ><span
                      >杠杆高于
                      50×；建议结合初始止损与最大浮亏检查仓位风险。</span
                    >
                  </div>
                  <div v-if="reviewStats.giveback" class="action-item warn">
                    <b>回看 {{ reviewStats.giveback }} 笔浮盈转亏</b
                    ><span
                      >优先将退出原因补为移动止损、保本退出或时间止损，形成可复用规则。</span
                    >
                  </div>
                  <div
                    v-if="
                      journal?.trades?.length &&
                      reviewStats.annotated === journal.trades.length &&
                      !reviewStats.unplanned.length &&
                      !reviewStats.giveback
                    "
                    class="action-item success"
                  >
                    <b>记录质量良好</b
                    ><span
                      >当前样本已具备比较模型与退出逻辑的基础；后续关注模型的样本量增长。</span
                    >
                  </div>
                </div>
              </article>
              <article class="panel review-panel">
                <div class="panel-heading">
                  <div>
                    <p class="eyebrow">SETUP COMPARISON</p>
                    <h3>交易模型表现</h3>
                  </div>
                  <span class="subtle">按累计净收益排序</span>
                </div>
                <div v-if="reviewStats.models.length" class="model-list">
                  <div
                    v-for="row in reviewStats.models"
                    :key="row.name"
                    class="model-row"
                  >
                    <div>
                      <b>{{ row.name }}</b
                      ><span
                        >{{ row.count }} 笔 · 胜率
                        {{
                          row.count
                            ? ((row.wins / row.count) * 100).toFixed(0)
                            : 0
                        }}%</span
                      >
                    </div>
                    <div class="model-value">
                      <i
                        class="model-bar"
                        :class="row.net >= 0 ? 'bar-positive' : 'bar-negative'"
                        :style="{
                          width:
                            (Math.abs(row.net) /
                              Math.max(
                                1,
                                ...reviewStats.models.map((x) =>
                                  Math.abs(x.net),
                                ),
                              )) *
                              100 +
                            '%',
                        }"
                      ></i
                      ><strong :class="row.net >= 0 ? 'positive' : 'negative'"
                        >{{ row.net >= 0 ? "+" : ""
                        }}{{ row.net.toFixed(2) }}</strong
                      >
                    </div>
                  </div>
                </div>
                <p v-else class="empty-row">
                  先在交易记录中补充模型，才会显示横向比较。
                </p>
              </article>
            </section>
            <section class="panel ai-panel">
              <div class="panel-heading">
                <div>
                  <p class="eyebrow">GPT HANDOFF · LOCAL ONLY</p>
                  <h3>导出复盘资料</h3>
                </div>
                <div class="button-row"><button class="primary-button" @click="downloadReviewExport('markdown')">导出 Markdown</button><button class="secondary-button" @click="downloadReviewExport('json')">导出 JSON</button></div>
              </div>
              <p class="ai-description">
                不再调用中转配置或上传交易数据。导出的 Markdown 适合直接发给你的 GPT，JSON 适合保留完整结构；内容包含交易来源、开单依据、退出逻辑、最大浮盈 MFE、MAE 和确认状态。
              </p>
              <div class="ai-result"><b>导出内容</b><span>交易汇总、每笔交易明细、来源与模型、退出原因、计划执行、TP/SL、MFE/MAE、数据缺口。</span><small>导出后可直接上传到你的 GPT，并要求它只基于记录事实给出复盘建议。</small></div>
            </section></template
          >
          <footer>
            <span>数据刷新频率：60 秒</span
            ><span>交易统计基于已实现净收益 · 时间显示 Asia/Shanghai</span
            ><span>Gate API 只读</span>
          </footer>
        </div>
      </main>
    </div>
  </n-config-provider>
</template>
