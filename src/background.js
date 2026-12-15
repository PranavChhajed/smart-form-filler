// Profiles stay inaccessible to content scripts; the popup sends only approved fill values.
async function restrictStorage() {
  await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
}
chrome.runtime.onInstalled.addListener(restrictStorage);
chrome.runtime.onStartup.addListener(restrictStorage);
restrictStorage().catch(() => {});
