#include "themes.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

static season_range_t range(const char *from, const char *to) {
    season_range_t r;
    assert(date_expr_parse(from, &r.from));
    assert(date_expr_parse(to, &r.to));
    return r;
}

static void match(const char *iso, const preset_t *p, int count, const char *id, int day, int length) {
    date_t date;
    assert(date_parse(iso, &date));
    holiday_t result = holiday_resolve(p, count, date);
    if (!id) {
        assert(!result.preset && result.elapsed == -1 && result.length == 0);
        return;
    }
    assert(result.preset && !strcmp(result.preset->id, id));
    assert(result.elapsed == day && result.length == length);
}

int main(void) {
    static const struct { const char *date, *expr; } vectors[] = {
        {"2026-04-05", "easter"}, {"2027-03-28", "easter"}, {"2028-04-16", "easter"},
        {"2026-11-29", "advent1"}, {"2027-11-28", "advent1"}, {"2022-11-27", "advent1"},
        {"2026-11-26", "nth:4:thu:11"}, {"2026-05-25", "nth:-1:mon:05"},
        {"2026-02-17", "lunarny"}, {"2027-02-06", "lunarny"}, {"2024-02-10", "lunarny"},
        {"2045-02-17", "lunarny"}, {"2026-02-18", "easter-46"}, {"2026-05-24", "easter+49"},
        {"2024-02-29", "02-29"}, {"2026-01-01", "12-31+1"}, {"2025-12-31", "01-01-1"},
        {"2026-03-01", "nth:1:sun:03"}, {"2026-03-29", "nth:5:sun:03"},
        {"2030-01-01", "01-01+1461"}
    };
    for (size_t i = 0; i < sizeof vectors / sizeof *vectors; i++) {
        season_range_t r = range(vectors[i].expr, vectors[i].expr);
        preset_t p = {.id = "target", .range_count = 1, .ranges = &r};
        match(vectors[i].date, &p, 1, "target", 0, 1);
    }

    season_range_t annual = range("12-26", "01-05");
    season_range_t shorter = range("01-01", "01-02");
    preset_t presets[] = {
        {.id = "wrap", .priority = 99, .range_count = 1, .ranges = &annual},
        {.id = "second", .priority = 2, .range_count = 1, .ranges = &shorter},
        {.id = "first", .priority = 2, .range_count = 1, .ranges = &shorter},
        {.id = "aaa", .priority = 1, .range_count = 1, .ranges = &shorter}
    };
    match("2025-12-25", presets, 4, NULL, 0, 0);
    match("2025-12-26", presets, 4, "wrap", 0, 11);
    match("2026-01-01", presets, 4, "first", 0, 2);
    match("2026-01-02", presets, 4, "first", 1, 2);
    match("2026-01-05", presets, 4, "wrap", 10, 11);
    match("2026-01-06", presets, 4, NULL, 0, 0);
    season_range_t offset = range("12-31+1", "01-02");
    presets[0].ranges = &offset;
    match("2026-01-02", presets, 1, "wrap", 1, 2);
    season_range_t multi[] = {range("12-26", "01-05"), range("01-01", "01-01")};
    presets[0].ranges = multi; presets[0].range_count = 2;
    match("2026-01-01", presets, 1, "wrap", 0, 1);

    static const char *const bad_expr[] = {
        "", "2-10", "02-30", "00-01", "easter+", "easter--1", "easter+2147483648",
        "Easter", "nth:6:mon:05", "nth:0:mon:05", "nth:-2:mon:05", "nth:1:Mon:05",
        "nth:1:mon:5", "nth:1:mon:13", "12-25junk", "01-01 +1", "lunarny- 1"
    };
    date_expr_t expr;
    for (size_t i = 0; i < sizeof bad_expr / sizeof *bad_expr; i++) assert(!date_expr_parse(bad_expr[i], &expr));
    date_t date;
    assert(!date_parse("2026-02-29", &date) && !date_parse("1900-02-29", &date));
    assert(!date_parse("2026-1-01", &date) && !date_parse("0000-01-01", &date));
    assert(date_parse("2000-02-29", &date) && date_weekday(date) == 2);

    season_range_t lunar = range("lunarny", "lunarny+2");
    preset_t p = {.id = "lunar", .range_count = 1, .ranges = &lunar};
    match("2023-01-22", &p, 1, NULL, 0, 0);
    match("2046-02-06", &p, 1, NULL, 0, 0);
    match("2026-02-19", &p, 1, "lunar", 2, 3);
    season_range_t fifth = range("nth:5:mon:02", "nth:5:mon:02");
    p.ranges = &fifth;
    match("2026-02-23", &p, 1, NULL, 0, 0);
    puts("RESOLVER OK (date vectors, grammar, offsets, wrapping, season progress and precedence)");
}
