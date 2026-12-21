import * as api from '@beecount/api-client'
import { dashboardTermEnd, dashboardDay, dashboardMoney as money, dashboardAssets, dashboardLiquid, type Period } from '@beecount/web-features'
import { loadCreditCardStatementsBatch } from '../../../lib/creditStatementLoader'

export async function dashboardExtras(token: string, ledger: string, currency: string, primary: string,
  accounts: api.WorkspaceAccount[], p: Period, valid: () => boolean) {
  const warnings: string[] = []
  async function read<T>(name: string, promise: Promise<T>) {
    try { return await promise } catch { warnings.push(name + '读取失败'); return null }
  }
  const codes = new Set(accounts.map(a => a.currency).filter(Boolean))
  const base = primary || (codes.size <= 1 ? [...codes][0] || currency : '')
  const fx = base && [...codes].some(c => c !== base)
  const [history, rates, overrides, deposits, investments, statements, rules, budgets, usage] = await Promise.all([
    read('资产历史', api.fetchNetWorthHistory(token, { tzOffsetMinutes: -new Date().getTimezoneOffset() })),
    fx ? read('汇率', api.fetchExchangeRates(token, base)) : null,
    fx ? read('自定义汇率', api.fetchExchangeRateOverrides(token)) : [],
    read('定期存款', api.fetchSeanTermDeposits(token)),
    read('投资', p.current ? api.fetchInvestments(token) : api.fetchInvestmentCaptures(token, 60)
      .then(r => r.items.find(i => i.month === p.bucket)?.data ?? null)),
    p.current ? read('信用卡', loadCreditCardStatementsBatch(token, accounts.map(a => ({ ...a, hidden: false })), p.end)) : null,
    p.current ? read('周期账单', api.fetchRecurringRules(token, ledger)) : null,
    p.current ? read('预算', api.fetchReadBudgets(token, ledger)) : null,
    p.current ? read('预算使用', api.fetchReadBudgetUsage(token, ledger)) : null,
  ])
  const assets = dashboardAssets(accounts, base, rates, overrides ?? []).converted
  const funds = dashboardLiquid(accounts, base, rates, overrides ?? [])
  if (funds.unknownAccountNames.length && p.current) warnings.push('流动资金已忽略类型未知账户')
  const usable = base && !assets?.missingCurrencies.length && overrides !== null
  if (!usable) warnings.push('缺少主币种或汇率，无法完整汇总个人资产')
  const series = usable ? history?.series ?? [] : []
  if (history?.multi_currency) warnings.push('多币种资产历史按当前汇率推算')
  const current = usable && assets ? { bucket: p.bucket, net_worth: assets.netWorth, assets: assets.assetTotal, liabilities: assets.liabilityTotal } : null
  const reminders: string[] = []
  const limit = new Date(p.end)
  limit.setDate(limit.getDate() + 30)
  function remind(day: string, message: string) {
    if (p.current && day >= p.lastDay && day <= dashboardDay(limit)) reminders.push(day + ' · ' + message)
  }
  const terms = (deposits?.items ?? []).filter(t => t.start_date <= p.lastDay && t.status !== 'cancelled')
  const held = terms.filter(t => t.status === 'active')
  const closed = terms.filter(t => t.status !== 'active')
  for (let i = 0; !p.current && valid() && i < closed.length; i += 4) {
    await Promise.all(closed.slice(i, i + 4).map(async t => {
      const end = dashboardTermEnd(t, await read('存单事件', api.fetchSeanTermEvents(token, t.id)) ?? [])
      if (!end.date) warnings.push('已排除缺少结束日期的存单')
      else if (end.date > p.lastDay) held.push(t)
      if (end.fallback) warnings.push('部分存单使用操作日估算结束日')
    }))
  }
  const termLines = held.map(t => {
    const name = t.bank_name + ' ' + t.title
    const principal = money(t.principal, t.currency)
    remind(t.maturity_date, name + ' 到期 · 本金 ' + principal)
    return [name, principal, t.maturity_date]
  })
  const cards = accounts.filter(a => a.account_type === 'credit_card').map(a => {
    const bill = statements?.[a.id]
    if (!bill || bill.truncated) return [a.name + '（账单不完整或未设置账单日）', '—', '—']
    const due = bill.cycle.dueDate
    const label = a.name + ' · 本期账单 ' + money(bill.statementDue, a.currency || base)
    if (due && bill.statementDue > 0) remind(dashboardDay(due), label + '（请核对还款）')
    return [a.name, money(bill.statementDue, a.currency || base), due ? dashboardDay(due) : '未设置']
  })
  for (const r of rules?.items ?? []) {
    const { name, transaction: tx } = r.data.rule
    if (r.status === 'active' && r.next_due_at && tx.tx_type === 'expense')
      remind(dashboardDay(new Date(r.next_due_at)), name + ' · 周期支出计划 ' + money(tx.amount, tx.currency || currency))
  }
  const budgetLines = budgets?.filter(b => b.enabled).map(b => {
    const used = usage?.items.find(u => u.budget_id === b.id)?.used
    const name = b.category_name || (b.type === 'total' ? '总预算' : '分类预算')
    const period = { monthly: '月', weekly: '周', yearly: '年' }[b.period] || b.period
    return [name + ' · ' + period, used == null ? '—' : money(used, currency), money(b.amount, currency)]
  })
  const positions = investments?.accounts.map(a => [
    a.name + (a.missing_prices || a.review_required ? '（待核对）' : ''),
    a.market_value == null ? '—' : money(a.market_value, a.currency || base),
    a.total_gain == null ? '—' : money(a.total_gain, a.currency || base),
  ])
  return { base, series, point: p.current ? current : series.find(i => i.bucket === p.bucket),
    liquid: p.current && usable && !funds.missingCurrencies.length ? funds.converted?.netFunds : null,
    warnings: [...new Set(warnings)], reminders: reminders.sort(), cards, terms: deposits ? termLines : null,
    positions, budgetLines, asOf: investments?.as_of }
}
