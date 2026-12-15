// src/schema.js
var f = (id, label, aliases2, autocomplete = "", type = "text") => ({ id, label, aliases: [label, ...aliases2], autocomplete, type });
var sections = [
  { name: "Personal information", fields: [
    f("firstName", "First name", ["given name", "forename"], "given-name"),
    f("middleName", "Middle name", ["additional name"], "additional-name"),
    f("lastName", "Last name", ["surname", "family name"], "family-name"),
    f("fullName", "Full name", ["your name", "applicant name", "candidate name", "name"], "name"),
    f("dob", "Date of birth", ["birth date", "birthday", "dob"], "bday", "date"),
    f("gender", "Gender", ["sex"], "sex"),
    f("nationality", "Nationality", ["citizenship"]),
    f("phone", "Phone number", ["phone", "mobile", "mobile number", "telephone", "contact number"], "tel", "tel"),
    f("email", "Email address", ["email", "e mail", "personal email", "contact email"], "email", "email")
  ] },
  { name: "Address", fields: [
    f("address1", "Address line 1", ["street address", "address", "street", "address 1"], "address-line1"),
    f("address2", "Address line 2", ["apartment", "suite", "address 2"], "address-line2"),
    f("city", "City", ["town", "city town", "current location", "locality"], "address-level2"),
    f("state", "State", ["province", "region", "state province"], "address-level1"),
    f("country", "Country", ["country region", "country of residence"], "country-name"),
    f("postalCode", "Postal code", ["zip", "zip code", "postcode", "pin code", "pincode"], "postal-code")
  ] },
  { name: "Education", fields: [
    f("institution", "Institution", ["college", "college name", "university", "university name", "institution name"]),
    f("degree", "Degree", ["degree programme", "degree program", "course"]),
    f("department", "Department", ["branch", "academic department"]),
    f("specialisation", "Specialisation", ["specialization", "major", "field of study"]),
    f("studyYear", "Current year of study", ["study year", "academic year", "year of study"]),
    f("graduationYear", "Graduation year", ["year of graduation", "expected graduation"]),
    f("gpa", "CGPA / GPA", ["gpa", "cgpa", "grade point average"]),
    f("school", "School name", ["school", "high school", "secondary school"]),
    f("qualifications", "Previous qualifications", ["qualifications", "prior qualifications"], "", "textarea")
  ] },
  { name: "Professional information", fields: [
    f("occupation", "Current occupation", ["occupation", "job title", "profession"], "organization-title"),
    f("company", "Company", ["employer", "company name", "organization"], "organization"),
    f("experience", "Work experience", ["experience", "years of experience", "professional experience"], "", "textarea"),
    f("skills", "Skills", ["technical skills", "skill set"], "", "textarea"),
    f("linkedin", "LinkedIn URL", ["linkedin", "linkedin profile"], "", "url"),
    f("github", "GitHub URL", ["github", "github profile"], "", "url"),
    f("portfolio", "Portfolio URL", ["portfolio", "personal website", "website"], "url", "url"),
    f("resume", "Resume URL", ["resume link", "cv url", "cv link"], "", "url")
  ] }
];
var fields = sections.flatMap((s) => s.fields);
function definitions(profile2) {
  return [...fields, ...(profile2.custom || []).map((c) => ({ id: c.id, label: c.label, aliases: [c.label], type: c.type || "text" }))];
}
function profileValues(profile2) {
  const values = { ...profile2.values };
  if (!values.fullName) values.fullName = [values.firstName, values.middleName, values.lastName].filter(Boolean).join(" ");
  for (const c of profile2.custom || []) values[c.id] = c.value;
  return values;
}

// src/storage.js
var emptyProfile = () => ({ values: {}, custom: [], aliases: [] });
async function loadProfile() {
  return (await chrome.storage.local.get("profile")).profile || emptyProfile();
}
async function saveProfile(profile2) {
  await chrome.storage.local.set({ profile: profile2 });
}
async function deleteProfile() {
  await chrome.storage.local.clear();
}

// src/ui.js
var $ = (selector) => document.querySelector(selector);
function node(tag, attrs = {}, text = "") {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === void 0 || value === null) continue;
    if (key === "class") element.className = value;
    else if (key in element) element[key] = value;
    else element.setAttribute(key, value);
  }
  if (text) element.textContent = text;
  return element;
}

// src/settings.js
var profile = await loadProfile();
var dirty = false;
var inputs = /* @__PURE__ */ new Map();
function setDirty() {
  dirty = true;
  $("#dirty-status").textContent = "Unsaved changes";
}
function message(text, error = false) {
  $("#save-status").textContent = text;
  $("#save-status").className = error ? "error" : "";
}
for (const [index, section] of sections.entries()) {
  const id = `section-${index}`;
  const container = node("section", { class: "profile-section", id });
  container.append(node("h2", {}, section.name));
  const grid = node("div", { class: "form-grid" });
  for (const field of section.fields) {
    const label = node("label", { class: "form-field", htmlFor: field.id }, field.label);
    const input = node(field.type === "textarea" ? "textarea" : "input", { id: field.id, name: field.id, type: field.type === "textarea" ? void 0 : field.type, value: profile.values[field.id] || "", maxLength: 4e3, autocomplete: "off" });
    if (field.type === "url") input.placeholder = "https://";
    label.append(input);
    grid.append(label);
    inputs.set(field.id, input);
  }
  container.append(grid);
  $("#sections").append(container);
  $("#navigation").append(node("a", { href: `#${id}` }, section.name));
}
$("#navigation").append(node("a", { href: "#custom" }, "Custom fields"), node("a", { href: "#aliases" }, "Remembered matches"));
function customRow(custom) {
  const row = node("div", { class: "custom-row" });
  row.dataset.id = custom.id;
  const label = node("input", { value: custom.label, required: true, maxLength: 100, "aria-label": "Custom field name", placeholder: "e.g. University registration ID" });
  const value = node("input", { value: custom.value, maxLength: 4e3, "aria-label": "Custom field value" });
  const labelWrap = node("label", {}, "Field name");
  labelWrap.append(label);
  const valueWrap = node("label", {}, "Saved value");
  valueWrap.append(value);
  const remove = node("button", { type: "button", class: "quiet" }, "Remove");
  remove.addEventListener("click", () => {
    row.remove();
    setDirty();
  });
  const type = node("select", { "aria-label": "Custom field type" });
  type.append(node("option", { value: "text" }, "Text"), node("option", { value: "boolean" }, "Yes/no preference"));
  type.value = custom.type || "text";
  const typeWrap = node("label", { class: "custom-type" }, "Type");
  typeWrap.append(type);
  const updateType = () => {
    if (type.value === "boolean") {
      const bool = node("select", { "aria-label": "Custom preference value" });
      bool.append(node("option", { value: "" }, "Choose\u2026"), node("option", { value: "true" }, "Yes"), node("option", { value: "false" }, "No"));
      bool.value = ["true", "false"].includes(valueWrap.lastElementChild.value) ? valueWrap.lastElementChild.value : "";
      valueWrap.lastElementChild.replaceWith(bool);
    } else if (valueWrap.lastElementChild.tagName === "SELECT") valueWrap.lastElementChild.replaceWith(node("input", { value: "", maxLength: 4e3, "aria-label": "Custom field value" }));
  };
  type.addEventListener("change", updateType);
  row.append(labelWrap, valueWrap, remove, typeWrap);
  updateType();
  $("#custom-fields").append(row);
}
function aliases() {
  $("#alias-list").replaceChildren();
  const defs = definitions(profile);
  if (!profile.aliases.length) $("#alias-list").append(node("p", { class: "small muted" }, "No remembered matches yet. Save a correction when reviewing a form."));
  for (const alias of profile.aliases) {
    const row = node("div", { class: "alias-row" });
    const label = node("span", { class: "small" }, `${alias.signal} \u2192 ${defs.find((d) => d.id === alias.fieldId)?.label || "Deleted field"} (${alias.domain || "All sites"})`);
    const remove = node("button", { type: "button", class: "quiet" }, "Remove");
    remove.addEventListener("click", () => {
      profile.aliases = profile.aliases.filter((a) => a !== alias);
      aliases();
      setDirty();
    });
    row.append(label, remove);
    $("#alias-list").append(row);
  }
}
profile.custom.forEach(customRow);
aliases();
function completion() {
  const count = fields.filter((f2) => String(profileValues(profile)[f2.id] || "").trim()).length;
  $("#completion").textContent = `${count} of ${fields.length} standard fields saved. Every field is optional.`;
}
completion();
$("#add-custom").addEventListener("click", () => {
  customRow({ id: `custom_${crypto.randomUUID()}`, label: "", value: "", type: "text" });
  setDirty();
  $("#custom-fields").lastElementChild.querySelector("input").focus();
});
$("#profile-form").addEventListener("input", setDirty);
$("#profile-form").addEventListener("change", setDirty);
$("#profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const custom = [...$("#custom-fields").children].map((row) => ({ id: row.dataset.id, label: row.children[0].lastElementChild.value.trim(), value: row.children[1].lastElementChild.value.trim(), type: row.children[3].lastElementChild.value }));
  const names = custom.map((c) => c.label.toLowerCase());
  if (new Set(names).size !== names.length) {
    message("Give each custom field a different name.", true);
    return;
  }
  const values = Object.fromEntries([...inputs].map(([id, input]) => [id, input.value.trim()]));
  const ids = /* @__PURE__ */ new Set([...fields.map((f2) => f2.id), ...custom.map((c) => c.id)]);
  const next = { values, custom, aliases: profile.aliases.filter((a) => ids.has(a.fieldId)) };
  try {
    await saveProfile(next);
    profile = next;
    dirty = false;
    completion();
    aliases();
    $("#dirty-status").textContent = "All changes saved";
    message("Profile saved on this browser.");
  } catch {
    message("Could not save your profile. Check browser storage and try again.", true);
  }
});
$("#delete").addEventListener("click", () => {
  $("#delete-confirm").hidden = false;
  $("#delete").hidden = true;
});
$("#delete-no").addEventListener("click", () => {
  $("#delete-confirm").hidden = true;
  $("#delete").hidden = false;
});
$("#delete-yes").addEventListener("click", async () => {
  try {
    await deleteProfile();
    profile = emptyProfile();
    inputs.forEach((i) => i.value = "");
    $("#custom-fields").replaceChildren();
    aliases();
    completion();
    dirty = false;
    $("#dirty-status").textContent = "All changes saved";
    $("#delete-confirm").hidden = true;
    $("#delete").hidden = false;
    message("All saved profile information and matches deleted.");
  } catch {
    message("Could not delete data. Try again.", true);
  }
});
window.addEventListener("beforeunload", (event) => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});
