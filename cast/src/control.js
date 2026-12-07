// One newline-delimited JSON request and reply per local Unix socket connection.
import fs from 'node:fs';
import net from 'node:net';
import { once } from 'node:events';
import { Constants } from 'yt-cast-receiver';
import { log } from './log.js';

const { PLAYER_STATUSES, AUTOPLAY_MODES } = Constants;

export async function startControl(socketPath, getPlayer) {
  let pending = null;

  async function dispatch({ command, position, track }) {
    const player = getPlayer();
    if (!player) throw new Error('Cast receiver unavailable');
    if (command === 'status') return player.controlStatus();
    if (pending === player) throw new Error('Cast transport is busy');
    if (track != null && track !== player.controlTrack) throw new Error('Cast track changed');
    const paused = player.status === PLAYER_STATUSES.PAUSED;
    if (!paused && player.status !== PLAYER_STATUSES.PLAYING) {
      throw new Error('Cast is not playing or paused');
    }

    if (command === 'prev' || command === 'next') {
      const queue = player.queue.getState();
      const next = queue.next || (player.autoplayMode === AUTOPLAY_MODES.ENABLED && queue.autoplay);
      if (player.queue.isUpdating || !(command === 'prev' ? queue.previous : next)) {
        throw new Error('No cast queue item available in that direction');
      }
      pending = player;
      // Selecting/loading can involve YouTube and yt-dlp. Acknowledge the accepted
      // queue operation now, and let the player publish success or failure normally.
      const change = command === 'prev' ? player.previous() : player.next();
      change.then((ok) => {
        if (!ok) log.warn(`[control] cast ${command} did not complete`);
      }).catch((err) => log.warn(`[control] cast ${command}:`, err.message)).finally(() => {
        if (pending === player) pending = null;
      });
      return {};
    }

    pending = player;
    try {
      let ok;
      if (command === 'seek' && Number.isFinite(position) && position >= 0) {
        ok = await player.controlSeek(position);
      } else if (command === 'toggle') {
        ok = paused ? await player.resume() : await player.pause();
      } else {
        throw new Error('Invalid cast control request');
      }
      if (!ok) throw new Error(`Cast ${command} failed`);
      return {};
    } finally {
      if (pending === player) pending = null;
    }
  }

  const server = net.createServer((client) => {
    client.on('error', () => client.destroy());
    client.setTimeout(1000, () => client.destroy());
    client.setEncoding('utf8');
    let input = '';
    const onData = async (chunk) => {
      input += chunk;
      if (input.length > 1024) return client.destroy();
      const newline = input.indexOf('\n');
      if (newline < 0) return;
      client.off('data', onData);
      let reply;
      try {
        reply = { ok: true, ...await dispatch(JSON.parse(input.slice(0, newline))) };
      } catch (err) {
        reply = { ok: false, error: err.message };
      }
      client.end(JSON.stringify(reply) + '\n');
    };
    client.on('data', onData);
  });

  // systemd runs a single receiver. Remove its socket after an unclean shutdown.
  try {
    if (!fs.lstatSync(socketPath).isSocket()) throw new Error('Cast control path is not a socket');
    fs.unlinkSync(socketPath);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const listening = once(server, 'listening');
  const mask = process.umask(0o177);
  try { server.listen(socketPath); } finally { process.umask(mask); }
  await listening;
  server.on('error', (err) => log.warn('[control]', err.message));
  return server;
}
