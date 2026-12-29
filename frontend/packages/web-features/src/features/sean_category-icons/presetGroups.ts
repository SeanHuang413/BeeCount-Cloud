// Some presets belong to multiple topics, e.g. dividends under income and investing.
const topics = {
  food: new Set([
    'food', 'liquor', 'gathering', 'groceries', 'breakfast', 'lunch',
    'dinner', 'drink', 'milk-tea', 'snack', 'fruit', 'coffee',
    'takeout', 'drinking-water', 'bread', 'supper', 'high-tea', 'hot-pot',
    'barbecue', 'fast-food', 'cake', 'fresh-food', 'seafood',
  ]),
  home: new Set([
    'home-living', 'shoes', 'everyday-clothes', 'handbag', 'home', 'property',
    'electricity', 'gas', 'moving', 'renovation', 'furniture', 'deposit',
    'haircut', 'clothing', 'beauty', 'pet', 'water-bill', 'internet',
    'cleaning', 'appliance', 'shenzhen-water', 'home-repair', 'household-essentials', 'kitchen-supplies',
    'cleaning-supplies', 'tissues-wipes', 'laundry-care', 'bedding', 'home-storage', 'plants-flowers',
    'home-decor', 'bath-care', 'umbrella', 'battery', 'hometown-construction', 'rent-paid',
    'property-fix', 'waste', 'locksmith', 'tools', 'appliance-wash',
  ]),
  people: new Set([
    'wechat-red-envelope', 'alipay-red-envelope', 'charity-care', 'feige-wedding', 'wedding-banquet', 'transfer',
    'gift', 'envelope', 'charity', 'parents-support', 'elders-support', 'birthday-gift',
    'gift-money', 'baby-gift', 'house-gift', 'visit-gift', 'tea-gift', 'toast',
    'cash-gift', 'lucky-money', 'new-year', 'mid-autumn', 'wedding-cash', 'condolence',
    'graduation', 'friend-birthday', 'return-gift',
  ]),
  family: new Set([
    'child', 'book', 'school-lunch', 'reading', 'education', 'stationery',
    'child-pocket-money', 'tuition', 'hobby-class', 'wife-pocket', 'husband-pocket', 'family-cash',
    'parents-health', 'child-living', 'formula', 'diapers', 'toys', 'kindergarten',
    'daycare', 'uniform', 'vaccine', 'child-insurance',
  ]),
  travel: new Set([
    'fuel-card', 'car-detailing', 'car', 'bus', 'fuel', 'parking',
    'toll', 'maintenance', 'repair', 'vacation', 'metro', 'bike',
    'charging', 'flight', 'rail', 'taxi', 'hotel', 'travel-luggage',
    'car-insurance', 'car-inspection', 'traffic-fine', 'passport-visa', 'checked-baggage', 'car-wash',
    'tires', 'auto-parts', 'driving-license', 'road-rescue', 'charger', 'parking-pass',
  ]),
  health: new Set([
    'medical', 'dha', 'fitness', 'insurance', 'health-check', 'dental-care',
    'hospital-registration', 'medicine', 'eyeglasses', 'inpatient', 'exam-fee', 'tcm',
    'supplements', 'medical-insurance', 'social-insurance',
    'social-protection', 'pension-insurance', 'medical-cover', 'pingan-insurance',
  ]),
  fun: new Set([
    'game', 'music', 'film', 'membership', 'game-credit', 'cinema',
    'karaoke', 'mahjong', 'fishing', 'camping', 'scenic-ticket', 'massage',
  ]),
  invest: new Set([
    'investment-expense', 'gold-expense', 'investment-income', 'gold-redemption', 'wealth', 'interest',
    'dividend', 'investment-gain', 'stock-trade', 'fund-plan', 'bond', 'fund-portfolio',
    'demand-deposit', 'term-deposit', 'large-cd', 'structured-deposit', 'fund-buy', 'fund-redeem',
    'money-fund', 'etf', 'fund-dividend', 'stock-buy', 'stock-sell', 'stock-dividend',
    'broker-fee', 'stamp-duty', 'bullion', 'gold-sell', 'gold-plan', 'bank-product',
    'product-due', 'product-redeem', 'reverse-repo', 'realized', 'invest-loss', 'unrealized',
    'interest-paid', 'retirement', 'education-fund', 'emergency', 'family-deposit', 'house-goal',
    'car-goal', 'trip-goal', 'decor-goal', 'dream-goal',
  ]),
  card: new Set([
    'credit-card-discount', 'cashback', 'repayment', 'card-annual', 'card-install', 'card-points',
    'card-bill', 'card-spend', 'card-pay', 'card-auto', 'card-early', 'card-min',
    'card-fee', 'card-interest', 'card-late', 'card-refund', 'card-cashback', 'card-credit',
    'card-limit', 'card-surplus',
  ]),
  transfer: new Set([
    'person-transfer', 'borrowing', 'personal-borrowing', 'rong-e-loan', 'bank-loan', 'account-transfer',
    'balance-adjustment', 'balance', 'loan', 'bank-wire', 'wallet-topup', 'atm-out',
    'wire-fee', 'same-bank', 'bank-in', 'bank-out', 'cash-in', 'wechat-out',
    'wechat-fee', 'alipay-out', 'yuebao-in', 'yuebao-out', 'couple-wire', 'parent-wire',
    'child-wire', 'pool', 'lend', 'borrow', 'collect-loan', 'repay-loan',
    'advance', 'advance-return', 'broker-in', 'broker-out', 'to-term', 'to-demand',
    'split-in', 'split-out', 'deposit-back', 'security-money', 'pass-through',
  ]),
  income: new Set([
    'immigration-subsidy', 'kye-reimbursement', 'refund-income', 'other-reimbursement', 'receipt', 'company-reimbursement',
    'family-reimbursement', 'salary', 'bonus', 'side-job', 'commission', 'rental-income',
    'refund', 'secondhand-sale', 'royalty', 'allowance', 'pension', 'scholarship',
    'business-income', 'service-income', 'insurance-payout', 'tax-refund', 'lottery', 'income-account',
    'interest', 'dividend', 'investment-income', 'investment-gain', 'cash-gift', 'base-pay',
    'overtime', 'annual-bonus', 'attendance', 'meal-allowance', 'commute-allowance', 'windfall',
    'compensation',
  ]),
  brands: new Set([
    'merchant-meituan', 'courier-kye', 'courier-jd', 'courier-sf', 'liquor-trade',
  ]),
  other: new Set([
    'general-expense', 'send-parcel', 'proxy-shopping', 'devices', 'shopping', 'payment',
    'phone', 'supermarket', 'parcel', 'union-shopping', 'telecom-phone-bill', 'mobile-phone-bill',
    'computer', 'computer-accessories', 'mobile-phone', 'mobile-accessories', 'income-tax', 'deed-tax',
    'vehicle-tax', 'housing-fund', 'ai-member', 'cloud-server', 'domain-renew', 'cloud-storage',
    'software', 'coupon', 'shopping-rebate', 'redeem-points', 'platform-subsidy', 'bad-debt',
    'lost-money', 'compensation-paid',
  ]),
}

export type MerchantGroup = 'ecommerce' | 'supermarket' | 'convenience'
export type PresetGroup = 'all' | keyof typeof topics | MerchantGroup
export const presetGroups: PresetGroup[] = ['all', ...(Object.keys(topics) as (keyof typeof topics)[]), 'ecommerce', 'supermarket', 'convenience']

export function matchesGroup(group: PresetGroup, id: string, merchant?: MerchantGroup) {
  if (group === 'all' || group === merchant || (group === 'brands' && merchant)) return true
  return group in topics && topics[group as keyof typeof topics].has(id)
}
