# Bol Khata — Implementation Plan

## 1. Goal & Product Decisions

Build **Bol Khata**, a fully interactive, voice-first credit ledger (*udhaar khata*) web prototype for Indian shopkeepers, running entirely in the browser with React 19, TypeScript, Tailwind CSS v4, `react-router` (Data mode), and `lucide-react`, persisted to `localStorage` (`bolkhata.v1`).

### Confirmed Product & UX Decisions
1. **3-Way UI Language Toggle (`EN / हिं / ಕನ್ನಡ`):** Available in the Landing top bar, Mobile header, Desktop sidebar, and Settings (`uiLanguage: 'en' | 'hi' | 'kn'`). Spoken recognition (`SpeechRecognition`) and synthesis (`speechSynthesis`) run in `'kn-IN'` when Kannada is active and `'hi-IN'` when Hindi or English UI is active, using the Hindi and Kannada spoken templates from Section 7.10 while displaying large readable text in the reply banner.
2. **Demo Shop Default:** `"Try demo shop"` (on Landing and Login) seeds the **"Sri Lakshmi Stores"** sample dataset if the ledger is empty, sets `uiLanguage: 'en'` with `'hi-IN'` voice active (`हिं` and `ಕನ್ನಡ` one tap away), marks the session authenticated and onboarded, and opens `/app/home` directly.
3. **Voice + Always-Accessible Typed/Example Input:** Tapping the Mic starts live Web Speech API capture when supported by the browser, and the Voice Sheet (mobile) / Voice Assistant Panel (desktop) always includes a compact `"Type a command or tap an example"` input bar (governed by `settings.typedBox`, enabled by default) so every flow works seamlessly even in noisy environments or browsers without speech recognition.
4. **Walk-in Cash Sales:** Cash sales without a customer name (e.g., `"50 ka doodh cash"` or manual Cash sale with `"Walk-in"` selected) are recorded cleanly without requiring a `Customer` record (`customerId: undefined`, displayed as Walk-in Customer in the active UI language), updating Today's Sales while leaving customer credit balances untouched. Credit sales and payments strictly require customer resolution.
5. **Complete End-to-End Scope:** Deliver Stages A through F and all 17 click-through acceptance checklist flows in a single cohesive build.

---

## 2. Dependencies, Fonts & Design System

### Packages
- Install `react-router` and `lucide-react` via `pnpm add react-router lucide-react`.

### Typography & Tokens (`src/index.css`)
- Import Google Fonts (`Fraunces` 600/700, `DM Sans` 400/500/700, `Noto Sans Devanagari` 400/500/600/700, `Noto Sans Kannada` 400/500/600/700) at the top of `src/index.css` before `@import 'tailwindcss';`.
- Configure Tailwind v4 `@theme` design tokens:
  - Colors: `ink` (`#1B1F3B`), `ink-2` (`#2A3060`), `paper` (`#FBF6EC`), `white` (`#FFFFFF`), `gold` (`#E8A317` — always paired with `#1B1F3B` text), `chili` (`#C8553D`), `green` (`#2E7D5B`), `mist` (`#E6DDCB`), `text-muted` (`#5B5F7A`).
  - Font stacks: `--font-display` (`'Fraunces'`, Devanagari/Kannada fallbacks, serif) for headings and all rupee figures; `--font-sans` (`'DM Sans'`, `'Noto Sans Devanagari'`, `'Noto Sans Kannada'`, sans-serif) for body and UI.
  - Radii & shadows: `12px` inputs/chips, `20px` cards, `28px` sheets, `9999px` buttons/pills, soft card shadow `0 2px 8px rgba(27,31,59,0.08)`.
- **Global Text Size Scaling:** Apply `data-text-size="normal|large|xl"` on `<html>` (`16px` / `18px` / `20px` root scaling) so `rem`-based typography scales across the entire app while preserving layout integrity.
- **Motion & Value Highlight:** Subtle `200ms ease` sheet/card transitions, listening pulse ring on `MicButton`, and a `<ValueHighlight value={...}>` wrapper that flashes a soft gold highlight (`rgba(232,163,23,0.28)` fading out over `900ms`) whenever a computed KPI or balance changes.

### Reusable UI Component Kit (`src/components/ui/`)
- `Button` (`primary`, `secondary`, `ghost`, `destructive`; min `56px` height for primary CTAs, `44px` minimum touch target everywhere else, visible focus rings).
- `MicButton` (`idle`, `listening`, `thinking`, `speaking` states with accessible labels and tap-to-stop / tap-to-interrupt behavior).
- `Card`, `KpiCard`, `EmptyStateCard`, `SkeletonCard`.
- `CustomerAvatar` (deterministic warm background tint + 1–2 initials across Latin/Devanagari/Kannada).
- `Badge` (`Overdue` in `chili` with icon/label so status never relies on color alone, `Advance` in `green`, `New` in `gold`, `Rules` parser badge) and `FilterChip`.
- `ResponsiveSheet` (renders as a `28px`-radius bottom sheet on `<1024px` and a centered modal or right-side drawer on `>=1024px`, keyboard `Escape` dismissible).
- `PhoneInput` (`+91` fixed prefix, 10-digit numeric validation starting with `6-9`, inline `"Say your number"` voice button), `OtpInput` (6 boxes, auto-advance, backspace navigation, paste support), `SearchInputWithMic`, `NumberPad` (for tap-based sale/payment entry), `SegmentedControl`, `Toggle`, `ProgressSteps`.
- `BarChart` (dual-bar daily Sales vs Collections for 7/30 days), `StackedAgingBar` (`0-30`, `31-60`, `61+` days with legend and rupee breakdown), `AudioLevelMeter` (Web Audio `AnalyserNode` when mic stream is active, graceful animated meter during simulated utterances).
- `ToastProvider` (4-second auto-dismiss toasts with 1-tap `Undo` action where applicable).

---

## 3. Architecture & Data Modules

Code is cleanly separated into domain, storage, i18n, and voice modules so a production backend, STT, LLM, and WhatsApp integration could replace simulated adapters without touching UI components:

```text
src/
  types/
    ledger.ts            # Domain models, intents, pending actions, dev trace types
  lib/
    money.ts             # Integer paise conversions & Indian ₹1,23,456 formatting
    transliterate.ts     # Cross-script Devanagari/Kannada -> phonetic Latin + fuzzy edit distance
    ledgerEngine.ts      # Pure append-only balances, FIFO overdue/aging, KPIs, CSV/JSON export
    seedData.ts          # Relative-timestamp "Sri Lakshmi Stores" sample customers & events
    storage.ts           # localStorage ('bolkhata.v1') read/write, session & onboarding memory
  i18n/
    translations.ts      # Complete EN, HI, KN UI strings, Section 7.10 voice templates, examples
    useTranslation.ts    # Hook returning t(), formatDate(), voiceLocale, and language switcher
  voice/
    speechCapture.ts     # Web Speech API wrapper (hi-IN / kn-IN), silence timer, digit parser
    speechOutput.ts      # speechSynthesis wrapper, missing-voice detector, rate & interrupt control
    spokenNumbers.ts     # Multi-script Hindi, Kannada & English spoken number word parser
    ruleParser.ts        # Deterministic rule-based NLU -> structured ParsedIntent
    dialogueController.ts# Stateful validator, disambiguation, warnings, pending entry & dev trace
  state/
    LedgerContext.tsx    # Central React store connecting storage, ledgerEngine, and voice pipeline
  components/
    ui/                  # Reusable design system primitives
    layout/              # AppShell, MobileHeader, BottomNav, DesktopSidebar, CoachMarks
    voice/               # VoiceAssistantSurface (shared by mobile sheet & desktop right panel),
                         # UnderstandingCard, EditPendingSheet, DevPanel
  pages/
    LandingPage.tsx      # Public marketing page + drawn animated SVG phone mockup
    LoginPage.tsx        # Step 1 Phone (+91 + voice digits) -> Step 2 6-digit OTP
    OnboardingPage.tsx   # 4-step wizard (Language, Shop, Mic check, Sample vs Empty data)
    HomePage.tsx         # 11-section live dashboard + coach-mark tour
    CustomersPage.tsx    # Cross-script search, filters, sort, Add Customer sheet
    CustomerDetailPage.tsx # Balance, FIFO aging, Record sale/payment/write-off, Remind, Edit, History
    ActivityPage.tsx     # Chronological ledger feed, filters, linked-event detail sheet, CSV export
    RemindPage.tsx       # Overdue list, WhatsApp reminder composer, wa.me launcher, Remind All wizard
    MorePage.tsx         # Hub for Insights, Settings, Help, Export/Import, Log out
    InsightsPage.tsx     # 7/30d sales vs collections, sortable customer aging table, slowest payers
    SettingsPage.tsx     # Profile, Language, Voice, Text size, Data backup/import/RESET, Privacy
    LegalPage.tsx        # Concise prototype Privacy & Terms pages
  routes.tsx             # createBrowserRouter configuration with auth & onboarding guards
  App.tsx                # Providers + RouterProvider
```

### Data Model & Deterministic Ledger Rules (`src/lib/ledgerEngine.ts`)
- **Integer Paise:** Every monetary value is stored as integer paise (`₹180` = `18000`). Display uses Indian grouping (`₹1,23,456`); negative customer balances render as `"Advance ₹200"` (localized).
- **Append-Only `Event`:**
  - `type`: `'sale' | 'payment' | 'adjustment' | 'reversal' | 'writeoff'`
  - `deltaPaise`:
    - Credit sale: `+amountPaise`
    - Cash sale: `0` (contributes to `Sales` KPI, zero effect on credit balance; `customerId` optional for walk-in cash sales)
    - Payment received: `-amountPaise`
    - Write-off: `-amountPaise` (reduces balance, excluded from `Collections` KPI)
    - Adjustment (credit sale edits after commit): `newAmountPaise - currentEffectiveAmountPaise`, referencing `targetEventId`
    - Reversal (Undo): `-effectiveDeltaPaise` of `targetEventId`
  - **Part-Payment Sales:** `"Ramesh ko 500 ka saman, 200 diye, baaki udhaar"` commits two events sharing a `groupId`: a credit `sale` of `50000` paise (`+50000`) and a `payment` of `20000` paise (`-20000`), net `+30000` paise (`₹300`).
  - **Undo:** Finds the newest non-reversed `sale`, `payment`, or `adjustment` (and if it has a `groupId`, reverses all non-reversed events in that `groupId` together). Reversed events appear struck through and can never be reversed a second time.
- **FIFO Overdue & Aging Calculation:**
  - For a customer, collect all non-reversed credit `sale` events in chronological order, applying any linked `adjustment` deltas to compute each credit sale's effective amount.
  - Sum total credits to apply against debt = all non-reversed `payment` + `writeoff` amounts (plus any prior negative-balance advance).
  - Drain credits from the oldest credit sale forward (FIFO).
  - Remaining unpaid slices are bucketed by `(now - sale.ts)` in local days: `0–30 days`, `31–60 days`, and `61+ days`.
  - `overduePaise` = sum of unpaid slices strictly older than `30` days (`31–60` + `61+`). `oldestOverdueDays` = age in days of the oldest unpaid slice `> 30` days.
  - Customers with `balance <= 0` have `0` overdue; negative balances are aggregated under **Advance Held**.
- **Seed Dataset (`"Sri Lakshmi Stores"`):**
  - **Ramesh** (`रमेश`, `ರಮೇಶ್`, `hi`): Credit ₹400 (3d ago) -> Balance **₹400**.
  - **Rakesh** (`राकेश`, `ರಾಕೇಶ್`, `hi`): Credit ₹120 (2d ago) -> Balance **₹120**.
  - **Suresh** (`सुरेश`, `ಸುರೇಶ್`, `hi`): Credit ₹1,200 (45d ago) + Credit ₹650 (10d ago) -> Balance **₹1,850** (**₹1,200 overdue**, 45 days).
  - **Mohan** (`मोहन`, `ಮೋಹನ್`, `hi`): Credit ₹300 (15d ago) + Payment ₹300 (5d ago) -> Balance **₹0**.
  - **Lakshmi** (`लक्ष्मी`, `ಲಕ್ಷ್ಮಿ`, `kn`): Credit ₹900 (40d ago) + Payment ₹200 (20d ago) -> Balance **₹700** (**₹700 overdue**, 40 days via FIFO).
  - Plus 2 walk-in/named **cash sales dated today** (e.g., ₹80 milk & bread, ₹140 tea & snacks) and recent activity across the past 6 days so Today's Sales and the 7-day chart are immediately populated without altering the 5 seed customer balances.
- **Persistence (`bolkhata.v1`):** Stores `{ customers, events, reminderLogs, settings, user, onboardedPhones, tourCompleted }`. Logging out clears `user` (returning to `/`) while retaining ledger data and `onboardedPhones` so logging back in restores the shop and skips onboarding for returning numbers. Pending voice entries and Developer Panel traces are never written to `localStorage`.

---

## 4. Voice Assistant & Rule-Based Understanding Pipeline

### 4.1 Speech Capture & Spoken Output
- **Capture (`speechCapture.ts`):** Wraps `SpeechRecognition || webkitSpeechRecognition` with `continuous: true`, `interimResults: true`, and `lang` set to `'kn-IN'` (when Kannada is active) or `'hi-IN'` (when Hindi or English UI is active). Auto-stops after `1.5s` of silence following speech, rejects empty/single-character noise (`unclear_audio`), and falls back smoothly to the inline typed command box + example phrase chips when unavailable or denied.
- **Simulated Voice (`Try saying`, Help sheet, Example chips):** Plays the `Listening...` pulse + level meter animation for `~900ms` while streaming the phrase into the transcript, transitions briefly through `Thinking...` (`~500ms`), and enters the exact same parser + validation pipeline as live speech.
- **Spoken Replies (`speechOutput.ts`):** Speaks Section 7.10 Hindi/Kannada strings via `speechSynthesis` (at `settings.speechRate`, slowed by `0.85x` for unusual-amount warnings) while simultaneously rendering the reply in a high-contrast banner. Detects missing `hi-IN`/`kn-IN` synthesis voices on the device and displays a subtle non-blocking `"Voice not installed on this device"` note. Tapping the mic while speaking cancels synthesis immediately.
- **Turn-Taking:** Whenever the assistant asks a follow-up question (confirmation, `"Ramesh or Rakesh?"`, missing amount/customer, new customer prompt) after a real mic utterance, it automatically re-opens listening for up to `6s`; if silent, it stops cleanly and leaves the large tap buttons (`Yes` / `No` / candidate chips) on screen.

### 4.2 Multi-Script Parser (`spokenNumbers.ts` & `ruleParser.ts`)
- **Spoken Number Parser:** Converts digits (`180`, `₹1,200`) and spoken number words in Latin, Devanagari, and Kannada scripts—including Hindi (`ek`..`nau`, tens `das`..`nabbe`, teens/compounds, `sau`, `hazaar`, `dedh sau` = 150, `dhai sau` = 250, e.g., `"do sau assi"` -> `280`) and Kannada (`ondu`..`ombattu`, `hattu`..`ombattu hattu`, `nooru`, `innooru`, `munnooru`, `ainooru`, `saavira`, plus Kannada script equivalents). Distinguishes item quantities (`"do kilo atta"`, `"ek Maggi"`) from the rupee amount (`"180 rupaye"` / `"180 ka"` / trailing standalone amount).
- **Cross-Script Customer Matching (`transliterate.ts`):** Normalizes Devanagari and Kannada characters to phonetic Latin stems (stripping halants/vowel length variances) and computes normalized edit similarity against all `customer.name` and `customer.aliases`:
  - 1 high-confidence match -> `exact` (or `similar` if minor typo, flagged on chip).
  - >=2 close matches within threshold (e.g., `"Rake ko 100 udhaar"` matching both **Ramesh** and **Rakesh**) -> triggers `ask_pick` (`"Ramesh या Rakesh?"`) with tappable customer chips and voice answer support.
  - Extracted unknown name (e.g., `"Anil ko 200 udhaar"`) -> triggers `ask_new_customer` (`"नया ग्राहक Anil? जोड़ दूँ?"`), creating Anil on confirmation and immediately staging/continuing the ₹200 credit sale.
- **Supported Intents & Commands:**
  - Transactions (staged in `PendingAction` — never saved without confirmation):
    1. Credit sale (`"Ramesh ko do kilo atta aur ek Maggi, 180 rupaye udhaar"`)
    2. Cash sale (`"Mohan ko 50 ka doodh, cash"`, plus unnamed walk-in `"50 ka doodh cash"`)
    3. Part-payment sale (`"Ramesh ko 500 ka saman, 200 diye, baaki udhaar"`)
    4. Payment received (`"Ramesh ne 100 rupaye diye"`, plus full settlement `"Suresh ne poora chuka diya"`)
    5. Correction while pending (`"Nahi nahi, chawal teen kilo kar do"`, `"180 nahi 220 kar do"`, `"Ramesh nahi Rakesh"`) — mutates the pending entry and re-reads it; if nothing is pending, stages a pending `adjustment` against the latest committed credit sale.
    6. Undo (`"Pichla entry cancel kar"`) — stages a confirmation to reverse the latest undoable event/group.
    7. Add customer (`"Naya customer Anil jodo"`).
  - Instant Read-Only Queries & Navigation (execute immediately with spoken + card response):
    8. Customer balance (`"Ramesh ka kitna baaki hai?"`)
    9. Today's summary (`"Aaj ka total kitna hua?"`)
    10. Top dues (`"Sabse zyada udhaar kisne liya?"`)
    11. Total outstanding (`"Kul kitna baaki hai?"`)
    12. Who to remind (`"Kisko yaad dilana hai?"` — speaks summary and navigates to `/app/remind`)
    13. Customer history / open customer (`"Ramesh ka account dikhao"` — navigates to `/app/customers/:id`)
    14. Prepare reminder (`"Suresh ko yaad dilao"` — opens Suresh's reminder draft sheet)
    15. Navigation (`"Activity dikhao"`, `"Settings kholo"`), Switch language (`"Kannada mein badlo"`, `"Hindi mein kar do"`), Help, Repeat last reply, Stop.
    16. Unrecognized speech -> never guesses; speaks `not_understood` and displays 2 tappable example phrases.

### 4.3 Validation & Guardrails (`dialogueController.ts`)
- **Overdue Heads-Up:** When staging a credit sale for a customer with `overduePaise > 0`, displays an amber/chili heads-up banner on the Understanding Card and prepends `overdue_heads_up` to the spoken confirmation.
- **Unusual Amount:** Amount `> ₹10,000` OR (`customerCreditSaleCount >= 3` and `amount > 10 * avgCreditSale`) -> displays prominent warning banner, speaks `unusual_amount`, and requires explicit confirmation.
- **Duplicate Detection:** Same `customerId`, `amountPaise`, and `type` committed within the last `10 minutes` -> displays and speaks `duplicate_warning`.
- **Overpayment Check:** Payment `amountPaise > currentPositiveBalance` -> displays and speaks `overpayment` (`"Treat excess as advance?"`).
- **Missing Fields:** Prompts solely for what is missing (`ask_amount` or `ask_customer`) and merges the user's spoken/tapped answer into the draft intent.
- **Unclear Confirmation:** If awaiting Yes/No and the user utters an unrecognized non-correction phrase, re-asks once; on a second unclear utterance, discards the pending entry (`discarded`). Saying `"haan"` with nothing pending is silently/politely ignored.
- **Developer Panel:** Optional collapsible drawer (toggled in Settings) displaying the last 20 utterances in memory: raw transcript, parsed intent JSON, validation flags, staged pending object, and committed event IDs.

---

## 5. Screens & Flows Specification

### 5.1 Routing & Layout (`src/routes.tsx`, `src/components/layout/`)
- Routes via `createBrowserRouter` (using `basename: import.meta.env.BASE_URL`):
  - `/` -> `LandingPage`
  - `/login` -> `LoginPage`
  - `/onboarding` -> `OnboardingPage` (redirects to `/login` if no session)
  - `/privacy`, `/terms` -> `LegalPage`
  - `/app` -> `AppShell` (redirects unauthenticated to `/login`, `!user.onboarded` to `/onboarding`):
    - `/app/home`, `/app/customers`, `/app/customers/:id`, `/app/activity`, `/app/remind`, `/app/more`, `/app/insights`, `/app/settings`.
- **Responsive Breakpoints:**
  - `<768px` (Mobile) & `768–1023px` (Tablet, centered `max-w-[640px]`): Top bar (Shop name, today's date, `EN / हिं / ಕನ್ನಡ` toggle, online/offline indicator), 5-tab Bottom Navigation (`Home`, `Customers`, `Activity`, `Remind`, `More`), and a centered floating `MicButton` above the bottom bar that opens the **Voice Sheet** (`ResponsiveSheet`).
  - `>=1024px` (Desktop): Left Sidebar (`240px`, wordmark, 5 tabs, `EN / हिं / ಕನ್ನಡ` segmented switcher, shop summary + Log out), fluid 12-column Main Content area, and a fixed Right **Voice Assistant Panel** (`380px`) permanently housing the Mic, level meter, reply banner, Understanding Card, typed/example bar, trust cue, and optional Dev Panel.

### 5.2 Public & Onboarding Screens
- **Landing (`/`):** Top bar (`Bol Khata` in Fraunces, `हिंदी / ಕನ್ನಡ / English` switcher, `Log in`), Hero with localized headline (`"Speak the sale. Say haan. It's in the ledger."` / Hindi / Kannada), `"Get started"` + `"Try demo shop"` CTAs, custom animated SVG phone illustration cycling through soundwave -> `"Ramesh ko 180 ka udhaar"` -> `"Haan"` check -> updated rupee balance, 3 Benefit cards, 4-step How It Works strip, Trust strip, and Footer with prototype privacy note + Privacy/Terms links.
- **Login (`/login`):**
  - Step 1: `+91` 10-digit phone field (`56px` height) with `"Say your number"` mic button (parses spoken Hindi/Kannada/English digits), validation (`^[6-9]\d{9}$`), `"Send OTP"`, and `"Continue as demo shop"`.
  - Step 2: Masked phone subtitle (`+91 98XXX XXX12`), 6 OTP boxes, helper badge `"Prototype: use any 6 digits"`, 30s resend timer, `"Change number"`, brief check animation on submit -> routes to `/app/home` if phone is in `onboardedPhones`, else `/onboarding`.
- **Onboarding (`/onboarding`):** 4-step wizard with progress dots, Back/Next, and bilingual English sub-labels on key actions:
  - Step 1 (Language): Large cards for **हिन्दी / Hinglish** (with quick toggle between Hinglish/English labels or full Devanagari labels) and **ಕನ್ನಡ**, showing sample spoken commands and updating UI language live.
  - Step 2 (Your Shop): Shop name (required, placeholder `"Sri Lakshmi Stores"`, optional inline mic), Owner name, Shop type chips (`Kirana`, `Vegetables`, `Tea stall`, `Tailor`, `Other`), optional `UPI ID`.
  - Step 3 (Microphone Check): Privacy note, `"Allow microphone"` button, interactive `"Say: namaste"` test card with live level meter, transcript readout, and green `"Microphone works"` or graceful browser-unavailable notice + `"Skip for now"`.
  - Step 4 (Start): Cards for **Start with sample data** (recommended, 5 customers) vs **Start empty**, 4 localized `"What you can say"` phrases, and `"Open my ledger"` -> launches `/app/home` with a dismissible **3-step Coach-Mark Tour** highlighting (1) Mic button, (2) Pending confirmation area, and (3) Navigation tabs.

### 5.3 Core App Screens
- **Home (`/app/home`):**
  - Greeting row (`"Namaste, {ownerName}"` + date), **Daily Brief card** with `Play` button speaking overdue count, total outstanding, and yesterday's/recent collections, conditional **Pending Entry card** (avatar, items, large Fraunces rupee amount, Credit/Cash/Part-payment breakdown, overdue/warning banners, `Yes` / `No` / `Edit`), **2x2 KPI Grid** (Total Outstanding -> Customers `Has dues`; Overdue -> `Remind`; Today's Sales with credit/cash split; Today's Collections with payment count), **Who to Remind** (top 3 overdue with age + 1-tap WhatsApp draft trigger + `See all`), **Top Dues** (top 5 horizontal bars + Overdue badge), **Dues by Age** stacked bar (`0-30`, `31-60`, `61+` -> Customers `Overdue`), **Last 7 Days** dual bar chart, **Recent Activity** (last 8 events, struck-through reversals, 1-tap `Undo` on newest undoable item), **Try Saying** card (4 localized tappable phrases — including Acceptance #4 `"Ramesh ko do kilo chawal aur ek tel packet, 250 rupaye udhaar"`), conditional **Advance Note**, and friendly **Empty State** when ledger has 0 customers/events (`Add sample data` / `Add a customer`). Also speaks Daily Brief automatically on session open if `settings.dailyBriefOnOpen` is enabled.
- **Customers (`/app/customers` & `/app/customers/:id`):**
  - Sticky cross-script search with mic (`"रमेश"`, `"Ramesh"`, `"ರಮೇಶ್"` all match), Sort (`Balance`, `Recent`, `Name`), Filter chips (`All`, `Has dues`, `Overdue`, `Advance`, `Zero balance`), and `Add Customer` sheet (`name`, `+91 phone`, `reminder language`).
  - Customer Detail: Big Fraunces balance (or Advance), overdue amount + oldest unpaid age, last payment summary, customer FIFO aging bar, action buttons: **Record sale** & **Record payment** (opens a tap sheet with NumberPad, Credit/Cash toggle, items input, OR 1-tap `"Speak for {name}"` pre-selecting the customer in the Voice Assistant -> still stages confirmation or confirms clearly), **Remind** (opens reminder draft), **Edit** (name, phone, reminder language, comma-separated aliases, plus a **Write off balance** secondary action with confirmation so write-offs are also reachable by tap). Full chronological customer history below.
- **Activity (`/app/activity`):**
  - Chronological event feed with signed rupee impacts (`green` payments, `ink` credit/cash sales, `chili` write-offs) and status pills (`Reversed`, `Adjusted`).
  - Filters: Type chips (`All`, `Sales`, `Payments`, `Adjustments`, `Reversals`), Customer selector, Date range (`Today`, `7 days`, `30 days`, `All`), and text search by customer or item name.
  - Row tap opens **Event Detail Sheet** showing spoken transcript (if `keepTranscripts` was on), items, timestamps, and clickable links between original, adjustment, and reversal events, plus an **Adjust amount** tap option for non-reversed credit sales.
  - `Undo` button on the latest undoable event + **Export CSV** button downloading a UTF-8 BOM `.csv` file of the filtered feed.
- **Remind (`/app/remind`):**
  - Consent banner (`"Reminders are sent by you, from your own WhatsApp. Bol Khata never sends anything automatically."`), sort toggle (`By amount` / `By age`), overdue customer rows showing overdue rupees, oldest unpaid days, and `"Reminded X ago"` from `reminderLogs`.
  - **Reminder Draft Sheet:** Pre-filled with the Hindi or Kannada template from Section 6.4 in the customer's preferred language, editable textarea, automatic UPI payment line (`upi://pay?pa=...` / readable UPI ID) when `settings.upiId` is configured, and 4 actions: **WhatsApp** (opens `https://wa.me/91<phone>?text=...` or `https://wa.me/?text=...` in `_blank`), **Copy** (clipboard + toast), **Play aloud** (`speechSynthesis`), and **Mark as sent** (appends `ReminderLog`, updates `"Reminded just now"`).
  - **Remind All:** Step-by-step queue modal/sheet (`1 of N`, `Next` / `Skip`) cycling through all overdue customers.
- **More, Insights, Settings & Help:**
  - **More (`/app/more`):** Clean navigation cards to Insights, Settings, Help (`"What can I say?"` sheet), Export JSON, Import JSON, and Log out.
  - **Insights (`/app/insights`):** `7 days` / `30 days` toggle for daily Sales & Collections chart, sortable per-customer Aging Report table (`0-30`, `31-60`, `61+`, Total), Top Customers by total credit extended, and **Slowest Payers** (computed average FIFO repayment days).
  - **Settings (`/app/settings`):**
    - Profile (`ownerName`, `shopName`, `shopType`, `upiId`, read-only `phone`).
    - Language (`EN / हिं / ಕನ್ನಡ`).
    - Voice (`speakReplies`, `speechRate` slider `0.75x–1.25x`, `dailyBriefOnOpen`, `fastMode` toggle on by default, `textSize` Normal/Large/XL, `devPanel` toggle, `typedBox` toggle).
    - Data: **Export JSON**, **Import JSON** (parses & validates schema, shows customer/event count preview modal before replacing), **Export CSV**, **Load sample data**, and **Reset all data** (requires typing `"RESET"`).
    - Privacy note + `keepTranscripts` toggle (off by default) + About (`v1.0.0 Prototype`).
  - **Help Sheet:** Grouped tappable phrases in the active language (`Record a sale`, `Record a payment`, `Corrections & undo`, `Questions`, `Reminders`, `Navigation`) showing expected behavior and running live in the Voice Assistant when tapped.

---

## 6. Verification Plan

1. **Build & Type Safety:** Run `pnpm build` to verify TypeScript compilation (`tsc`) and Vite production bundling complete with zero errors.
2. **Deterministic Logic Checks:** Verify seed customer balances and FIFO overdue math match Section 8 (`Suresh` = ₹1,850 total / ₹1,200 overdue; `Lakshmi` = ₹700 total / ₹700 overdue; `Mohan` = ₹0; `Ramesh` = ₹400; `Rakesh` = ₹120) and verify cross-script search/voice matching (`"रमेश"`, `"Ramesh"`, `"ರಮೇಶ್"`, `"Rake"`), multi-word spoken numbers (`"do sau pachas"`, `"eradu nooru"`), part-payment `groupId` undo, and JSON/CSV export/import round-tripping.
3. **17-Point Acceptance Walkthrough:** Ensure every route, guard, language switch (`EN / हिं / ಕನ್ನಡ`), responsive breakpoint (mobile bottom nav + floating mic vs desktop 3-column layout with persistent right Voice Assistant panel), coach-mark tour, WhatsApp `wa.me` link builder, and fallback typed/example voice pipeline works end to end without placeholder screens or dead controls.
