"""Everyday items, social gifts and banking category art."""

from category_icon_brands import c, p, r
from category_icon_finance_transport import line


def everyday_art():
    red, gold, mint = '#FF685C', '#FFBE43', '#36BE98'
    blue, ink, cream = '#589CEB', '#39567B', '#FFF5DC'
    coin = c(46, 45, 13, gold) + c(46, 45, 9, '#FFE395') + line('M42 40l4 5 4-5m-4 5v6m-4-5h8m-8 3h8', '#C77823')
    bow = line('M32 20C7 17 23 -3 32 20C42 -3 57 17 32 20', red, 5)
    card = r(5, 10, 51, 36, blue, 7) + r(11, 17, 12, 9, gold) + line('M13 36h5m6 0h5', cream, 3)
    calendar = r(8, 12, 45, 42, gold, 6) + r(8, 11, 45, 13, red) + line('M19 7v9M42 7v9', ink, 4)
    note = r(7, 13, 50, 32, mint, 5) + c(32, 29, 11, cream) + c(32, 29, 7, mint)
    return {
        'bath-care': line('M24 19V9h12M17 9h8', ink, 4) + r(9, 17, 30, 40, mint, 9)
        + p('M24 26Q7 47 24 48Q41 47 24 26', cream) + c(47, 21, 8, blue) + c(51, 39, 5, blue),
        'umbrella': line('M32 7v43q0 13-11 4l-1-4', ink, 4)
        + p('M5 34a27 24 0 0 1 54 0Q50 27 41 34Q32 27 23 34Q14 27 5 34', red)
        + p('M23 34Q24 11 32 10Q40 11 41 34Q32 27 23 34', gold),
        'bread': p('M13 33C-12 2 76 2 51 33V56H13Z', '#CB763A')
        + p('M17 32C-6 5 70 5 47 32V52H17Z', gold) + r(22, 27, 20, 16, cream, 5),
        'battery': ''.join(r(x+5, 7, 9, 7, ink) + r(x, 12, 19, 44, color, 5)
                           + line(f'M{x+5} 22h9m-4-4v8m-5 22h9', cream, 3)
                           for x, color in [(10, mint), (35, gold)]),
        'house-gift': r(12, 28, 40, 28, gold) + r(28, 30, 8, 26, red)
        + p('M5 33L32 13L59 33Z', red) + bow,
        'visit-gift': r(20, 8, 24, 21, mint, 6) + r(25, 13, 14, 12, cream)
        + r(7, 19, 50, 36, red, 7) + line('M32 27v20M22 37h20', cream, 7),
        'tea-gift': r(12, 17, 40, 40, mint, 6) + r(9, 15, 46, 10, gold) + bow
        + p('M23 49Q18 32 43 31Q42 52 23 49', cream) + line('M22 51l13-13', mint),
        'toast': line('M23 31l-7 19m-7-3 14 6M41 31l7 19m-7 3 14-6', ink, 4)
        + p('M12 9l19 7-6 19Q4 34 12 9', gold) + p('M52 9l-19 7 6 19Q60 34 52 9', red),
        'stock-trade': r(6, 8, 52, 48, ink, 8) + ''.join(
            line(f'M{x} {y-6}v28', color) + r(x-4, y, 8, 16, color, 1)
            for x, y, color in [(17, 28, mint), (32, 21, red), (47, 16, red)]),
        'fund-plan': calendar + line('M17 34h3m7 0h3M17 44h3m7 0h3', ink, 4) + coin,
        'bond': r(7, 10, 49, 40, gold) + r(11, 14, 41, 32, cream)
        + line('M18 22h26M18 30h14M18 37h10', ink, 3) + p('M39 43h12v16l-6-4-6 4Z', red) + coin,
        'fund-portfolio': p('M29 8a25 25 0 1 0 25 25H29Z', mint)
        + p('M34 5a25 25 0 0 1 25 25H34Z', gold) + p('M29 33h25a25 25 0 0 1-25 25Z', blue),
        'card-annual': card + coin,
        'card-install': card + ''.join(r(x, 56-h, 8, h, color, 2)
                                       for x, h, color in [(26, 12, gold), (37, 21, red), (48, 30, mint)]),
        'card-points': card + p('M44 23l5 11 12 2-9 9 2 13-10-6-11 6 2-13-9-9 13-2Z', gold),
        'card-bill': card + p('M29 21H57V58L50 54L43 58L36 54L29 58Z', '#FFE8BB')
        + line('M35 29h16M35 37h16M35 45h9', ink, 3),
        'bank-wire': p('M4 23L29 7L54 23Z', blue) + line('M12 28v19m12-19v19m12-19v19M7 50h34', ink, 6)
        + p('M27 35h20v-8l14 13-14 13v-8H27Z', gold),
        'wallet-topup': r(7, 21, 49, 35, '#D77D42', 7) + r(36, 32, 23, 14, gold)
        + c(26, 19, 15, mint) + line('M26 11v16M18 19h16', cream, 4),
        'atm-out': r(4, 6, 56, 16, ink, 5) + note + p('M27 31h10v14h9L32 59 18 45h9Z', gold),
        'wire-fee': note + coin + line('M11 51h16', red, 6),
    }
