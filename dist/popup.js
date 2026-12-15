// src/storage.js
var emptyProfile = () => ({ values: {}, custom: [], aliases: [] });
async function loadProfile() {
  return (await chrome.storage.local.get("profile")).profile || emptyProfile();
}
async function saveProfile(profile2) {
  await chrome.storage.local.set({ profile: profile2 });
}

// src/schema.js
var f = (id, label, aliases, autocomplete = "", type = "text") => ({ id, label, aliases: [label, ...aliases], autocomplete, type });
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
  const values2 = { ...profile2.values };
  if (!values2.fullName) values2.fullName = [values2.firstName, values2.middleName, values2.lastName].filter(Boolean).join(" ");
  for (const c of profile2.custom || []) values2[c.id] = c.value;
  return values2;
}

// src/matcher.js
function normalize(value = "") {
  return String(value).replace(/([a-z])([A-Z])/g, "$1 $2").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
var phrase = (text, part) => ` ${text} `.includes(` ${part} `);
var stop = /* @__PURE__ */ new Set(["enter", "your", "please", "the", "a", "an", "input", "field", "user", "applicant", "required", "optional"]);
function similarity(signal, alias) {
  const s = normalize(signal), a = normalize(alias);
  if (!s || !a) return 0;
  if (s === a) return 1;
  const st = s.split(" ").filter((t) => !stop.has(t));
  if (st.join(" ") === a) return 0.97;
  if (phrase(s, a)) {
    const extras = st.filter((t) => !a.split(" ").includes(t));
    return extras.every((t) => ["personal", "contact", "primary", "preferred"].includes(t)) ? 0.94 : a.split(" ").length > 1 ? 0.82 : 0.7;
  }
  const at = a.split(" "), common = at.filter((t) => st.includes(t)).length;
  return common === at.length && common > 1 ? 0.86 : 0;
}
function matchField(field, defs2, aliases = [], domain = "") {
  const weighted = [["label", 1], ["aria", 0.98], ["name", 0.96], ["id", 0.94], ["placeholder", 0.94], ["nearby", 0.74], ["context", 0.6]];
  const candidates = defs2.map((def) => {
    let score = 0, reason = "";
    for (const [key, weight] of weighted) {
      for (const alias of def.aliases || [def.label]) {
        const next = similarity(field[key], alias) * weight;
        if (next > score) {
          score = next;
          reason = key;
        }
      }
    }
    const auto = (field.autocomplete || "").split(/\s+/).at(-1);
    if (def.autocomplete && (auto === def.autocomplete || auto === "country" && def.id === "country")) {
      score = 1;
      reason = "autocomplete";
    }
    if (field.type === "email" && def.id === "email" || field.type === "tel" && def.id === "phone") {
      if (score < 0.91) {
        score = 0.91;
        reason = "input type";
      }
    }
    const identity = normalize(field.label || field.aria || field.name || field.id);
    const learned = aliases.find((a) => a.fieldId === def.id && a.signal === identity && (!a.domain || a.domain === domain));
    if (identity && learned) {
      score = learned.domain ? 1 : 0.98;
      reason = "saved alias";
    }
    const all = normalize([field.label, field.aria, field.name, field.id, field.placeholder].join(" "));
    if (def.id === "fullName" && /\b(first|last|middle|family|given|company|school|college|university|institution|user|father|mother|guardian|spouse|emergency|contact person)\b/.test(all)) score *= 0.35;
    if (def.id === "address1" && /\b(line 2|address 2|address2|suite|apartment)\b/.test(all)) score *= 0.3;
    if (["firstName", "lastName", "fullName", "email", "phone", "dob", "gender"].includes(def.id) && /\b(father|mother|guardian|spouse|emergency|reference|referee|contact person)\b/.test(normalize(all + " " + field.context))) score *= 0.4;
    if (field.type === "checkbox" && def.type !== "boolean") score = 0;
    return { fieldId: def.id, score: Math.round(score * 100), reason };
  }).filter((c) => c.score >= 45).sort((a, b) => b.score - a.score);
  const top = candidates[0], gap = top ? top.score - (candidates[1]?.score || 0) : 0;
  const confident = top && top.score >= 85 && gap >= 12;
  return { fieldId: confident ? top.fieldId : "", confidence: confident ? "High" : top ? "Review" : "Unmatched", score: top?.score || 0, candidates: candidates.slice(0, 3), reason: top?.reason || "" };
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

// src/popup.js
var profile;
var defs;
var values;
var tab;
var scans = [];
var rows = [];
var busy = false;
function status(text, kind = "") {
  $("#status").textContent = text;
  $("#status").className = `notice ${kind}`;
}
function updateFill() {
  const count = rows.filter((r) => r.include.checked && r.select.value && values[r.select.value] !== "" && values[r.select.value] != null && (!r.field.hasValue || $("#overwrite").checked)).length;
  $("#fill").disabled = busy || !count;
  $("#fill").textContent = count ? `Fill ${count} field${count === 1 ? "" : "s"}` : "Fill form";
}
function renderField(field, scan) {
  const domain = new URL(scan.href).hostname;
  const match = matchField(field, defs, profile.aliases, domain);
  const wrapper = node("article", { class: "field-row" });
  const title = node("div", { class: "field-title" });
  const include = node("input", { type: "checkbox", id: `include-${field.token}`, checked: !!match.fieldId && values[match.fieldId] != null && values[match.fieldId] !== "" && !field.hasValue });
  title.append(include, node("label", { htmlFor: include.id }, field.display), node("span", { class: `badge ${match.confidence.toLowerCase()}` }, match.confidence));
  const mapping = node("div", { class: "mapping" });
  const select = node("select", { "aria-label": `Profile field for ${field.display}` });
  select.append(node("option", { value: "" }, "Choose a profile field / skip"));
  for (const def of defs.filter((d) => field.type !== "checkbox" || d.type === "boolean")) select.append(node("option", { value: def.id }, `${def.label}${values[def.id] === "" || values[def.id] == null ? " (no saved value)" : ""}`));
  select.value = match.fieldId;
  const preview = node("p", { class: "saved-value" });
  const hint = node("p", { class: "row-hint" });
  const remember = node("input", { type: "checkbox", disabled: true });
  const rememberLabel = node("label", { class: "remember" });
  rememberLabel.append(remember, document.createTextNode("Remember this match on this site"));
  const renderValue = () => {
    const value = values[select.value];
    preview.textContent = value != null && value !== "" ? defs.find((d) => d.id === select.value)?.type === "boolean" ? value === "true" ? "Yes" : "No" : value : "No saved value selected";
    hint.textContent = field.hasValue ? "Already has a value. Enable overwrite to replace it." : match.confidence !== "High" && !select.value ? "Choose a mapping to include this field." : "";
  };
  select.addEventListener("change", () => {
    include.checked = !!select.value && values[select.value] != null && values[select.value] !== "";
    remember.disabled = !select.value;
    remember.checked = false;
    renderValue();
    updateFill();
  });
  include.addEventListener("change", updateFill);
  mapping.append(select, preview, hint, rememberLabel);
  wrapper.append(title, mapping);
  $("#fields").append(wrapper);
  renderValue();
  rows.push({ field, scan, include, select, remember, wrapper, domain });
}
async function scanPage() {
  if (busy) return;
  busy = true;
  $("#scan").disabled = true;
  updateFill();
  $("#fields").replaceChildren();
  rows = [];
  scans = [];
  $("#review").hidden = true;
  $("#empty").hidden = true;
  status("Scanning the current page\u2026");
  try {
    profile = await loadProfile();
    defs = definitions(profile);
    values = profileValues(profile);
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || /^(chrome|edge|about|chrome-extension|devtools):/.test(tab.url || "")) throw Error("Open a normal webpage to scan. Browser settings and extension pages cannot be filled.");
    const injected = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content.js"] });
    const replies = await Promise.all(injected.map(async (frame) => {
      try {
        return { ...await chrome.tabs.sendMessage(tab.id, { type: "SFF_SCAN" }, { frameId: frame.frameId }), frameId: frame.frameId, documentId: frame.documentId };
      } catch {
        return null;
      }
    }));
    scans = replies.filter((r) => r?.scanId);
    if (!scans.length) throw Error("The page changed during scanning. Scan again once it has loaded.");
    for (const scan of scans) for (const field of scan.fields) renderField(field, scan);
    $("#field-count").textContent = `${rows.length} field${rows.length === 1 ? "" : "s"} detected`;
    const excluded = scans.reduce((n, s) => n + s.excluded, 0);
    $("#excluded").textContent = `${excluded} protected or unsupported control${excluded === 1 ? "" : "s"} excluded. Embedded pages may need to be opened in their own tab.`;
    $("#review").hidden = !rows.length;
    $("#empty").hidden = !!rows.length;
    status(rows.length ? "Review each match. Choose mappings for anything left unmatched." : "Scan complete. Try another form or load its next section.");
  } catch (error) {
    status(error.message || "This page cannot be scanned. Try a normal website.", "error");
  } finally {
    busy = false;
    $("#scan").disabled = false;
    updateFill();
  }
}
async function fillForm() {
  if (busy) return;
  busy = true;
  $("#scan").disabled = true;
  updateFill();
  status("Filling approved fields\u2026");
  const selected = rows.filter((r) => r.include.checked && r.select.value && values[r.select.value] != null && values[r.select.value] !== "" && (!r.field.hasValue || $("#overwrite").checked));
  let filled = 0, attention = 0, skipped = rows.length - selected.length;
  try {
    const active = (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    if (active?.id !== tab.id) throw Error("The active tab changed. Scan again before filling.");
    for (const scan of scans) {
      const group = selected.filter((r) => r.scan === scan);
      if (!group.length) continue;
      let response;
      try {
        response = await chrome.tabs.sendMessage(tab.id, { type: "SFF_FILL", scanId: scan.scanId, overwrite: $("#overwrite").checked, items: group.map((r) => ({ token: r.field.token, value: values[r.select.value], booleanPreference: defs.find((d) => d.id === r.select.value)?.type === "boolean" })) }, { documentId: scan.documentId });
      } catch {
        response = { error: "Page changed. Scan again." };
      }
      for (const row of group) {
        const result = response?.results?.find((r) => r.token === row.field.token) || { status: "attention", reason: response?.error || "No response. Scan again." };
        if (result.status === "filled") filled++;
        else if (result.status === "skipped") skipped++;
        else attention++;
        row.wrapper.querySelector(".row-hint").textContent = result.reason;
        if (result.status === "filled" && row.remember.checked) {
          const signal = normalize(row.field.label || row.field.aria || row.field.name || row.field.id);
          if (signal) {
            const latest = await loadProfile();
            latest.aliases = (latest.aliases || []).filter((a) => !(a.signal === signal && a.domain === row.domain));
            latest.aliases.push({ signal, domain: row.domain, fieldId: row.select.value });
            await saveProfile(latest);
          }
        }
      }
    }
    status(`${filled} filled \xB7 ${skipped} skipped \xB7 ${attention} need attention. Scan again for another pass.`, attention ? "" : "success");
  } catch (error) {
    status(error.message, "error");
  } finally {
    busy = false;
    $("#scan").disabled = false;
    rows.forEach((r) => {
      r.include.checked = false;
      r.include.disabled = true;
      r.select.disabled = true;
      r.remember.disabled = true;
    });
    updateFill();
  }
}
$("#settings").addEventListener("click", () => chrome.runtime.openOptionsPage());
$("#scan").addEventListener("click", scanPage);
$("#fill").addEventListener("click", fillForm);
$("#overwrite").addEventListener("change", updateFill);
$("#clear-selection").addEventListener("click", () => {
  rows.forEach((r) => r.include.checked = false);
  updateFill();
});
try {
  profile = await loadProfile();
  values = profileValues(profile);
  const count = fields.filter((f2) => String(values[f2.id] || "").trim()).length;
  $("#profile-status").textContent = count || profile.custom.length ? "Profile ready" : "Set up your profile";
  $("#profile-detail").textContent = `${count} of ${fields.length} standard fields saved`;
  await scanPage();
} catch {
  status("Profile could not be loaded. Reopen the extension to try again.", "error");
}
