import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Constants, PlaylistRequestHandler } from 'yt-cast-receiver';
import { startControl } from '../src/control.js';
import { log } from '../src/log.js';

const { CLIENTS, PLAYER_STATUSES } = Constants;
const IDS = ['track-one', 'track-two', 'track-three'];

class QueueHandler extends PlaylistRequestHandler {
  async getPreviousNextVideos(target) {
    const index = IDS.indexOf(target.id);
    const video = (i) => IDS[i] ? {
      id: IDS[i], client: CLIENTS.YTMUSIC, context: { playlistId: 'RDAMVMtest', index: i },
    } : null;
    return { previous: video(index - 1), next: video(index + 1) };
  }
}

class FakeMpv extends EventEmitter {
  props = { duration: 120 };
  position = 0;
  gate = null;

  async set() {}
  async stop() {}
  async get(name) { return name === 'time-pos' ? this.position : this.props[name]; }

  async command(name, position) {
    if (name === 'seek') this.position = position;
    if (name === 'loadfile') {
      await this.gate;
      this.position = 0;
      this.emit('file-loaded');
    }
  }
}

async function request(socketPath, message) {
  const client = net.connect(socketPath);
  client.setEncoding('utf8');
  await once(client, 'connect');
  client.write(JSON.stringify(message) + '\n');
  let reply = '';
  for await (const chunk of client) reply += chunk;
  return JSON.parse(reply);
}

function playing(player) {
  return new Promise((resolve) => {
    const ready = ({ current }) => {
      if (current.status === PLAYER_STATUSES.PLAYING) {
        player.off('state', ready);
        resolve(current);
      }
    };
    player.on('state', ready);
  });
}

test('local endpoint uses live mpv position and the real cast playlist', { timeout: 5000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const resolver = path.join(dir, 'yt-dlp');
  fs.writeFileSync(resolver, '#!/bin/sh\nprintf \'%s\\n\' \'{"url":"mock-audio","duration":120}\'\n',
                   { mode: 0o755 });
  const previousResolver = process.env.PIPLAYER_YTDLP;
  process.env.PIPLAYER_YTDLP = resolver;
  const { MpvPlayer } = await import('../src/player.js');
  if (previousResolver === undefined) delete process.env.PIPLAYER_YTDLP;
  else process.env.PIPLAYER_YTDLP = previousResolver;

  const mpv = new FakeMpv();
  const player = new MpvPlayer({
    mpv,
    nowPlaying: { setState() {}, track() {}, stopped() {} },
    stateStore: { save() {} },
  });
  t.after(() => player.dispose());
  const handler = new QueueHandler();
  handler.setLogger(log);
  player.setLogger(log);
  player.queue.setLogger(log);
  player.queue.setRequestHandler(handler);
  await player.queue.updateByMessage({
    name: 'setPlaylist',
    payload: { listId: 'RDAMVMtest', videoIds: IDS.join(','), currentIndex: '1', videoId: IDS[1] },
  }, CLIENTS.YTMUSIC);
  assert.equal(await player.play(player.queue.current, 0), true);
  const socketPath = path.join(dir, 'cast-control.sock');
  const server = await startControl(socketPath, () => player);
  t.after(() => server.close());
  assert.equal(fs.statSync(socketPath).mode & 0o777, 0o600);
  const call = (command, options) => request(socketPath, { command, ...options });

  mpv.position = 2.1;
  const initial = await call('status');
  assert.deepEqual(initial, { ok: true, position: 2.1, duration: 120,
    track: player.controlTrack, can_prev: true, can_next: true });
  assert.deepEqual(await call('seek', { track: initial.track, position: 0 }), { ok: true });
  assert.equal((await call('status')).position, 0);

  let finishLoad;
  mpv.gate = new Promise((resolve) => { finishLoad = resolve; });
  let changed = playing(player);
  assert.deepEqual(await call('prev'), { ok: true });
  assert.equal((await call('next')).ok, false); // Previous is still loading.
  finishLoad();
  assert.equal((await changed).queue.current.id, IDS[0]);
  assert.equal((await call('seek', { track: initial.track, position: 0 })).ok, false);
  assert.equal((await call('prev')).ok, false); // First item stays playing.
  assert.equal(player.status, PLAYER_STATUSES.PLAYING);

  changed = playing(player);
  assert.deepEqual(await call('next'), { ok: true });
  assert.equal((await changed).queue.current.id, IDS[1]);
  assert.deepEqual(await call('toggle'), { ok: true });
  assert.equal(player.status, PLAYER_STATUSES.PAUSED);
  mpv.position = 5;
  assert.deepEqual(await call('seek', { position: 0 }), { ok: true });
  assert.equal((await call('status')).position, 0);
  assert.equal(player.status, PLAYER_STATUSES.PAUSED);
  assert.deepEqual(await call('toggle'), { ok: true });
  assert.equal(player.status, PLAYER_STATUSES.PLAYING);
});
