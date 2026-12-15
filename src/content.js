import { scanDocument } from './detection.js';
import { fillEntry } from './fill.js';
// One listener per isolated world. Reinjection does not accumulate observers/listeners.
if (!globalThis.__smartFiller) {
  const state = { scanId: '', entries: new Map(), href: '', busy: false };
  globalThis.__smartFiller = state;
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || !['SFF_SCAN','SFF_FILL'].includes(message.type)) return;
    if (message.type === 'SFF_SCAN') {
      if (state.busy) { respond({ error:'A fill is in progress.' }); return; }
      const result = scanDocument();
      state.scanId = crypto.randomUUID(); state.href = location.href;
      state.entries = new Map(result.entries.map(e => [e.descriptor.token, e]));
      respond({ scanId:state.scanId, href:location.href, fields:result.entries.map(e => e.descriptor), excluded:result.excluded });
      return;
    }
    (async () => {
      if (state.busy || state.scanId !== message.scanId || location.href !== state.href) return { error:'Page changed or scan expired. Scan again.' };
      state.busy = true;
      try {
        const results = [];
        for (const item of (message.items || []).slice(0,500)) {
          const entry = state.entries.get(item.token);
          results.push({ token:item.token, ...(location.href !== state.href ? { status:'attention', reason:'Page changed. Scan again.' } : entry ? await fillEntry(entry,item.value,message.overwrite,item.booleanPreference) : { status:'attention', reason:'Field missing. Scan again.' }) });
        }
        state.entries.clear(); // A fill is single-use; another fill requires another review.
        return { results };
      } finally { state.busy = false; }
    })().then(respond, () => { state.busy = false; respond({ error:'This page could not be filled. Scan again.' }); });
    return true;
  });
}
