CC ?= gcc
CFLAGS ?= -O2 -Wall -Wextra
CPPFLAGS += $(shell sdl2-config --cflags)
LDLIBS += $(shell sdl2-config --libs) -lSDL2_ttf -lSDL2_image -lGLESv2 -lEGL -ljson-c -lm
SOURCES = orb.c themes.c holidays.c

piplayer-orb: $(SOURCES) themes.h gpu-budget.h
	$(CC) $(CPPFLAGS) $(CFLAGS) $(LDFLAGS) -o $@ $(SOURCES) $(LDLIBS)

test-resolver: tests/resolver.c holidays.c themes.c themes.h
	$(CC) $(CPPFLAGS) $(CFLAGS) $(LDFLAGS) -I. -o $@ tests/resolver.c holidays.c themes.c -ljson-c
	./$@

.PHONY: clean test-resolver
clean:
	rm -f piplayer-orb test-resolver test-beat

.PHONY: test-beat
test-beat:
	$(CC) $(CPPFLAGS) $(CFLAGS) $(LDFLAGS) -o $@ tests/beat.c themes.c holidays.c $(LDLIBS)
	./$@

.PHONY: test test-gpu-budget
test: test-resolver test-beat test-gpu-budget

test-gpu-budget:
	./tests/gpu-budget.sh
