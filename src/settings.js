import { sections, fields, definitions, profileValues } from './schema.js';
import { loadProfile, saveProfile, deleteProfile, emptyProfile } from './storage.js';
import { $, node } from './ui.js';
let profile = await loadProfile(), dirty = false;
const inputs = new Map();
function setDirty() { dirty = true; $('#dirty-status').textContent = 'Unsaved changes'; }
function message(text, error = false) { $('#save-status').textContent = text; $('#save-status').className = error ? 'error' : ''; }
for (const [index,section] of sections.entries()) {
  const id = `section-${index}`;
  const container = node('section', { class:'profile-section', id }); container.append(node('h2',{},section.name));
  const grid = node('div', { class:'form-grid' });
  for (const field of section.fields) {
    const label = node('label', { class:'form-field', htmlFor:field.id }, field.label);
    const input = node(field.type === 'textarea' ? 'textarea' : 'input', { id:field.id, name:field.id, type:field.type === 'textarea' ? undefined : field.type, value:profile.values[field.id] || '', maxLength:4000, autocomplete:'off' });
    if (field.type === 'url') input.placeholder = 'https://';
    label.append(input); grid.append(label); inputs.set(field.id,input);
  }
  container.append(grid); $('#sections').append(container); $('#navigation').append(node('a',{ href:`#${id}` },section.name));
}
$('#navigation').append(node('a',{ href:'#custom' },'Custom fields'),node('a',{ href:'#aliases' },'Remembered matches'));
function customRow(custom) {
  const row = node('div',{ class:'custom-row' }); row.dataset.id = custom.id;
  const label = node('input',{ value:custom.label, required:true, maxLength:100, 'aria-label':'Custom field name', placeholder:'e.g. University registration ID' });
  const value = node('input',{ value:custom.value, maxLength:4000, 'aria-label':'Custom field value' });
  const labelWrap = node('label',{},'Field name'); labelWrap.append(label);
  const valueWrap = node('label',{},'Saved value'); valueWrap.append(value);
  const remove = node('button',{ type:'button', class:'quiet' },'Remove'); remove.addEventListener('click',()=>{ row.remove(); setDirty(); });
  const type = node('select',{ 'aria-label':'Custom field type' }); type.append(node('option',{value:'text'},'Text'),node('option',{value:'boolean'},'Yes/no preference')); type.value = custom.type || 'text';
  const typeWrap = node('label',{class:'custom-type'},'Type'); typeWrap.append(type);
  const updateType = () => {
    if (type.value === 'boolean') {
      const bool = node('select',{ 'aria-label':'Custom preference value' }); bool.append(node('option',{value:''},'Choose…'),node('option',{value:'true'},'Yes'),node('option',{value:'false'},'No'));
      bool.value = ['true','false'].includes(valueWrap.lastElementChild.value) ? valueWrap.lastElementChild.value : '';
      valueWrap.lastElementChild.replaceWith(bool);
    } else if (valueWrap.lastElementChild.tagName === 'SELECT') valueWrap.lastElementChild.replaceWith(node('input',{value:'',maxLength:4000,'aria-label':'Custom field value'}));
  };
  type.addEventListener('change',updateType); row.append(labelWrap,valueWrap,remove,typeWrap); updateType(); $('#custom-fields').append(row);
}
function aliases() {
  $('#alias-list').replaceChildren(); const defs = definitions(profile);
  if (!profile.aliases.length) $('#alias-list').append(node('p',{ class:'small muted' },'No remembered matches yet. Save a correction when reviewing a form.'));
  for (const alias of profile.aliases) {
    const row = node('div',{class:'alias-row'});
    const label = node('span',{class:'small'},`${alias.signal} → ${defs.find(d=>d.id===alias.fieldId)?.label || 'Deleted field'} (${alias.domain || 'All sites'})`);
    const remove = node('button',{type:'button',class:'quiet'},'Remove'); remove.addEventListener('click',()=>{ profile.aliases = profile.aliases.filter(a=>a!==alias); aliases(); setDirty(); }); row.append(label,remove); $('#alias-list').append(row);
  }
}
profile.custom.forEach(customRow); aliases();
function completion() { const count = fields.filter(f=>String(profileValues(profile)[f.id] || '').trim()).length; $('#completion').textContent = `${count} of ${fields.length} standard fields saved. Every field is optional.`; }
completion();
$('#add-custom').addEventListener('click',()=>{ customRow({id:`custom_${crypto.randomUUID()}`,label:'',value:'',type:'text'}); setDirty(); $('#custom-fields').lastElementChild.querySelector('input').focus(); });
$('#profile-form').addEventListener('input',setDirty); $('#profile-form').addEventListener('change',setDirty);
$('#profile-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const custom = [...$('#custom-fields').children].map(row=>({id:row.dataset.id,label:row.children[0].lastElementChild.value.trim(),value:row.children[1].lastElementChild.value.trim(),type:row.children[3].lastElementChild.value}));
  const names = custom.map(c=>c.label.toLowerCase());
  if (new Set(names).size !== names.length) { message('Give each custom field a different name.',true); return; }
  const values = Object.fromEntries([...inputs].map(([id,input])=>[id,input.value.trim()]));
  const ids = new Set([...fields.map(f=>f.id),...custom.map(c=>c.id)]);
  const next = {values,custom,aliases:profile.aliases.filter(a=>ids.has(a.fieldId))};
  try { await saveProfile(next); profile = next; dirty = false; completion(); aliases(); $('#dirty-status').textContent = 'All changes saved'; message('Profile saved on this browser.'); }
  catch { message('Could not save your profile. Check browser storage and try again.',true); }
});
$('#delete').addEventListener('click',()=>{ $('#delete-confirm').hidden=false; $('#delete').hidden=true; });
$('#delete-no').addEventListener('click',()=>{ $('#delete-confirm').hidden=true; $('#delete').hidden=false; });
$('#delete-yes').addEventListener('click',async()=>{
  try { await deleteProfile(); profile=emptyProfile(); inputs.forEach(i=>i.value=''); $('#custom-fields').replaceChildren(); aliases(); completion(); dirty=false; $('#dirty-status').textContent='All changes saved'; $('#delete-confirm').hidden=true; $('#delete').hidden=false; message('All saved profile information and matches deleted.'); }
  catch { message('Could not delete data. Try again.',true); }
});
window.addEventListener('beforeunload',event=>{ if(dirty){ event.preventDefault(); event.returnValue=''; } });
