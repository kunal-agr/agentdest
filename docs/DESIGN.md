# AgentDest — Design System

> Product UI specification for Next.js + Tailwind CSS. English-only interface. Responsive from 360px upward.

## Design Direction

**Option A — Night Shift:** near-black workspace, acid-lime action color, compact task surfaces, editorial typography. Energetic and focused; strongest fit for the supplied visual references without copying their layouts.

**Option B — Paper Trail:** warm paper background, ink typography, muted olive accents, thin rules and document-like task rows. Calm and understated, but less distinctive for an AI-first product.

**Recommended: Option A — Night Shift.** Use the dark theme as the primary product identity and provide a carefully tuned light theme for preference/accessibility. Default follows system preference (`FR-UI-009`), and the user can switch manually. Lime is reserved for actions, active states and meaningful progress — not decoration.

## 1. Design Principles

- Make task management feel focused, fast and deliberate; the interface should get out of the user's way.
- Use strong contrast, restrained color and clear hierarchy instead of decorative effects.
- Classic mode is predictable and scannable; Agent mode is conversational but operationally transparent.
- Show what the AI is doing, what changed and what still needs user approval.
- Prefer useful density and clear grouping over oversized cards, empty space or dashboard decoration.
- The product must feel like a crafted productivity tool, not a generic AI template.

## 2. Design Tokens

### 2.1 Color

Use semantic tokens only in components. Do not hard-code hex values in component styles.

```css
:root {
  color-scheme: light;
  --bg: #F4F5F0;
  --surface: #FFFFFF;
  --surface-raised: #FFFFFF;
  --surface-subtle: #EAECE5;
  --border: #D9DDD2;
  --border-strong: #B9C0B1;
  --text: #171A16;
  --text-muted: #626A5F;
  --text-subtle: #858D80;
  --primary: #B9F34A;
  --primary-hover: #A7E637;
  --primary-pressed: #91CC28;
  --primary-ink: #18200D;
  --success: #287A4B;
  --success-bg: #E7F5EB;
  --warning: #94610B;
  --warning-bg: #FFF3D8;
  --danger: #C33D3D;
  --danger-bg: #FCEAEA;
  --info: #376A8A;
  --focus: #6D9E16;
  --priority-low: #7C9B9A;
  --priority-medium: #D69A32;
  --priority-high: #D65B4A;
  --overdue: #C33D3D;
  --overlay: rgb(15 18 13 / 48%);
}

[data-theme="dark"] {
  color-scheme: dark;
  --bg: #0D0F0D;
  --surface: #171A17;
  --surface-raised: #20241F;
  --surface-subtle: #111411;
  --border: #2C322B;
  --border-strong: #414A3D;
  --text: #F0F3EA;
  --text-muted: #A0A89A;
  --text-subtle: #737D6D;
  --primary: #C8F45A;
  --primary-hover: #D5FF70;
  --primary-pressed: #A9D83D;
  --primary-ink: #151B0C;
  --success: #79D69A;
  --success-bg: #1B3022;
  --warning: #F0C36A;
  --warning-bg: #342A18;
  --danger: #FF7777;
  --danger-bg: #351D1D;
  --info: #83B9D9;
  --focus: #C8F45A;
  --priority-low: #8DB5B0;
  --priority-medium: #E9B657;
  --priority-high: #FF806B;
  --overdue: #FF7777;
  --overlay: rgb(0 0 0 / 68%);
}
```

**Color usage**

- `bg` is the application canvas; `surface` is for primary panels and inputs; `surface-raised` is for menus, popovers and elevated dialogs.
- `primary` is for the main CTA, selected mode indicator, active navigation and small progress accents. Do not use it as a large page background.
- Priority and status colors must always be paired with text or an icon; never communicate meaning by color alone.
- Overdue tasks use danger text/icon plus a short `Overdue` label. Do not paint the entire task row red.

### 2.2 Tailwind Setup

Wire the CSS variables above into the Tailwind version installed in Phase 0 (Tailwind v4 uses CSS-based `@theme` configuration rather than `tailwind.config.js`). Do not hard-code a v3 config file.

Semantic token names to expose:

- **Colors:** `app` (`--bg`), `surface` (`--surface`), `raised` (`--surface-raised`), `subtle` (`--surface-subtle`), `line` (`--border`), `line-strong` (`--border-strong`), `ink` (`--text`), `muted` (`--text-muted`), `faint` (`--text-subtle`), `lime` (`--primary`), `lime-hover` (`--primary-hover`), `lime-ink` (`--primary-ink`), `success`, `warning`, `danger`, `info`, `overdue`, `priority-low`, `priority-medium`, `priority-high`.
- **Font families:** `sans` (`Inter`), `display` (`Manrope`), `mono` (`JetBrains Mono`).
- **Radii:** `xs` `5px`, `sm` `8px`, `md` `12px`, `lg` `16px`, `xl` `20px`, `pill` `999px`.
- **Shadows:** `panel` (`0 8px 28px rgb(0 0 0 / 0.08)`), `dialog` (`0 20px 60px rgb(0 0 0 / 0.22)`).
- **Motion:** `fast` `120ms`, `normal` `180ms`, `slow` `260ms`, easing `cubic-bezier(0.2, 0.8, 0.2, 1)`.

### 2.3 Typography

- **Primary UI:** Inter. **Display/headings:** Manrope. **Technical metadata/tool arguments:** JetBrains Mono.
- Load variable font files where possible; avoid synthetic bold.
- Type scale: `text-xs` 12/16, `text-sm` 14/20, `text-base` 16/24, `text-lg` 18/26, `text-xl` 20/28, `text-2xl` 24/32, `text-3xl` 30/36, `text-4xl` 36/42.
- Body defaults to 14px on desktop and 14px on mobile; task titles 14–16px, page title 24–30px.
- Use weight 400 for body, 500 for labels, 600 for titles, 700 sparingly for page headings.
- Avoid all-caps paragraphs. Uppercase is allowed for tiny section labels (12px, 600, letter-spacing 0.06em).

### 2.4 Spacing, Radius, Shadow and Motion

- Spacing scale: `1=4px`, `2=8px`, `3=12px`, `4=16px`, `5=20px`, `6=24px`, `8=32px`, `10=40px`, `12=48px`, `16=64px`.
- Use 4px increments. Standard page padding: 32px desktop, 20px tablet, 16px mobile.
- Radius: `rounded-xs` 5px for tiny controls; `rounded-sm` 8px for inputs/buttons; `rounded-md` 12px for task rows; `rounded-lg` 16px for panels; `rounded-xl` 20px only for major shell areas; `rounded-full` for avatars and pills.
- Shadows are rare: use `shadow-panel` only for popovers/dialogs on light backgrounds; use borders for normal separation.
- Motion: 120ms for hover/press, 180ms for state transitions, 260ms for drawers/dialogs. Easing `cubic-bezier(0.2, 0.8, 0.2, 1)`.
- Animate opacity/transform only. No bouncing, springy overshoot or animated gradients.

## 3. Layout and Navigation

### 3.1 Application Shell (v1)

v1 is a single-page application with one top header and no sidebar navigation rail.

- **Top header height `64px`:** logo/wordmark on the left; **Classic / Agent** mode toggle, theme control, and user avatar menu on the right.
- **Main content area:** fills remaining height below header with max content width `1120px`, centered, with consistent 32px desktop / 16px mobile gutter.
- **One mode visible at a time** (Classic task workspace or Agent chat workspace). Activity is not in v1 (it maps later to `TracePanel` in Phase 6).
- Background is `bg`; sections are separated by whitespace and subtle borders, not nested cards.

### 3.2 Classic / Agent Toggle

- Desktop control height 40px, padding 4px, width around 220px; mobile width 100%, max 260px.
- Two equal segments: `Classic` with `ListTodo` icon and `Agent` with `MessageSquare` icon.
- Track: `surface-subtle`, 1px `border`, 10px radius. Selected segment: `surface-raised`, 1px border; lime 3px bottom marker or lime icon. Do not use a huge lime capsule.
- Switching modes preserves the current task context and filters where possible. Switching back to Classic revalidates the task list so changes made by the agent show up. Announce mode change to screen readers.
- Selected mode uses `aria-pressed="true"`; keyboard: left/right arrows, Enter/Space.

### 3.3 Responsive Behaviour

- At 1024px and below, content max width becomes fluid.
- At 768px and below, keep the compact top header (logo, toggle, theme control, avatar menu). There is no bottom navigation bar in v1.
- At 360px, no horizontal page scrolling. Stack toolbar controls, allow filters to horizontally scroll, and make forms full width.
- Conversation sidebar becomes a slide-over drawer on mobile.
- Keep primary actions reachable with one thumb; respect safe-area insets.

## 4. Component Specifications

All controls need default, hover, focus-visible, active/pressed and disabled states. Disabled controls use muted text and reduced contrast but remain legible; never communicate disabled state by opacity alone.

### 4.1 TaskItem

- Height: 64–76px depending on metadata; full-width row, 12px radius, 12px vertical / 14px horizontal padding.
- Default: transparent or `surface`; 1px `border`; checkbox 18px; title 14px/20, metadata 12px/16.
- Layout: checkbox, title + optional due date, priority indicator, overflow menu. Keep title as the visual anchor.
- Hover: `surface-raised`, border becomes `line-strong`; show overflow button. Focus: 2px focus ring with 2px offset. Active: subtle `surface-subtle`.
- Completed: title muted with line-through; retain readable metadata. Overdue: danger icon + `Overdue` label.
- Priority labels: Low/Medium/High with small dot and text; do not rely on dot alone.
- Disabled: no hover affordance, muted content, checkbox not interactive.
- Mobile: wrap metadata beneath title; keep checkbox and overflow target at least 40×40px.

### 4.2 TaskForm

- Use a compact inline form for quick add and a structured dialog/sheet for full create/edit.
- Inputs height 44px, 12px horizontal padding, 8px radius, 1px border. Labels 12px/16, 500; help text 12px.
- Fields: task title (required), description/notes, due date/time, priority, status.
- Default: surface background. Hover: stronger border. Focus: 2px focus ring. Active: standard input caret/selection. Disabled: muted fill and no pointer affordance.
- Submit button is lime with dark ink; secondary action is neutral outlined. Validation appears beside the field and in an error summary when needed.
- Do not put every field in a separate card. Group related fields with spacing and dividers.

### 4.3 TaskFilters, Search and Sort

- Filters: status, priority, due date. Use 32–36px chips/buttons, 8px radius, 8px horizontal padding.
- Default chip: subtle surface + muted text; hover: raised surface; selected: lime-tinted background (`color-mix(in srgb, var(--primary) 16%, var(--surface))`) and primary-ink text; focus ring visible.
- Search: 40px height, 280px desktop width, full width on mobile; Search icon, placeholder `Search tasks`, clear button when populated.
- Sort: native-feeling button/popover with options Due date, Priority, Recently created, Alphabetical. Show current sort in the trigger.
- Empty filter result: `No tasks match these filters.` with a `Clear filters` action.
- Mobile filters are horizontally scrollable; do not wrap into a tall toolbar.

### 4.4 Classic / Agent Toggle

- Follow section 3.2. Provide a clear label `Workspace mode` for assistive technology.
- Default/hover/focus/active states must be visible in both themes. Disabled only while a mode transition is genuinely in progress.

### 4.5 Chat Message Bubble

- Conversation column max width `760px`; message spacing 16px.
- User bubble aligns right, max width 78%, `surface-raised`, border, 14px radius with a slightly tighter bottom-right corner. Assistant content aligns left with no oversized bubble; use readable text column and optional subtle assistant marker.
- User text 14px/21. Assistant text 14px/22; headings 15–16px. Lists use real bullets and compact spacing.
- Timestamps and delivery metadata 11–12px muted. Links are underlined on hover and clearly distinguishable.
- Hover reveals message actions (copy, retry where applicable); focus-visible reveals the same actions. Avoid decorative avatars on every assistant paragraph.

### 4.6 Message Input

- Sticky at bottom of conversation, max width 760px; mobile respects keyboard and safe-area.
- Container min-height 56px, padding 8px, radius 14px, border 1px, `surface`; textarea grows to max 5 lines.
- Send button 40×40px lime, Send icon; disabled until non-whitespace text exists or while sending.
- Enter sends; Shift+Enter inserts newline. Show keyboard hint on desktop only.
- Include accessible label `Message AgentDest`; attachment/tool controls only if supported by product.
- Focus: 2px focus ring around container. Sending state shows spinner and `Sending…`; do not lose typed text on recoverable failure.

### 4.7 ToolCallCard

- Compact expandable operation row, not a large promotional card. Padding 12px, radius 10px, border, `surface-subtle`.
- Header: tool icon, readable action label (e.g. `Update task`), status and chevron. Details show tool name, concise arguments and result summary; sensitive/internal secrets must never be shown.
- Running: spinner + `Working…`; success: check icon + `Completed`; error: alert icon + concise error and `Retry` when safe.
- State color: info/neutral for running, success for completed, danger for error. Include text labels.
- Expand/collapse button min 40×40px; focus ring visible. Use mono font only for technical key/value details, not full paragraphs.

### 4.8 ConfirmationCard

- Required for destructive Agent actions such as delete or bulk delete.
- Padding 16px, radius 12px, 1px warning/danger border; background `surface`; title `Confirm deletion?`.
- Show exact impact: one task title, or for bulk deletion a scrollable list of task titles plus `and N more` when long. Include total count.
- Buttons: `Cancel` neutral outlined; `Confirm delete` danger filled. Minimum 40px height; on mobile stack buttons with Cancel first.
- No action executes before explicit confirmation. Cancel closes the card and posts a follow-up user message so the agent reports the cancellation; Confirm executes the deletion and posts a follow-up user message so the agent reports the outcome.
- Keyboard focus remains inside the card when modal; inline cards keep normal document flow.

### 4.9 Conversation Sidebar

- Desktop width 260px, `surface`, right border; title `Conversations`, New chat button, and grouped recent history.
- Rows height 44px, 10px radius; title ellipsis, optional relative date, overflow menu.
- Hover: subtle surface; selected: raised surface + lime leading marker; focus ring visible.
- New chat is a clear outlined/lime-accent action, not a floating sparkle button.
- Mobile: slide-over drawer width `min(88vw, 320px)`, backdrop `overlay`, close button with accessible name; Escape closes and focus returns to trigger.

### 4.10 Delete Confirmation Dialog

- Centered dialog desktop, bottom sheet mobile; max width 440px; padding 24px; radius 16px; `surface-raised`; `shadow-dialog`.
- Title states the consequence. Body names the task and explains deletion cannot be undone if that is true.
- Actions: Cancel first, Delete task second (danger). Initial focus on Cancel.
- Escape and backdrop close only when safe; focus trap, labelled title/description, restore focus after close.
- Destructive action is never the lime primary button.

### 4.11 Google Login Page

- Minimal single-column layout; no marketing landing-page overload.
- Brand wordmark `AgentDest` top-left; centered content width 380px with heading `Make room for what matters.` and short explanatory line.
- Primary sign-in button: white/light surface, dark text, Google mark, 48px height, 10px radius, 1px border. Use official Google brand assets and follow Google branding rules.
- Include privacy/terms links only when real routes exist. Do not show fake testimonials, fake user counts or unsupported security claims.
- Loading: button spinner + `Connecting to Google…`; error: concise explanation and `Try again`.
- Mobile: 20px horizontal padding; button full width.

### 4.12 User Avatar and Menu

- Avatar 32px desktop / 36px mobile, circle, image with initials fallback. Add a 2px surface border.
- Menu width 220px, `surface-raised`, 1px border, 12px radius; show user name/email, then **Sign out**.
- Trigger has accessible name `Open account menu`; supports Enter, Space, Escape and arrow navigation.
- Hover uses subtle raised background; focus uses standard ring; disabled menu items are clearly labelled and non-interactive.

## 5. System States

### Loading

- Use skeletons that match the actual layout: task rows, toolbar and conversation lines. Use `surface-subtle` with a low-contrast shimmer only if reduced motion is off.
- Avoid full-page spinners. Keep stable layout dimensions to prevent content jumps.
- Button loading retains its width and label context.

### Empty

- Tasks: `You're all clear.` / `Add a task to get started.` with `Create task`.
- Search: `No tasks found for “{query}”.` with `Clear search`.
- Agent: `Tell AgentDest what you want to get done.` Show 2–3 useful example prompts as plain text suggestions, not feature cards.
- Empty states use one small Lucide icon at most; no cartoon illustrations by default.

### Error and Retry

- Explain what failed in plain English and what the user can do next.
- Example: `Tasks couldn't load. Check your connection and try again.` Button: `Retry`.
- Keep existing user input and unsent message on recoverable errors.
- Inline field errors sit beside fields; global errors use a slim alert banner.

### Offline and Rate Limit

- Offline banner: `You're offline. Changes will sync when you're back online.` Only claim queued sync if implemented.
- Rate limit: `You've reached your daily AI limit. You can keep managing tasks in Classic mode, or try again after your limit resets.`
- If reset time is known, show it accurately. Never invent a reset time or imply Classic mode is unavailable.
- Rate-limited Agent input is disabled with a visible explanation; Classic task CRUD remains usable.

## 6. Accessibility

- Target WCAG 2.2 AA contrast: 4.5:1 for normal text, 3:1 for large text and meaningful UI boundaries/icons.
- Verify actual computed contrast for both themes; do not assume lime-on-white or muted text automatically passes.
- Every interactive element has a visible `:focus-visible` ring: 2px `var(--focus)` with 2px offset. Never remove browser outlines without replacement.
- All functions work by keyboard. Use semantic buttons, links, inputs, labels, headings, lists and dialogs.
- Minimum target size 40×40px; aim for 44×44px on touch devices.
- Provide accessible names for icon-only buttons, announce async status with `aria-live="polite"` and errors with appropriate alert semantics.
- Respect `prefers-reduced-motion`; disable shimmer and non-essential transitions. Do not rely on animation to communicate state.
- Maintain logical heading order, adequate zoom/reflow at 200%, and no horizontal scrolling at 360px.

## 7. Icons and Illustrations

- Use **Lucide React** only. Keep stroke width around 1.8px, consistent 16/18/20/24px sizes.
- Icons support labels; never use emoji as interface icons.
- Use icons with established meaning: `ListTodo`, `MessageSquare`, `Search`, `SlidersHorizontal`, `ArrowUpDown`, `Calendar`, `Check`, `X`, `MoreHorizontal`, `Trash2`, `AlertCircle`, `CheckCircle2`, `LoaderCircle`, `Menu`, `PanelLeft`, `Settings`, `UserRound`.
- No random icon substitutions or mixed icon libraries.
- Illustrations are optional and rare. Prefer typography and a small icon; if a custom illustration is necessary, use a simple monochrome line style with one lime accent.

## 8. DON'T List

- No generic purple-blue gradients, neon gradient text or gradient blobs.
- No glassmorphism everywhere, heavy blur, frosted panels or translucent card stacks.
- No excessive shadows; borders and spacing do most of the separation work.
- No card for every section, field, task or paragraph. Use rows, dividers and plain content regions.
- No everything-centered layouts. Align content to a clear grid and use left alignment for task and chat content.
- No random emojis, emoji status indicators or emoji bullets.
- No over-rounded everything; avoid pill-shaped task rows and oversized capsule buttons.
- No lorem ipsum, fake task titles, fake testimonials, fake analytics or invented user data.
- No stock "AI sparkle" icons or robot mascots. Agent mode is represented by conversation and transparent tool activity.
- No repetitive feature-card grids or dashboard tiles that exist only to fill space.
- No lime backgrounds behind long text; reserve lime for actions and selected states.
- No hidden destructive actions, ambiguous confirmation copy or silent AI mutations.
- No tiny low-contrast metadata, hover-only essential controls or color-only status meaning.

## 9. Screen-Level Do / Don't

### Classic Task List

**Do**

- Keep the page title and Classic/Agent toggle in one compact toolbar row.
- Show search, sort and filters directly above a scannable list of task rows.
- Use clear task titles, due dates and priority labels; make quick-add easy to find.
- On mobile, stack the title/toggle and let filter chips scroll horizontally.

**Don't**

- Don't turn every task into a large floating card.
- Don't put analytics charts, decorative banners or unrelated widgets above the task list.
- Don't hide basic actions behind multiple menus.

### Agent Chat

**Do**

- Keep conversation content in a readable narrow column and input anchored at the bottom.
- Visually distinguish user messages, assistant responses and tool execution.
- Show tool calls as compact inspectable rows; show a clear Confirm/Cancel card before destructive work.
- Keep the conversation list accessible without stealing space from the chat.

**Don't**

- Don't make every assistant sentence a rounded bubble.
- Don't show fake live typing, fake tool calls or technical JSON dumps by default.
- Don't let the AI delete or bulk-edit tasks without explicit confirmation.

### Google Login

**Do**

- Use a quiet, focused screen with AgentDest branding, one clear heading and one Google sign-in action.
- Keep the Google button recognizable, accessible and visually trustworthy.
- Use the same typography, border and lime accent language as the app.

**Don't**

- Don't add a generic gradient hero, floating blobs or a giant AI illustration.
- Don't add fake social proof, feature grids, multiple sign-in providers or unnecessary form fields.
- Don't bury Google sign-in below marketing copy.

## 10. Implementation Guardrails

- Build reusable primitives around tokens: `Button`, `Input`, `Badge`, `Dialog`, `Dropdown`, `TaskItem`, `ToolCallCard` and `ConfirmationCard`.
- Use semantic variants (`primary`, `secondary`, `danger`, `ghost`) rather than one-off colors.
- Theme switching must update CSS variables at the root; components must not duplicate theme-specific hex values.
- Use real task/conversation data in development fixtures. Keep sample content realistic and concise, e.g. `Send the revised proposal to Maya`.
- Keep Classic and Agent mode visually related: same shell, type, colors and spacing; different interaction model.
- Before shipping, test at 360px, 768px, 1024px and 1440px, in both themes, with keyboard-only navigation.
