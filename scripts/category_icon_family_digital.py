"""Family, household bills and digital devices in the shared SVG icon family."""

from category_icon_additions import check, coin, document
from category_icon_brands import c, p, r
from category_icon_finance_transport import lettering, line


def heart(x=32, y=40, scale=1):
    return (f'<g transform="translate({x-12*scale} {y-10*scale}) scale({scale})">'
            + p('M12 22 2 12C-5 2 7-4 12 4 17-4 29 2 22 12Z', '#FF7059') + '</g>')


def car():
    return (p('m13 29 6-15h26l6 15Z', '#4CAFE6')
            + p('m20 26 4-9h17l4 9Z', '#C3ECFF')
            + r(8, 28, 47, 22, '#268FD0', 7)
            + r(12, 47, 8, 9, '#40566F') + r(43, 47, 8, 9, '#40566F')
            + r(13, 34, 9, 5, '#FFE398') + r(41, 34, 9, 5, '#FFE398'))


def elder(x, y, color, woman=False):
    return (r(x-10, y+9, 20, 20, color, 8) + c(x, y, 10, '#FFD2AC')
            + p(f'M{x-10} {y}v-5q1-13 13-10 10 1 7 15l-4-8q-6 5-12 0Z', '#BEC5CE')
            + (c(x+5, y-12, 5, '#BEC5CE') if woman else '')
            + line(f'M{x-6} {y+1}h4m4 0h4m-6 0h2', '#775F59', 1.2))


def gift(color='#FF7059'):
    return (r(10, 29, 44, 28, color, 4) + r(7, 23, 50, 10, '#FFAD73', 3)
            + r(28, 23, 8, 34, '#FFE598', 1)
            + line('M31 23C8 22 18 3 28 13l4 10c2-26 25-12 10-4Z', '#FFC943', 4))


def phone(color='#40566F'):
    return (r(17, 6, 30, 51, color, 6) + r(20, 10, 24, 40, '#BAAEF7', 3)
            + r(26, 10, 12, 3, color, 1) + c(32, 53, 1.5, '#E6F2FC')
            + line('m24 36 14-14m-14 20 8-8', '#EAE5FF', 2.5))


def family_digital_art():
    shield = p('M32 5 55 14v17q0 19-23 28Q9 50 9 31V14Z', '#5FCDB0')
    small_car = '<g transform="translate(8 13) scale(.75)">' + car() + '</g>'
    water = (p('M32 5C25 19 12 27 12 40a20 20 0 0 0 40 0C52 27 39 19 32 5Z', '#49B6E7')
             + line('M20 40q4 8 10 8', '#CEFAFF', 3)
             + r(26, 34, 5, 13, '#E4F7FF', 1) + r(33, 27, 5, 20, '#E4F7FF', 1)
             + r(40, 36, 5, 11, '#E4F7FF', 1))
    telecom = (document('#F0F8FF') + c(32, 23, 13, '#268BD2')
               + line('M22 23q10-14 20 0M24 27q8-10 16 0M27 30q5-6 10 0', '#FFFFFF', 2)
               + lettering('电信', 32, 49, 10, '#277EB7'))
    mobile = (document('#F0FFF8') + c(32, 23, 13, '#39B9D4')
              + line('m23 21 9-5 9 5-9 5-9-5m0 7 9 5 9-5', '#FFFFFF', 2.5)
              + lettering('移动', 32, 49, 10, '#2598BA'))
    parents = elder(21, 25, '#6EBEE4') + elder(43, 25, '#B598E3', True) + heart(32, 47, .75)
    elders = elder(28, 24, '#72CFAC') + line('M50 57V32q0-9-8-5', '#A37A50', 3) + heart(48, 14, .55)
    birthday = (gift() + c(32, 11, 4, '#FFD04B')
                + line('M7 14 4 10M56 15l4-4M7 42H3', '#FFC943', 2))
    child = (r(8, 35, 31, 23, '#6ECBB5', 11) + c(24, 24, 12, '#FFD1A0')
             + p('M12 24V17q2-12 15-9 12 1 9 16l-5-7q-8 5-15 0Z', '#846044')
             + coin(47, 44, 12))
    computer = (r(10, 10, 44, 32, '#4E657E', 3) + r(13, 13, 38, 25, '#99D8FA', 1)
                + p('m18 34 12-17 8 10 9-6v14Z', '#C7F0FF')
                + p('m10 42-6 10q-1 4 4 4h48q5 0 4-4l-6-10Z', '#A4B6CD')
                + r(24, 45, 16, 5, '#DFEAF5', 1))
    keyboard = r(5, 25, 41, 27, '#94A2C8', 4)
    keyboard += ''.join(r(x, y, 5, 4, '#EDF0FF', 1) for y in (30, 37) for x in (9, 17, 25, 33))
    keyboard += r(14, 44, 22, 4, '#EDF0FF', 1)
    accessories = (keyboard + r(47, 29, 14, 24, '#FFC15B', 7)
                   + line('M54 30v8M53 24V15q0-6-8-6H31', '#9C83BC', 2))
    phone_accessories = ('<g transform="translate(-3 0) scale(.85)">' + phone() + '</g>'
                         + r(39, 32, 18, 22, '#FAF4E6', 4)
                         + line('M44 32v-7m8 7v-7M48 54q0 7-9 6H29q-7 0-7-8', '#91A8BC', 2)
                         + p('m49 36-6 9h5l-2 7 8-11h-5Z', '#FFC943'))
    house = (r(12, 29, 39, 28, '#FFE5B9') + p('M6 30 31 8l27 22-6 6-21-17-18 17Z', '#FF946A')
             + r(20, 37, 11, 13, '#92CFF0'))
    wrench = line('M37 53 53 36m-6-5q-3 8 5 10 9 1 8-9l-6 5-5-5 4-5', '#8D9CAF', 5)
    health = document('#FFF9ED') + heart(31, 25, .8) + line('M21 45h19M21 51h12', '#B3A292', 2) + check()
    tooth = (p('M32 13c-20-17-28 5-19 23 3 7 2 21 10 22 5 0 3-18 9-18s4 18 9 18c8-1 7-15 10-22 9-18 1-40-19-23Z', '#EEF9FF')
             + line('M20 21q4-4 9 0', '#ADD7EE', 2)
             + p('m51 5 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z', '#FFC943'))
    gift_money = (gift('#B397E5') + r(28, 30, 27, 29, '#FF7660', 4)
                  + c(42, 43, 8, '#FFE4A1') + lettering('¥', 42, 47, 11, '#C78E36'))
    baby = (r(24, 14, 26, 43, '#BDEAF4', 7) + r(25, 19, 24, 6, '#81CBE3', 2)
            + r(29, 8, 16, 8, '#FFD3AE', 3) + r(33, 4, 8, 7, '#FFE6CA', 3)
            + line('M41 32h7m-7 7h7m-7 7h7', '#69B5CD', 2) + heart(17, 45, .8))
    return {
        'car-insurance': shield + small_car,
        'shenzhen-water': water,
        'telecom-phone-bill': telecom,
        'mobile-phone-bill': mobile,
        'parents-support': parents,
        'elders-support': elders,
        'birthday-gift': birthday,
        'child-pocket-money': child,
        'computer': computer,
        'computer-accessories': accessories,
        'mobile-phone': phone(),
        'mobile-accessories': phone_accessories,
        'car-inspection': car() + check(),
        'traffic-fine': document('#FFF4D7') + p('m34 27-15 25h30Z', '#FFAD57') + lettering('!', 34, 47, 17, '#FFFFFF'),
        'home-repair': house + wrench,
        'health-check': health,
        'dental-care': tooth,
        'gift-money': gift_money,
        'baby-gift': baby,
    }
