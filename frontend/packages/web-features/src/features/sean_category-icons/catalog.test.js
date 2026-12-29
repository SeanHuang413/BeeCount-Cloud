import { describe, expect, it, vi, afterEach } from 'vitest'
import { CATEGORY_ICON_PRESETS, filterCategoryIconPresets } from './catalog'
import { categoryPresetFile } from './presetFile'
import { readFileSync } from 'node:fs'

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('category icon presets', () => {
  it('finds shared subjects by the actual category names', () => {
    expect(filterCategoryIconPresets('天然气-2').map(p => p.id)).toEqual(['gas'])
    expect(filterCategoryIconPresets('金鹅下蛋').map(p => p.id)).toEqual(['salary'])
    expect(filterCategoryIconPresets('山姆超市').map(p => p.id)).toEqual(['merchant-sams'])
    expect(filterCategoryIconPresets('淘宝购物').map(p => p.id)).toEqual(['merchant-taobao'])
    expect(filterCategoryIconPresets('京东电商').map(p => p.id)).toEqual(['merchant-jd'])
    expect(filterCategoryIconPresets('沃尔玛超市').map(p => p.id)).toEqual(['merchant-walmart'])
    expect(filterCategoryIconPresets('i茅台').map(p => p.id)).toEqual(['liquor-trade'])
    expect(filterCategoryIconPresets('不存在的分类')).toEqual([])
  })
  it('finds everyday, social and financial presets by common names', () => {
    for (const [query, id] of [['洗发水', 'bath-care'], ['人情来往', 'tea-gift'], ['定期定额', 'fund-plan'], ['积分兑换', 'card-points'], ['银行汇款', 'bank-wire']]) {
      expect(filterCategoryIconPresets(query).map(p => p.id)).toContain(id)
    }
  })
  it('covers every preset and intersects topic filters with search', () => {
    const topics = ["food","home","people","family","travel","health","fun","invest","card","transfer","income","brands","other"]
    const grouped = new Set(topics.flatMap(group => filterCategoryIconPresets('', group)))
    expect(CATEGORY_ICON_PRESETS.filter(item => !grouped.has(item)).map(item => item.id)).toEqual([])
    expect(filterCategoryIconPresets('还信用卡', 'card').map(p => p.id)).toEqual(['card-pay'])
    expect(filterCategoryIconPresets('还信用卡', 'food')).toEqual([])
    expect(filterCategoryIconPresets('股票卖出', 'invest').map(p => p.id)).toEqual(['stock-sell'])
    expect(filterCategoryIconPresets('AA', 'transfer').map(p => p.id)).toEqual(['split-in', 'split-out'])
  })
  it('finds all four benefit illustrations under health', () => {
    for (const name of ['社会保障', '养老保险', '医保', '平安保险']) {
      expect(filterCategoryIconPresets(name, 'health').some(item => item.label === name)).toBe(true)
    }
  })
  it('has distinct preset IDs and only packaged sources', () => {
    expect(new Set(CATEGORY_ICON_PRESETS.map(p => p.id)).size).toBe(382)
    expect(CATEGORY_ICON_PRESETS.every(p => p.src && !p.src.startsWith('https://'))).toBe(true)
  })
  it('provides a dedicated account transfer preset alongside red-envelope transfers', () => {
    expect(filterCategoryIconPresets('账户转账').map(p => p.id)).toEqual(['account-transfer'])
    expect(filterCategoryIconPresets('资金调拨').map(p => p.id)).toEqual(['account-transfer'])
    expect(filterCategoryIconPresets('红包转账').map(p => p.id)).toContain('transfer')
  })
  it('finds the finance and transport requests while keeping existing IDs and labels', () => {
    const names = { 'i茅台': 'liquor-trade', '飞天茅台': 'liquor-trade', '抖音电商': 'merchant-douyin-shop', '出租车': 'taxi', '地铁': 'metro', '高铁': 'rail', '飞机': 'flight', '微信红包': 'wechat-red-envelope', '支付宝红包': 'alipay-red-envelope', '转账给某某': 'person-transfer', '加油卡': 'fuel-card', '理财支出': 'investment-expense', '黄金支出': 'gold-expense', '综合支出': 'general-expense' }
    for (const [name, id] of Object.entries(names)) expect(filterCategoryIconPresets(name).map(p => p.id)).toContain(id)
    const labels = { 'liquor-trade': 'i茅台', 'merchant-douyin-shop': '抖音商城', taxi: '打车出租', metro: '幸福地铁', rail: '火车高铁', flight: '飞机机票', 'account-transfer': '账户转账', transfer: '红包转账' }
    for (const [id, name] of Object.entries(labels)) expect(CATEGORY_ICON_PRESETS.find(p => p.id === id).label).toBe(name)
  })
  it('provides every requested expense and income name as a distinct packaged preset', () => {
    const names = ['精品购物', '美团', '寄快递', '跨越快递', '京东快递', '顺丰快递', '老家建房', '爱心公益', '车辆管理', '汽车美容', '数码产品', '代购', '财富自由', '移民补贴', '幸福报销', '跨越报销', '借贷款', '个人借款', '融e贷', '银行贷款', '投资收入', '积存金赎回', '奇迹再现', '退款', '信用卡立减金']
    const presets = names.map(name => {
      const matches = filterCategoryIconPresets(name).filter(p => p.label === name)
      expect(matches, name).toHaveLength(1)
      return matches[0]
    })
    expect(new Set(presets.map(p => p.id)).size).toBe(25)
    expect(CATEGORY_ICON_PRESETS.find(p => p.id === 'refund').label).toBe('退款退货')
    expect(CATEGORY_ICON_PRESETS.find(p => p.id === 'loan').label).toBe('贷款月供')
  })
  it('packages the same shopping subjects that are available for independent upload', () => {
    expect(filterCategoryIconPresets('小象超市').map(p => p.id)).toEqual(['merchant-xiaoxiang'])
    expect(filterCategoryIconPresets('叮咚买菜').map(p => p.id)).toEqual(['merchant-dingdong'])
    expect(filterCategoryIconPresets('沙井老店').map(p => p.id)).toEqual(['payment'])
    for (const id of ['merchant-xiaoxiang', 'merchant-dingdong']) {
      expect(filterCategoryIconPresets('精品购物', 'supermarket').map(p => p.id)).toContain(id)
    }
  })
  it('finds the additional expense and reimbursement subjects by their category names', () => {
    const expected = { '飞哥结婚': 'feige-wedding', '喜酒': 'wedding-banquet', '平账': 'balance-adjustment', '鞋子': 'shoes', '衣服': 'everyday-clothes', '包包': 'handbag', '其他报销': 'other-reimbursement', '拼多多': 'merchant-pinduoduo' }
    for (const [name, id] of Object.entries(expected)) {
      expect(filterCategoryIconPresets(name).map(p => p.id)).toEqual([id])
    }
    expect(filterCategoryIconPresets('居家生活').map(p => p.id)).toEqual(["home-living", "shoes", "everyday-clothes", "handbag", "household-essentials", "kitchen-supplies", "cleaning-supplies", "tissues-wipes", "laundry-care", "bedding", "home-storage", "plants-flowers", "drinking-water", "home-decor"])
    expect(filterCategoryIconPresets('人情来往').map(p => p.id)).toContain('wedding-banquet')
    expect(filterCategoryIconPresets('幸福报销').map(p => p.id)).toContain('other-reimbursement')
    expect(filterCategoryIconPresets('精品购物').map(p => p.id)).toContain('merchant-pinduoduo')
  })
  it('ships every multicolor illustration with an editable, self-contained source', () => {
    for (const preset of CATEGORY_ICON_PRESETS) {
      expect(preset.colorMode).toBe('multicolor')
      expect(preset.sourceKind).toBe('svg')
      const svg = readFileSync(new URL(`./assets/pastel-vector-v2/${preset.id}.svg`, import.meta.url), 'utf8')
      expect(svg).toContain('viewBox="0 0 64 64"')
      expect(svg).not.toMatch(/<script|<image|https?:\/\/(?!www.w3.org)/)
    }
  })
  it('separates online stores, supermarkets and convenience stores', () => {
    expect(filterCategoryIconPresets('', 'ecommerce')).toHaveLength(12)
    expect(filterCategoryIconPresets('', 'supermarket')).toHaveLength(16)
    expect(filterCategoryIconPresets('', 'convenience')).toHaveLength(4)
    expect(filterCategoryIconPresets('山姆', 'ecommerce')).toEqual([])
    expect(filterCategoryIconPresets('711', 'convenience').map(p => p.id)).toEqual(['merchant-seven-eleven'])
    expect(filterCategoryIconPresets('jd', 'ecommerce').map(p => p.id)).toEqual(['merchant-jd'])
  })
  it('does not upload an HTTP error page as an icon', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    await expect(categoryPresetFile(CATEGORY_ICON_PRESETS[0])).rejects.toThrow('Unable to load')
  })
  it('rejects empty preset data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => ({ size: 0 }) }))
    await expect(categoryPresetFile(CATEGORY_ICON_PRESETS[0])).rejects.toThrow('empty')
  })
  it('exports vector presets as 512px PNGs and releases the temporary image URL', async () => {
    const svg = new Blob(['<svg/>'], { type: 'image/svg+xml' })
    const png = new Blob(['encoded png'], { type: 'image/png' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => svg }))
    vi.stubGlobal('File', class extends Blob { constructor(parts, name, options) { super(parts, options); this.name = name } })
    vi.stubGlobal('Image', class { async decode() {} })
    const drawImage = vi.fn()
    const canvas = { getContext: () => ({ drawImage }), toBlob: callback => callback(png) }
    vi.stubGlobal('document', { createElement: () => canvas })
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    const file = await categoryPresetFile(CATEGORY_ICON_PRESETS.find(p => p.id === 'gas'))
    expect(file.name).toBe('gas.png')
    expect(file.type).toBe('image/png')
    expect(canvas.width).toBe(512)
    expect(canvas.height).toBe(512)
    expect(drawImage.mock.calls[0].slice(1)).toEqual([0, 0, 512, 512])
    expect(revoke).toHaveBeenCalledOnce()
  })
  it('releases the temporary image URL when SVG decoding fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['svg']) }))
    vi.stubGlobal('Image', class { async decode() { throw new Error('decode failed') } })
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    await expect(categoryPresetFile(CATEGORY_ICON_PRESETS.find(p => p.id === 'gas'))).rejects.toThrow('decode failed')
    expect(revoke).toHaveBeenCalledOnce()
  })
  it('uses the colored vector source when exporting a PNG preset in income colors', async () => {
    const preset = { id: 'colored-png-test', src: '/original.png', colorSrc: '/colored-png-test.svg', sourceKind: 'png' }
    const fetchMock = vi.fn(async url => url === preset.colorSrc
      ? { ok: true, text: async () => '<svg stroke="#496A88" fill="#C7DAE8"/>' }
      : { ok: true, blob: async () => new Blob(['svg'], { type: 'image/svg+xml' }) })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('File', class extends Blob { constructor(parts, name, options) { super(parts, options); this.name = name } })
    vi.stubGlobal('Image', class { async decode() {} })
    const drawImage = vi.fn()
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage }), toBlob: callback => callback(new Blob(['png'])) }) })
    const result = await categoryPresetFile(preset, { outline: 'rgb(120,80,240)', fill: 'rgb(225,217,252)' })
    expect(result.type).toBe('image/png')
    expect(result.name).toBe('colored-png-test.png')
    expect(fetchMock.mock.calls[0][0]).toBe(preset.colorSrc)
    expect(decodeURIComponent(fetchMock.mock.calls[1][0])).toContain('rgb(120,80,240)')
    expect(drawImage).toHaveBeenCalledOnce()
  })
  it.each(['expense', 'transfer'])('exports the same marked multicolor source shown for %s', async (kind) => {
    const preset = { id: `marked-${kind}-test`, colorMode: 'multicolor', sourceKind: 'svg', src: `/marked-${kind}-test.svg`, colorSrc: `/marked-${kind}-test.svg` }
    const fetchMock = vi.fn(async url => url === preset.src
      ? { ok: true, text: async () => '<svg viewBox="0 0 64 64"><path fill="#A9D3F5"/></svg>' }
      : { ok: true, blob: async () => new Blob(['marked svg'], { type: 'image/svg+xml' }) })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('File', class extends Blob { constructor(parts, name, options) { super(parts, options); this.name = name } })
    vi.stubGlobal('Image', class { async decode() {} })
    const drawImage = vi.fn()
    const canvas = { getContext: () => ({ drawImage }), toBlob: callback => callback(new Blob(['png'])) }
    vi.stubGlobal('document', { createElement: () => canvas })
    const file = await categoryPresetFile(preset, { outline: 'rgb(30,160,200)', fill: 'rgb(206,234,243)', badgeKind: kind })
    expect(file.name).toBe(`${preset.id}.png`)
    const source = decodeURIComponent(fetchMock.mock.calls[1][0])
    expect(source).toContain(`data-preset-kind="${kind}"`)
    expect(source).toContain('fill="#A9D3F5"')
    expect(canvas.width).toBe(512)
    expect(drawImage).toHaveBeenCalledOnce()
  })
})
