#define _POSIX_C_SOURCE 200809L
#include "themes.h"

#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <json-c/json.h>
#include <limits.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

const char *const layer_dirs[] = {"backgrounds", "objects"};
static const char *const layer_kinds[] = {"background", "object"};

char *theme_read(const char *path, size_t max_size) {
    int fd = open(path, O_RDONLY | O_CLOEXEC | O_NONBLOCK);
    if (fd < 0) return NULL;
    struct stat st;
    if (fstat(fd, &st) || !S_ISREG(st.st_mode) || st.st_size < 1 ||
        (uintmax_t)st.st_size > max_size) {
        close(fd);
        return NULL;
    }
    size_t length = (size_t)st.st_size;
    char *buf = malloc(length + 1);
    if (!buf) { close(fd); return NULL; }
    size_t pos = 0;
    while (pos < length) {
        ssize_t n = read(fd, buf + pos, length - pos);
        if (n < 0 && errno == EINTR) continue;
        if (n <= 0) break;
        pos += (size_t)n;
    }
    close(fd);
    if (pos != length || memchr(buf, 0, length)) { free(buf); return NULL; }
    buf[length] = 0;
    return buf;
}

static json_object *read_json(const char *path) {
    char *buf = theme_read(path, 65536);
    if (!buf) return NULL;
    json_tokener *tok = json_tokener_new_ex(24);
    json_object *obj = NULL;
    if (tok) {
        json_tokener_set_flags(tok, JSON_TOKENER_STRICT | JSON_TOKENER_VALIDATE_UTF8);
        obj = json_tokener_parse_ex(tok, buf, (int)strlen(buf) + 1);
        if (json_tokener_get_error(tok) != json_tokener_success) { json_object_put(obj); obj = NULL; }
        json_tokener_free(tok);
    }
    free(buf);
    return obj;
}

static const char *string_field(json_object *o, const char *key) {
    json_object *v = NULL;
    if (!json_object_object_get_ex(o, key, &v) || !json_object_is_type(v, json_type_string)) return "";
    const char *s = json_object_get_string(v);
    return strlen(s) == (size_t)json_object_get_string_len(v) ? s : "";
}

static int valid_id(const char *id) {
    size_t n = strlen(id);
    return n && n < ID_SIZE && strspn(id, "abcdefghijklmnopqrstuvwxyz0123456789-") == n;
}

static int copy_field(char *dest, size_t size, const char *s) {
    size_t n = strlen(s);
    if (!n || n >= size) return 0;
    memcpy(dest, s, n + 1);
    return 1;
}

static int optional_id(json_object *o, const char *key, char *dest) {
    json_object *v;
    if (!json_object_object_get_ex(o, key, &v)) return 1;
    const char *id = string_field(o, key);
    return valid_id(id) && copy_field(dest, ID_SIZE, id);
}

static int color(const char *s, float rgb[3]) {
    if (strlen(s) != 7 || s[0] != '#' || strspn(s + 1, "0123456789abcdefABCDEF") != 6) return 0;
    unsigned long value = strtoul(s + 1, NULL, 16);
    for (int i = 0; i < 3; i++) rgb[i] = ((value >> (16 - 8 * i)) & 255) / 255.f;
    return 1;
}

static void layer_defaults(layer_t *layer) {
    color("#8866ff", layer->accent);
    color("#ffffff", layer->text);
    layer->scrim = 0.45f;
}

static int layer_meta(layer_t *layer, const char *path, int kind) {
    json_object *o = read_json(path), *v;
    int ok = !strcmp(string_field(o, "id"), layer->id) &&
             !strcmp(string_field(o, "kind"), layer_kinds[kind]) &&
             copy_field(layer->name, sizeof layer->name, string_field(o, "name")) &&
             copy_field(layer->category, sizeof layer->category, string_field(o, "category"));
    if (ok && json_object_object_get_ex(o, "accent", &v)) ok = color(string_field(o, "accent"), layer->accent);
    if (ok && json_object_object_get_ex(o, "builtin", &v))
        ok = json_object_is_type(v, json_type_boolean) && layer->builtin == json_object_get_boolean(v);
    if (ok && kind == BACKGROUND && json_object_object_get_ex(o, "ui", &v)) {
        json_object *field;
        ok = json_object_is_type(v, json_type_object);
        if (ok && json_object_object_get_ex(v, "text", &field)) ok = color(string_field(v, "text"), layer->text);
        if (ok && json_object_object_get_ex(v, "scrim", &field)) {
            double value = json_object_get_double(field);
            ok = (json_object_is_type(field, json_type_double) || json_object_is_type(field, json_type_int)) &&
                 value >= 0 && value <= 1;
            if (ok) layer->scrim = (float)value;
        }
    }
    json_object_put(o);
    return ok;
}

static int compare_layers(const void *a, const void *b) {
    return strcmp(((const layer_t *)a)->id, ((const layer_t *)b)->id);
}

static void load_layers(themes_t *t, int kind) {
    const char *id = kind == BACKGROUND ? "starfield" : "nebula-orb";
    layer_t *layers = t->layers[kind], *base = layers;
    layer_defaults(base);
    base->valid = base->builtin = 1;
    strcpy(base->id, id);
    strcpy(base->name, kind == BACKGROUND ? "Starfield" : "Nebula Orb");
    strcpy(base->category, "classic");
    int count = 1;
    char dir[PATH_MAX], path[PATH_MAX];
    if (snprintf(dir, sizeof dir, "%s/%s", t->root, layer_dirs[kind]) >= (int)sizeof dir) goto done;
    DIR *d = opendir(dir);
    if (!d) goto done;
    struct dirent *entry;
    while ((entry = readdir(d)) && count < MAX_LAYERS) {
        const char *name = entry->d_name;
        if (name[0] == '.') continue;
        struct stat st;
        if (fstatat(dirfd(d), name, &st, 0) || !S_ISDIR(st.st_mode)) continue;
        if (!valid_id(name)) { fprintf(stderr, "orb: invalid %s layer id %s\n", layer_kinds[kind], name); continue; }
        if (kind == OBJECT && !strcmp(name, "none")) {
            fprintf(stderr, "orb: reserved object layer id none\n");
            continue;
        }
        if (snprintf(path, sizeof path, "%s/%s/layer.json", dir, name) >= (int)sizeof path) continue;
        if (!strcmp(name, id)) {
            layer_t meta = *base;
            if (layer_meta(&meta, path, kind)) *base = meta;
            else base->failed = 1; /* still render the built-in */
            continue;
        }
        layer_t *layer = layers + count++;
        layer_defaults(layer);
        strcpy(layer->id, name);
        layer->valid = layer_meta(layer, path, kind);
    }
    closedir(d);
done:
    qsort(layers + 1, count - 1, sizeof *layers, compare_layers);
    t->layer_count[kind] = count;
}

static int load_preset(preset_t *p, const char *id, const char *path) {
    json_object *o = read_json(path), *v;
    int ok = !strcmp(string_field(o, "id"), id) &&
             copy_field(p->name, sizeof p->name, string_field(o, "name")) &&
             copy_field(p->category, sizeof p->category, string_field(o, "category")) &&
             optional_id(o, "background", p->layer[BACKGROUND]) &&
             optional_id(o, "object", p->layer[OBJECT]);
    if (ok && json_object_object_get_ex(o, "priority", &v)) {
        int64_t priority = json_object_get_int64(v);
        ok = json_object_is_type(v, json_type_int) && priority >= INT_MIN && priority <= INT_MAX;
        if (ok) p->priority = (int)priority;
    }
    if (ok && json_object_object_get_ex(o, "when", &v)) {
        ok = json_object_is_type(v, json_type_array);
        size_t n = ok ? json_object_array_length(v) : 0;
        p->ranges = n ? calloc(n, sizeof *p->ranges) : NULL;
        if (n && !p->ranges) ok = 0;
        for (size_t i = 0; ok && i < n; i++) {
            json_object *r = json_object_array_get_idx(v, i);
            ok = date_expr_parse(string_field(r, "from"), &p->ranges[i].from) &&
                 date_expr_parse(string_field(r, "to"), &p->ranges[i].to);
        }
        p->range_count = ok ? n : 0;
    }
    json_object_put(o);
    if (ok) strcpy(p->id, id);
    else { free(p->ranges); memset(p, 0, sizeof *p); }
    return ok;
}

static int compare_presets(const void *a, const void *b) {
    const preset_t *p = a, *q = b;
    int result = strcmp(p->name, q->name);
    return result ? result : strcmp(p->id, q->id);
}

static void load_presets(themes_t *t) {
    preset_t *classic = &t->presets[0];
    *classic = (preset_t){.id = "classic", .name = "Classic", .category = "classic",
                          .layer = {"starfield", "nebula-orb"}};
    int count = 1;
    char dir[PATH_MAX], path[PATH_MAX];
    if (snprintf(dir, sizeof dir, "%s/presets", t->root) >= (int)sizeof dir) goto done;
    DIR *d = opendir(dir);
    if (!d) goto done;
    struct dirent *entry;
    while ((entry = readdir(d)) && count < MAX_PRESETS) {
        const char *name = entry->d_name;
        size_t n = strlen(name);
        if (n <= 5 || n - 5 >= ID_SIZE || strcmp(name + n - 5, ".json")) continue;
        char id[ID_SIZE];
        memcpy(id, name, n - 5);
        id[n - 5] = 0;
        if (!valid_id(id) || snprintf(path, sizeof path, "%s/%s", dir, name) >= (int)sizeof path) continue;
        preset_t p = {0};
        if (!load_preset(&p, id, path)) {
            fprintf(stderr, "orb: preset %s: invalid metadata or date expression\n", id);
            continue;
        }
        if (!strcmp(id, "classic")) *classic = p;
        else t->presets[count++] = p;
    }
    closedir(d);
done:
    qsort(t->presets + 1, count - 1, sizeof *t->presets, compare_presets);
    t->preset_count = count;
}

static void load_sites(themes_t *t) {
    t->sites[0] = (site_t){.id = "ytmusic", .label = "YouTube Music",
                           .url = "https://music.youtube.com", .color = {1, 0, 0.2f}};
    int count = 1;
    char path[PATH_MAX];
    if (snprintf(path, sizeof path, "%s/sites.json", t->root) >= (int)sizeof path) goto done;
    json_object *o = read_json(path);
    size_t n = json_object_is_type(o, json_type_array) ? json_object_array_length(o) : 0;
    for (size_t i = 0; i < n && count < MAX_SITES; i++) {
        json_object *v = json_object_array_get_idx(o, i);
        const char *id = string_field(v, "id"), *url = string_field(v, "url");
        site_t site = {0};
        if (!valid_id(id) || (strncmp(url, "https://", 8) && strncmp(url, "http://", 7)) ||
            !copy_field(site.url, sizeof site.url, url) ||
            !copy_field(site.label, sizeof site.label, string_field(v, "label")) ||
            !color(string_field(v, "color"), site.color)) continue;
        strcpy(site.id, id);
        int index = 0;
        while (index < count && strcmp(t->sites[index].id, id)) index++;
        t->sites[index] = site;
        if (index == count) count++;
    }
    json_object_put(o);
done:
    t->site_count = count;
}

void themes_load(themes_t *t, const char *root, const char *look_file) {
    t->root = root;
    t->look_file = look_file;
    for (int k = 0; k < LAYER_KINDS; k++) load_layers(t, k);
    load_presets(t);
    load_sites(t);
}

void themes_free(themes_t *t) {
    for (int i = 0; i < t->preset_count; i++) free(t->presets[i].ranges);
}

int layer_index(const themes_t *t, int kind, const char *id) {
    if (kind == OBJECT && !strcmp(id, "none")) return -1;
    for (int i = 0; i < t->layer_count[kind]; i++)
        if (!strcmp(id, t->layers[kind][i].id)) return i;
    return -2;
}

int look_poll(themes_t *t) {
    struct stat st = {0};
    int have = !stat(t->look_file, &st) && S_ISREG(st.st_mode);
    if (t->loaded && have == t->have_file &&
        (!have || (t->inode == st.st_ino && t->device == st.st_dev &&
                   t->mtime.tv_sec == st.st_mtim.tv_sec && t->mtime.tv_nsec == st.st_mtim.tv_nsec))) return 0;
    t->loaded = 1;
    t->have_file = have;
    t->inode = st.st_ino;
    t->device = st.st_dev;
    t->mtime = st.st_mtim;
    const look_t fallback = {.layer = {"starfield", "nebula-orb"}, .automatic = 1};
    look_t look = fallback;
    if (have) {
        json_object *o = read_json(t->look_file), *v = NULL, *updated = NULL;
        if (json_object_is_type(o, json_type_object) &&
            optional_id(o, "background", look.layer[BACKGROUND]) &&
            strcmp(look.layer[BACKGROUND], "none") &&
            optional_id(o, "object", look.layer[OBJECT]) &&
            (!json_object_object_get_ex(o, "auto", &v) || json_object_is_type(v, json_type_boolean)) &&
            (!json_object_object_get_ex(o, "updated", &updated) || json_object_is_type(updated, json_type_int) ||
             (json_object_is_type(updated, json_type_double) && isfinite(json_object_get_double(updated))))) {
            if (v) look.automatic = json_object_get_boolean(v);
        } else {
            fprintf(stderr, "orb: invalid look file %s; using Classic with Auto holidays\n", t->look_file);
            look = fallback;
        }
        json_object_put(o);
    }
    t->look = look;
    return 1;
}

int look_write(themes_t *t, const look_t *look) {
    char path[PATH_MAX], tmp[PATH_MAX];
    if (snprintf(path, sizeof path, "%s", t->look_file) >= (int)sizeof path ||
        snprintf(tmp, sizeof tmp, "%s.XXXXXX", t->look_file) >= (int)sizeof tmp) return 0;
    for (char *p = path + (path[0] == '/'); (p = strchr(p, '/')); p++) {
        *p = 0;
        if (*path && mkdir(path, 0755) && errno != EEXIST) return 0;
        *p = '/';
    }
    int fd = mkstemp(tmp);
    if (fd < 0) return 0;
    struct timespec ts;
    clock_gettime(CLOCK_REALTIME, &ts);
    int ok = dprintf(fd, "{\"background\":\"%s\",\"object\":\"%s\",\"auto\":%s,\"updated\":%lld.%09ld}\n",
                     look->layer[BACKGROUND], look->layer[OBJECT], look->automatic ? "true" : "false",
                     (long long)ts.tv_sec, ts.tv_nsec) >= 0;
    if (ok && fsync(fd)) ok = 0;
    if (close(fd)) ok = 0;
    if (!ok || rename(tmp, path)) { unlink(tmp); return 0; }
    /* Keep the applied value immediately. Poll again to pick up concurrent writers. */
    t->look = *look;
    t->loaded = 0;
    return 1;
}

unsigned transport_capabilities(const char *path, const char *source) {
    json_object *o = read_json(path), *v;
    unsigned mask = 3;
    if (json_object_object_get_ex(o, source, &v)) {
        static const char *const actions[] = {"prev", "next"};
        for (unsigned i = 0; i < 2; i++) {
            json_object *flag;
            if (json_object_object_get_ex(v, actions[i], &flag) &&
                json_object_is_type(flag, json_type_boolean) && !json_object_get_boolean(flag)) mask &= ~(1u << i);
        }
    }
    json_object_put(o);
    return mask;
}
