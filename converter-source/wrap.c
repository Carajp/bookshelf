/* Kindle (AZW3/MOBI) -> EPUB, in memory. Zip layout follows libmobi's mobitool -e. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "mobi.h"
#include "miniz.h"
#include "opf.h"

#define EXPORT(n) __attribute__((export_name(n)))
#define MIME "application/epub+zip"
#define CONTAINER "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<container version=\"1.0\" xmlns=\"urn:oasis:names:tc:opendocument:xmlns:container\">\n<rootfiles><rootfile full-path=\"OEBPS/content.opf\" media-type=\"application/oebps-package+xml\"/></rootfiles>\n</container>"

static void *out_ptr; static size_t out_len;
EXPORT("alloc") void *w_alloc(size_t n){ return malloc(n); }
EXPORT("release") void w_free(void *p){ free(p); }
EXPORT("out_ptr") void *w_out(void){ return out_ptr; }
EXPORT("out_len") size_t w_len(void){ return out_len; }

static int add(mz_zip_archive *z, const char *name, const void *d, size_t n, int level){
    return mz_zip_writer_add_mem(z, name, d, n, level) ? 0 : 1;
}
static int add_part(mz_zip_archive *z, const char *prefix, const MOBIPart *p){
    char name[64];
    MOBIFileMeta m = mobi_get_filemeta_by_type(p->type);
    if (p->size == 0) return 0;
    if (m.type == T_OPF) snprintf(name, sizeof name, "OEBPS/content.opf");
    else snprintf(name, sizeof name, "OEBPS/%s%05zu.%s", prefix, p->uid, m.extension);
    return add(z, name, p->data, p->size, 6);
}


/* Some books convert with an empty table of contents; list each section by its first words. */
static void label_of(const MOBIPart *p, char *out, size_t cap){
    const char *s = (const char*)p->data, *end = s + p->size; size_t n = 0; int tag = 0, space = 0;
    while (s + 5 < end && memcmp(s, "<body", 5)) s++;
    for (; s < end && n + 8 < cap; s++) {
        if (*s == '<') { tag = 1; if (n && s + 3 < end && s[1]=='/' && (s[2]=='p'||s[2]=='h'||s[2]=='d')) break; space = 1; continue; }
        if (*s == '>') { tag = 0; continue; }
        if (tag) continue;
        if ((unsigned char)*s <= ' ') { space = 1; continue; }
        if (n && space) out[n++] = ' ';
        space = 0; out[n++] = *s;
    }
    if (s < end && *s != '<') { while (n && out[n-1] != ' ') n--; }  /* don't cut a word or a UTF-8 character */
    out[n] = 0;
}
static int add_ncx(mz_zip_archive *z, const char *name, const MOBIPart *p, const MOBIRawml *raw){
    char *src = malloc(p->size + 1); if (!src) return 1;
    memcpy(src, p->data, p->size); src[p->size] = 0;
    char *empty = strstr(src, "<navMap/>");
    if (!empty) { free(src); return add(z, name, p->data, p->size, 6); }
    size_t cap = p->size + 512, parts = 0;
    for (MOBIPart *q = raw->markup; q; q = q->next) parts++;
    cap += parts * 400;
    char *out = malloc(cap); if (!out) { free(src); return 1; }
    size_t n = (size_t)snprintf(out, cap, "%.*s<navMap>\n", (int)(empty - src), src);
    int order = 0;
    for (MOBIPart *q = raw->markup; q; q = q->next) {
        char label[120]; label_of(q, label, 64);
        if (!label[0]) continue;
        order++;
        MOBIFileMeta m = mobi_get_filemeta_by_type(q->type);
        n += (size_t)snprintf(out + n, cap - n, "<navPoint id=\"n%d\" playOrder=\"%d\"><navLabel><text>%s</text></navLabel><content src=\"part%05zu.%s\"/></navPoint>\n", order, order, label, q->uid, m.extension);
    }
    n += (size_t)snprintf(out + n, cap - n, "</navMap>%s", empty + 9);
    int rc = order ? add(z, name, out, n, 6) : add(z, name, p->data, p->size, 6);
    free(src); free(out); return rc;
}

/* 0 ok, 1 unreadable, 2 DRM, 3 print replica, 4 parse failure, 5 zip failure */
EXPORT("convert") int convert(unsigned char *data, size_t len){
    int rc = 0;
    free(out_ptr); out_ptr = NULL; out_len = 0;
    FILE *f = fmemopen(data, len, "rb");
    if (!f) return 1;
    MOBIData *m = mobi_init();
    if (!m) { fclose(f); return 1; }
    MOBIRawml *raw = NULL;
    MOBI_RET r = mobi_load_file(m, f);
    fclose(f);
    if (r != MOBI_SUCCESS) { rc = 1; goto done; }
    if (mobi_is_encrypted(m)) { rc = 2; goto done; }
    if (mobi_is_replica(m)) { rc = 3; goto done; }
    raw = mobi_init_rawml(m);
    if (!raw || mobi_parse_rawml(raw, m) != MOBI_SUCCESS) { rc = 4; goto done; }

    mz_zip_archive z; memset(&z, 0, sizeof z);
    if (!mz_zip_writer_init_heap(&z, 0, len * 2)) { rc = 5; goto done; }
    int bad = add(&z, "mimetype", MIME, sizeof(MIME) - 1, MZ_NO_COMPRESSION)
            | add(&z, "META-INF/container.xml", CONTAINER, sizeof(CONTAINER) - 1, 6);
    for (MOBIPart *p = raw->markup; p; p = p->next) bad |= add_part(&z, "part", p);
    if (raw->flow) for (MOBIPart *p = raw->flow->next; p; p = p->next) bad |= add_part(&z, "flow", p);
    for (MOBIPart *p = raw->resources; p; p = p->next) {
        if (p->type == T_NCX && p->size) {
            char name[64]; snprintf(name, sizeof name, "OEBPS/resource%05zu.ncx", p->uid);
            bad |= add_ncx(&z, name, p, raw);
        } else bad |= add_part(&z, "resource", p);
    }
    if (bad || !mz_zip_writer_finalize_heap_archive(&z, &out_ptr, &out_len)) rc = 5;
    mz_zip_writer_end(&z);
done:
    if (raw) mobi_free_rawml(raw);
    mobi_free(m);
    return rc;
}
