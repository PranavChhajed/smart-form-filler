import { loadProfile, saveProfile } from './storage.js';
import { definitions, profileValues, fields as builtins } from './schema.js';
import { matchField, normalize } from './matcher.js';
import { $, node } from './ui.js';
let profile, defs, values, tab, scans = [], rows = [], busy = false;
function status(text, kind = '') { $('#status').textContent = text; $('#status').className = `notice ${kind}`; }
function updateFill() {
  const count = rows.filter(r => r.include.checked && r.select.value && values[r.select.value] !== '' && values[r.select.value] != null && (!r.field.hasValue || $('#overwrite').checked)).length;
  $('#fill').disabled = busy || !count;
  $('#fill').textContent = count ? `Fill ${count} field${count === 1 ? '' : 's'}` : 'Fill form';
}
function renderField(field, scan) {
  const domain = new URL(scan.href).hostname;
  const match = matchField(field, defs, profile.aliases, domain);
  const wrapper = node('article', { class:'field-row' });
  const title = node('div', { class:'field-title' });
  const include = node('input', { type:'checkbox', id:`include-${field.token}`, checked:!!match.fieldId && values[match.fieldId] != null && values[match.fieldId] !== '' && !field.hasValue });
  title.append(include, node('label', { htmlFor:include.id }, field.display), node('span', { class:`badge ${match.confidence.toLowerCase()}` }, match.confidence));
  const mapping = node('div', { class:'mapping' });
  const select = node('select', { 'aria-label':`Profile field for ${field.display}` });
  select.append(node('option', { value:'' }, 'Choose a profile field / skip'));
  for (const def of defs.filter(d => field.type !== 'checkbox' || d.type === 'boolean')) select.append(node('option', { value:def.id }, `${def.label}${values[def.id] === '' || values[def.id] == null ? ' (no saved value)' : ''}`));
  select.value = match.fieldId;
  const preview = node('p', { class:'saved-value' });
  const hint = node('p', { class:'row-hint' });
  const remember = node('input', { type:'checkbox', disabled:true });
  const rememberLabel = node('label', { class:'remember' }); rememberLabel.append(remember, document.createTextNode('Remember this match on this site'));
  const renderValue = () => {
    const value = values[select.value];
    preview.textContent = value != null && value !== '' ? (defs.find(d => d.id === select.value)?.type === 'boolean' ? (value === 'true' ? 'Yes' : 'No') : value) : 'No saved value selected';
    hint.textContent = field.hasValue ? 'Already has a value. Enable overwrite to replace it.' : match.confidence !== 'High' && !select.value ? 'Choose a mapping to include this field.' : '';
  };
  select.addEventListener('change', () => { include.checked = !!select.value && values[select.value] != null && values[select.value] !== ''; remember.disabled = !select.value; remember.checked = false; renderValue(); updateFill(); });
  include.addEventListener('change', updateFill);
  mapping.append(select, preview, hint, rememberLabel); wrapper.append(title,mapping); $('#fields').append(wrapper);
  renderValue(); rows.push({ field, scan, include, select, remember, wrapper, domain });
}
async function scanPage() {
  if (busy) return; busy = true; $('#scan').disabled = true; updateFill();
  $('#fields').replaceChildren(); rows = []; scans = []; $('#review').hidden = true; $('#empty').hidden = true;
  status('Scanning the current page…');
  try {
    profile = await loadProfile(); defs = definitions(profile); values = profileValues(profile);
    [tab] = await chrome.tabs.query({ active:true, currentWindow:true });
    if (!tab?.id || /^(chrome|edge|about|chrome-extension|devtools):/.test(tab.url || '')) throw Error('Open a normal webpage to scan. Browser settings and extension pages cannot be filled.');
    const injected = await chrome.scripting.executeScript({ target:{ tabId:tab.id, allFrames:true }, files:['content.js'] });
    const replies = await Promise.all(injected.map(async frame => {
      try { return { ...(await chrome.tabs.sendMessage(tab.id, { type:'SFF_SCAN' }, { frameId:frame.frameId })), frameId:frame.frameId, documentId:frame.documentId }; } catch { return null; }
    }));
    scans = replies.filter(r => r?.scanId);
    if (!scans.length) throw Error('The page changed during scanning. Scan again once it has loaded.');
    for (const scan of scans) for (const field of scan.fields) renderField(field,scan);
    $('#field-count').textContent = `${rows.length} field${rows.length === 1 ? '' : 's'} detected`;
    const excluded = scans.reduce((n,s) => n+s.excluded, 0);
    $('#excluded').textContent = `${excluded} protected or unsupported control${excluded === 1 ? '' : 's'} excluded. Embedded pages may need to be opened in their own tab.`;
    $('#review').hidden = !rows.length; $('#empty').hidden = !!rows.length;
    status(rows.length ? 'Review each match. Choose mappings for anything left unmatched.' : 'Scan complete. Try another form or load its next section.');
  } catch (error) { status(error.message || 'This page cannot be scanned. Try a normal website.', 'error'); }
  finally { busy = false; $('#scan').disabled = false; updateFill(); }
}
async function fillForm() {
  if (busy) return; busy = true; $('#scan').disabled = true; updateFill(); status('Filling approved fields…');
  const selected = rows.filter(r => r.include.checked && r.select.value && values[r.select.value] != null && values[r.select.value] !== '' && (!r.field.hasValue || $('#overwrite').checked));
  let filled = 0, attention = 0, skipped = rows.length - selected.length;
  try {
    const active = (await chrome.tabs.query({ active:true, currentWindow:true }))[0];
    if (active?.id !== tab.id) throw Error('The active tab changed. Scan again before filling.');
    for (const scan of scans) {
      const group = selected.filter(r => r.scan === scan); if (!group.length) continue;
      let response;
      try { response = await chrome.tabs.sendMessage(tab.id, { type:'SFF_FILL', scanId:scan.scanId, overwrite:$('#overwrite').checked, items:group.map(r => ({ token:r.field.token, value:values[r.select.value], booleanPreference:defs.find(d => d.id === r.select.value)?.type === 'boolean' })) }, { documentId:scan.documentId }); }
      catch { response = { error:'Page changed. Scan again.' }; }
      for (const row of group) {
        const result = response?.results?.find(r => r.token === row.field.token) || { status:'attention', reason:response?.error || 'No response. Scan again.' };
        if (result.status === 'filled') filled++; else if (result.status === 'skipped') skipped++; else attention++;
        row.wrapper.querySelector('.row-hint').textContent = result.reason;
        if (result.status === 'filled' && row.remember.checked) {
          const signal = normalize(row.field.label || row.field.aria || row.field.name || row.field.id);
          if (signal) {
            // Reload so profile edits in another window cannot be lost.
            const latest = await loadProfile();
            latest.aliases = (latest.aliases || []).filter(a => !(a.signal === signal && a.domain === row.domain));
            latest.aliases.push({ signal, domain:row.domain, fieldId:row.select.value });
            await saveProfile(latest);
          }
        }
      }
    }
    status(`${filled} filled · ${skipped} skipped · ${attention} need attention. Scan again for another pass.`, attention ? '' : 'success');
  } catch (error) { status(error.message, 'error'); }
  finally { busy = false; $('#scan').disabled = false; rows.forEach(r => { r.include.checked = false; r.include.disabled = true; r.select.disabled = true; r.remember.disabled = true; }); updateFill(); }
}
$('#settings').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('#scan').addEventListener('click', scanPage);
$('#fill').addEventListener('click', fillForm);
$('#overwrite').addEventListener('change', updateFill);
$('#clear-selection').addEventListener('click', () => { rows.forEach(r => r.include.checked = false); updateFill(); });
try {
  profile = await loadProfile(); values = profileValues(profile);
  const count = builtins.filter(f => String(values[f.id] || '').trim()).length;
  $('#profile-status').textContent = count || profile.custom.length ? 'Profile ready' : 'Set up your profile';
  $('#profile-detail').textContent = `${count} of ${builtins.length} standard fields saved`;
  await scanPage();
} catch { status('Profile could not be loaded. Reopen the extension to try again.', 'error'); }
