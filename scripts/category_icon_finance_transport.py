"""Finance, gifting and transport additions in the shared illustrated family."""

from category_icon_brands import c, p, r, tag


def line(d, color, width=2):
    return tag('path', d=d, fill='none', stroke=color, stroke_width=width,
               stroke_linecap='round', stroke_linejoin='round')


def lettering(value, x, y, size, color):
    return (f'<text x="{x}" y="{y}" text-anchor="middle" fill="{color}" stroke="none" '
            f'font-family="Microsoft YaHei,Arial,sans-serif" font-size="{size}" font-weight="700">{value}</text>')


def envelope(mark):
    return (r(10, 14, 44, 43, '#F45845', 7)
            + p('m10 19 22 17 22-17v-2H10Z', '#FF8870')
            + p('M10 52 25 39h14l15 13v5H10Z', '#E84938')
            + c(32, 34, 14, '#FFE2A0') + mark)


def wallet():
    return r(8, 28, 43, 28, '#F47D60', 6) + p('M13 28V16l31 5v7Z', '#FFCE68') + r(37, 36, 18, 12, '#FFC94E') + c(43, 42, 2, '#B87E31')


def gold():
    return (p('m12 25-5 14h24l-4-14Z', '#FFD13B')
            + p('m36 25-4 14h24l-5-14Z', '#FFC22F')
            + p('m24 9-5 14h27l-6-14Z', '#FFDA62')
            + line('M14 29h10M38 29h10M27 13h9', '#FFF0AF', 2))


def finance_transport_art():
    # Feitian-style porcelain bottle: red cap/ribbons and cream/gold front label.
    # This is a small identification illustration, not an official brand master.
    bottle = (r(25, 5, 14, 10, '#E83E37', 2)
              + line('M27 8h10M27 11h10', '#FF9682', 1)
              + p('M25 15h14v7q10 4 10 14v17q0 5-6 5H21q-6 0-6-5V36q0-10 10-14Z', '#FFFEF0')
              + p('m25 15-7 20 6-2 6-18Z', '#F34C42')
              + p('m38 15 11 15-7 1-9-16Z', '#DD3D36')
              + r(20, 30, 24, 21, '#D7B25D', 2) + r(21, 31, 22, 19, '#FFF7DB', 1)
              + lettering('茅台', 32, 40, 8, '#6E4A32') + r(23, 43, 18, 5, '#CF3D32', 1)
              + line('M19 53h26', '#E5D7B6', 1))
    # A long streamlined nose and speed lines distinguish high-speed rail from metro.
    bullet_train = (p('M9 16q-3-5 4-7h21q13 0 23 26l3 9q1 8-9 8H15q-8 0-8-8Z', '#F3FAFF')
                    + p('M14 15h18q8 0 17 15H12Z', '#4AA7D8')
                    + p('M8 34h45l5 9H8Z', '#268ED0')
                    + line('M17 49h34M13 57h42', '#536B7C', 2)
                    + c(16, 41, 2, '#FFE496') + c(48, 41, 2, '#FFE496')
                    + line('M4 19h5M2 26h7', '#8DC6E4', 2))
    wechat = c(32, 34, 12, '#24B96C') + p('M23 28q10-8 18 0v9q-3 7-12 3l-6 3 1-7Z', '#FFFFFF') + c(29, 32, 1.3, '#24B96C') + c(36, 32, 1.3, '#24B96C')
    alipay = c(32, 34, 12, '#1EA8EE') + lettering('支', 32, 41, 19, '#FFFFFF')
    transfer_person = (r(6, 33, 23, 21, '#FFAF78', 4) + p('M10 33v-8l17 4v4Z', '#FFD05A')
                       + c(45, 32, 9, '#FFD2A2') + r(34, 41, 23, 16, '#64B9EB', 9)
                       + line('M14 16h31m-8-7 8 7-8 7', '#38B998', 3))
    fuel_card = (r(6, 14, 47, 34, '#FFB648', 6) + r(7, 22, 45, 7, '#EC8A35', 0)
                 + r(12, 34, 9, 7, '#FFF0C1', 1) + r(25, 35, 15, 3, '#FFF0C1', 1)
                 + r(37, 29, 18, 28, '#4DA5CD', 3) + r(40, 33, 12, 9, '#E9F8FE', 1)
                 + line('M55 35h4v16q0 4-4 4', '#65818B', 2))
    outgoing = line('M29 51h23m-7-7 7 7-7 7', '#E98436', 3)
    investing = (wallet() + r(15, 20, 7, 17, '#69D4B4', 1) + r(25, 13, 7, 24, '#4ABF9F', 1)
                 + r(35, 7, 7, 30, '#8E82D9', 1) + outgoing)
    gold_expense = gold() + r(6, 44, 19, 13, '#F48A6B', 3) + outgoing
    general = (r(14, 7, 31, 41, '#FFF8E9', 3) + line('M21 16h17M21 23h17M21 30h11', '#BBA48C', 2)
               + wallet() + c(50, 20, 9, '#FFC943') + lettering('¥', 50, 24, 11, '#BA8135'))
    return {
        'liquor-trade': bottle,
        'rail': bullet_train,
        'wechat-red-envelope': envelope(wechat),
        'alipay-red-envelope': envelope(alipay),
        'person-transfer': transfer_person,
        'fuel-card': fuel_card,
        'investment-expense': investing,
        'gold-expense': gold_expense,
        'general-expense': general,
    }
