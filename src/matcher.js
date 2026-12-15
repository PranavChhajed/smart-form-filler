export function normalize(value = '') {
  return String(value).replace(/([a-z])([A-Z])/g, '$1 $2').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}
const phrase = (text, part) => (` ${text} `).includes(` ${part} `);
const stop = new Set(['enter', 'your', 'please', 'the', 'a', 'an', 'input', 'field', 'user', 'applicant', 'required', 'optional']);
function similarity(signal, alias) {
  const s = normalize(signal), a = normalize(alias);
  if (!s || !a) return 0;
  if (s === a) return 1;
  const st = s.split(' ').filter(t => !stop.has(t));
  if (st.join(' ') === a) return .97;
  if (phrase(s, a)) {
    const extras = st.filter(t => !a.split(' ').includes(t));
    return extras.every(t => ['personal','contact','primary','preferred'].includes(t)) ? .94 : a.split(' ').length > 1 ? .82 : .70;
  }
  const at = a.split(' '), common = at.filter(t => st.includes(t)).length;
  return common === at.length && common > 1 ? .86 : 0;
}
export function matchField(field, defs, aliases = [], domain = '') {
  const weighted = [['label', 1], ['aria', .98], ['name', .96], ['id', .94], ['placeholder', .94], ['nearby', .74], ['context', .60]];
  const candidates = defs.map(def => {
    let score = 0, reason = '';
    for (const [key, weight] of weighted) {
      for (const alias of def.aliases || [def.label]) {
        const next = similarity(field[key], alias) * weight;
        if (next > score) { score = next; reason = key; }
      }
    }
    const auto = (field.autocomplete || '').split(/\s+/).at(-1);
    if (def.autocomplete && (auto === def.autocomplete || (auto === 'country' && def.id === 'country'))) { score = 1; reason = 'autocomplete'; }
    if ((field.type === 'email' && def.id === 'email') || (field.type === 'tel' && def.id === 'phone')) {
      if (score < .91) { score = .91; reason = 'input type'; }
    }
    const identity = normalize(field.label || field.aria || field.name || field.id);
    const learned = aliases.find(a => a.fieldId === def.id && a.signal === identity && (!a.domain || a.domain === domain));
    if (identity && learned) { score = learned.domain ? 1 : .98; reason = 'saved alias'; }
    // Never mistake qualified names for the generic name, or secondary addresses for line 1.
    const all = normalize([field.label, field.aria, field.name, field.id, field.placeholder].join(' '));
    if (def.id === 'fullName' && /\b(first|last|middle|family|given|company|school|college|university|institution|user|father|mother|guardian|spouse|emergency|contact person)\b/.test(all)) score *= .35;
    if (def.id === 'address1' && /\b(line 2|address 2|address2|suite|apartment)\b/.test(all)) score *= .3;
    if (['firstName','lastName','fullName','email','phone','dob','gender'].includes(def.id) && /\b(father|mother|guardian|spouse|emergency|reference|referee|contact person)\b/.test(normalize(all + ' ' + field.context))) score *= .4;
    if (field.type === 'checkbox' && def.type !== 'boolean') score = 0;
    return { fieldId: def.id, score: Math.round(score * 100), reason };
  }).filter(c => c.score >= 45).sort((a,b) => b.score - a.score);
  const top = candidates[0], gap = top ? top.score - (candidates[1]?.score || 0) : 0;
  const confident = top && top.score >= 85 && gap >= 12;
  return { fieldId: confident ? top.fieldId : '', confidence: confident ? 'High' : top ? 'Review' : 'Unmatched', score: top?.score || 0, candidates: candidates.slice(0, 3), reason: top?.reason || '' };
}
const synonyms = { india: ['in', 'ind'], 'united states': ['us', 'usa', 'united states of america'], 'united kingdom': ['uk', 'gb', 'great britain'], male: ['m'], female: ['f'], yes: ['true', '1'], no: ['false', '0'], 'bachelor of technology': ['btech', 'b tech'], 'bachelor of science': ['bsc', 'b sc'] };
export function matchOption(value, options) {
  const v = normalize(value);
  if (!v) return null;
  const equivalents = new Set([v]);
  for (const [key, words] of Object.entries(synonyms)) if ([key, ...words].includes(v)) [key, ...words].forEach(x => equivalents.add(x));
  const ranked = options.filter(o => !o.disabled && String(o.value).trim() !== '').map(o => {
    const strings = [normalize(o.value), normalize(o.text)];
    let score = strings.some(s => equivalents.has(s)) ? 100 : 0;
    // Permit decorations such as dialling codes, but reject India/Indian Ocean and ambiguous partials.
    for (const s of strings) if (s.replace(/\b\d+\b/g, '').replace(/\s+/g, ' ').trim() === v) score = Math.max(score, 96);
    return { option: o, score };
  }).filter(x => x.score >= 90).sort((a,b) => b.score-a.score);
  return ranked.length && (!ranked[1] || ranked[0].score > ranked[1].score) ? ranked[0].option : null;
}
