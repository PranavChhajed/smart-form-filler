# Smart Form Filler

A working, local-only Chrome / Microsoft Edge extension. Save a profile, scan a form, review the proposed matches, and explicitly choose which values to fill. No account, backend, runtime dependencies, analytics, or external API.

## Everyday use: no server required

**[Download the ready-to-install extension](https://github.com/PranavChhajed/smart-form-filler/raw/refs/heads/main/downloads/Smart-Form-Filler-v1.0.0.zip)**, extract the ZIP into a permanent folder, then use **Load unpacked** to select the extracted folder containing `manifest.json`. See [INSTALL.txt](INSTALL.txt) for the short setup guide. No build tools are needed.

Install the extension once using the steps below. Chrome or Edge then runs it directly whenever you open your browser. You do not need to run `npm start`, open a terminal, keep this app open, or host a website.

Use the switch on its card at `chrome://extensions` or `edge://extensions` to turn the extension on or off. Pin it to the toolbar for scanning and filling. GitHub can store the source and downloadable ZIP, but it is not involved in filling forms.

The `npm start` and `npm run demo` commands below are optional development demonstrations only. Turning the extension on does not automatically send profile information to pages; you still review and click Fill for each form.

## Install and load in Chrome

The checked-in `dist/` directory is ready to load. You do **not** need Node.js to use it.

1. Open `chrome://extensions` (or `edge://extensions` in Edge).
2. Enable **Developer mode**.
3. Choose **Load unpacked** and select the project's **dist** folder (or the extracted ready-to-install ZIP folder containing `manifest.json`). Keep that folder in place after installation.
4. Pin **Smart Form Filler** from the browser's Extensions menu.
5. Open the extension and click **Profile**. Enter your details and click **Save profile**.

After changing source files, rebuild and press **Reload** on the extension's card. Reload any test website tab to replace an older injected script.

## Configure your profile

Settings include personal, address, education, and professional details. Every field is optional. An empty full name is derived from saved first, middle, and last names.

Use **Custom fields → Add field** for additional information such as a university registration ID. Choose **Yes/no preference** for ordinary checkbox preferences such as vegetarian meals. A saved “No” explicitly clears that checkbox when overwriting is enabled. Text values are never treated as checkbox consent.

You can edit or remove custom fields, remove remembered mappings, and delete all saved data. Changes require **Save profile**, except **Delete all saved data**, which immediately clears local extension storage after its confirmation.

## Use autofill on a real website

1. Open a contact, registration, or application form on a website you trust. Wait for the form to appear.
2. Click the extension. Opening the popup scans the page; **Scan page** rescans whenever needed. The page is not modified during scanning.
3. Review each detected field, the selected profile field, and its saved value. High-confidence matches with saved values start selected. Ambiguous or unmatched fields require you to choose a mapping; you can exclude any field.
4. For a correction, optionally select **Remember this match on this site**. A successfully filled correction saves the normalized field label and hostname, never the website's entered values. Aliases apply only to that hostname; remove them in Profile settings.
5. Existing values are preserved. To replace one, enable **Overwrite fields that already have a value** and select that field individually.
6. Click **Fill … fields**. The popup reports filled, skipped, and attention counts. Successful controls receive a temporary green outline. Review any attention messages.
7. Review the website yourself. The extension never submits forms or advances to another page. After moving to another step, reopen the popup or click **Scan page**, review, and fill again.

Filling shares the approved values with the current website, whose scripts can immediately read them even before submission. Start with fictional information if you are testing an unfamiliar site.

## Local test forms

To open installed Chrome with the extension loaded, its profile editor, and a local test form in another tab, run:

```powershell
npm start
```

This uses a separate, persistent development browser profile in `.browser-profile/`. It leaves your everyday Chrome profile untouched. Save your details, switch to the test-form tab, and open the extension from Chrome's Extensions menu. Closing this demo Chrome window stops the server. The development launcher requires the npm dependencies and built `dist/` folder; the unpacked extension itself does not.

From PowerShell in this project folder:

```powershell
npm run demo
```

Visit **http://127.0.0.1:4173/forms.html**. This command uses only Node.js's built-in HTTP server. Use a fictional profile with, for example, first name `Asha`, last name `Rao`, email `asha@example.test`, gender `Female`, country `India`, a custom `Student identifier`, and a yes/no `Vegetarian meals` preference.

The form includes standard labels, placeholders, ARIA names, dropdowns, radios, preferences, duplicate emails, a prefilled email, ambiguous labels, an emergency contact, sensitive fields, hidden/disabled controls, an open shadow root, a controlled-input simulation, and a **Load next section** button. Map “University Registration ID” manually to your custom identifier and remember it. Scan again to verify the alias. The page's “Not submitted” marker must stay unchanged after extension filling.

## Architecture

Vanilla HTML, CSS, and ES modules; esbuild produces local extension bundles. No framework or remote code runs in the extension.

```text
extension/           Manifest and UI assets
src/
  popup.js           Scan → preview → approve → fill workflow
  settings.js        Schema-driven profile editor and custom fields
  schema.js          Standard fields, aliases, custom definitions
  storage.js         chrome.storage.local access and deletion
  background.js      MV3 worker, trusted-context storage restriction
  content.js         Single isolated-world message listener per frame
  detection.js       DOM field discovery, signals, protection checks
  matcher.js         Pure normalization, semantic aliases, scoring, options
  fill.js            Stale checks, native setters, events, verification
  ui.js              Safe DOM construction with textContent
scripts/
  build.mjs          Bundle and validate the Manifest V3 permissions
  icons.mjs          Generate local PNG toolbar icons
  serve.mjs          Local fixture server
tests/
  unit.test.mjs      Pure matching tests using node:test
  browser.mjs        Real unpacked-extension integration suite
  fixtures/         Interactive local forms
dist/               Ready-to-load unpacked extension
```

The popup injects the content bundle through `chrome.scripting` after the extension action grants `activeTab`. It scans accessible frames independently and retains document IDs, scan tokens, and references in the isolated world. No profile values are sent during scanning. The popup performs matching locally and sends **only selected values** when Fill is clicked. Profile storage is restricted to trusted extension contexts; content scripts do not load profiles.

Signals include `name`, `id`, labels, placeholders, ARIA names/references, autocomplete tokens, input type, nearby text, and fieldset/form context. The matcher normalizes punctuation, accents, camelCase, and separators; applies weighted aliases and token matching; and ranks candidates. Automatic mapping requires a score of at least 85/100 and a 12-point lead. Conflicting or weak evidence requires review. Contact context helps avoid assigning the user's details to a guardian or emergency contact.

Dropdown/radio matching normalizes labels and option values, supports selected country/gender/degree synonyms, and handles decorations such as `India (+91)`. Ties, disabled options, and uncertain partial matches require attention. Radios are grouped by form, name, and root. Checkboxes require an explicitly typed, saved boolean preference.

Immediately before each fill, the content script rechecks visibility, sensitivity, identity, connection, current values, and current options. It respects type and validity constraints, uses native prototype setters, dispatches bubbling/composed `input` and `change` events, and checks whether the website retained the value. Replaced elements and changed page URLs require another scan. Scan tokens are single-use after filling. No clicks or submit events are generated.

To add a standard profile field, add its definition to `src/schema.js`; settings and review discover it automatically. Pure matching tests should cover its aliases and any potential collisions.

## Privacy and security

- Only `activeTab`, `scripting`, and `storage` permissions. No host permissions, static content scripts, remote fonts, or remotely hosted code.
- All profile data and user-approved aliases stay in `chrome.storage.local`. This storage is **not necessarily encrypted**. Do not store secrets in custom fields.
- No telemetry, network calls, cloud synchronization, or remote logging in the extension.
- Scanning reads only field-identification metadata, option labels/values, and whether controls are occupied. Entered webpage values are not returned or persisted.
- Passwords, OTPs, CAPTCHA, payment/banking identifiers, uploads, hidden, disabled, and read-only fields are excluded. Common sensitive government-ID fields are also excluded.
- Terms, privacy, marketing, and declaration checkboxes are blocked even when manually mapped. Unsupported or unfamiliar consent language should always be reviewed; rule-based detection cannot understand every site's wording.
- No automatic form submission, security bypass, or automatic filling of subsequent pages.

## Build and test

Use Node.js 20.19+ (Node 22+ recommended) and npm. Development dependencies are only esbuild and Playwright; they are not runtime dependencies.

```powershell
npm ci
npm run build
npm test
npx playwright install chromium
npm run test:browser
```

Or run all checks after installing Chromium:

```powershell
npm run check
```

Test installed Chrome or Edge instead of the Playwright browser:

```powershell
$env:BROWSER_CHANNEL = 'chrome' # use 'msedge' for Microsoft Edge
npm run test:browser
Remove-Item Env:BROWSER_CHANNEL
```

For a custom test executable, set `BROWSER_EXECUTABLE` to its absolute path. Browser tests require a recent Chromium browser supporting the CDP Extensions domain and use `--enable-unsafe-extension-debugging` **only in their isolated temporary test profile**. They do not change your normal browser profile or permanently install the extension. Browser downloads/development dependency installation need internet; the built extension operates offline.

Tests load the actual `dist/manifest.json` as an unpacked extension and trigger its real toolbar action to grant `activeTab`, without adding test-only permissions. They cover profile persistence, previews, exclusions, manual mapping/learning, text/date/dropdown/radio/checkbox filling, controlled native setters, open shadow DOM, dynamic rescanning, duplicate labels, explicit overwrite, late user edits, stale/changed fields, invalid options/constraints, and deletion. Screenshots and a machine-readable report are written under `test-results/`. The controlled-input fixture simulates React's value tracker; it does not claim to test every version of React, Vue, or Angular.

### Verified delivery

On 15 December 2026, the build and all 16 unit tests passed. All nine integration checks passed against the unpacked extension in **Google Chrome 159.0.8154.58** and **Microsoft Edge 159.0.4402.55**. Both runs had no page runtime errors or external HTTP requests from the tested pages/extension UI. Reports are in `test-results/browser-report-chrome.json` and `test-results/browser-report-msedge.json` after running the suites. This verifies the local fixtures; it does not guarantee compatibility with every website.

## Known limitations

- Matching is a conservative local heuristic, not an AI service. Primarily English labels and a finite synonym dictionary are supported. Unusual labels, localized consent, and complex compound widgets require manual review or entry.
- Only native inputs, textareas, selects, radios, and checkboxes are supported. Custom comboboxes, contenteditable, closed shadow roots, canvas controls, and file uploads require manual entry.
- Browser-internal pages, the Chrome Web Store, and other restricted pages cannot be scanned. Cross-origin/sandboxed embedded forms may need to be opened in their own tab. No broader permissions are requested to work around those boundaries.
- Strict numeric/date/length/validation constraints and unmatched dropdown choices are reported for attention. Dates are saved as ISO `YYYY-MM-DD`; free-text date formats are not inferred. Phone prefixes are not split into multiple controls.
- Controlled frameworks that reject synthetic events or replace controls during filling may require another scan or manual entry. Framework events are dispatched; websites may still respond in site-specific ways.
- Multi-step forms require a fresh scan and approval for each step. Changes from another simultaneously open settings editor can overwrite an older profile edit; use one editor at a time.
- A browser popup closes when focus moves away. Unfilled review selections are temporary; saved profiles and learned aliases persist.
