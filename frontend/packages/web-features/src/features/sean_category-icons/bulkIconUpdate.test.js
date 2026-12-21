import { describe, expect, it, vi } from 'vitest'
import { BulkIconChangedError, categoryIconFingerprint, categoryIconPatch, planCategoryIconUpdates, runBulkIconUpdate } from './bulkIconUpdate'

const category = (extra = {}) => ({ id: 'c1', name: '美团', kind: 'expense', created_by_user_id: 'me', level: 2, sort_order: 3,
  parent_name: '精品购物', parent_sync_id: 'parent', icon: 'shopping_bag', icon_type: 'material', last_change_id: 1, ...extra })

describe('bulk category icon matching', () => {
  it('matches healthcare, education, travel, broadband and home names without changing the home parent', () => {
    const expected = {"医院挂号": "hospital-registration", "买药": "medicine", "眼镜配镜": "eyeglasses", "学费": "tuition", "兴趣班": "hobby-class", "护照签证": "passport-visa", "行李托运": "checked-baggage", "日用百货": "household-essentials", "厨房用品": "kitchen-supplies", "清洁用品": "cleaning-supplies", "纸巾湿巾": "tissues-wipes", "洗衣护理": "laundry-care", "床上用品": "bedding", "家居收纳": "home-storage", "绿植鲜花": "plants-flowers", "饮用水": "drinking-water", "家居装饰": "home-decor", "挂号": "hospital-registration", "挂号费": "hospital-registration", "药品": "medicine", "购药": "medicine", "药费": "medicine", "配眼镜": "eyeglasses", "眼镜": "eyeglasses", "验光配镜": "eyeglasses", "学校学费": "tuition", "兴趣培训": "hobby-class", "课外兴趣班": "hobby-class", "护照": "passport-visa", "签证": "passport-visa", "签证费": "passport-visa", "托运行李": "checked-baggage", "行李费": "checked-baggage", "日用品": "household-essentials", "生活用品": "household-essentials", "厨具": "kitchen-supplies", "餐具": "kitchen-supplies", "清洁剂": "cleaning-supplies", "洗洁精": "cleaning-supplies", "纸巾": "tissues-wipes", "湿巾": "tissues-wipes", "卫生纸": "tissues-wipes", "洗衣液": "laundry-care", "洗衣": "laundry-care", "干洗": "laundry-care", "被子": "bedding", "床单": "bedding", "枕头": "bedding", "收纳用品": "home-storage", "收纳箱": "home-storage", "绿植": "plants-flowers", "鲜花": "plants-flowers", "盆栽": "plants-flowers", "桶装水": "drinking-water", "瓶装水": "drinking-water", "居家装饰": "home-decor", "装饰摆件": "home-decor", "宽带": "internet"}
    for (const [name, id] of Object.entries(expected)) {
      const [plan] = planCategoryIconUpdates([category({ name })], 'me')
      expect(plan.presetId, name).toBe(id)
      expect(plan.selected, name).toBe(true)
    }
    expect(planCategoryIconUpdates([category({ name: '居家生活' })], 'me')[0].presetId).toBe('home-living')
    expect(planCategoryIconUpdates([category({ name: '儿童买药' })], 'me')[0].selected).toBe(false)
  })

  it('matches family, bills and digital additions and complete utility aliases', () => {
    const expected = {"车险": "car-insurance", "深圳水务": "shenzhen-water", "电信话费": "telecom-phone-bill", "移动话费": "mobile-phone-bill", "孝敬父母": "parents-support", "孝敬长辈": "elders-support", "生日礼": "birthday-gift", "小朋友零花钱": "child-pocket-money", "电脑": "computer", "电脑配件": "computer-accessories", "手机": "mobile-phone", "手机配件": "mobile-accessories", "汽车年检": "car-inspection", "车辆违章": "traffic-fine", "家庭维修": "home-repair", "健康体检": "health-check", "牙科": "dental-care", "人情礼金": "gift-money", "满月礼": "baby-gift", "宽带续费": "internet", "燃气费": "gas", "过路费": "toll", "停车费": "parking", "汽车保养": "maintenance", "学习培训": "education"}
    for (const [name, id] of Object.entries(expected)) {
      const [plan] = planCategoryIconUpdates([category({ name })], 'me')
      expect(plan.presetId, name).toBe(id)
      expect(plan.selected, name).toBe(true)
    }
  })

  it('matches new finance and transport names without changing transaction types or guessing recipients', () => {
    const names = { '抖音电商': 'merchant-douyin-shop', '出租车': 'taxi', '地铁': 'metro', '高铁': 'rail', '飞机': 'flight', '微信红包': 'wechat-red-envelope', '支付宝红包': 'alipay-red-envelope', '转账': 'person-transfer', '转账给某某': 'person-transfer', '加油卡': 'fuel-card', '理财支出': 'investment-expense', '黄金支出': 'gold-expense', '综合支出': 'general-expense' }
    for (const [name, id] of Object.entries(names)) {
      const [plan] = planCategoryIconUpdates([category({ name })], 'me')
      expect(plan.presetId, name).toBe(id)
      expect(plan.selected).toBe(true)
      expect(plan.category.kind).toBe('expense')
    }
    expect(planCategoryIconUpdates([category({ name: '转账给张三' })], 'me')[0].selected).toBe(false)
    expect(planCategoryIconUpdates([category({ name: '转账', kind: 'transfer' })], 'me')).toEqual([])
  })
  it('prefers the exact category name over broad parent aliases', () => {
    const [parent, child] = planCategoryIconUpdates([category({ name: '精品购物' }), category({ id: 'c2' })], 'me')
    expect(parent.presetId).toBe('shopping')
    expect(child.presetId).toBe('merchant-meituan')
    expect(parent.selected && child.selected).toBe(true)
  })
  it('matches normalized full aliases but never guesses by substrings', () => {
    const [alias, partial, normalized] = planCategoryIconUpdates([category({ name: '跨越速运' }), category({ id: '2', name: '美团聚餐' }), category({ id: '3', name: ' 融Ｅ贷 ' })], 'me')
    expect(alias.match).toBe('ambiguous') // courier and reimbursement both have this keyword
    expect(alias.selected).toBe(false)
    expect(partial.presetId).toBe('')
    expect(normalized.presetId).toBe('rong-e-loan')
  })
  it('keeps all custom and uploaded images unchecked even on exact matches', () => {
    for (const extra of [{ icon_type: 'custom' }, { icon_cloud_file_id: 'image' }, { custom_icon_path: '/local/image.png' }]) {
      const [plan] = planCategoryIconUpdates([category(extra)], 'me')
      expect(plan.presetId).toBe('merchant-meituan')
      expect(plan.selected).toBe(false)
    }
  })
  it('excludes other users, unknown owners and virtual transfer categories', () => {
    expect(planCategoryIconUpdates([category({ created_by_user_id: 'other' }), category({ created_by_user_id: null }), category({ kind: 'transfer' })], 'me')).toEqual([])
  })
  it('ignores a global cursor bump while detecting edits to classification and image fields', () => {
    expect(categoryIconFingerprint(category())).toBe(categoryIconFingerprint(category({ last_change_id: 500 })))
    for (const extra of [{ name: 'new' }, { parent_sync_id: 'new' }, { kind: 'income' }, { icon_cloud_sha256: 'new' }, { sort_order: 99 }]) {
      expect(categoryIconFingerprint(category(extra))).not.toBe(categoryIconFingerprint(category()))
    }
    expect(Object.keys(categoryIconPatch({ fileId: 'f', sha256: 'h' })).sort()).toEqual(['custom_icon_path', 'icon', 'icon_cloud_file_id', 'icon_cloud_sha256', 'icon_type'])
  })
})

describe('bulk category icon execution', () => {
  const selection = id => ({ category: category({ id }), preset: { id: 'merchant-meituan' } })
  it('preserves successful commits and reports failures and changed rows separately', async () => {
    const upload = vi.fn().mockRejectedValueOnce(new Error('upload failed')).mockResolvedValue({ fileId: 'f', sha256: 'h' })
    const commit = vi.fn().mockResolvedValueOnce('updated').mockRejectedValueOnce(new BulkIconChangedError())
    const progress = vi.fn()
    const result = await runBulkIconUpdate(['1', '2', '3'].map(selection), { active: () => true, upload, commit, progress })
    expect(result.map(r => r.status)).toEqual(['failed', 'updated', 'changed'])
    expect(commit).toHaveBeenCalledTimes(2)
    expect(progress).toHaveBeenLastCalledWith(result)
  })
  it('stops after an in-flight upload without submitting its patch or starting another upload', async () => {
    let active = true
    const upload = vi.fn(async () => { active = false; return { fileId: 'f', sha256: 'h' } })
    const commit = vi.fn()
    const result = await runBulkIconUpdate(['1', '2'].map(selection), { active: () => active, upload, commit, progress: vi.fn() })
    expect(result.map(r => r.status)).toEqual(['stopped', 'stopped'])
    expect(upload).toHaveBeenCalledTimes(1)
    expect(commit).not.toHaveBeenCalled()
  })
})
