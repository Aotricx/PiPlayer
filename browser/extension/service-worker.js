// The extension relays Menu clicks and uses a private native messaging port to
// receive Listen requests from the Wayland orb. The port keeps the worker alive.
const HOST = 'com.piplayer.orb';

function showMenu() {
  return chrome.runtime.sendNativeMessage(HOST, { cmd: 'show' })
    .catch((error) => ({ ok: false, error: error.message }));
}

chrome.action.onClicked.addListener(showMenu);
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.cmd !== 'show' || sender.id !== chrome.runtime.id) return false;
  showMenu().then(respond);
  return true;
});

async function openSite(url) {
  const destination = new URL(url);
  if (destination.protocol !== 'https:') throw new Error('Expected an HTTPS URL');
  const tabs = await chrome.tabs.query({ lastFocusedWindow: true, windowType: 'normal' });
  const active = tabs.find((tab) => tab.active);
  // Site-root shortcuts also match a subpage so selecting a playing music
  // service does not reload it. Launch URLs with paths/queries match exactly.
  const root = destination.pathname === '/' && !destination.search && !destination.hash;
  const matches = (tab) => {
    try {
      const current = new URL(tab.pendingUrl || tab.url);
      return current.href === destination.href || (root && current.origin === destination.origin);
    } catch {
      return false;
    }
  };
  if (active && matches(active)) return;
  const existing = tabs.find(matches);
  if (existing) await chrome.tabs.update(existing.id, { active: true });
  else if (active) await chrome.tabs.update(active.id, { url });
  else throw new Error('No active browser tab');
}

let listenPort;
function connect() {
  if (listenPort) return;
  const port = listenPort = chrome.runtime.connectNative(HOST);
  port.onMessage.addListener(async ({ id, url }) => {
    let ok = false;
    try {
      await openSite(url);
      ok = true;
    } catch (error) {
      console.warn('PiPlayer Listen:', error);
    }
    try { port.postMessage({ id, ok }); } catch { /* The host will reconnect. */ }
  });
  port.onDisconnect.addListener(() => {
    listenPort = undefined;
    if (chrome.runtime.lastError) console.warn('PiPlayer Listen:', chrome.runtime.lastError.message);
    setTimeout(connect, 3000);
  });
  port.postMessage({ cmd: 'open', listen: true });
}
chrome.runtime.onStartup.addListener(connect);
connect();
