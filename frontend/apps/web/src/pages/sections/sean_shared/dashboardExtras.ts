import { availableFunds } from './availableFunds'
import * as api from '@beecount/api-client'
import { readMonthlyPlans, sheetSeries, sheetSource, dashboardTermEnd, benefitSummary, dashboardDay, dashboardMoney as money, dashboardAssets, dashboardLiquid, type Period } from '@beecount/web-features'
import { monthlyCard } from './monthlyCard'

import type { DashboardExtras } from '@beecount/web-features'
import { createRequestQueue } from '../../../lib/sean_requestQueue'
import { readCardAccounts } from './readCardSnapshot'
import type { ContextType } from 'react'
import type { ReportCache } from './SeanReportCache'

export async function dashboardExtras(token: string, ledger: string, currency: string, primary: string,
  p: Period, valid: () => boolean, hidden: string[], publish: (data: DashboardExtras) => void, view: 'dashboard' | 'overview', cache: ContextType<typeof ReportCache> = null) {
  const overview = view === 'overview'
  // Leave connections available for the active ledger and account queries.
  const queue = createRequestQueue(4)
  // Give the first transaction page a short head start, never wait on a slow ledger.
  const headStart = new Promise<void>(resolve => setTimeout(resolve, 20))
  function fetchModule<T>(fetch: () => Promise<T>) {
    return queue.run(async () => {
      await headStart
      if (!valid()) throw new Error('Obsolete dashboard request')
      return fetch()
    })
  }
  const pending = new Set<string>()
  const warnings = new Set<string>()
  const reminders: string[] = []
  const state: DashboardExtras = { base: primary || currency, series: [], warnings: [], reminders: [],
    pending: [] }

  function emit() {
    if (valid()) publish({ ...state, pending: [...pending], warnings: [...warnings], reminders: [...reminders].sort() })
  }
  async function job(name: string, work: () => Promise<void>) {
    pending.add(name)
    try { await work() }
    catch { warnings.add(name + '读取失败') }
    finally { pending.delete(name); emit() }
  }
  async function read<T>(name: string, promise: Promise<T>) {
    try { return await promise } catch { warnings.add(name + '读取失败'); return null }
  }

  const history = overview ? null : read('月度资产负债表', fetchModule(() => api.fetchBalanceSheets(token)))
  if (!overview && !p.current) {
    await job('净资产趋势', async () => {
      const result = await history
      if (!result) return
      const row = result.rows.find(r => r.month === p.bucket && r.month < result.month)
      state.base = row?.currency || state.base
      state.series = sheetSeries(result, state.base)
      state.point = state.series.find(i => i.bucket === p.bucket)
      state.assetsReady = true
      state.assetSource = sheetSource(row)
      if (!row) warnings.add('该月缺少资产负债表，请到月报一键补齐')
      else if (!state.point) warnings.add('当月资产金额不完整，请核对月报')
      if (result.stale?.includes(p.bucket)) warnings.add('该月流水已变化，当前仍显示已保存的月报')
    })
    return
  }
  const accountsReady = readCardAccounts(token, cache, valid).then(rows => {
    if (rows?.truncated) warnings.add('账户达到读取上限，资产与账单可能不完整')
    if (!rows) throw new Error('Obsolete account request')
    const accounts = rows.items
    if (!overview && !hidden.includes('保障与权益')) {
      state.benefits = benefitSummary(accounts)
      emit()
    }
    const codes = new Set(accounts.filter(a => !a.exclude_from_total).map(a => a.currency).filter(Boolean))
    const base = primary || (codes.size <= 1 ? [...codes][0] || currency : '')
    state.base = base
    return { accounts, base, codes, truncated: rows.truncated }
  })
  const assetsReady = job('个人资产', async () => {
    const { accounts, base, codes } = await accountsReady
    if (overview || !valid()) return
    const fx = base && [...codes].some(c => c !== base)
    const [rates, overrides] = await Promise.all([
      fx ? read('汇率', api.fetchExchangeRates(token, base)) : null,
      fx ? read('自定义汇率', api.fetchExchangeRateOverrides(token)) : [],
    ])
    const assets = dashboardAssets(accounts, base, rates, overrides ?? []).converted
    const usable = base && !assets?.missingCurrencies.length && overrides !== null
    if (!usable) warnings.add('缺少主币种或汇率，无法完整汇总个人资产')
    if (!usable || !assets) return
    state.assetsReady = true
    if (p.current) {
      state.point = { bucket: p.bucket, net_worth: assets.netWorth, assets: assets.assetTotal, liabilities: assets.liabilityTotal }
      emit()
      try {
        const balances = availableFunds(accounts, await fetchModule(() => api.fetchSeanTermDeposits(token)))
        const funds = dashboardLiquid(balances, base, rates, overrides ?? [])
        if (funds.unknownAccountNames.length) warnings.add('流动资金已忽略类型未知账户')
        if (!funds.missingCurrencies.length) state.liquid = funds.converted?.netFunds
      } catch {
        warnings.add('暂无法核对定期本金，流动资金未显示')
      }
    }
  })
  const inMonth = (day: string) => day.startsWith(p.bucket + '-')
  function remind(day: string, message: string) {
    if (showReminder && inMonth(day)) reminders.push(day + ' · ' + message)
  }
  const showReminder = p.current && !hidden.includes('本月资金提醒') && (overview || !hidden.includes('本月还款提醒'))
  const cardsJob = showReminder || (overview && !hidden.includes('信用卡')) ? job(overview ? '信用卡' : '本月还款提醒', async () => {
    const { accounts, base, truncated } = await accountsReady
    if (!valid()) return
    const asOf = p.current ? p.end : new Date(p.end.getTime() - 1)
    const cards = accounts.filter(a => a.account_type === 'credit_card' || a.account_type === 'loan')
    const planned = await readMonthlyPlans(token, cards, asOf, valid, !p.current)
    const rows: NonNullable<DashboardExtras['repayments']> = []
    let incomplete = truncated
    function record(card: api.WorkspaceAccount, due: Date, amount: number | null, kind: '贷款' | '信用卡') {
      const day = dashboardDay(due)
      if (!inMonth(day) || (amount !== null && amount <= 0)) return
      const code = (card.currency || base || '').trim().toUpperCase()
      if (!code || amount === null) incomplete = true
      if (!code) {
        warnings.add('部分账户缺少币种，未计入待还合计')
        return
      }
      rows.push({ id: card.id, name: card.name, day, kind, amount, currency: code })
      const label = kind === '贷款' ? '贷款待还 ' : '预计待还 '
      remind(day, card.name + ' · ' + (amount === null ? '尚未出账' : label + money(amount, code)))
    }
    for (let i = 0; valid() && i < cards.length; i += 2) {
      await Promise.all(cards.slice(i, i + 2).map(async card => {
        if (planned.has(card.id)) {
          const event = planned.get(card.id)
          if (!event) {
            incomplete = true
            warnings.add('部分账户的还款计划、币种、还款日或流水待核对，暂未汇总')
          }
          if (event) record(card, event.date, event.amount, event.kind)
          return
        }
        const bill = await read('信用卡账单', monthlyCard(token, card, asOf, !p.current, cache))
        if (!bill) {
          incomplete = true
          warnings.add('部分信用卡账单资料不完整、交易超过 10,000 笔、币种不一致或未设置日期，已排除')
          return
        }
        if (bill.amount === null) warnings.add('部分信用卡尚未出账，待还合计未包含这些账单')
        record(card, bill.due, bill.amount, '信用卡')
      }))
    }
    state.repayments = rows.sort((a,b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name))
    state.incompleteRepayments = incomplete
    state.cards = rows.flatMap(({ amount, currency }) => amount === null ? [] : [{ amount, currency }])
  }) : null

  if (!overview) {
    const trend = job('净资产趋势', async () => {
      const [result] = await Promise.all([history, assetsReady])
      if (!result) return
      state.series = sheetSeries(result, state.base)
      if (state.point && result.month !== p.bucket) {
        state.point = state.series.find(row => row.bucket === p.bucket)
        state.liquid = undefined
        state.benefits = undefined
        state.assetSource = sheetSource(result.rows.find(r => r.month === p.bucket))
        warnings.add('本地与云端月份不同，历史资产按云端月报展示')
      }

    })
    emit()
    await Promise.all([trend, cardsJob])
    return
  }

  const termsJob = showReminder || !hidden.includes('定期存款') ? job('定期存款', async () => {
    const deposits = await fetchModule(() => api.fetchSeanTermDeposits(token))
    const due = deposits.items.filter(t => t.status !== 'cancelled' && t.start_date <= p.lastDay && inMonth(t.maturity_date))
    const held = due.filter(t => t.status === 'active')
    if (!p.current) {
      const closed = due.filter(t => t.status !== 'active')
      for (let i = 0; valid() && i < closed.length; i += 4) {
        await Promise.all(closed.slice(i, i + 4).map(async term => {
          const events = await read('存单事件', fetchModule(() => api.fetchSeanTermEvents(token, term.id)))
          const end = dashboardTermEnd(term, events ?? [])
          if (!end.date) warnings.add('缺少结束日期的存单已排除')
          else if (end.date >= term.maturity_date) held.push(term)
          if (end.fallback) warnings.add('部分存单按操作日估算结束日期')
        }))
      }
    }
    state.terms = held.map(t => {
      const name = t.bank_name + ' ' + t.title
      remind(t.maturity_date, name + ' 到期 · 本金 ' + money(t.principal, t.currency))
      return { currency: t.currency, amount: t.principal }
    })
  }) : null

  const reminderJob = showReminder ? job('本月资金提醒', async () => {
    const rules = await read('周期账单', fetchModule(() => api.fetchRecurringRules(token, ledger)))
    for (const r of rules?.items ?? []) {
      const { name, transaction: tx } = r.data.rule
      if (r.status === 'active' && r.next_due_at && tx.tx_type === 'expense')
        remind(dashboardDay(new Date(r.next_due_at)), name + ' · 周期支出计划 ' + money(tx.amount, tx.currency || currency))
    }
    await Promise.all([cardsJob, termsJob])
  }) : null

  const budgetJob = p.current && !hidden.includes('预算') ? job('预算', async () => {
    const [budgets, usage] = await Promise.all([
      fetchModule(() => api.fetchReadBudgets(token, ledger)), read('预算使用', fetchModule(() => api.fetchReadBudgetUsage(token, ledger))),
    ])
    const usageById = new Map(usage?.items.map(u => [u.budget_id, u.used]))
    const enabled = budgets.filter(b => b.enabled)
    const monthly = enabled.filter(b => b.period === 'monthly' && b.start_day === 1)
    if (monthly.length !== enabled.length) warnings.add('仅显示每月 1 日开始的月预算，其他周期请在预算页查看')
    state.budgets = monthly.map(b => ({
      name: b.category_name || (b.type === 'total' ? '总预算' : '分类预算'),
      total: b.type === 'total', limit: b.amount, used: usageById.get(b.id),
    }))
  }) : null

  emit()
  await Promise.all([assetsReady, cardsJob, termsJob, reminderJob, budgetJob])
}
