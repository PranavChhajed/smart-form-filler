(() => {
  // src/matcher.js
  function normalize(value = "") {
    return String(value).replace(/([a-z])([A-Z])/g, "$1 $2").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  }
  var synonyms = { india: ["in", "ind"], "united states": ["us", "usa", "united states of america"], "united kingdom": ["uk", "gb", "great britain"], male: ["m"], female: ["f"], yes: ["true", "1"], no: ["false", "0"], "bachelor of technology": ["btech", "b tech"], "bachelor of science": ["bsc", "b sc"] };
  function matchOption(value, options) {
    const v = normalize(value);
    if (!v) return null;
    const equivalents = /* @__PURE__ */ new Set([v]);
    for (const [key, words] of Object.entries(synonyms)) if ([key, ...words].includes(v)) [key, ...words].forEach((x) => equivalents.add(x));
    const ranked = options.filter((o) => !o.disabled && String(o.value).trim() !== "").map((o) => {
      const strings = [normalize(o.value), normalize(o.text)];
      let score = strings.some((s) => equivalents.has(s)) ? 100 : 0;
      for (const s of strings) if (s.replace(/\b\d+\b/g, "").replace(/\s+/g, " ").trim() === v) score = Math.max(score, 96);
      return { option: o, score };
    }).filter((x) => x.score >= 90).sort((a, b) => b.score - a.score);
    return ranked.length && (!ranked[1] || ranked[0].score > ranked[1].score) ? ranked[0].option : null;
  }

  // src/detection.js
  var unsupported = /* @__PURE__ */ new Set(["password", "hidden", "file", "submit", "button", "reset", "image", "color", "range", "search"]);
  var sensitive = /\b(password|passcode|one time|otp|verification|verify code|security code|captcha|recaptcha|hcaptcha|credit|debit|card number|cardholder|card holder|name on card|card name|cvv|cvc|expiry|expiration|exp date|payment|bank|iban|routing|account number|social security|ssn|passport|aadhaar|aadhar|tax id|pan number|pin)\b/;
  var consent = /\b(agree|agreement|terms|conditions|privacy|consent|marketing|newsletter|subscribe|declaration|declare|certify|certification|confirm|confirmation|acknowledge|accept|authorize|authorise|permission|policy|policies|promotional|updates|legal|attest|offers|communications|notifications|receive emails|receive messages|send me|contact me|keep me|i understand|i have read|i am over)\b/;
  function allControls(root = document) {
    const result = [...root.querySelectorAll("input,select,textarea")];
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) result.push(...allControls(el.shadowRoot));
    return result;
  }
  function text(el) {
    if (!el) return "";
    const copy = el.cloneNode(true);
    copy.querySelectorAll?.("input,select,textarea,button,script,style,[hidden]").forEach((child) => child.remove());
    return (copy.textContent || "").replace(/\s+/g, " ").trim().slice(0, 180);
  }
  function labelled(el) {
    const root = el.getRootNode();
    return (el.getAttribute("aria-labelledby") || "").split(/\s+/).map((id) => text(root.getElementById?.(id))).filter(Boolean).join(" ");
  }
  function describe(el) {
    const labels = [...el.labels || []].map(text).join(" ");
    const fieldset = el.closest("fieldset");
    const form = el.form;
    const section = el.closest('section,[role="group"]');
    const context = text(fieldset?.querySelector(":scope > legend")) || section?.getAttribute("aria-label") || text(section?.querySelector(":scope > h1,:scope > h2,:scope > h3,:scope > h4")) || form?.getAttribute("aria-label") || text(form?.querySelector(":scope > h1,:scope > h2,:scope > h3")) || "";
    const previous = el.previousElementSibling;
    return {
      type: el.tagName === "SELECT" ? "select" : el.tagName === "TEXTAREA" ? "textarea" : el.type,
      label: labels,
      aria: [el.getAttribute("aria-label"), labelled(el)].filter(Boolean).join(" "),
      name: el.name || "",
      id: el.id || "",
      placeholder: el.getAttribute("placeholder") || "",
      autocomplete: el.autocomplete || "",
      nearby: previous && !previous.matches("input,select,textarea") && !previous.querySelector("input,select,textarea") ? text(previous) : "",
      context
    };
  }
  function blocked(el, d = describe(el)) {
    if (unsupported.has(d.type) || !["text", "email", "tel", "number", "date", "url", "textarea", "select", "radio", "checkbox", "month", "week", "time", "datetime-local"].includes(d.type)) return true;
    if (el.disabled || el.readOnly || el.matches(":disabled") || el.closest('[inert],[aria-hidden="true"],[hidden]')) return true;
    const style = getComputedStyle(el);
    if (style.visibility !== "visible" || style.display === "none" || style.opacity === "0" || !el.getClientRects().length) return true;
    if (el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false) return true;
    const signal = normalize([d.label, d.aria, d.name, d.id, d.placeholder, d.autocomplete, d.context, d.nearby].join(" "));
    if ((d.autocomplete || "").split(/\s+/).some((token) => /^(cc-|transaction-|one-time-code)/.test(token))) return true;
    if (sensitive.test(signal.replace(/\bpin code\b/g, "postal code").replace(/\bpincode\b/g, "postalcode"))) return true;
    if (d.type === "checkbox" && consent.test(signal)) return true;
    return false;
  }
  function identity(d) {
    return JSON.stringify([d.type, d.label, d.aria, d.name, d.id, d.placeholder, d.autocomplete, d.context]);
  }
  function occupied(el) {
    if (["radio", "checkbox"].includes(el.type)) return el.checked;
    return String(el.value || "").trim() !== "";
  }
  function scanDocument() {
    const controls = allControls(), seen = /* @__PURE__ */ new Set(), entries = [];
    let excluded = 0;
    for (const el of controls) {
      const d = describe(el);
      if (blocked(el, d)) {
        excluded++;
        continue;
      }
      if (seen.has(el)) continue;
      let elements = [el];
      if (d.type === "radio") {
        elements = controls.filter((e) => e.type === "radio" && (el.name ? e.name === el.name && e.form === el.form && e.getRootNode() === el.getRootNode() : e === el) && !blocked(e));
        elements.forEach((e) => seen.add(e));
        d.label = text(el.closest("fieldset")?.querySelector(":scope > legend")) || d.aria || d.name || d.label;
      }
      const options = d.type === "select" ? [...el.options].map((o) => ({ value: o.value, text: o.text, disabled: o.disabled || o.parentElement?.disabled })) : d.type === "radio" ? elements.map((e) => ({ value: e.value, text: describe(e).label || e.value })) : [];
      const descriptor = { ...d, token: crypto.randomUUID(), display: d.label || d.aria || d.placeholder || d.name || d.id || "Unlabelled field", hasValue: elements.some(occupied), options };
      entries.push({ elements, signatures: elements.map((e) => identity(describe(e))), descriptor });
    }
    return { entries, excluded };
  }

  // src/fill.js
  function nativeSet(el, prop, value) {
    const ctor = el.tagName === "SELECT" ? HTMLSelectElement : el.tagName === "TEXTAREA" ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(ctor.prototype, prop).set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    el.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  }
  async function fillEntry(entry, value, overwrite = false, booleanPreference = false) {
    const { elements, signatures, descriptor: d } = entry;
    if (elements.some((el2, i) => !el2.isConnected || blocked(el2) || identity(describe(el2)) !== signatures[i])) return { status: "attention", reason: "Field changed. Scan again." };
    if (!overwrite && elements.some(occupied)) return { status: "skipped", reason: "Existing value preserved" };
    const el = elements[0];
    if (value === "" || value == null) return { status: "skipped", reason: "No saved value" };
    let target = el, expected = String(value), prop = "value";
    if (d.type === "select" || d.type === "radio") {
      const options = d.type === "select" ? [...el.options].map((o) => ({ value: o.value, text: o.text, disabled: o.disabled || o.parentElement?.disabled })) : elements.map((e) => ({ value: e.value, text: describe(e).label || e.value }));
      const option = matchOption(value, options);
      if (!option) return { status: "attention", reason: "No unique matching option" };
      if (d.type === "radio") {
        target = elements[options.indexOf(option)];
        prop = "checked";
        expected = true;
      } else expected = option.value;
    }
    if (d.type === "checkbox") {
      if (!booleanPreference || !["true", "false"].includes(String(value))) return { status: "attention", reason: "Needs an explicit saved yes/no preference" };
      prop = "checked";
      expected = String(value) === "true";
    }
    if (prop === "value") {
      const probe = el.cloneNode(true);
      probe.value = expected;
      if (probe.value !== expected || el.maxLength >= 0 && expected.length > el.maxLength || el.minLength > 0 && expected.length < el.minLength || probe.validity && !probe.validity.valid) return { status: "attention", reason: "Value does not fit this field\u2019s format or limits" };
    }
    nativeSet(target, prop, expected);
    await new Promise((resolve) => setTimeout(resolve, 35));
    if (!target.isConnected || target[prop] !== expected) return { status: "attention", reason: "Website rejected or replaced the value" };
    const before = target.style.outline;
    target.style.outline = "2px solid #267b65";
    setTimeout(() => {
      if (target.style.outline === "rgb(38, 123, 101) solid 2px") target.style.outline = before;
    }, 2400);
    return { status: "filled", reason: "Filled" };
  }

  // src/content.js
  if (!globalThis.__smartFiller) {
    const state = { scanId: "", entries: /* @__PURE__ */ new Map(), href: "", busy: false };
    globalThis.__smartFiller = state;
    chrome.runtime.onMessage.addListener((message, sender, respond) => {
      if (sender.id !== chrome.runtime.id || !["SFF_SCAN", "SFF_FILL"].includes(message.type)) return;
      if (message.type === "SFF_SCAN") {
        if (state.busy) {
          respond({ error: "A fill is in progress." });
          return;
        }
        const result = scanDocument();
        state.scanId = crypto.randomUUID();
        state.href = location.href;
        state.entries = new Map(result.entries.map((e) => [e.descriptor.token, e]));
        respond({ scanId: state.scanId, href: location.href, fields: result.entries.map((e) => e.descriptor), excluded: result.excluded });
        return;
      }
      (async () => {
        if (state.busy || state.scanId !== message.scanId || location.href !== state.href) return { error: "Page changed or scan expired. Scan again." };
        state.busy = true;
        try {
          const results = [];
          for (const item of (message.items || []).slice(0, 500)) {
            const entry = state.entries.get(item.token);
            results.push({ token: item.token, ...location.href !== state.href ? { status: "attention", reason: "Page changed. Scan again." } : entry ? await fillEntry(entry, item.value, message.overwrite, item.booleanPreference) : { status: "attention", reason: "Field missing. Scan again." } });
          }
          state.entries.clear();
          return { results };
        } finally {
          state.busy = false;
        }
      })().then(respond, () => {
        state.busy = false;
        respond({ error: "This page could not be filled. Scan again." });
      });
      return true;
    });
  }
})();
