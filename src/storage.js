export const emptyProfile = () => ({ values: {}, custom: [], aliases: [] });
export async function loadProfile() { return (await chrome.storage.local.get('profile')).profile || emptyProfile(); }
export async function saveProfile(profile) { await chrome.storage.local.set({ profile }); }
export async function deleteProfile() { await chrome.storage.local.clear(); }
