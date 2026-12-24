import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { InvestmentData } from '@beecount/api-client'
import { InvestmentPositionForm } from '../../../packages/web-features/src/features/sean_investment/InvestmentForms'
import { InvestmentBatchPrices } from '../../../packages/web-features/src/features/sean_investment/InvestmentBatchPrices'

it('renders position dialogs on HTTP without crypto.randomUUID', () => {
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
  try {
    const data = { accounts: [{ id: 'a', name: 'A', currency: 'CNY' }], positions: [], labels: [] } as unknown as InvestmentData
    expect(renderToStaticMarkup(<InvestmentPositionForm data={data} busy={false} onSave={vi.fn()} />)).toContain('保存品种资料')
    expect(renderToStaticMarkup(<InvestmentBatchPrices positions={[]} busy={false} onSave={vi.fn()} />)).toContain('<form')
  } finally {
    vi.unstubAllGlobals()
  }
})
