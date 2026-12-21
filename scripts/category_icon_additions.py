"""Additional expense and income subjects in the shared rounded illustration style."""

from category_icon_brands import bag, c, merchant_art, p, parcel, r, tag, text


def document(color):
    return p('M15 7h29l7 8v42H15Z', color) + p('M44 7v10h7', '#FFFFFF')


def coin(x=44, y=45, radius=12):
    return c(x, y, radius, '#FFC943') + tag('path', d=f'm{x-4} {y-5} 4 5 4-5m-8 7h8m-8 4h8m-4-6v10', fill='none', stroke='#AF781A', stroke_width='2', stroke_linecap='round')


def check():
    return c(48, 48, 12, '#35C99B') + tag('path', d='m42 48 4 4 8-9', fill='none', stroke='#FFFFFF', stroke_width='3', stroke_linecap='round', stroke_linejoin='round')


def person():
    return r(16, 35, 32, 23, '#39BA9D', 12) + c(32, 24, 13, '#FFCE9B') + p('M19 24V15q4-15 17-9 14-2 9 18l-5-9q-11 7-21 4Z', '#79513C')


def bank():
    return p('M6 22 32 7l26 15Z', '#41CBA7') + r(10, 23, 44, 6, '#2BB48E') + ''.join(r(x, 29, 7, 20, '#81E0C7') for x in [15, 29, 43]) + r(8, 49, 48, 7, '#21A386')


def additions_art():
    kangaroo = p('M6 45q13 4 22-11l9-18 12-4 3 7-11 8 2 13 11 8-5 4-14-9-10 10-11-2-10 3-3-5 10-4q-3-6-5 0ZM41 15 39 3l5 9 7-9-3 12Z', '#68431C')
    gift_box = parcel('#FFA647', r(15, 25, 34, 24, '#FFF9EA') + r(20, 30, 24, 4, '#D1A074') + r(20, 38, 17, 4, '#D1A074'))
    kye = parcel('#9464D7', text('KYE', size=24, y=41)) + tag('path', d='M4 31h11M2 38h10M5 45h7', fill='none', stroke='#A57BDF', stroke_width='3', stroke_linecap='round')
    sf = parcel('#3D3C3C', c(32, 32, 24, '#252525') + tag('circle', cx=32, cy=32, r=23, fill='none', stroke='#FFFFFF', stroke_width='2') + text('SF', size=26, y=42)) + p('m9 43 24 11v5L9 48Z', '#EF4E43')
    house = r(13, 29, 37, 27, '#FFE6BA') + p('M7 30 31 8l26 22-7 6-19-17-17 17Z', '#FF7950') + r(31, 38, 11, 18, '#C29B6C') + r(18, 37, 9, 10, '#A7DDF5')
    bricks = r(6, 49, 16, 7, '#E6823F', 1) + r(14, 42, 16, 7, '#F49E51', 1)
    heart = p('M32 42 16 27C4 11 23 2 32 16 41 2 60 11 48 27Z', '#FF6955')
    hands = tag('path', d='M11 34q-8-8-7 2l4 13 18 11M53 34q8-8 7 2l-4 13-18 11M26 60V48l-10-9q-6-4-4 3l8 9M38 60V48l10-9q6-4 4 3l-8 9', fill='none', stroke='#F1A968', stroke_width='3.2', stroke_linecap='round', stroke_linejoin='round')
    car = p('M12 29 18 14q1-4 6-4h16q5 0 6 4l6 15Z', '#3EAAE5') + p('m19 26 5-11h16l5 11Z', '#BBE5FF') + r(8, 28, 48, 22, '#2699DB', 8) + r(12, 48, 8, 9, '#3E555C') + r(44, 48, 8, 9, '#3E555C') + c(19, 38, 4, '#FFE796') + c(45, 38, 4, '#FFE796')
    sparkle = p('m47 3 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z', '#FFD13C')
    globe = c(32, 32, 23, '#57B5EA') + tag('path', d='M9 32h46M13 21h38M13 43h38M32 9q-21 23 0 46 21-23 0-46Z', fill='none', stroke='#EAF8FF', stroke_width='3')
    passport = p('M11 9h34l4 44H15Z', '#7165D5') + '<g transform="translate(16 14) scale(.44)">' + globe + '</g>' + r(20, 43, 19, 3, '#FFE79A')
    borrowing = r(8, 20, 45, 29, '#FFAFA1', 5) + r(13, 25, 35, 19, '#FFD8CA') + text('¥', '#EB775E', 21, 42) + tag('path', d='M15 11h34l-6-5m6 5-6 5M49 56H15l6-5m-6 5 6 5', fill='none', stroke='#2DB78D', stroke_width='3', stroke_linecap='round', stroke_linejoin='round')
    gold = p('m12 39-6 16h25l-4-16Z', '#FFC92F') + p('m37 39-4 16h25l-6-16Z', '#FFC92F') + p('m24 21-6 16h28l-6-16Z', '#FFD13D') + tag('path', d='M10 15A24 24 0 0 1 54 27m-1-13 1 13H42', fill='none', stroke='#40BE73', stroke_width='4', stroke_linecap='round', stroke_linejoin='round')
    wallet = r(9, 25, 44, 30, '#2CBD8F', 6) + p('M15 25V15l32 5v5Z', '#FFDF69') + r(39, 34, 17, 13, '#F8D572') + c(45, 40, 2, '#7B6639')
    card = r(8, 16, 47, 33, '#FFCC34', 6) + r(9, 25, 45, 7, '#F0AC20', 0) + r(15, 36, 12, 7, '#FFF3BD') + r(35, 36, 12, 3, '#FFF3BD')
    return {
        'merchant-meituan': bag('#FFCB24', kangaroo),
        'send-parcel': gift_box,
        'courier-kye': kye,
        'courier-jd': merchant_art()['merchant-jd'],
        'courier-sf': sf,
        'hometown-construction': house + bricks,
        'charity-care': heart + hands,
        'car-detailing': car + sparkle + c(42, 48, 8, '#E0F5FF') + c(52, 46, 6, '#E0F5FF') + c(47, 39, 6, '#E0F5FF'),
        'proxy-shopping': bag('#FFC943', globe),
        'immigration-subsidy': passport + coin(),
        'kye-reimbursement': document('#A173DE') + text('KYE', '#FFFFFF', 13, 28) + r(23, 34, 18, 3, '#EFE4FF') + check(),
        'borrowing': borrowing,
        'personal-borrowing': person() + coin(),
        'rong-e-loan': text('e', '#F44D43', 62, 49) + '<g transform="translate(28 35) scale(.5)">' + borrowing + '</g>',
        'bank-loan': bank() + coin(48, 46, 12),
        'investment-income': r(10, 36, 9, 21, '#5ED7AF') + r(25, 25, 9, 32, '#41C89D') + r(40, 14, 9, 43, '#27B38D') + tag('path', d='m9 30 17-12 12 4L56 6m-12 0h12v12', fill='none', stroke='#1FA26A', stroke_width='3', stroke_linecap='round', stroke_linejoin='round') + coin(48, 47, 12),
        'gold-redemption': gold,
        'refund-income': wallet + tag('path', d='M12 20h26q11 0 11-10M19 13l-7 7 7 7', fill='none', stroke='#F6B83E', stroke_width='4', stroke_linecap='round', stroke_linejoin='round'),
        'credit-card-discount': card + c(49, 49, 12, '#FF7C79') + r(42, 47, 14, 3, '#FFFFFF', 1),
    }
