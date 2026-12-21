// Optional design QA/export helper. Requires sharp (available in the desktop
// workspace runtime); it is not a production dependency. SVGs stay editable.
const fs = require('node:fs/promises')
const path = require('node:path')
const sharp = require('sharp')
const root = path.resolve(__dirname, '../..')
const source = path.join(root, 'frontend/packages/web-features/src/features/sean_category-icons/assets/pastel-vector-v2')
const output = path.join(root, 'output/category-icons/pastel-vector-v2')
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')

async function main() {
  const { icons } = JSON.parse(await fs.readFile(path.join(output, 'manifest.json'), 'utf8'))
  await fs.mkdir(path.join(output, 'png'), { recursive: true })
  const layers = []
  for (const [index, { id, label }] of icons.entries()) {
    const svg = await fs.readFile(path.join(source, `${id}.svg`))
    const png = await sharp(svg).png().toBuffer()
    const meta = await sharp(png).metadata()
    if (meta.width !== 512 || meta.height !== 512 || !meta.hasAlpha) throw new Error(`Invalid export: ${id}`)
    const corner = await sharp(png).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer()
    if (corner[3] !== 0) throw new Error(`Opaque background: ${id}`)
    await fs.writeFile(path.join(output, 'png', `${id}.png`), png)
    const x = (index % 10) * 160
    const y = Math.floor(index / 10) * 205 + 100
    for (const [size, dx, dy] of [[88, 36, 10], [42, 33, 145], [32, 93, 150]]) {
      layers.push({ input: await sharp(svg).resize(size, size).png().toBuffer(), left: x + dx, top: y + dy })
    }
    layers.push({ input: Buffer.from(`<svg width="160" height="205"><text x="80" y="120" text-anchor="middle" font-family="Microsoft YaHei,sans-serif" font-size="13" fill="#40566F">${escape(label)}</text><text x="80" y="137" text-anchor="middle" font-family="Arial,sans-serif" font-size="9" fill="#758296">${escape(id)}</text></svg>`), left: x, top: y })
  }
  layers.push({ input: Buffer.from('<svg width="1600" height="90"><text x="32" y="40" font-size="26" font-family="Microsoft YaHei,sans-serif" fill="#40566F">鲜彩分类图标 · ' + icons.length + ' 项</text><text x="32" y="70" font-size="15" font-family="Microsoft YaHei,sans-serif" fill="#758296">矢量图标 / 透明 PNG / 每项下方为 42px 和 32px 实际尺寸</text></svg>'), left: 0, top: 0 })
  await sharp({ create: { width: 1600, height: 100 + Math.ceil(icons.length / 10) * 205, channels: 4, background: '#ffffff' } }).composite(layers).png().toFile(path.join(output, 'overview.png'))
  const additions = process.argv.includes('--additions')
  const brands = process.argv.includes('--brands')
  const requested = process.argv.includes('--requested')
  const homeHealth = process.argv.includes('--home-health')
  const familyDigital = process.argv.includes('--family-digital')
  const financeTransport = process.argv.includes('--finance-transport')
  const extended = process.argv.includes('--extended')
  const columns = extended ? 10 : homeHealth || familyDigital || requested || financeTransport ? 5 : additions ? 3 : 4
  const everyday = process.argv.includes('--everyday')
  const samples = extended ? icons.slice(223, 378).map(icon => icon.id) : everyday ? ["bath-care","umbrella","bread","battery","house-gift","visit-gift","tea-gift","toast","stock-trade","fund-plan","bond","fund-portfolio","card-annual","card-install","card-points","card-bill","bank-wire","wallet-topup","atm-out","wire-fee"] : homeHealth ? ["hospital-registration", "medicine", "eyeglasses", "tuition", "hobby-class", "passport-visa", "checked-baggage", "internet", "household-essentials", "kitchen-supplies", "cleaning-supplies", "tissues-wipes", "laundry-care", "bedding", "home-storage", "plants-flowers", "drinking-water", "home-decor"] : familyDigital ? ["car-insurance", "shenzhen-water", "telecom-phone-bill", "mobile-phone-bill", "parents-support", "elders-support", "birthday-gift", "child-pocket-money", "computer", "computer-accessories", "mobile-phone", "mobile-accessories", "car-inspection", "traffic-fine", "home-repair", "health-check", "dental-care", "gift-money", "baby-gift"] : financeTransport ? ['liquor-trade', 'merchant-douyin-shop', 'taxi', 'metro', 'rail', 'flight', 'wechat-red-envelope', 'alipay-red-envelope', 'person-transfer', 'fuel-card', 'investment-expense', 'gold-expense', 'general-expense'] : requested ? ['shopping', 'merchant-meituan', 'send-parcel', 'courier-kye', 'courier-jd', 'courier-sf', 'hometown-construction', 'charity-care', 'car', 'car-detailing', 'devices', 'proxy-shopping', 'wealth', 'immigration-subsidy', 'receipt', 'kye-reimbursement', 'borrowing', 'personal-borrowing', 'rong-e-loan', 'bank-loan', 'investment-income', 'gold-redemption', 'cashback', 'refund-income', 'credit-card-discount'] : brands ? ['merchant-xiaoxiang', 'merchant-dingdong', 'merchant-jd', 'merchant-tmall', 'merchant-taobao', 'merchant-mi-shop', 'merchant-walmart', 'merchant-hema', 'merchant-costco', 'merchant-lawson', 'merchant-familymart', 'merchant-seven-eleven'] : additions ? ['feige-wedding', 'wedding-banquet', 'merchant-pinduoduo', 'balance-adjustment', 'home-living', 'shoes', 'everyday-clothes', 'handbag', 'other-reimbursement'] : ['food', 'shopping', 'car', 'medical', 'fuel', 'parking', 'repair', 'membership']
  const financeTransportLabels = { 'liquor-trade': 'i茅台 · 飞天茅台', 'merchant-douyin-shop': '抖音电商', taxi: '出租车', metro: '地铁', rail: '高铁', flight: '飞机', 'person-transfer': '转账给他人' }
  const sampleLayers = []
  for (const [index, id] of samples.entries()) {
    const x = (index % columns) * 220
    const y = Math.floor(index / columns) * 210
    sampleLayers.push({ input: await sharp(path.join(source, `${id}.svg`)).resize(128, 128).png().toBuffer(), left: x + 46, top: y + 24 })
    const label = (financeTransport && financeTransportLabels[id]) || icons.find(icon => icon.id === id).label
    sampleLayers.push({ input: Buffer.from(`<svg width="220" height="210"><text x="110" y="181" text-anchor="middle" font-family="Microsoft YaHei,sans-serif" font-size="16" fill="#40566F">${escape(label)}</text></svg>`), left: x, top: y })
  }
  await sharp({ create: { width: columns * 220, height: Math.ceil(samples.length / columns) * 210, channels: 4, background: '#ffffff' } }).composite(sampleLayers).png().toFile(path.join(output, extended ? 'extended-preview.png' : everyday ? 'everyday-preview.png' : homeHealth ? 'home-health-preview.png' : familyDigital ? 'family-digital-preview.png' : financeTransport ? 'finance-transport-preview.png' : requested ? 'requested-preview.png' : brands ? 'brands-preview.png' : additions ? 'additions.png' : 'sample.png'))
  if (process.argv.includes('--transfer')) {
    // Use the same badge renderer as the picker/PNG export, rather than a copy.
    const ts = require(path.join(root, 'frontend/apps/web/node_modules/typescript'))
    const badgeSource = await fs.readFile(path.join(source, '../../presetBadge.ts'), 'utf8')
    const compiled = ts.transpileModule(badgeSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
    const api = {}
    new Function('exports', compiled)(api)
    const svg = await fs.readFile(path.join(source, 'account-transfer.svg'), 'utf8')
    const marked = api.addPresetKindBadge(svg, { outline: 'rgb(99,102,190)', fill: 'rgb(221,221,241)', badgeKind: 'transfer' })
    await sharp(Buffer.from(marked)).png().toFile(path.join(output, 'transfer-icon.png'))
  }
  await require('./export_category_icon_uploads.cjs').exportCategoryIconUploads(root)
  console.log(`Verified and exported ${icons.length} transparent 512px PNGs; wrote overview.png`)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
