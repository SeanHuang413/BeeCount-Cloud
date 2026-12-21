"""Healthcare, education, travel and everyday household SVG illustrations."""

from category_icon_additions import check, document
from category_icon_brands import c, p, r
from category_icon_family_digital import heart
from category_icon_finance_transport import lettering, line


def cross(x, y, color='#FFFFFF'):
    return r(x-2, y-7, 4, 14, color, 1) + r(x-7, y-2, 14, 4, color, 1)


def book(color='#8E83D8'):
    return (r(10, 10, 40, 43, color, 4) + r(15, 11, 3, 40, '#D8C9F7', 1)
            + r(23, 20, 20, 4, '#F6EFFF', 1) + r(23, 29, 14, 3, '#F6EFFF', 1))


def bottle(color='#6ACDB2'):
    return (r(21, 7, 22, 8, '#E8F7FF', 2) + r(23, 14, 18, 7, color, 2)
            + p('M23 19h18l7 11v24q0 4-4 4H20q-4 0-4-4V30Z', color)
            + r(20, 32, 24, 17, '#FFF8E9', 3))


def home_health_art():
    hospital = (document('#FFF7E7') + c(32, 23, 12, '#F47E75') + cross(32, 23)
                + line('M22 43h18M22 50h12', '#B9A28A', 2) + check())
    medicine = (r(9, 14, 31, 41, '#6CBEE7', 4) + r(10, 29, 29, 21, '#ECFAFF', 1)
                + cross(24, 23) + r(34, 30, 16, 29, '#F9AE8A', 8)
                + p('M34 44h16v7a8 8 0 0 1-16 0Z', '#FFF1DE')
                + line('M17 38h15M17 44h10', '#78BBD9', 2))
    glasses = (line('M7 30 12 17h8M57 30 52 17h-8', '#96799D', 3)
               + r(6, 29, 22, 20, '#BEE6F7', 7) + r(36, 29, 22, 20, '#BEE6F7', 7)
               + line('M7 30h20v11q0 8-10 8T7 41Zm30 0h20v11q0 8-10 8T37 41ZM28 34q4-5 8 0', '#6B779A', 3)
               + line('m12 39 6-6m25 9 7-7', '#F3FCFF', 2))
    tuition = (book('#62B9DE') + p('m22 39 18-10 19 10-19 10Z', '#4C6487')
               + p('M29 44v9q11 7 22 0v-9l-11 6Z', '#7583B7')
               + line('M58 40v13', '#FFC943', 2))
    hobbies = (p('M31 9C9 9 2 27 9 44c5 13 20 16 27 9 6-6-6-10 4-13 22-5 21-31-9-31Z', '#FFD390')
               + c(20, 21, 4, '#F67F79') + c(33, 18, 4, '#84CDBC') + c(43, 27, 4, '#88BCE4')
               + c(17, 35, 4, '#B79BDF') + line('M29 54 51 21', '#9B7959', 5)
               + p('m50 23 8-12-2 15-6 4Z', '#7A91AC'))
    passport = (book('#687DC8') + c(32, 32, 11, '#84B5E8')
                + line('M21 32h22M32 21v22M23 26h18M23 38h18M32 21q-12 11 0 22 12-11 0-22Z', '#FFE19B', 1.3)
                + r(23, 46, 18, 3, '#FFE19B', 1) + check())
    luggage = (r(25, 5, 14, 9, '#95A1B8', 2) + r(29, 8, 6, 8, '#FFF8E9', 1)
               + r(12, 15, 40, 39, '#F5AF60', 6) + r(20, 18, 4, 33, '#FFE4A3', 1)
               + r(40, 18, 4, 33, '#FFE4A3', 1) + c(20, 57, 3, '#657B91') + c(45, 57, 3, '#657B91')
               + r(29, 25, 12, 16, '#F9FFFC', 2) + lettering('✓', 35, 37, 12, '#42AE96'))
    essentials = (r(10, 22, 44, 34, '#FFBD62', 6)
                  + line('M21 25V15q11-12 22 0v10', '#A98459', 4)
                  + r(17, 31, 11, 17, '#FBF8EB', 2) + r(34, 31, 13, 17, '#90D6C8', 2))
    kitchen = (r(11, 25, 40, 28, '#70C7C3', 6) + r(7, 24, 48, 5, '#9EE0D5', 2)
               + line('M11 34H5m46 0h7M31 20v-7', '#6F8997', 3)
               + p('M13 23q18-18 36 0Z', '#B0E9E0') + c(31, 13, 3, '#6F8997'))
    detergent = (r(17, 20, 29, 37, '#70CFBA', 6) + r(21, 10, 21, 12, '#70CFBA', 2)
                 + r(13, 7, 36, 6, '#63AEC6', 2) + r(40, 10, 13, 4, '#63AEC6', 1)
                 + r(23, 31, 17, 17, '#F6FFF4', 4) + p('m32 32 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z', '#FFCA51'))
    tissue = (r(7, 28, 50, 27, '#B79BE3', 5) + r(8, 28, 48, 7, '#D6BBEF', 3)
              + r(24, 29, 17, 4, '#8D77B8', 2)
              + p('M25 31 21 12q9 3 17-3l6 22Z', '#FAFEFF')
              + heart(32, 44, .5))
    laundry = (r(12, 7, 41, 50, '#A1D6EF', 5) + r(13, 8, 39, 11, '#E8F6FC', 3)
               + c(43, 13, 2, '#78B9DB') + r(19, 11, 12, 3, '#78B9DB', 1)
               + c(32, 37, 15, '#6E91B0') + c(32, 37, 11, '#C6ECF5')
               + p('M22 37q10-7 20 0v4a11 11 0 0 1-20 0Z', '#7CC5E6'))
    bedding = (r(8, 15, 48, 33, '#C6AFE9', 5) + r(8, 36, 48, 20, '#A592D8', 4)
               + r(12, 19, 17, 12, '#FFF8EA', 4) + r(35, 19, 17, 12, '#FFF8EA', 4)
               + r(7, 33, 50, 18, '#86C9E3', 3) + line('M14 52v6m36-6v6', '#8D7CA4', 3))
    storage = (r(7, 30, 50, 26, '#FFD18A', 4) + r(5, 25, 54, 8, '#F4B05D', 2)
               + r(24, 38, 16, 8, '#FFF5D8', 2) + r(16, 9, 33, 15, '#A7DCCE', 3)
               + r(14, 7, 37, 6, '#76C5B2', 2))
    plant = (p('M22 36h25l-4 21H26Z', '#F2B280') + r(20, 34, 29, 6, '#FFC590', 2)
             + line('M34 35V15', '#56AF76', 3)
             + p('M33 26Q9 26 12 9q20-1 21 17Z', '#83D264')
             + p('M35 19Q34 3 53 6q-1 18-18 13Z', '#66BE7C'))
    water = bottle('#82D2EC') + p('M32 34c-2 5-7 9-7 12a7 7 0 0 0 14 0c0-3-5-7-7-12Z', '#4FB0DF')
    decor = (r(9, 11, 36, 39, '#CEAB7A', 3) + r(13, 15, 28, 30, '#F3F7E8', 1)
             + c(32, 24, 5, '#FFCB64') + p('m14 43 9-15 7 9 5-6 6 12Z', '#9DD1BC')
             + r(42, 42, 13, 16, '#B9A1D6', 4) + line('M48 43V28', '#77B58D', 2)
             + p('M48 36q-11 0-9-9 9 0 9 9m1-5q-1-10 9-10 2 9-9 10Z', '#94C9A1'))
    return {
        'hospital-registration': hospital,
        'medicine': medicine,
        'eyeglasses': glasses,
        'tuition': tuition,
        'hobby-class': hobbies,
        'passport-visa': passport,
        'checked-baggage': luggage,
        'household-essentials': essentials,
        'kitchen-supplies': kitchen,
        'cleaning-supplies': detergent,
        'tissues-wipes': tissue,
        'laundry-care': laundry,
        'bedding': bedding,
        'home-storage': storage,
        'plants-flowers': plant,
        'drinking-water': water,
        'home-decor': decor,
    }
