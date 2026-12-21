"""Brand-inspired category illustrations, without promotional app screenshots.

These are recognition illustrations, not official logo master files. Brand
colors and familiar motifs sit on the same bags, baskets and delivery parcels.
"""

import html


def tag(name, **attrs):
    return '<' + name + ' ' + ' '.join(f'{k.replace("_", "-")}="{html.escape(str(v), quote=True)}"' for k, v in attrs.items()) + '/>'


def p(d, fill, **attrs):
    return tag('path', d=d, fill=fill, stroke='none', **attrs)


def r(x, y, w, h, fill, rx=3):
    return tag('rect', x=x, y=y, width=w, height=h, rx=rx, fill=fill, stroke='none')


def c(x, y, radius, fill):
    return tag('circle', cx=x, cy=y, r=radius, fill=fill, stroke='none')


def text(value, color='#FFFFFF', size=27, y=46):
    return (f'<text x="32" y="{y}" text-anchor="middle" stroke="none" '
            f'fill="{color}" font-family="Microsoft YaHei,Arial,sans-serif" '
            f'font-weight="700" font-size="{size}">{html.escape(value)}</text>')


def logo(body):
    return '<g transform="translate(14 25) scale(.56)">' + body + '</g>'


def bag(color, mark):
    return (p('M13 21h38l5 35H8Z', color)
            + p('m51 21 5 35h-7l-2-35Z', '#000000', opacity='.12')
            + tag('path', d='M23 22v-8a9 9 0 0 1 18 0v8', fill='none', stroke='#875A32', stroke_width='3.6')
            + tag('path', d='M17 25h27', fill='none', stroke='#FFFFFF', stroke_width='2', opacity='.35')
            + logo(mark))


def shop(color, mark):
    return (r(12, 26, 40, 30, '#FFC594') + r(17, 34, 15, 18, '#A7DDF5')
            + r(37, 32, 10, 24, '#FFF5DF')
            + r(12, 7, 40, 21, color, 5)
            + '<g transform="translate(17 7) scale(.47)">' + mark + '</g>'
            + p('M10 28h44l4 8q-6 7-13 0-7 7-13 0-7 7-13 0-7 7-13 0Z', color)
            + tag('path', d='M9 57h47', fill='none', stroke='#B5815D', stroke_width='2.5'))


def parcel(color, mark):
    return (p('m9 20 24-11 23 10-23 12Z', color)
            + p('m9 20 24 11v27L9 47Z', color)
            + p('m33 31 23-12v27L33 58Z', color)
            + p('m33 31 23-12v27L33 58Z', '#000000', opacity='.14')
            + p('m23 14 23 10-9 4-23-10Z', '#FFFFFF', opacity='.55')
            + '<g transform="translate(10 29) scale(.37 .39)">' + mark + '</g>')


WHITE = '#FFFFFF'
DARK = '#49392F'


def merchant_art():
    dog = (p('M18 18 7 12 4 31q9 12 17 0M46 18l11-6 3 19q-9 12-17 0', WHITE)
           + p('M15 15q17-9 34 0v19q0 19-17 21T15 34Z', WHITE)
           + c(23, 29, 2.2, DARK) + c(42, 29, 2.2, DARK)
           + p('M27 36q5-4 10 0l-5 5Z', DARK)
           + tag('path', d='M25 44q7 7 15-1', fill='none', stroke=DARK, stroke_width='2.5'))
    cat = p('M9 52V13l15 11q8-3 16 0l15-11v39Z', '#252128') + c(23, 37, 4, WHITE) + c(42, 37, 4, WHITE)
    elephant = (p('M13 21q-7-8-10 6t11 14M49 21q8-8 12 6T49 41', WHITE)
                + p('M14 28q0-18 18-18t18 18v11q0 13-14 13h-7q-15 0-15-13Z', WHITE)
                + p('M29 31v17q0 13 15 8l6-7-7-3q-5 6-6 0V31Z', WHITE)
                + c(24, 27, 2, '#208E59') + c(42, 27, 2, '#208E59'))
    radish = p('M32 18q-20-1-15 18l15 21 15-21q5-19-15-18Z', WHITE) + p('M31 20Q11 19 16 6q14 0 15 14M33 20Q35 3 49 7q1 14-16 13', '#D9FF89')
    hippo = (p('M13 22Q4 9 15 8l8 9h18l8-9q11 1 2 14v21q0 13-19 13T13 43Z', WHITE)
             + r(17, 31, 30, 18, '#9DDBFA', 9) + c(23, 38, 2, '#1578BE') + c(41, 38, 2, '#1578BE')
             + c(22, 25, 2, '#1578BE') + c(42, 25, 2, '#1578BE'))
    heart = p('M32 52 9 31C-4 10 21 2 32 20 43 2 68 10 55 31Z', WHITE)
    music = p('M35 8h9q0 13 13 14v9q-9 0-13-5v18q0 15-16 15-16-1-14-15 2-13 16-11v10q-8-1-7 5 0 6 7 4 5-1 5-9Z', WHITE)
    camera = r(6, 13, 42, 39, WHITE, 9) + c(27, 33, 12, '#FF761C') + c(27, 33, 6, WHITE) + p('M48 26l13-9v32l-13-9Z', WHITE) + c(15, 7, 6, WHITE) + c(32, 7, 6, WHITE)
    mi = p('M8 49V17h28q10 0 10 10v22h-9V29q0-4-4-4H17v24ZM23 31h8v18h-8ZM51 17h8v32h-8Z', WHITE)
    spark = ''.join(tag('path', d=f'M32 7v10', fill='none', stroke='#FFD13C', stroke_width='5', stroke_linecap='round', transform=f'rotate({angle} 32 32)') for angle in range(0, 360, 60))
    fish = (p('M13 30q16-21 32-1l13-7v25l-13-8q-16 19-32-1Z', '#FFFFFF')
            + r(16, 25, 13, 10, '#302E27') + r(31, 25, 13, 10, '#302E27')
            + p('m29 29 2 0', '#302E27'))
    lion = c(32, 31, 25, '#FFEBA4') + c(32, 33, 17, '#F9B13F') + c(23, 29, 2.5, DARK) + c(41, 29, 2.5, DARK) + p('M26 38q6-4 12 0l-6 6Z', DARK)
    milk = p('M22 9h20v8l7 9v29H15V26l7-9Z', WHITE) + r(20, 28, 24, 19, '#277CC2') + text('L', WHITE, 22, 46)
    rooster = p('M12 47q28 6 37-16l9-7-7-5-8 6q-2-17-9-13l-1 10q-17-19-20-6l13 13q-16-9-19 0l13 10Z', WHITE) + c(47, 27, 2, '#D92534')
    carrefour = (p('M25 9 4 32l21 23V43q-14 0-14-11t14-11Z', '#EF343D')
                 + p('M39 9q22 12 22 23T39 55V43q12 0 12-11T39 21Z', '#1459A3'))
    rainbow = ''.join(tag('path', d=f'M{10+i*5} 48a{22-i*5} {22-i*5} 0 0 1 {44-i*10} 0', fill='none', stroke=color, stroke_width='5') for i, color in enumerate(['#F44350', '#FFAD36', '#7FCC6E', '#5CA6EB']))
    family = r(4, 12, 56, 16, '#0CB45E') + r(4, 32, 56, 15, '#159CD8')
    seven = p('M13 7h42v11H13ZM43 19H24L12 55h16Z', '#EF662A') + r(8, 39, 48, 11, '#0B8E5A') + text('ELEVEN', WHITE, 10, 48)
    spar = p('M32 5 16 23h10L11 39h16v16h10V39h16L38 23h10Z', WHITE)
    common = {
        'merchant-xiaoxiang': bag('#18AF69', elephant),
        'merchant-dingdong': bag('#12C580', radish),
        'merchant-taobao': bag('#FF7926', text('淘', size=39, y=48)),
        'merchant-tmall': bag('#F52548', cat),
        'merchant-jd': parcel('#F34E43', dog),
        'merchant-pinduoduo': bag('#EF363D', heart),
        'merchant-douyin-shop': bag('#34303D', '<g transform="translate(-2 1)">' + music.replace(WHITE, '#23E3E2') + '</g><g transform="translate(2 -1)">' + music.replace(WHITE, '#FF3D63') + '</g>' + music),
        'merchant-kuaishou-shop': bag('#FF731C', camera),
        'merchant-vipshop': bag('#EC348A', text('唯', size=38, y=48)),
        'merchant-suning': bag('#FFB92F', lion),
        'merchant-mi-shop': bag('#FF751E', mi),
        'merchant-dewu': bag('#1CCBC9', text('得物', '#163C46', 23)),
        'merchant-xianyu': bag('#FFCE27', fish),
        'merchant-yanxuan': bag('#E9B35B', c(32, 31, 24, '#FFF9E8') + text('严', '#9F713B', 32)),
        'merchant-sams': bag('#17487E', text("Sam’s", size=21, y=36) + text('CLUB', size=12, y=50)),
        'merchant-walmart': bag('#128AC9', spark),
        'merchant-hema': bag('#1E9DE3', hippo),
        'merchant-pupu': bag('#0EBB6E', text('朴', size=40, y=49)),
        'merchant-yonghui': bag('#EF344F', text('YH', size=32, y=45)),
        'merchant-rtmart': shop('#DF2E43', rooster),
        'merchant-vanguard': shop('#20AC6E', p('M32 52Q5 26 12 8q26 2 20 44M34 52Q32 9 54 7q12 23-20 45', WHITE)),
        'merchant-rainbow': bag('#7055BF', rainbow),
        'merchant-metro-store': bag('#125BA4', text('METRO', '#FFDB37', 17, 40)),
        'merchant-costco': bag('#F5F1E6', text('COSTCO', '#DF3342', 17, 36) + r(6, 42, 52, 5, '#236FAE')),
        'merchant-pangdonglai': bag('#42A6CF', text('DL', size=33, y=39) + '<g transform="translate(22 38) scale(.32)">' + heart.replace(WHITE, '#FF685B') + '</g>'),
        'merchant-carrefour': bag('#FFF8EE', carrefour),
        'merchant-parknshop': shop('#1255B1', text('PNS', size=28, y=43)),
        'merchant-jiarong': shop('#139956', spar),
        'merchant-lawson': shop('#287ABE', milk),
        'merchant-familymart': shop('#FFF9ED', family),
        'merchant-seven-eleven': shop('#FFF9ED', seven),
        'merchant-meiyijia': shop('#EB3941', text('美宜佳', size=20, y=41)),
    }
    return common
