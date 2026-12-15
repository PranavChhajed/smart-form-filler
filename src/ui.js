export const $ = selector => document.querySelector(selector);
export function node(tag, attrs = {}, text = '') {
  const element = document.createElement(tag);
  for (const [key,value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    if (key === 'class') element.className = value;
    else if (key in element) element[key] = value;
    else element.setAttribute(key, value);
  }
  if (text) element.textContent = text;
  return element;
}
