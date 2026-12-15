import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, matchField, matchOption } from '../src/matcher.js';
import { fields, definitions, profileValues } from '../src/schema.js';
const match = d=>matchField(d,fields);
test('normalization handles camelCase, punctuation, accents, spaces',()=>{
  assert.equal(normalize(' user_emailAddress * '),'user email address');
  assert.equal(normalize('  Spécialisation / Major '),'specialisation major');
});
for (const label of ['Email','Email Address','Enter your email','Personal Email','Contact Email']) test(`email alias: ${label}`,()=>assert.equal(match({label}).fieldId,'email'));
test('name/id naming conventions and autocomplete',()=>{
  assert.equal(match({name:'user_email'}).fieldId,'email');
  assert.equal(match({id:'firstName'}).fieldId,'firstName');
  assert.equal(match({autocomplete:'section-a shipping address-level2'}).fieldId,'city');
  assert.equal(match({autocomplete:'country'}).fieldId,'country');
});
test('similar fields are distinguished',()=>{
  for(const [label,id] of [['First name','firstName'],['Middle name','middleName'],['Last name','lastName'],['Full name','fullName'],['School name','school'],['College Name','institution'],['Company name','company'],['Address line 2','address2']]) assert.equal(match({label}).fieldId,id,label);
});
test('ambiguous and unknown matches require review',()=>{
  for(const label of ['Year','Location','University Registration ID','Manager name','Anything else','Father name']) assert.equal(match({label}).fieldId,'',label);
  assert.equal(match({label:'First name',autocomplete:'family-name'}).fieldId,'');
  assert.equal(match({nearby:'Email address'}).fieldId,'');
});
test('context prevents filling somebody else’s contact details',()=>{
  assert.equal(match({type:'email',label:'Email',context:'Emergency contact'}).fieldId,'');
  assert.equal(match({label:'Full name',context:'Guardian'}).fieldId,'');
});
test('confidence stays bounded and deterministic',()=>{
  const m=match({label:'Email address',type:'email'});assert.equal(m.confidence,'High');assert.equal(m.score,100);assert.deepEqual(m,match({label:'Email address',type:'email'}));
  assert.equal(match({label:'Unknown'}).confidence,'Unmatched');
});
test('custom fields, aliases, and domain boundaries',()=>{
  const defs=definitions({custom:[{id:'custom_reg',label:'Student identifier'}]});
  const aliases=[{fieldId:'custom_reg',signal:'university registration id',domain:'college.test'}];
  assert.equal(matchField({label:'University Registration ID'},defs,aliases,'college.test').fieldId,'custom_reg');
  assert.equal(matchField({label:'University Registration ID'},defs,aliases,'other.test').fieldId,'');
  assert.equal(matchField({label:'Student identifier'},defs).fieldId,'custom_reg');
});
test('checkboxes only match explicitly typed preferences',()=>{
  assert.equal(match({label:'Email',type:'checkbox'}).fieldId,'');
  const defs=definitions({custom:[{id:'custom_veg',label:'Vegetarian meals',type:'boolean'}]});
  assert.equal(matchField({label:'Vegetarian meals',type:'checkbox'},defs).fieldId,'custom_veg');
});
test('derived full name and custom values',()=>{
  assert.deepEqual(profileValues({values:{firstName:'Asha',lastName:'Rao'},custom:[{id:'x',value:'false'}]}),{firstName:'Asha',lastName:'Rao',fullName:'Asha Rao',x:'false'});
});
test('dropdown matching handles decorations, aliases, punctuation and case',()=>{
  const options=[{value:'IN',text:'India (+91)'},{value:'US',text:'United States'},{value:'GB',text:'United Kingdom'}];
  assert.equal(matchOption('  INDIA ',options).value,'IN');
  assert.equal(matchOption('USA',options).value,'US');
  assert.equal(matchOption('UK',options).value,'GB');
  assert.equal(matchOption('Female',[{value:'F',text:'Female'}]).value,'F');
});
test('dropdown matching rejects missing, disabled, partial or ambiguous options',()=>{
  assert.equal(matchOption('India',[{value:'1',text:'Indian Ocean'}]),null);
  assert.equal(matchOption('India',[{value:'IN',text:'India',disabled:true}]),null);
  assert.equal(matchOption('India',[{value:'1',text:'India'},{value:'2',text:'India'}]),null);
  assert.equal(matchOption('',[{value:'',text:'Choose'}]),null);
});
