const date = day => '2026-11-' + String(day).padStart(2, '0') + ' 15:20:00';

export const example = {
  journal: {
    trades: [24.5, -8.2, 11.4, 16.1, -12.3, 7.6].map((net, i) => ({
      id: 'demo-' + i, pair: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT'][i % 3],
      direction: i % 2 ? '空' : '多', openedAt: date(12 + i),
      closedAt: date(13 + i), net
    })).reverse(),
    openPositions: [], transfers: [], sources: {}, reviews: {},
  },
  vault: {
    trades: [{ id: 'spot-demo', pair: 'BTC/USDT', side: 'buy', baseAmount: 0.002,
      price: 65000, quoteValue: 130, fee: 0.13, feeCurrency: 'USDT', tradedAt: 1794970800 }],
    withdrawals: [],
  },
  challenge: {},
};

function trade(row, index) {
  const pair = row.pair ?? row.symbol;
  const direction = row.direction ?? row.side;
  const closedAt = row.closedAt;
  const value = row.net ?? row.netUsdt ?? row.pnl;
  if (typeof pair !== 'string' || !pair.trim() || !['多', '空'].includes(direction)
      || typeof closedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(closedAt)
      || !['number','string'].includes(typeof value) || !String(value).trim()
      || !Number.isFinite(Number(value))) throw new Error('第 ' + (index + 1) + ' 笔合约记录缺少有效的交易对、方向、日期或盈亏。');
  return { ...row, id: String(row.id ?? 'import-' + index), pair: pair.trim(), direction,
    openedAt: typeof row.openedAt === 'string' ? row.openedAt : closedAt, closedAt, net: Number(value) };
}

export function importSnapshot(input) {
  const journal = input?.journal ?? input;
  if (!journal || typeof journal !== 'object' || (!Array.isArray(journal.trades) && !Array.isArray(input?.spot) && !Array.isArray(input?.vault?.trades))) {
    throw new Error('请选择交易日志快照或复盘导出的 JSON 文件。');
  }
  const trades = (journal.trades ?? []).map(trade).sort((a, b) => b.closedAt.localeCompare(a.closedAt));
  const sources = { ...journal.sources };
  const reviews = { ...journal.reviews };
  for (const row of trades) {
    const key = row.noteKey || row.id;
    if (row.source && !Object.hasOwn(sources, key)) sources[key] = row.source;
    if (!Object.hasOwn(reviews, key)) {
      reviews[key] = { setup: row.setup, exitReason: row.exitReason, followedPlan: row.followedPlan,
        initialTp: row.initialTp, initialSl: row.initialSl };
    }
  }
  const vault = input.vault ?? {
    withdrawals: [],
    trades: (input.spot ?? []).map((row, i) => ({
      id: 'spot-' + i, pair: row.symbol, side: row.side === '买入' ? 'buy' : 'sell',
      baseAmount: row.quantity, price: row.price, quoteValue: row.quantity * row.price,
      tradedAt: Date.parse(row.time.replace(' ', 'T') + '+08:00') / 1000,
      fee: row.fee, feeCurrency: row.feeCurrency ?? 'USDT',
    })),
  };
  return { journal: { ...journal, trades, sources, reviews }, vault, challenge: input.challenge ?? {} };
}

export function parseClosedTrades(text) {
  const records = text.trim().split(/\r?\n(?=[ \t]*合约名称[ \t]*[：:])/);
  return importSnapshot({ trades: records.map(record => {
    const fields = new Map();
    for (const line of record.split(/\r?\n/)) {
      const match = line.match(/^\s*([^：:]+)[：:]\s*(.*)$/);
      if (match) fields.set(match[1].trim(), match[2].trim());
    }
    return {
      pair: fields.get('合约名称'), direction: fields.get('方向'),
      openedAt: fields.get('开仓时间'), closedAt: fields.get('平仓时间'),
      net: fields.get('已实现盈亏')?.replace(/\s*USDT$/i, '').replaceAll(',', ''),
      entry: fields.get('开仓均价'), exit: fields.get('平仓均价'),
      quantity: fields.get('平仓数量'),
    };
  }) });
}
