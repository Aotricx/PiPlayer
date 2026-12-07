#ifndef PIPLAYER_THEMES_H
#define PIPLAYER_THEMES_H

#include <stdint.h>
#include <time.h>

enum { BACKGROUND, OBJECT, LAYER_KINDS };
enum { ID_SIZE = 64, MAX_LAYERS = 192, MAX_PRESETS = 192, MAX_SITES = 32 };

typedef struct { int year, month, day; } date_t;
typedef struct { int base, month, day, nth, weekday, offset; } date_expr_t;
typedef struct { date_expr_t from, to; } season_range_t;
typedef struct {
    char id[ID_SIZE], name[128], category[32];
    float accent[3], text[3], scrim;
    int builtin, valid, failed;
    unsigned program;
    int uniforms[18];
} layer_t;
typedef struct {
    char id[ID_SIZE], name[128], category[32], layer[LAYER_KINDS][ID_SIZE];
    int priority;
    size_t range_count;
    season_range_t *ranges;
} preset_t;
typedef struct { char id[ID_SIZE], label[128], url[1024]; float color[3]; } site_t;
typedef struct { char layer[LAYER_KINDS][ID_SIZE]; int automatic; } look_t;
typedef struct {
    const char *root, *look_file;
    layer_t layers[LAYER_KINDS][MAX_LAYERS];
    preset_t presets[MAX_PRESETS];
    site_t sites[MAX_SITES];
    int layer_count[LAYER_KINDS], preset_count, site_count;
    look_t look;
    struct timespec mtime;
    unsigned long long inode, device;
    int have_file, loaded;
} themes_t;
typedef struct { const preset_t *preset; int elapsed, length; } holiday_t;

extern const char *const layer_dirs[LAYER_KINDS];
int date_parse(const char *s, date_t *out);
int date_expr_parse(const char *s, date_expr_t *out);
int date_weekday(date_t d);
holiday_t holiday_resolve(const preset_t *presets, int count, date_t today);
void themes_load(themes_t *t, const char *root, const char *look_file);
void themes_free(themes_t *t);
int look_poll(themes_t *t);
int look_write(themes_t *t, const look_t *look);
int layer_index(const themes_t *t, int kind, const char *id);
char *theme_read(const char *path, size_t max_size);
unsigned transport_capabilities(const char *path, const char *source);

#endif
