import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { DashboardPanel, dashboardPeriod } from '@beecount/web-features'

it('shows ledger totals without inventing asset data while the other requests are pending', () => {
  const p = dashboardPeriod('2026-07', false, new Date(2026, 6, 16), true)
  const html = renderToStaticMarkup(<DashboardPanel transactions={[]} p={p} currency="CNY"
    truncated={false} hidden={[]} masked={false} aligned={true} />)
  expect(html).toContain('分类收支趋势')
  expect(html).toContain('收入合计')
  expect(html).toContain('月度收入')
  expect(html).toContain('月度支出')
  expect(html).not.toContain('净资产')
  expect(html).not.toContain('本月资金提醒')
})


it('separates current benefits from monthly budgets and protects hidden amounts', () => {
  const props = { transactions: [], p: dashboardPeriod('2026-07', false, new Date(2026, 6, 16), true),
    currency: 'CNY', truncated: false, hidden: [], masked: false, aligned: true,
    extra: { pending: [], base: 'CNY', series: [], warnings: [], cards: [], terms: [], reminders: [],
      assetsReady: true, benefits: { accounts: [], totals: [] },
      budgets: [{ name: '总预算', total: true, limit: 100, used: 125 }, { name: '餐饮', total: false, limit: 10, used: 0 }] } }
  const dashboard = renderToStaticMarkup(<DashboardPanel {...props} p={dashboardPeriod('2025-12', true, new Date(2026, 6, 16), true)} />)
  const overview = renderToStaticMarkup(<DashboardPanel {...props} overview />)
  expect(dashboard).toContain('保障与权益 · 当前余额')
  expect(dashboard.indexOf('保障与权益 · 当前余额')).toBeLessThan(dashboard.indexOf('净资产趋势'))
  expect(overview).not.toContain('保障与权益')
  for (const title of ['分类收支趋势', '收入合计', '支出合计', '0 笔']) {
    expect(dashboard).toContain(title)
    expect(overview).not.toContain(title)
  }
  for (const title of ['本月资金提醒', '本月信用卡待还', '本月定期到期', '本月预算剩余', '125.00%', '0.00%', '超预算']) {
    expect(overview).toContain(title)
    expect(dashboard).not.toContain(title)
  }
  const masked = renderToStaticMarkup(<DashboardPanel {...props} overview masked />)
  expect(masked).not.toContain('125.00%')
  expect(masked).not.toContain('合计')
})

it('keeps current-only sections out of past months', () => {
  const p = dashboardPeriod('2025-12', false, new Date(2026, 0, 1), true)
  const html = renderToStaticMarkup(<DashboardPanel overview transactions={[]} p={p} currency="CNY"
    truncated={false} hidden={[]} masked={false} aligned={true} />)
  expect(html).toContain('当月到期账单')
  expect(html).toContain('当月定期到期')
  expect(html).not.toContain('本月资金提醒')
  expect(html).not.toContain('预算')
  expect(html).not.toContain('分类收支趋势')
  expect(html).not.toContain('收入分类')
})

it('shows two default flow series, optional net and monthly data only when unmasked', () => {
  const props = { transactions: [], p: dashboardPeriod('2026-07', false, new Date(2026, 6, 16), true),
    currency: 'CNY', truncated: false, hidden: [], aligned: true }
  const html = renderToStaticMarkup(<DashboardPanel {...props} masked={false} />)
  expect(html).toContain('收支趋势')
  expect(html).toContain('逐月数据')
  const legend = html.slice(html.indexOf('逐月数据'), html.indexOf('分类收支趋势'))
  expect(legend.match(/aria-pressed="true"/g)).toHaveLength(2)
  expect(legend.match(/aria-pressed="false"/g)).toHaveLength(1)
  expect(renderToStaticMarkup(<DashboardPanel {...props} masked />)).not.toContain('逐月数据')
})
