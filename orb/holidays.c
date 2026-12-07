#include "themes.h"

#include <limits.h>
#include <stdlib.h>
#include <string.h>

enum { FIXED, EASTER, ADVENT, LUNAR, NTH };

static int leap(int y) {
    return y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
}

static int month_days(int y, int m) {
    static const int days[] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    return days[m - 1] + (m == 2 && leap(y));
}

/* 0001-01-01 was Monday. Day arithmetic is independent of DST and time_t. */
static int day_number(date_t d) {
    int y = d.year - 1;
    int total = 365 * y + y / 4 - y / 100 + y / 400 + d.day - 1;
    for (int m = 1; m < d.month; m++) total += month_days(d.year, m);
    return total;
}

int date_weekday(date_t d) { return (day_number(d) + 1) % 7; }

static int digits(const char *s, int n) {
    int value = 0;
    for (int i = 0; i < n; i++) {
        if (s[i] < '0' || s[i] > '9') return -1;
        value = 10 * value + s[i] - '0';
    }
    return value;
}

int date_parse(const char *s, date_t *out) {
    if (strlen(s) != 10 || s[4] != '-' || s[7] != '-') return 0;
    date_t d = {digits(s, 4), digits(s + 5, 2), digits(s + 8, 2)};
    if (d.year < 1 || d.month < 1 || d.month > 12 ||
        d.day < 1 || d.day > month_days(d.year, d.month)) return 0;
    *out = d;
    return 1;
}

int date_expr_parse(const char *s, date_expr_t *out) {
    date_expr_t e = {0};
    const char *p = s;
    if (!strncmp(p, "easter", 6)) { e.base = EASTER; p += 6; }
    else if (!strncmp(p, "advent1", 7)) { e.base = ADVENT; p += 7; }
    else if (!strncmp(p, "lunarny", 7)) { e.base = LUNAR; p += 7; }
    else if (!strncmp(p, "nth:", 4)) {
        static const char *const weekdays[] = {"sun", "mon", "tue", "wed", "thu", "fri", "sat"};
        e.base = NTH;
        p += 4;
        if (!strncmp(p, "-1:", 3)) { e.nth = -1; p += 3; }
        else if (*p >= '1' && *p <= '5' && p[1] == ':') { e.nth = *p - '0'; p += 2; }
        else return 0;
        if (strlen(p) < 6 || p[3] != ':') return 0;
        for (e.weekday = 0; e.weekday < 7; e.weekday++)
            if (!strncmp(p, weekdays[e.weekday], 3)) break;
        if (e.weekday == 7) return 0;
        e.month = digits(p + 4, 2);
        if (e.month < 1 || e.month > 12) return 0;
        p += 6;
    } else {
        if (strlen(p) < 5 || p[2] != '-') return 0;
        e.month = digits(p, 2);
        e.day = digits(p + 3, 2);
        if (e.month < 1 || e.month > 12 || e.day < 1 || e.day > month_days(2000, e.month)) return 0;
        p += 5;
    }
    if (*p == '+' || *p == '-') {
        int sign = *p++ == '-' ? -1 : 1;
        if (*p < '0' || *p > '9') return 0;
        unsigned value = 0;
        for (; *p >= '0' && *p <= '9'; p++) {
            unsigned digit = *p - '0';
            if (value > ((unsigned)INT_MAX - digit) / 10) return 0;
            value = value * 10 + digit;
        }
        e.offset = sign * (int)value;
    }
    if (*p) return 0;
    *out = e;
    return 1;
}

static date_t easter(int y) {
    /* Gregorian Meeus/Jones/Butcher computus. */
    int a = y % 19, b = y / 100, c = y % 100;
    int f = (b + 8) / 25, g = (b - f + 1) / 3;
    int h = (19 * a + b - b / 4 - g + 15) % 30;
    int l = (32 + 2 * (b % 4) + 2 * (c / 4) - h - c % 4) % 7;
    int m = (a + 11 * h + 22 * l) / 451;
    int n = h + l - 7 * m + 114;
    return (date_t){y, n / 31, n % 31 + 1};
}

static int expr_day(date_expr_t e, int year, int64_t *out) {
    /* Lunar New Year, Gregorian month and day, 2024 through 2045. */
    static const int lunar[] = {
        210, 129, 217, 206, 126, 213, 203, 123, 211, 131, 219,
        208, 128, 215, 204, 124, 212, 201, 122, 210, 130, 217
    };
    date_t d = {year, e.month, e.day};
    if (year < 1 || year > 9999) return 0;
    switch (e.base) {
    case FIXED:
        if (d.day > month_days(year, d.month)) return 0;
        break;
    case EASTER: d = easter(year); break;
    case ADVENT: {
        d = (date_t){year, 12, 25};
        int weekday = date_weekday(d);
        *out = (int64_t)day_number(d) - (weekday ? weekday + 21 : 28) + e.offset;
        return 1;
    }
    case LUNAR:
        if (year < 2024 || year > 2045) return 0;
        d.month = lunar[year - 2024] / 100;
        d.day = lunar[year - 2024] % 100;
        break;
    case NTH:
        if (e.nth == -1) {
            d.day = month_days(year, d.month);
            d.day -= (date_weekday(d) - e.weekday + 7) % 7;
        } else {
            d.day = 1;
            d.day += (e.weekday - date_weekday(d) + 7) % 7 + 7 * (e.nth - 1);
            if (d.day > month_days(year, d.month)) return 0;
        }
        break;
    }
    *out = (int64_t)day_number(d) + e.offset;
    return 1;
}

static int year_at(int64_t day) {
    int lo = 1, hi = 10001;
    while (hi - lo > 1) {
        int mid = (lo + hi) / 2;
        if (day_number((date_t){mid, 1, 1}) <= day) lo = mid;
        else hi = mid;
    }
    return lo;
}

holiday_t holiday_resolve(const preset_t *presets, int count, date_t today) {
    holiday_t best = {.elapsed = -1};
    int64_t day = day_number(today);
    for (int i = 0; i < count; i++) {
        const preset_t *p = &presets[i];
        for (size_t r = 0; r < p->range_count; r++) {
            season_range_t range = p->ranges[r];
            /* The start must be in an anchor year at or before today minus
             * its offset. The end must be in that year or the following one.
             * Bound the search using both offsets, including cross-year offsets. */
            int64_t earliest_end = day - range.to.offset, latest_start = day - range.from.offset;
            if (latest_start < 0 || earliest_end > day_number((date_t){9999, 12, 31})) continue;
            int first = year_at(earliest_end) - 1;
            if (first < 1) first = 1;
            int last = year_at(latest_start);
            for (int y = first; y <= last; y++) {
                int64_t start, end;
                if (!expr_day(range.from, y, &start) || start > day ||
                    !expr_day(range.to, y, &end)) continue;
                if (end < start && !expr_day(range.to, y + 1, &end)) continue;
                if (day > end) continue;
                int64_t length = end - start + 1;
                if (length > INT_MAX) continue;
                if (!best.preset || length < best.length ||
                    (length == best.length && (p->priority > best.preset->priority ||
                     (p->priority == best.preset->priority && strcmp(p->id, best.preset->id) < 0))))
                    best = (holiday_t){p, (int)(day - start), (int)length};
            }
        }
    }
    return best;
}
