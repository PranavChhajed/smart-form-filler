import { normalize } from './matcher.js';
const unsupported = new Set(['password','hidden','file','submit','button','reset','image','color','range','search']);
const sensitive = /\b(password|passcode|one time|otp|verification|verify code|security code|captcha|recaptcha|hcaptcha|credit|debit|card number|cardholder|card holder|name on card|card name|cvv|cvc|expiry|expiration|exp date|payment|bank|iban|routing|account number|social security|ssn|passport|aadhaar|aadhar|tax id|pan number|pin)\b/;
const consent = /\b(agree|agreement|terms|conditions|privacy|consent|marketing|newsletter|subscribe|declaration|declare|certify|certification|confirm|confirmation|acknowledge|accept|authorize|authorise|permission|policy|policies|promotional|updates|legal|attest|offers|communications|notifications|receive emails|receive messages|send me|contact me|keep me|i understand|i have read|i am over)\b/;
export function allControls(root = document) {
  const result = [...root.querySelectorAll('input,select,textarea')];
  for (const el of root.querySelectorAll('*')) if (el.shadowRoot) result.push(...allControls(el.shadowRoot));
  return result;
}
function text(el) {
  if (!el) return '';
  // A wrapping label may contain every dropdown option or a textarea's default text.
  // Those values are not part of the field's name.
  const copy = el.cloneNode(true);
  copy.querySelectorAll?.('input,select,textarea,button,script,style,[hidden]').forEach(child => child.remove());
  return (copy.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180);
}
function labelled(el) {
  const root = el.getRootNode();
  return (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => text(root.getElementById?.(id))).filter(Boolean).join(' ');
}
export function describe(el) {
  const labels = [...(el.labels || [])].map(text).join(' ');
  const fieldset = el.closest('fieldset');
  const form = el.form;
  const section = el.closest('section,[role="group"]');
  const context = text(fieldset?.querySelector(':scope > legend')) || section?.getAttribute('aria-label') || text(section?.querySelector(':scope > h1,:scope > h2,:scope > h3,:scope > h4')) || form?.getAttribute('aria-label') || text(form?.querySelector(':scope > h1,:scope > h2,:scope > h3')) || '';
  const previous = el.previousElementSibling;
  return {
    type: el.tagName === 'SELECT' ? 'select' : el.tagName === 'TEXTAREA' ? 'textarea' : el.type,
    label: labels, aria: [el.getAttribute('aria-label'), labelled(el)].filter(Boolean).join(' '),
    name: el.name || '', id: el.id || '', placeholder: el.getAttribute('placeholder') || '',
    autocomplete: el.autocomplete || '', nearby: previous && !previous.matches('input,select,textarea') && !previous.querySelector('input,select,textarea') ? text(previous) : '', context
  };
}
export function blocked(el, d = describe(el)) {
  if (unsupported.has(d.type) || !['text','email','tel','number','date','url','textarea','select','radio','checkbox','month','week','time','datetime-local'].includes(d.type)) return true;
  if (el.disabled || el.readOnly || el.matches(':disabled') || el.closest('[inert],[aria-hidden="true"],[hidden]')) return true;
  const style = getComputedStyle(el);
  if (style.visibility !== 'visible' || style.display === 'none' || style.opacity === '0' || !el.getClientRects().length) return true;
  if (el.checkVisibility?.({ checkOpacity:true, checkVisibilityCSS:true }) === false) return true;
  const signal = normalize([d.label,d.aria,d.name,d.id,d.placeholder,d.autocomplete,d.context,d.nearby].join(' '));
  if ((d.autocomplete || '').split(/\s+/).some(token => /^(cc-|transaction-|one-time-code)/.test(token))) return true;
  // A postal code exception must never neutralize a separate sensitive signal.
  if (sensitive.test(signal.replace(/\bpin code\b/g, 'postal code').replace(/\bpincode\b/g, 'postalcode'))) return true;
  if (d.type === 'checkbox' && consent.test(signal)) return true;
  return false;
}
export function identity(d) { return JSON.stringify([d.type,d.label,d.aria,d.name,d.id,d.placeholder,d.autocomplete,d.context]); }
export function occupied(el) {
  if (['radio','checkbox'].includes(el.type)) return el.checked;
  return String(el.value || '').trim() !== '';
}
export function scanDocument() {
  const controls = allControls(), seen = new Set(), entries = [];
  let excluded = 0;
  for (const el of controls) {
    const d = describe(el);
    if (blocked(el,d)) { excluded++; continue; }
    if (seen.has(el)) continue;
    let elements = [el];
    if (d.type === 'radio') {
      elements = controls.filter(e => e.type === 'radio' && (el.name ? e.name === el.name && e.form === el.form && e.getRootNode() === el.getRootNode() : e === el) && !blocked(e));
      elements.forEach(e => seen.add(e));
      // The legend identifies the group; individual radio labels identify choices.
      d.label = text(el.closest('fieldset')?.querySelector(':scope > legend')) || d.aria || d.name || d.label;
    }
    const options = d.type === 'select' ? [...el.options].map(o => ({ value:o.value, text:o.text, disabled:o.disabled || o.parentElement?.disabled })) : d.type === 'radio' ? elements.map(e => ({ value: e.value, text: describe(e).label || e.value })) : [];
    const descriptor = { ...d, token: crypto.randomUUID(), display: d.label || d.aria || d.placeholder || d.name || d.id || 'Unlabelled field', hasValue: elements.some(occupied), options };
    entries.push({ elements, signatures: elements.map(e => identity(describe(e))), descriptor });
  }
  return { entries, excluded };
}
