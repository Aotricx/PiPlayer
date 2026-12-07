'use strict';

const WIDTH = 240;
const HEIGHT = 150;
const VERTEX = 'attribute vec2 position; void main() { gl_Position = vec4(position, 0.0, 1.0); }';
const surface = document.createElement('canvas');
surface.width = WIDTH;
surface.height = HEIGHT;
const gl = surface.getContext('webgl', { antialias: false, preserveDrawingBuffer: true, alpha: false });
const status = document.querySelector('#status');
const playing = document.querySelector('#playing');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(message);
    }
    return shader;
}

async function fetchResource(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} returned ${response.status}`);
    return response;
}

function renderer() {
    const vertex = compile(gl.VERTEX_SHADER, VERTEX);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, WIDTH, HEIGHT);

    loadNoise(gl);
    const bands = new Uint8Array(64 * 4);
    const spectrum = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, spectrum);
    for (const parameter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
        gl.texParameteri(gl.TEXTURE_2D, parameter, gl.LINEAR);
    }
    for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
        gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE);
    }

    const layers = new Map();

    function getProgram(group, meta) {
        if (!meta) return Promise.resolve(null);
        const key = `${group}/${meta.id}`;
        if (!layers.has(key)) {
            const url = meta.builtin ? `builtin/${meta.id}.frag` : `../${key}/layer.frag`;
            layers.set(key, (async () => {
                const source = await (await fetchResource(url)).text();
                const fragment = compile(gl.FRAGMENT_SHADER, HEADER + source);
                const program = gl.createProgram();
                gl.attachShader(program, vertex);
                gl.attachShader(program, fragment);
                gl.bindAttribLocation(program, 0, 'position');
                gl.linkProgram(program);
                gl.deleteShader(fragment);
                if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                    const message = gl.getProgramInfoLog(program);
                    gl.deleteProgram(program);
                    throw new Error(message);
                }
                const uniforms = {};
                for (const name of HEADER.matchAll(/\bu[A-Z]\w*\b/g)) {
                    uniforms[name[0]] = gl.getUniformLocation(program, name[0]);
                }
                return { program, uniforms };
            })().catch(error => { throw new Error(`${meta.name}: ${error.message}`); }));
        }
        return layers.get(key);
    }

    function draw(card, t, active, date) {
        const {bass, mid, high, kick} = fakeSong(t, active ? 0.9 : 0);
        for (let index = 0; index < 64; index++) {
            const x = index / 63;
            const value = bass * Math.exp(-18 * x * x) +
                          mid * Math.exp(-14 * (x - 0.45) ** 2) +
                          high * Math.exp(-20 * (x - 0.85) ** 2);
            bands[index * 4] = Math.min(1, value) * 255;
            bands[index * 4 + 1] = bands[index * 4];
        }
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 64, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bands);

        const side = HEIGHT * 0.8;
        const cx = WIDTH / 2;
        const cy = HEIGHT * 0.575;
        function layer({ program, uniforms: u }) {
            gl.useProgram(program);
            gl.uniform2f(u.uRes, WIDTH, HEIGHT);
            gl.uniform2f(u.uCenter, cx, cy);
            gl.uniform1f(u.uScale, side);
            gl.uniform1f(u.uTime, t);
            gl.uniform1f(u.uBass, bass);
            gl.uniform1f(u.uMid, mid);
            gl.uniform1f(u.uHigh, high);
            gl.uniform1f(u.uEnergy, 0.5 * bass + 0.3 * mid + 0.2 * high);
            gl.uniform1f(u.uBeat, active ? kick : 0);
            gl.uniform1f(u.uBeatStrength, active ? 0.9 : 0);
            gl.uniform1i(u.uNoise, 1);
            gl.uniform1i(u.uSpectrum, 0);
            gl.uniform1f(u.uPlaying, Number(active));
            gl.uniform1f(u.uDim, 1);
            gl.uniform3fv(u.uArtColor, card.accent);
            gl.uniform4f(u.uDate, date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getDay());
            gl.uniform2f(u.uSeason, -1, 0);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.BLEND);
        gl.clearColor(0.01, 0.01, 0.03, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (card.background) layer(card.background);
        if (card.object) {
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(Math.floor(cx - side / 2), Math.floor(cy - side / 2), side, side);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            layer(card.object);
        }
        card.context.drawImage(surface, 0, 0);
        card.rendered = true;
        card.context.canvas.dataset.rendered = 'true';
    }

    return { getProgram, draw };
}

async function main() {
    if (!gl) throw new Error('WebGL 1 is unavailable.');
    const index = await (await fetchResource('index.json')).json();
    const render = renderer();
    const visible = new Set();
    const cards = new Map();
    const observer = new IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
            const card = cards.get(target);
            if (!isIntersecting) {
                visible.delete(card);
                continue;
            }
            visible.add(card);
            if (!card.loading) {
                card.loading = Promise.all([
                    render.getProgram('backgrounds', card.bgMeta),
                    render.getProgram('objects', card.objMeta),
                ]).then(([background, object]) => {
                    Object.assign(card, { background, object, ready: true });
                }).catch(error => {
                    const note = document.createElement('span');
                    note.className = 'error';
                    note.textContent = 'Preview unavailable';
                    target.append(note);
                    target.title = error.message;
                    console.error(error.message);
                });
            }
        }
    }, { rootMargin: '120px' });

    function addCard(grid, meta, query, bgId, objId) {
        const anchor = document.createElement('a');
        anchor.className = 'card';
        anchor.href = `preview.html?${new URLSearchParams(query)}`;
        const canvas = document.createElement('canvas');
        canvas.width = WIDTH;
        canvas.height = HEIGHT;
        const label = document.createElement('span');
        label.className = 'name';
        label.textContent = meta.name;
        anchor.append(canvas, label);
        grid.append(anchor);
        const bgMeta = index.backgrounds[bgId];
        const objMeta = index.objects[objId];
        const hex = objMeta?.accent || bgMeta?.accent || '#8866ff';
        const accent = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
        cards.set(anchor, { context: canvas.getContext('2d'), bgMeta, objMeta, accent });
        observer.observe(anchor);
    }

    for (const [group, label] of [['presets', 'Presets'], ['backgrounds', 'Backgrounds'], ['objects', 'Visualizers']]) {
        const section = document.createElement('section');
        const heading = document.createElement('h2');
        heading.textContent = label;
        const grid = document.createElement('div');
        grid.className = 'grid';
        section.append(heading, grid);
        document.querySelector('#catalog').append(section);
        for (const meta of Object.values(index[group])) {
            if (group === 'presets') {
                addCard(grid, meta, { preset: meta.id }, meta.background || 'starfield', meta.object);
            } else if (group === 'backgrounds') {
                addCard(grid, meta, { bg: meta.id, obj: 'none' }, meta.id);
            } else {
                addCard(grid, meta, { bg: 'none', obj: meta.id }, null, meta.id);
            }
        }
    }
    status.hidden = true;

    function refresh() {
        for (const card of cards.values()) card.rendered = false;
    }
    playing.addEventListener('change', refresh);
    reduceMotion.addEventListener('change', refresh);

    let cursor = 0;
    function frame(now) {
        const ready = [...visible].filter(card => card.ready && (!reduceMotion.matches || !card.rendered));
        if (ready.length) {
            const date = new Date();
            const t = reduceMotion.matches ? 12 : (now / 1000 + 12) % 3600;
            for (let i = 0; i < Math.min(ready.length, 3); i++) {
                render.draw(ready[cursor % ready.length], t, playing.checked, date);
                cursor = (cursor + 1) % ready.length;
            }
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
}

main().catch(error => {
    status.textContent = `${error.message} Generate the catalog with tools/validate.py and open from a static server or Chrome with --allow-file-access-from-files.`;
    console.error(error);
});
