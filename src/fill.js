import { blocked, describe, identity, occupied } from './detection.js';
import { matchOption } from './matcher.js';
function nativeSet(el, prop, value) {
  const ctor = el.tagName === 'SELECT' ? HTMLSelectElement : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(ctor.prototype, prop).set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
}
export async function fillEntry(entry, value, overwrite = false, booleanPreference = false) {
  const { elements, signatures, descriptor: d } = entry;
  if (elements.some((el,i) => !el.isConnected || blocked(el) || identity(describe(el)) !== signatures[i])) return { status: 'attention', reason: 'Field changed. Scan again.' };
  if (!overwrite && elements.some(occupied)) return { status: 'skipped', reason: 'Existing value preserved' };
  const el = elements[0];
  if (value === '' || value == null) return { status: 'skipped', reason: 'No saved value' };
  let target = el, expected = String(value), prop = 'value';
  if (d.type === 'select' || d.type === 'radio') {
    const options = d.type === 'select' ? [...el.options].map(o => ({ value: o.value, text: o.text, disabled: o.disabled || o.parentElement?.disabled })) : elements.map(e => ({ value:e.value, text:describe(e).label || e.value }));
    const option = matchOption(value, options);
    if (!option) return { status: 'attention', reason: 'No unique matching option' };
    if (d.type === 'radio') { target = elements[options.indexOf(option)]; prop = 'checked'; expected = true; }
    else expected = option.value;
  }
  if (d.type === 'checkbox') {
    if (!booleanPreference || !['true','false'].includes(String(value))) return { status:'attention', reason:'Needs an explicit saved yes/no preference' };
    prop = 'checked'; expected = String(value) === 'true';
  }
  if (prop === 'value') {
    const probe = el.cloneNode(true); probe.value = expected;
    if (probe.value !== expected || (el.maxLength >= 0 && expected.length > el.maxLength) || (el.minLength > 0 && expected.length < el.minLength) || (probe.validity && !probe.validity.valid)) return { status:'attention', reason:'Value does not fit this field’s format or limits' };
  }
  nativeSet(target, prop, expected);
  // Let controlled frameworks commit their state before reporting success.
  await new Promise(resolve => setTimeout(resolve, 35));
  if (!target.isConnected || target[prop] !== expected) return { status:'attention', reason:'Website rejected or replaced the value' };
  const before = target.style.outline;
  target.style.outline = '2px solid #267b65';
  setTimeout(() => { if (target.style.outline === 'rgb(38, 123, 101) solid 2px') target.style.outline = before; }, 2400);
  return { status:'filled', reason:'Filled' };
}
