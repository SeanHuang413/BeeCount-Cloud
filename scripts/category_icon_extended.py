"""Small vector illustrations and action marks for the extended picker."""
from category_icon_brands import c, p, r
from category_icon_finance_transport import line as l

R, Y, G, B = '#FA6658', '#FFBA37', '#32BD92', '#518FE6'
D, W, P, T = '#394F75', '#FFF9E9', '#EF81AA', '#AD6641'


def wallet(color):
    return r(11, 9, 40, 28, Y) + r(5, 17, 52, 39, color, 7) + r(36, 29, 24, 15, W) + c(44, 36, 4, Y)


def pack(color):
    return r(11, 6, 42, 52, color, 6) + p('M11 12L32 31 53 12V8H11Z', W) + c(32, 30, 9, Y)


def subjects():
    bowl = p('M5 28H59Q56 55 32 55Q8 55 5 28', R) + r(20, 53, 24, 5, T)
    sheet = r(11, 5, 42, 54, Y, 5) + r(15, 10, 34, 44, W) + l('M21 20h22M21 29h15M21 38h19', T, 4)
    wheel = c(32, 32, 27, D) + c(32, 32, 17, W) + c(32, 32, 12, B)
    graph = r(5, 8, 54, 48, D, 6)
    return {
        'bowl': l('M17 20q-6-6 0-12M30 20q-6-6 0-12M34 27L53 7', T, 4) + bowl,
        'pot': r(1, 27, 62, 8, T) + bowl + r(6, 22, 52, 9, Y) + r(22, 10, 20, 16, R),
        'skewers': ''.join(l(f'M{x} 8v50', T, 3) + ''.join(r(x-7, y, 14, 10, col) for y, col in [(10,R),(22,Y),(34,G)]) for x in (13,32,51)),
        'burger': p('M6 26Q9 -8 58 19L59 26Z', Y) + r(5, 27, 54, 6, G) + r(5, 34, 54, 9, T) + r(7, 44, 50, 11, Y),
        'slice': r(7, 26, 50, 29, Y) + r(7, 37, 50, 6, W) + r(5, 21, 54, 10, P) + c(32, 15, 8, R),
        'fish': p('M4 18L19 26Q38 4 61 32Q39 60 19 38L4 47Z', B) + c(46, 29, 4, D) + p('M32 32L21 26V38Z', G),
        'bin': r(13, 17, 38, 41, G, 6) + r(8, 11, 48, 8, D) + r(23, 5, 18, 9, D) + l('M25 28v19M39 28v19', W, 4),
        'lock': c(32, 22, 18, D) + c(32, 22, 11, W) + r(9, 23, 46, 34, Y, 6) + c(32, 37, 6, T) + r(29, 37, 6, 12, T),
        'toolbox': l('M21 24V11H43V24', D, 6) + r(5, 18, 54, 37, R, 6) + r(5, 32, 54, 6, T) + r(24, 28, 16, 14, Y),
        'redpack': pack(R), 'whitepack': pack('#A7B6CB'),
        'lantern': r(21, 4, 22, 55, Y) + r(6, 10, 52, 39, R, 18) + l('M24 13Q15 30 24 46M40 13Q49 30 40 46', Y, 3),
        'mooncake': c(30, 33, 26, T) + c(30, 30, 25, Y) + c(30, 30, 19, '#E98D35') + l('M18 30h24M30 18v24M22 22l16 16M38 22L22 38', W, 4),
        'cap': r(15, 27, 34, 21, B) + p('M2 24L32 9 62 24 32 39Z', D) + l('M32 23l23 4v21', Y, 4),
        'rosewallet': wallet(P), 'bluewallet': wallet(B), 'orangewallet': wallet('#EE8937'),
        'bottle': r(24, 4, 16, 17, Y, 7) + r(14, 18, 36, 42, B, 9) + r(18, 24, 28, 31, W) + r(12, 14, 40, 9, G) + l('M19 32h10M19 41h7', B, 3),
        'diaper': p('M6 14H58Q58 55 32 55Q6 55 6 14', B) + p('M10 22H54Q37 33 38 48H26Q25 33 10 22', W) + r(6, 13, 52, 10, G),
        'blocks': r(8, 33, 23, 23, Y) + r(33, 33, 23, 23, B) + p('M13 31L32 5 51 31Z', R),
        'school': r(7, 26, 50, 30, Y) + p('M3 29L32 6 61 29Z', R) + c(32, 20, 5, W) + r(25, 37, 14, 19, B),
        'shirt': p('M21 8L32 16 43 8 61 25 49 34 45 30V57H19V30L15 34 3 25Z', B) + p('M21 8H43L32 29Z', W) + r(29, 17, 6, 21, R),
        'syringe': l('M8 56L54 10M45 6l13 13', D, 3) + p('M10 39L36 13 51 28 25 54Z', B) + l('M22 30l7 7M30 22l7 7', W, 3),
        'wheel': wheel + l('M24 24l16 16M40 24L24 40', W, 4),
        'license': r(5, 13, 54, 38, B, 6) + c(20, 27, 7, W) + r(11, 35, 18, 10, W) + l('M36 24h14M36 32h10', W, 3),
        'pump': l('M38 19Q55 14 55 32V47H40', D, 5) + r(9, 6, 35, 51, G) + r(14, 12, 25, 19, W),
        'bed': r(7, 32, 50, 14, B) + r(11, 23, 17, 10, P) + l('M7 16v36M57 29v23', D, 5),
        'clapper': r(7, 23, 50, 33, D) + p('M7 20L4 10 52 2 55 12Z', D) + p('M26 30L43 40 26 50Z', Y) + l('M14 10l6 6M30 7l6 6M46 5l5 5', W, 4),
        'mic': l('M11 53L37 27', D, 12) + c(41, 22, 18, P) + l('M29 10l24 24', W, 4),
        'tile': r(12, 5, 40, 55, G, 7) + r(14, 5, 36, 48, '#FFE6AE', 6) + l('M32 13v32M22 21h20v14H22Z', R, 5),
        'tent': p('M2 53L29 8 62 53Z', Y) + p('M15 53L29 25 42 53Z', T) + l('M24 6l30 47M35 6L6 53', R, 3),
        'ticket': r(5, 15, 54, 34, R, 6) + l('M38 19v4m0 7v4m0 7v4M13 26h15M13 36h10', W, 4),
        'bank': p('M4 23L32 5 60 23Z', B) + l('M14 29v18M31 29v18M48 29v18M7 54h50', D, 7),
        'paper': sheet, 'payslip': sheet + r(11, 6, 42, 10, G),
        'chartbox': graph + l('M13 42l14-16 9 6 14-15', G, 6),
        'falling': graph + l('M13 17l14 16 9-6 14 15', R, 6),
        'stamp': c(32, 17, 13, T) + r(23, 19, 18, 20, T) + r(9, 32, 46, 15, R) + r(9, 51, 46, 5, D),
        'bars': ''.join(p(f'M{x} {y}h18l5 17h-28Z', Y) + r(x, y, 18, 5, '#FFE898') for x,y in [(9,36),(38,36),(23,15)]),
        'safe': r(6, 8, 52, 48, D, 7) + r(11, 13, 42, 38, B) + c(27, 32, 12, W) + c(27, 32, 7, D) + r(44, 24, 5, 16, Y),
        'card': r(4, 9, 54, 39, B, 6) + r(10, 16, 13, 11, Y) + l('M12 37h6m6 0h6', W, 4),
        'debit': r(4, 9, 54, 39, G, 6) + r(4, 16, 54, 9, D) + r(10, 33, 20, 5, W),
        'note': r(5, 12, 54, 37, G, 6) + c(32, 30, 13, W) + c(32, 30, 8, G),
        'chat': c(27, 26, 22, G) + p('M9 48L14 32 29 43Z', G) + c(19, 23, 3, W) + c(34, 23, 3, W),
        'couple': c(19, 19, 11, B) + c(42, 19, 11, P) + r(4, 32, 31, 23, B, 10) + r(28, 32, 31, 23, P, 10),
        'calendar': r(6, 10, 50, 44, Y) + r(6, 10, 50, 14, R) + l('M17 6v9M43 6v9M15 34h5m7 0h5M15 44h5', D, 4),
        'robot': l('M32 7v12', D, 5) + r(6, 14, 52, 40, B, 12) + r(11, 20, 42, 24, D, 9) + c(21, 31, 4, W) + c(40, 31, 4, W),
        'server': ''.join(r(7, y, 49, 15, D) + c(16, y+7, 3, G) + r(26, y+5, 19, 4, B) for y in (7,24,41)),
        'globe': c(32, 31, 26, B) + l('M8 31h48M32 6Q4 31 32 56Q60 31 32 6', W, 3),
        'cloud': c(17, 33, 13, B) + c(32, 24, 17, B) + c(47, 33, 13, B) + r(16, 27, 32, 19, B),
    }



def badge(mark):
    if mark == '-':
        return ''
    paths = {
        'clock': 'M46 36v9l6 4', 'minus': 'M37 45h18', 'plus': 'M37 45h18M46 36v18',
        'wrench': 'M38 53l12-12m-3-4v7h7', 'key': 'M37 53l11-11m-9 9 3 3M49 37h5v6h-5Z',
        'undo': 'M38 41h12q10 0 3 10h-8M43 36l-5 5 5 5',
        'coin': 'M40 37l6 7 6-7m-6 7v10m-6-10h12m-12 5h12',
        'cross': 'M38 45h16M46 37v16', 'calendar': 'M38 39h16v14H38ZM39 44h14M42 36v5m8-5v5',
        'hook': 'M49 36v13a5 5 0 0 1-10 0v-4l4 3',
        'steam': 'M39 52q3-4 0-8t0-7M46 52q3-4 0-8t0-7M53 52q3-4 0-8t0-7',
        'chart': 'M39 52v-6m7 6V42m7 10V37', 'percent': 'M39 52l14-14M40 39v1m12 10v1',
        'swap': 'M37 41h18l-4-4M55 49H37l4 4', 'check': 'M37 45l6 6 12-13',
        'left': 'M55 45H37m7-7-7 7 7 7', 'right': 'M37 45h18m-7-7 7 7-7 7',
        'loop': 'M54 43a8 8 0 1 0-2 8M54 37v6h-6',
        'fast': 'M38 38l7 7-7 7m9-14 7 7-7 7', 'alert': 'M46 36v10m0 6v1',
        'down': 'M46 36v18m-7-7 7 7 7-7', 'up': 'M46 54V36m-7 7 7-7 7 7',
        'ticket': 'M37 39h18v12H37ZM48 40v10', 'flag': 'M40 54V36l14 5-14 5',
        'bag': 'M38 42h16v11H38ZM42 42q4-13 8 0', 'gift': 'M38 42h16v11H38ZM46 42v11m-6-16 6 5 6-5',
    }
    fills = {
        'moon': 'M50 35A10 10 0 1 0 56 50Q42 50 50 35',
        'flame': 'M45 33Q64 54 46 56Q33 55 38 42L42 47Z',
        'leaf': 'M38 53Q32 37 56 36Q56 55 38 53',
        'drop': 'M46 33Q28 55 46 55Q64 55 46 33',
        'star': 'M46 33L50 41 58 42 52 48 53 56 46 52 39 56 40 48 34 42 42 41Z',
        'heart': 'M46 55C22 39 42 30 46 41C53 29 69 40 46 55',
        'shield': 'M46 34L56 38Q56 50 46 56Q36 50 36 38Z',
        'bolt': 'M49 32L36 47H44L42 58 56 42H48Z',
        'crown': 'M35 38L42 43 46 35 51 43 57 38 54 53H38Z',
        'pie': 'M44 35A10 10 0 1 0 56 47H44ZM48 35V43H56Z',
        'cloud': 'M39 52Q30 46 39 42Q44 29 52 41Q64 45 54 52Z',
    }
    color = G
    if mark in 'minus right down alert heart flame cross flag steam'.split():
        color = R
    elif mark in 'clock moon wrench key drop shield calendar hook chart swap loop pie ticket cloud'.split():
        color = B
    elif mark in 'coin star sun crown bolt gift bag'.split():
        color = '#E89A19'
    if mark == 'flower':
        return ''.join(c(x, y, 6, W) for x, y in [(39,45),(46,38),(53,45),(46,52)]) + c(46,45,5,Y)
    if mark == 'sun':
        return c(46,45,14,W) + c(46,45,10,Y)
    if mark in fills:
        return c(46,45,16,W) + p(fills[mark], color)
    width = 6 if mark == 'cross' else 3 if mark in ('calendar','gift','bag','ticket','coin') else 4
    return c(46,45,16,color) + l(paths[mark], W, width)


def extended_art(existing):
    bases = {**existing, **subjects()}
    designs = {
        'supper': ('bowl', 'moon'),
        'high-tea': ('coffee', 'clock'),
        'hot-pot': ('pot', 'flame'),
        'barbecue': ('skewers', '-'),
        'fast-food': ('burger', '-'),
        'cake': ('slice', '-'),
        'fresh-food': ('groceries', 'leaf'),
        'seafood': ('fish', '-'),
        'rent-paid': ('home', 'minus'),
        'property-fix': ('property', 'wrench'),
        'waste': ('bin', '-'),
        'locksmith': ('lock', 'key'),
        'tools': ('toolbox', '-'),
        'appliance-wash': ('appliance', 'drop'),
        'lucky-money': ('redpack', 'star'),
        'new-year': ('lantern', '-'),
        'mid-autumn': ('mooncake', 'moon'),
        'wedding-cash': ('redpack', 'heart'),
        'condolence': ('whitepack', 'flower'),
        'graduation': ('cap', 'gift'),
        'friend-birthday': ('slice', 'heart'),
        'return-gift': ('gift', 'undo'),
        'wife-pocket': ('rosewallet', 'heart'),
        'husband-pocket': ('bluewallet', 'heart'),
        'family-cash': ('home', 'coin'),
        'parents-health': ('parents-support', 'cross'),
        'child-living': ('child', 'coin'),
        'formula': ('bottle', '-'),
        'diapers': ('diaper', '-'),
        'toys': ('blocks', '-'),
        'kindergarten': ('school', '-'),
        'daycare': ('school', 'clock'),
        'uniform': ('shirt', '-'),
        'vaccine': ('syringe', '-'),
        'child-insurance': ('child', 'shield'),
        'car-wash': ('car', 'drop'),
        'tires': ('wheel', '-'),
        'auto-parts': ('wheel', 'wrench'),
        'driving-license': ('license', '-'),
        'road-rescue': ('car', 'cross'),
        'charger': ('pump', 'bolt'),
        'parking-pass': ('parking', 'calendar'),
        'inpatient': ('bed', 'cross'),
        'exam-fee': ('health-check', 'coin'),
        'tcm': ('bowl', 'leaf'),
        'supplements': ('medicine', 'leaf'),
        'medical-insurance': ('insurance', 'cross'),
        'social-insurance': ('insurance', 'coin'),
        'game-credit': ('game', 'plus'),
        'cinema': ('clapper', '-'),
        'karaoke': ('mic', '-'),
        'mahjong': ('tile', '-'),
        'fishing': ('fish', 'hook'),
        'camping': ('tent', '-'),
        'scenic-ticket': ('ticket', 'sun'),
        'massage': ('bowl', 'steam'),
        'demand-deposit': ('bank', 'drop'),
        'term-deposit': ('bank', 'calendar'),
        'large-cd': ('paper', 'crown'),
        'structured-deposit': ('bank', 'chart'),
        'fund-buy': ('fund-portfolio', 'plus'),
        'fund-redeem': ('fund-portfolio', 'minus'),
        'money-fund': ('fund-portfolio', 'coin'),
        'etf': ('chartbox', 'pie'),
        'fund-dividend': ('fund-portfolio', 'gift'),
        'stock-buy': ('stock-trade', 'plus'),
        'stock-sell': ('stock-trade', 'minus'),
        'stock-dividend': ('stock-trade', 'coin'),
        'broker-fee': ('stock-trade', 'percent'),
        'stamp-duty': ('stamp', '-'),
        'bullion': ('bars', '-'),
        'gold-sell': ('bars', 'minus'),
        'gold-plan': ('bars', 'calendar'),
        'bank-product': ('bank', 'coin'),
        'product-due': ('paper', 'clock'),
        'product-redeem': ('paper', 'undo'),
        'reverse-repo': ('bond', 'swap'),
        'realized': ('chartbox', 'check'),
        'invest-loss': ('falling', 'minus'),
        'unrealized': ('chartbox', 'swap'),
        'interest-paid': ('interest', 'check'),
        'retirement': ('pension', 'shield'),
        'education-fund': ('cap', 'coin'),
        'emergency': ('safe', 'cross'),
        'family-deposit': ('safe', 'heart'),
        'card-spend': ('card', 'bag'),
        'card-pay': ('card', 'left'),
        'card-auto': ('card', 'loop'),
        'card-early': ('card', 'fast'),
        'card-min': ('card', 'pie'),
        'card-fee': ('card', 'percent'),
        'card-interest': ('card', 'coin'),
        'card-late': ('card', 'alert'),
        'card-refund': ('card', 'undo'),
        'card-cashback': ('card', 'down'),
        'card-credit': ('card', 'ticket'),
        'card-limit': ('card', 'up'),
        'card-surplus': ('card', 'plus'),
        'same-bank': ('bank', 'swap'),
        'bank-in': ('debit', 'left'),
        'bank-out': ('debit', 'right'),
        'cash-in': ('note', 'down'),
        'wechat-out': ('chat', 'right'),
        'wechat-fee': ('chat', 'percent'),
        'alipay-out': ('bluewallet', 'right'),
        'yuebao-in': ('orangewallet', 'left'),
        'yuebao-out': ('orangewallet', 'right'),
        'couple-wire': ('couple', 'swap'),
        'parent-wire': ('parents-support', 'right'),
        'child-wire': ('child', 'right'),
        'pool': ('home', 'down'),
        'lend': ('note', 'right'),
        'borrow': ('note', 'left'),
        'collect-loan': ('note', 'undo'),
        'repay-loan': ('note', 'check'),
        'advance': ('rosewallet', 'right'),
        'advance-return': ('rosewallet', 'undo'),
        'broker-in': ('stock-trade', 'left'),
        'broker-out': ('stock-trade', 'right'),
        'to-term': ('calendar', 'left'),
        'to-demand': ('calendar', 'right'),
        'split-in': ('couple', 'left'),
        'split-out': ('couple', 'right'),
        'deposit-back': ('deposit', 'undo'),
        'security-money': ('note', 'shield'),
        'pass-through': ('note', 'swap'),
        'income-tax': ('paper', 'percent'),
        'deed-tax': ('home', 'percent'),
        'vehicle-tax': ('car', 'percent'),
        'housing-fund': ('home', 'shield'),
        'ai-member': ('robot', 'crown'),
        'cloud-server': ('server', 'cloud'),
        'domain-renew': ('globe', 'loop'),
        'cloud-storage': ('cloud', 'down'),
        'software': ('computer', 'bag'),
        'coupon': ('ticket', 'percent'),
        'shopping-rebate': ('shopping', 'undo'),
        'redeem-points': ('ticket', 'star'),
        'platform-subsidy': ('shopping', 'plus'),
        'bad-debt': ('paper', 'alert'),
        'lost-money': ('orangewallet', 'alert'),
        'compensation-paid': ('paper', 'minus'),
        'base-pay': ('payslip', 'coin'),
        'overtime': ('payslip', 'clock'),
        'annual-bonus': ('bonus', 'crown'),
        'attendance': ('calendar', 'check'),
        'meal-allowance': ('lunch', 'plus'),
        'commute-allowance': ('bus', 'plus'),
        'windfall': ('gift', 'plus'),
        'compensation': ('paper', 'plus'),
        'house-goal': ('home', 'flag'),
        'car-goal': ('car', 'flag'),
        'trip-goal': ('travel-luggage', 'flag'),
        'decor-goal': ('renovation', 'flag'),
        'dream-goal': ('safe', 'star'),
    }
    assert not designs.keys() & existing.keys()
    return {key: bases[base] + badge(mark) for key, (base, mark) in designs.items()}
