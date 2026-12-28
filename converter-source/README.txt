vendor/mobi.wasm = libmobi (LGPL-3.0-or-later, https://github.com/bfabiszewski/libmobi, commit 906274205c11944b628da1c553b255acb1af7c55) plus wrap.c.
Build: copy libmobi/src/*.[ch] beside wrap.c, delete the MINIZ_NO_ARCHIVE_APIS and MINIZ_NO_ARCHIVE_WRITING_APIS lines in miniz.h, then
  zig cc -target wasm32-wasi -mexec-model=reactor -O2 -s -DUSE_MINIZ -DUSE_XMLWRITER -DPACKAGE_VERSION=\"0.12\" -D_GNU_SOURCE *.c -I. -o mobi.wasm
Built without libmobi's decryption support.
vendor/sql-wasm.* = sql.js (MIT, https://github.com/sql-js/sql.js).
