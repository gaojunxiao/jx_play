'use strict';

const example = {
  trades: [
    { symbol: 'BTC/USDT', side: '多', closedAt: '2026-11-18 15:20:00', pnl: 24.5 },
    { symbol: 'ETH/USDT', side: '空', closedAt: '2026-11-17 20:40:00', pnl: -8.2 },
    { symbol: 'BTC/USDT', side: '空', closedAt: '2026-11-16 17:10:00', pnl: 11.4 }
  ],
  spot: [
    { symbol: 'BTC/USDT', side: '买入', time: '2026-11-17 11:00:00', quantity: 0.002, price: 65000, fee: 0.13 },
    { symbol: 'ETH/USDT', side: '卖出', time: '2026-11-18 11:00:00', quantity: 0.05, price: 3200, fee: 0.16 }
  ]
};
const $ = id => document.getElementById(id);
const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 8 });
let data = example;
let demo = true;
let view = 'trades';

function requiredText(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('必填字段缺失');
  return value.trim();
}

function amount(value) {
  if (typeof value === 'string' && /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(value.trim().replaceAll(',', ''))) {
    value = Number(value.trim().replaceAll(',', ''));
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('金额或数量格式有误');
  return value;
}

function side(value, options) {
  const normalized = requiredText(value);
  if (!options.includes(normalized)) throw new Error('方向字段有误');
  return normalized;
}

function normalized(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('无法识别这个 JSON');
  const { trades = [], spot = [] } = raw;
  if (!Array.isArray(trades) || !Array.isArray(spot) || (!('trades' in raw) && !('spot' in raw))) {
    throw new Error('JSON 需要 trades 或 spot 数组');
  }
  return {
    trades: trades.map(row => ({
      symbol: requiredText(row.symbol), side: side(row.side, ['多', '空']),
      closedAt: requiredText(row.closedAt), pnl: amount(row.pnl)
    })),
    spot: spot.map(row => ({
      symbol: requiredText(row.symbol), side: side(row.side, ['买入', '卖出']),
      time: requiredText(row.time), quantity: amount(row.quantity),
      price: amount(row.price), fee: amount(row.fee ?? 0)
    }))
  };
}

function fromText(text) {
  const blocks = text.trim().split(/\r?\n(?=[ \t]*合约名称[ \t]*[：:])/).filter(block => block.trim());
  if (!blocks.length) throw new Error('请粘贴合约平仓记录');
  return normalized({ trades: blocks.map(block => {
    const fields = new Map();
    for (const line of block.split(/\r?\n/)) {
      const match = line.match(/^\s*([^：:]+)[：:]\s*(.*)$/);
      if (match) fields.set(match[1].trim(), match[2].trim());
    }
    return {
      symbol: fields.get('合约名称'), side: fields.get('方向'), closedAt: fields.get('平仓时间'),
      pnl: fields.get('已实现盈亏')?.replace(/\s*USDT$/i, '')
    };
  }) });
}

function summary(trades) {
  const total = trades.reduce((sum, row) => sum + row.pnl, 0);
  const wins = trades.filter(row => row.pnl > 0).length;
  return { total, wins, count: trades.length };
}

function node(tag, value, className) {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function table(headers, rows) {
  if (!rows.length) return node('p', '暂无符合条件的记录。');
  const scroll = node('div', undefined, 'scroll');
  const grid = node('table');
  const head = grid.createTHead().insertRow();
  for (const label of headers) head.append(node('th', label));
  const body = grid.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const value of row) tr.append(node('td', value));
  }
  scroll.append(grid);
  return scroll;
}

function render() {
  const content = $('content');
  content.replaceChildren();
  $('filters').hidden = view !== 'trades';
  $('heading').textContent = { trades: '交易流水', vault: '利润金库', review: '交易复盘' }[view];
  for (const button of document.querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === view));
  }
  if (view === 'trades') {
    const query = $('search').value.trim().toUpperCase();
    const sideFilter = $('direction').value;
    const rows = data.trades.filter(row => row.symbol.toUpperCase().includes(query) && (!sideFilter || row.side === sideFilter));
    content.append(table(['平仓时间', '交易对', '方向', '已实现盈亏（USDT）'],
      rows.toSorted((a, b) => b.closedAt.localeCompare(a.closedAt)).map(row => [row.closedAt, row.symbol, row.side, format.format(row.pnl)])));
  } else if (view === 'vault') {
    content.append(node('p', '现货成交明细。显示导入记录中的买卖数量、成交价和手续费。'));
    content.append(table(['成交时间', '交易对', '方向', '数量', '单价', '手续费'],
      data.spot.toSorted((a, b) => b.time.localeCompare(a.time)).map(row => [row.time, row.symbol, row.side, format.format(row.quantity), format.format(row.price), format.format(row.fee)])));
  } else {
    const { total, wins, count } = summary(data.trades);
    const metrics = node('div', undefined, 'metrics');
    for (const [label, value] of [['平仓笔数', count], ['已实现盈亏（USDT）', format.format(total)], ['盈利笔数占比', count ? format.format(wins / count * 100) + '%' : '—']]) {
      const metric = node('div', label, 'metric');
      metric.append(node('strong', value));
      metrics.append(metric);
    }
    content.append(metrics, node('p', '统计基于已导入的合约平仓记录，盈亏为记录中的已实现盈亏。'));
  }
}

function setData(next, isDemo) {
  data = next;
  demo = isDemo;
  $('status').textContent = (demo ? '当前为示例数据。' : '当前为本次导入的数据。') + ' 合约 ' + data.trades.length + ' 笔，现货 ' + data.spot.length + ' 笔。';
  render();
}

function download(name, type, content) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = node('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

for (const button of document.querySelectorAll('[data-view]')) button.onclick = () => { view = button.dataset.view; render(); };
$('search').oninput = render;
$('direction').onchange = render;
$('example').onclick = () => setData(example, true);
$('file').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try { setData(normalized(JSON.parse(await file.text())), false); }
  catch (error) { $('status').textContent = '导入失败。' + error.message; }
  finally { event.target.value = ''; }
};
$('import').onclick = () => {
  try { setData(fromText($('paste').value), false); $('paste').value = ''; }
  catch (error) { $('status').textContent = '导入失败。' + error.message; }
};
$('json').onclick = () => download(demo ? 'gate-example.json' : 'gate-journal.json', 'application/json', JSON.stringify(data, null, 2));
$('markdown').onclick = () => {
  const { total, wins, count } = summary(data.trades);
  const lines = ['# Gate 交易复盘' + (demo ? '（示例）' : ''), '', '- 平仓笔数：' + count, '- 盈利笔数：' + wins, '- 已实现盈亏：' + format.format(total) + ' USDT', '', '## 合约平仓', ''];
  for (const row of data.trades) lines.push('- ' + row.closedAt + ' · ' + row.symbol + ' · ' + row.side + ' · ' + format.format(row.pnl) + ' USDT');
  download('gate-review.md', 'text/markdown;charset=utf-8', lines.join('\n'));
};
setData(example, true);
