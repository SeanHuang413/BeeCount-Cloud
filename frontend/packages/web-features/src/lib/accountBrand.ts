export type BrandAccount = { name?: string | null; bank_name?: string | null; account_type?: string | null }

// Only local, reviewed filenames may become image URLs.
const brands = [
  ['bank', 'icbc.svg', '工商银行|工商银卡|工行|工银|ICBC'],
  ['bank', 'abc.svg', '农业银行|农行|农银|ABC'],
  ['bank', 'boc.svg', '中国银行|中行|中银|BOC'],
  ['bank', 'ccb.svg', '建设银行|建行|建银|CCB'],
  ['bank', 'boco.svg', '交通银行|交行|交银|BOCOM'],
  ['bank', 'post.svg', '邮政储蓄|邮储|PSBC'],
  ['bank', 'cmbchina.svg', '招商银行|招行|招商卡|CMB'],
  ['bank', 'citic.svg', '中信银行|中信卡|CITIC'],
  ['bank', 'cib.svg', '兴业银行|兴业卡|CIB'],
  ['bank', 'cmbc.svg', '民生银行|民生卡|CMBC'],
  ['bank', 'spdb.svg', '浦发银行|浦东发展银行|浦发|SPDB'],
  ['bank', 'gdb.svg', '广发银行|广发卡|CGB'],
  ['bank', 'hxb.svg', '华夏银行|华夏卡|HXB'],
  ['bank', 'bccb.svg', '北京银行|京行'],
  ['bank', 'brcb.svg', '北京农商|北京农村商业银行'],
  ['bank', 'njcb.svg', '南京银行'],
  ['bank', 'ceb.png', '光大银行|光大卡|CEB'],
  ['bank', 'pab.png', '平安银行|平安卡|平安信用卡|平安储蓄卡'],
  ['bank', 'czb.png', '浙商银行'],
  ['bank', 'cbb.png', '渤海银行'],
  ['bank', 'hfb.png', '恒丰银行'],
  ['bank', 'nbcb.png', '宁波银行'],
  ['bank', 'hzbank.png', '杭州银行'],
  ['bank', 'jsb.png', '江苏银行'],
  ['bank', 'gzcb.png', '广州银行'],
  ['bank', 'shrcb.png', '上海农商|上海农村商业银行'],
  ['bank', 'szrcb.png', '深圳农商|深圳农村商业银行'],
  ['bank', 'hsbc.png', '汇丰银行|汇丰|HSBC'],
  ['bank', 'sc.png', '渣打银行|渣打'],
  ['payment', 'alipay.png', '支付宝|余额宝|ALIPAY'],
  ['payment', 'wechat.png', '微信|零钱通|WECHAT'],
  ['broker', 'eastmoney.png', '东方财富|东财证券'],
  ['broker', 'citics.png', '中信证券'],
  ['broker', 'ht.png', '华泰证券|涨乐财富通'],
  ['broker', 'gf2.png', '广发证券|广发易淘金'],
  ['broker', 'csc.png', '中信建投'],
  ['broker', 'gz.png', '国信证券'],
  ['broker', 'cgs.png', '银河证券'],
  ['broker', 'cicc.png', '中金公司|中金财富|中金证券'],
  ['broker', 'swhy.png', '申万宏源'],
  ['broker', 'zs.png', '浙商证券'],
  ['broker', 'fz.png', '方正证券'],
  ['broker', 'ebsc.png', '光大证券'],
  ['insurance', 'pingan.png', '中国平安|平安保险|平安人寿|平安养老|平安财险|平安健康|平安车险'],
  ['insurance', 'picc.png', '中国人民保险|中国人保|人保财险|人保寿险|PICC'],
  ['insurance', 'cpic.png', '太平洋保险|太平洋人寿|太平洋财险|中国太保|太保寿险|CPIC'],
  ['insurance', 'chinalife.png', '中国人寿|国寿'],
  ['insurance', 'taikang.png', '泰康保险|泰康人寿|泰康养老'],
  ['insurance', 'aia.png', '友邦保险|友邦人寿|AIA'],
  ['insurance', 'nci.png', '新华保险|新华人寿'],
] as const

const aliases = brands.flatMap(([kind, file, names]) =>
  names.split('|').map(alias => ({ kind, file, alias,
    pattern: /^[A-Z]+$/.test(alias) ? new RegExp('(^|[^A-Z])' + alias + '([^A-Z]|$)') : null })))
  .sort((a, b) => b.alias.length - a.alias.length)

const shortBanks = new Map(aliases
  .filter(item => item.kind === 'bank' && item.alias.endsWith('银行'))
  .map(item => [item.alias.slice(0, -2), item.file]))

function normalize(name?: string | null) {
  return (name ?? '').normalize('NFKC').toUpperCase().replace(/\s+/g, '')
}

function identify(name: string, kind?: string): string | undefined {
  if (!name) return
  if (kind === 'bank' && !name.includes('银行')) {
    const short = name.replace(/(?:信用卡|储蓄卡|借记卡|银行卡)?[-_*]*[0-9]*$/, '')
    const file = shortBanks.get(short)
    if (file) return file
  }
  if (name === '平安' && kind === 'insurance') return 'pingan.png'
  if (name.includes('证券') && kind !== 'broker') return kind ? undefined : identify(name, 'broker')
  for (const item of aliases) {
    if (kind && item.kind !== kind) continue
    if (item.pattern ? item.pattern.test(name) : name.includes(item.alias)) return item.file
  }
}

export function accountBrand(account: BrandAccount): string | undefined {
  const type = account.account_type || ''
  if (type === 'alipay' || type === 'wechat') return type + '.png'
  const bank = normalize(account.bank_name)
  const name = normalize(account.name)
  if (type === 'insurance') return identify(name, 'insurance') ?? identify(bank, 'insurance')
  if (type === 'investment') return identify(name, 'broker') ?? identify(bank, 'broker')
  if (['bank_card', 'savings_card', 'loan', 'credit_card', 'deposit'].includes(type)) {
    return identify(bank, 'bank') ?? identify(name, 'bank')
  }
  if (type && type !== 'other') return
  return identify(bank, 'bank') ?? identify(name)
}
