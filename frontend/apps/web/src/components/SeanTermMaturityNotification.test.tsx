import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CloudNotification } from '@beecount/api-client'
import { termMaturityPresentation } from './SeanTermMaturityNotification'
import { supportsNotification } from './NotificationCard'
import zhCN from '../i18n/zh-CN'

const t = (key: string, params?: Record<string, string | number>) => {
  const template = zhCN[key as keyof typeof zhCN] || key
  return template.replace(/\{(\w+)\}/g, (_, name) => String(params?.[name] ?? name))
}
const notice: CloudNotification<'term_deposit_maturity'> = {
  id: 'term:test', type: 'term_deposit_maturity', unread: true, deposit_id: 'deposit',
  title: '备用金', bank_name: '招商银行', maturity_date: '2026-12-07',
  days_remaining: 7, principal: 10000, currency: 'CNY', timezone: 'Asia/Shanghai',
}

describe('term deposit notification presentation', () => {
  it('registers in the official center and links to the existing management page', () => {
    expect(supportsNotification(notice)).toBe(true)
    const card = termMaturityPresentation(notice, t)
    expect(card.title).toBe('定期存款即将到期')
    expect(card.summary).toBe('备用金 · 招商银行')
    expect(card.action.to).toBe('/app/sean-term-deposits')
    const details = renderToStaticMarkup(card.details)
    expect(details).toContain('还剩 7 天')
    expect(details).toContain('2026-12-07')
    expect(details).toContain('10,000.00')
    expect(details).toContain('Asia/Shanghai')
  })
  it.each([0, -1])('marks maturity day and overdue notices as pending (%s days)', days_remaining => {
    const card = termMaturityPresentation({ ...notice, days_remaining }, t)
    expect(card.title).toBe('定期存款已到期')
    expect(renderToStaticMarkup(card.details)).toContain('待处理')
    expect(renderToStaticMarkup(card.details)).not.toContain('还剩')
  })
})
