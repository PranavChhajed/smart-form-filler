const controlled = document.querySelector('#controlled');
const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
let tracked = '';
Object.defineProperty(controlled,'value',{get(){return native.get.call(this)},set(v){tracked=v;native.set.call(this,v)}});
controlled.addEventListener('input',()=>{
  if (controlled.value !== tracked) { tracked=controlled.value; document.querySelector('#controlled-state').textContent=tracked; }
});
document.querySelector('#add-dynamic').addEventListener('click',()=>{
  const label=document.createElement('label'); label.textContent='First name';
  const input=document.createElement('input'); input.id='dynamic-first'; label.append(input);
  document.querySelector('#dynamic').replaceChildren(label);
});
const shadow=document.querySelector('#shadow-host').attachShadow({mode:'open'});
const label=document.createElement('label');label.textContent='Last name';const input=document.createElement('input');input.id='shadow-last';label.append(input);shadow.append(label);
document.querySelector('form').addEventListener('submit',event=>{event.preventDefault();document.querySelector('#submit-state').textContent='Submitted by user'});
