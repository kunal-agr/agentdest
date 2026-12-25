# AgentDest --- Design System (Direction 02)

> Alternative design for the same AgentDest product. Next.js + Tailwind CSS. English-only UI. Responsive from 360px. This file is independent of the Night Shift design. \## Design Direction **Option A --- Orbit Planner:** bright editorial workspace, porcelain surfaces, lavender accents, calendar-led planning and compact insight panels. **Option B --- Graphite Studio:** monochrome slate interface, restrained teal accents, dense professional task tables and minimal decoration. **Recommended: Option A --- Orbit Planner.** The supplied reference suggests a lighter, spacious planner with calendar rhythm and a contrasting dark mode. Translate that mood into an original web product: lavender as a controlled accent, strong ink typography, structured task rows and small insight panels. Do not reproduce the reference's mobile mockups, layouts or branding. \## 1. Design Principles - Make planning feel calm, optimistic and organized, with a clear sense of time and progress. - Use a light editorial canvas, confident typography and a small set of purposeful accent colors. - Classic mode prioritizes scanning and acting; Agent mode prioritizes conversation and visible execution. - Calendar and timeline elements should clarify deadlines, never become decorative dashboard clutter. - Use contrast and hierarchy---not gradients, blur or oversized cards---to create visual interest. - Keep AI activity accountable: show tool progress and require approval for destructive actions. \## 2. Design Tokens \### 2.1 Colors

``` css
:root {
  color-scheme: light;
  --bg: #F5F4FA;
  --surface: #FFFFFF;
  --surface-raised: #FFFFFF;
  --surface-subtle: #EEEDF5;
  --border: #E1DFEA;
  --border-strong: #C9C5D8;
  --text: #202033;
  --text-muted: #68677D;
  --text-subtle: #89879A;
  --primary: #7657D6;
  --primary-hover: #6748C7;
  --primary-pressed: #5639B4;
  --primary-ink: #FFFFFF;
  --primary-soft: #EEE9FF;
  --success: #25845A;
  --success-bg: #E6F5EC;
  --warning: #A96B17;
  --warning-bg: #FFF3DE;
  --danger: #C44755;
  --danger-bg: #FCEBED;
  --info: #47789B;
  --focus: #7657D6;
  --priority-low: #739A9A;
  --priority-medium: #C58B35;
  --priority-high: #C44755;
  --overdue: #C44755;
  --overlay: rgb(28 25 47 / 44%);
}
[data-theme="dark"] {
  color-scheme: dark;
  --bg: #151421;
  --surface: #201E2E;
  --surface-raised: #292638;
  --surface-subtle: #1A1926;
  --border: #383548;
  --border-strong: #504C65;
  --text: #F3F1FA;
  --text-muted: #B2AEC4;
  --text-subtle: #858198;
  --primary: #B6A0FF;
  --primary-hover: #C4B2FF;
  --primary-pressed: #9D83F0;
  --primary-ink: #211A38;
  --primary-soft: #332B4D;
  --success: #79D6A1;
  --success-bg: #20392D;
  --warning: #F0C277;
  --warning-bg: #40321E;
  --danger: #FF8791;
  --danger-bg: #43252D;
  --info: #91C5E3;
  --focus: #C4B2FF;
  --priority-low: #91B9B5;
  --priority-medium: #E6B96C;
  --priority-high: #FF8791;
  --overdue: #FF8791;
  --overlay: rgb(0 0 0 / 68%);
}
```

**Color rules** - `bg` is the page canvas; `surface` is the main content surface; `surface-raised` is for menus and dialogs. - `primary` is for primary actions, selected navigation, active mode and small chart highlights---not full-screen backgrounds. - `primary-soft` is for selected filters and low-emphasis active backgrounds. - Status and priority colors always include a text label or icon. Overdue tasks get a small label, not a fully red row. \### 2.2 Tailwind Configuration

``` js
// tailwind.config.js
module.exports = {
  darkMode: ["class", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        app: "var(--bg)", surface: "var(--surface)",
        raised: "var(--surface-raised)", subtle: "var(--surface-subtle)",
        line: "var(--border)", "line-strong": "var(--border-strong)",
        ink: "var(--text)", muted: "var(--text-muted)", faint: "var(--text-subtle)",
        brand: "var(--primary)", "brand-soft": "var(--primary-soft)",
        "brand-ink": "var(--primary-ink)", success: "var(--success)",
        warning: "var(--warning)", danger: "var(--danger)", info: "var(--info)",
        overdue: "var(--overdue)", "priority-low": "var(--priority-low)",
        "priority-medium": "var(--priority-medium)", "priority-high": "var(--priority-high)"
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["Manrope", "Inter", "ui-sans-serif", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"]
      },
      borderRadius: {
        xs: "6px", sm: "9px", md: "13px", lg: "18px",
        xl: "22px", pill: "999px"
      },
      boxShadow: {
        panel: "0 6px 22px rgb(39 33 74 / 0.07)",
        popover: "0 12px 36px rgb(39 33 74 / 0.14)",
        dialog: "0 22px 64px rgb(20 18 36 / 0.22)"
      },
      transitionDuration: { fast: "120ms", normal: "180ms", slow: "240ms" },
      transitionTimingFunction: { ui: "cubic-bezier(0.2, 0.7, 0.2, 1)" }
    }
  }
};
```

### 2.3 Typography

-   UI font: **Inter**. Display/headings: **Manrope**. Technical tool metadata: **JetBrains Mono**.
-   Type scale: `text-xs` 12/16, `text-sm` 14/20, `text-base` 16/24, `text-lg` 18/26, `text-xl` 20/28, `text-2xl` 24/32, `text-3xl` 30/38, `text-4xl` 38/46.
-   Page title: 26--30px / 600. Task title: 14--16px / 500--600. Body: 14px / 21px. Metadata: 12px / 16px.
-   Use display font for page titles and key section headings only. Keep body copy left-aligned. \### 2.4 Spacing, Radius and Motion
-   Spacing scale: `1=4px`, `2=8px`, `3=12px`, `4=16px`, `5=20px`, `6=24px`, `8=32px`, `10=40px`, `12=48px`, `16=64px`.
-   Page gutters: 32px desktop, 24px tablet, 16px mobile. Use 4px increments.
-   Radius: 6px small badges; 9px controls; 13px task rows; 18px panels; 22px large workspace regions. Pills only for chips and avatars.
-   Shadows are reserved for floating menus, date pickers and dialogs. Normal panels use borders.
-   Motion: 120ms hover/press, 180ms state change, 240ms drawer/dialog. Easing `cubic-bezier(0.2, 0.7, 0.2, 1)`. Animate opacity and transform only. \## 3. Layout \### 3.1 Application Shell
-   Desktop: left navigation `232px`, main workspace fluid, optional right-side details panel `300px`.
-   Header height `68px`; page title/breadcrumb left, search shortcut and user menu right.
-   Main content max width `1240px`; content itself stays left-aligned.
-   Navigation: Overview, Tasks, Agent, Activity, Settings. Active item uses `brand-soft`, brand-colored icon and a 3px left marker.
-   Use a quiet page canvas with white/light surfaces. Avoid nesting every section inside a card. \### 3.2 Tasks Workspace and Mode Toggle
-   Tasks page top row: title and short subtitle on left; `Classic | Agent` segmented toggle on right.
-   Toggle height 42px, width 224px desktop; mobile width 100%, max 280px. Track uses `surface-subtle`; selected segment uses `surface`, subtle shadow, brand icon and brand text.
-   No large gradient or full-purple selected segment. Accessible label: `Workspace mode`.
-   Switching modes preserves task context and filters where possible. Use `aria-pressed` and left/right keyboard navigation. \### 3.3 Classic Mode Layout
-   Toolbar order: search, status/priority filters, due-date filter, sort, then `Add task`.
-   Main area defaults to list view. Optional calendar/timeline view may be added later but must not displace the task list as the primary workflow.
-   A compact `Today` summary may show due and overdue counts above the list; keep it to one line or a small side panel.
-   Task rows use clear dividers and light surfaces; avoid a grid of metric cards. \### 3.4 Agent Mode Layout
-   Desktop: conversation history sidebar `260px`; chat column max `760px`; optional task context panel only when relevant.
-   Chat input stays anchored to the bottom of the chat column.
-   Tool calls and confirmation cards appear inline, close to the assistant message that initiated them.
-   Mobile: conversation history becomes a slide-over drawer; chat fills the viewport; input respects keyboard and safe-area insets. \### 3.5 Responsive Behaviour
-   At 1024px, collapse navigation to a compact rail or drawer.
-   At 768px, use a compact top bar and bottom navigation for primary destinations.
-   At 360px, no horizontal page scroll. Stack title and toggle, make search full-width, and let filter chips scroll horizontally.
-   Right-side details panel becomes a full-height sheet on mobile. Dialogs become bottom sheets where appropriate. \## 4. Component Specifications All interactive components support default, hover, focus-visible, active/pressed and disabled states. Disabled controls remain legible and explain why unavailable when needed. \### 4.1 TaskItem
-   Row height 68--80px; padding 12px 14px; radius 13px; 1px border.
-   Layout: 18px checkbox, title/metadata stack, priority label, due date and overflow menu.
-   Default: surface background. Hover: subtle/raised surface and stronger border. Focus: 2px ring. Active: subtle brand-soft tint.
-   Completed: muted title with line-through; metadata remains readable. Overdue: danger icon + `Overdue` text.
-   Priority uses dot plus Low/Medium/High label, never color-only.
-   Mobile: metadata wraps below title; action target at least 40×40px. \### 4.2 TaskForm
-   Quick-add row inline above tasks; full create/edit form in dialog or mobile sheet.
-   Inputs height 44px, horizontal padding 12px, radius 9px, 1px border. Labels 12px/16, 600.
-   Fields: title (required), notes, due date/time, priority, status and optional project/list.
-   Focus: 2px brand ring. Hover: stronger border. Disabled: subtle fill and muted label.
-   Primary `Save task` uses brand background and brand-ink; secondary uses surface + border. Validation appears beside the field.
-   Group related fields with spacing; do not wrap each field in its own card. \### 4.3 TaskFilters, Search and Sort
-   Filter controls: 34--38px high, 9px radius, horizontal padding 10px.
-   Default: subtle surface/muted text. Hover: raised surface. Selected: `brand-soft` and brand text. Focus ring visible.
-   Search height 42px, desktop width 280px, mobile full width; Search icon and clear action.
-   Sort popover: Due date, Priority, Recently created, Alphabetical. Trigger displays active sort.
-   Mobile filters scroll horizontally; show active filter count if controls are collapsed.
-   No-results copy: `No tasks match these filters.` with `Clear filters`. \### 4.4 Classic / Agent Toggle
-   Use the segmented control from section 3.2 with ListTodo and MessageSquare icons.
-   Selected: surface segment, brand text/icon and subtle shadow. Unselected: muted text.
-   Hover: raised surface. Focus: 2px ring. Active: brief pressed state. Disabled only during a real transition.
-   Keep both labels visible at all supported widths. \### 4.5 Chat Message Bubble
-   Chat content max width 760px; message spacing 16px.
-   User message aligns right, max width 78%, `brand-soft` background, ink text, 14px radius.
-   Assistant response aligns left on the normal surface/canvas; don't enclose every paragraph in a bubble.
-   Text 14px/22; headings 16px/22; lists compact with clear bullets. Timestamps 12px muted.
-   Hover/focus reveals copy and retry actions. No decorative avatar on every assistant message. \### 4.6 Message Input
-   Sticky bottom composer, max width 760px; min-height 58px, padding 8px, radius 14px, surface background, 1px border.
-   Textarea grows to 5 lines. Send button 40×40px, brand background, brand-ink icon.
-   Enter sends; Shift+Enter adds newline. Desktop-only hint may show keyboard shortcut.
-   Focus: 2px ring around composer. Sending shows spinner and `Sending…`; retain text after recoverable failure.
-   Mobile respects keyboard and safe-area insets. \### 4.7 ToolCallCard
-   Inline operation panel, padding 12px, radius 12px, 1px border, `surface-subtle`; never oversized.
-   Header: tool icon, action label (`Create task`, `Update task`, `Delete task`), status and expand control.
-   Running: spinner + `Working…`. Success: check icon + `Completed`. Error: alert icon + concise explanation + `Retry` when safe.
-   Expanded details show tool name, sanitized arguments and result summary. Never expose secrets or credentials.
-   Status includes text, not color alone. Expand target at least 40×40px. \### 4.8 ConfirmationCard
-   Required before destructive Agent actions. Padding 16px, radius 13px, warning/danger border, surface background.
-   Heading `Confirm deletion?`; state exactly what will be deleted.
-   Bulk delete lists task titles in a bounded scroll area, shows total count and `and N more` if needed.
-   Buttons: `Cancel` neutral outlined; `Confirm delete` danger filled. On mobile stack, Cancel first.
-   Nothing destructive runs until explicit confirmation. On confirm, show running ToolCallCard then result. \### 4.9 Conversation Sidebar
-   Desktop width 260px, surface background, right border. Header `Conversations`, New chat action, optional search and recent groups.
-   Rows 44px high, title ellipsis, relative date and overflow menu. Selected row uses brand-soft and a left brand marker.
-   Hover uses subtle background; focus ring visible. New chat is a normal button, not a floating AI icon.
-   Mobile drawer width `min(88vw, 320px)` with overlay; Escape closes and focus returns to trigger. \### 4.10 Delete Confirmation Dialog
-   Desktop centered dialog max width 440px, padding 24px, radius 18px, raised surface and dialog shadow.
-   Mobile bottom sheet with 20px padding and safe-area spacing.
-   Title explains consequence; body names the task. Buttons: Cancel first, Delete task second (danger).
-   Initial focus on Cancel; trap focus, support Escape when safe, restore focus after close.
-   Never style destructive confirmation as the brand primary button. \### 4.11 Google Login Page
-   Quiet single-column page; centered content width 400px, AgentDest wordmark above sign-in panel.
-   Heading: `Plan clearly. Get it done.` Supporting line: `Manage tasks yourself or let AgentDest help you take action.`
-   Google sign-in button height 48px, white background, dark text, official Google mark, 1px border and 9px radius.
-   Use official Google assets and follow Google branding requirements. Google is the only sign-in provider.
-   Loading: `Connecting to Google…`; error: concise explanation and `Try again`. No fake testimonials or user counts.
-   Mobile: 20px page padding; full-width button. \### 4.12 User Avatar and Menu
-   Avatar 34px desktop / 38px mobile, circular image with initials fallback and 2px surface border.
-   Menu width 224px, raised surface, 1px border, 13px radius and popover shadow.
-   Show user name/email, then Profile, Preferences, Theme and Sign out.
-   Trigger accessible name `Open account menu`; keyboard supports Enter, Space, Escape and arrow navigation.
-   Hover uses subtle raised fill; focus ring visible; disabled items remain readable. \## 5. System States \### Loading
-   Skeletons match task rows, toolbar and conversation layout. Use `surface-subtle`; no large centered spinner.
-   Shimmer is subtle and disabled under reduced-motion. Preserve layout dimensions to prevent jumps.
-   Buttons retain width and context while loading. \### Empty
-   Classic: `Your day is open.` / `Add a task to get started.` with `Create task`.
-   Search: `No tasks found for “{query}”.` with `Clear search`.
-   Agent: `What would you like to get done?` Add up to three concise example prompts as plain text suggestions.
-   Use one small Lucide icon at most; no stock illustration required. \### Error and Retry
-   Direct language: `Tasks couldn't load. Check your connection and try again.` Include `Retry`.
-   Preserve unsent messages and form input on recoverable errors.
-   Inline field errors sit beside fields; general errors use a slim alert region. \### Offline and Rate Limit
-   Offline: `You're offline. Reconnect to continue using AgentDest.` Only claim changes will sync if offline queuing exists.
-   Rate limit: `You've reached your daily AI limit. You can keep managing tasks in Classic mode, or try again after your limit resets.`
-   Show reset time only when backend provides it. Classic task CRUD remains usable.
-   Disable Agent send action with a visible explanation; never discard typed text silently. \## 6. Accessibility
-   Meet WCAG 2.2 AA: 4.5:1 normal text, 3:1 large text and meaningful UI boundaries/icons. Verify both themes with computed contrast.
-   Visible 2px focus ring (`var(--focus)`) with 2px offset. Never remove outlines without replacement.
-   Full keyboard access, semantic HTML, associated labels and logical heading order.
-   Minimum target 40×40px; aim for 44×44px on touch devices.
-   Announce async updates with `aria-live="polite"` and important errors with alert semantics.
-   Respect `prefers-reduced-motion`; remove shimmer and non-essential transitions.
-   Support 200% zoom and reflow at 360px without horizontal page scrolling. \## 7. Icons and Illustrations
-   Use **Lucide React** only; consistent 16/18/20/24px sizes and 1.8px stroke.
-   Suggested icons: ListTodo, MessageSquare, Search, SlidersHorizontal, ArrowUpDown, CalendarDays, Check, X, MoreHorizontal, Trash2, AlertCircle, CheckCircle2, LoaderCircle, Menu, PanelLeft, Settings, UserRound.
-   No emoji icons and no mixed icon libraries. Every icon-only button needs an accessible name.
-   Prefer line icons and typography over illustrations. If needed, use a minimal editorial line drawing with one lavender accent. \## 8. DON'T List
-   No generic purple-blue gradients, gradient text or giant blurred color blobs.
-   No glassmorphism everywhere, heavy blur or frosted-glass panels.
-   No excessive shadows; normal content uses borders and spacing.
-   No card for every task, paragraph, field or section.
-   No everything-centered layout; keep task and chat content left-aligned.
-   No random emojis, emoji status labels or decorative emoji headings.
-   No over-rounded task rows or oversized capsule buttons.
-   No lorem ipsum, fake tasks, fake analytics, fake testimonials or invented user counts.
-   No stock AI sparkle/robot iconography.
-   No repetitive feature-card grids or dashboard widgets added only for visual fill.
-   No full-purple backgrounds behind long content; use the accent selectively.
-   No silent AI mutations or destructive actions without explicit confirmation. \## 9. Screen-Level Do / Don't \### Classic Task List **Do**
-   Put title, short context and Classic/Agent toggle in a compact top row.
-   Keep search, filters and sort immediately above a readable task list.
-   Use due-date grouping such as Today, Upcoming and Later only when it helps scanning.
-   Use a small daily summary, not a wall of charts or metrics. **Don't**
-   Don't make every task a large floating card.
-   Don't place a full calendar dashboard above the task list.
-   Don't hide common actions behind several nested menus. \### Agent Chat **Do**
-   Use a clean conversation column with a persistent composer.
-   Distinguish user, assistant, tool execution and confirmation states.
-   Keep tool details inspectable but collapsed by default.
-   Place Confirm/Cancel directly beside destructive action context. **Don't**
-   Don't turn every assistant sentence into a colored bubble.
-   Don't display raw JSON or fake activity logs as decoration.
-   Don't let the agent delete or bulk-edit without explicit confirmation. \### Google Login **Do**
-   Keep the page quiet, with one heading and one recognizable Google sign-in action.
-   Reuse app typography, borders and lavender accent.
-   Make sign-in obvious without extra marketing content. **Don't**
-   Don't add gradient hero art, floating blobs or a giant AI illustration.
-   Don't add fake social proof or multiple authentication providers.
-   Don't bury Google sign-in below feature cards. \## 10. Implementation Guardrails
-   Build reusable primitives: `Button`, `Input`, `Badge`, `Dialog`, `Dropdown`, `TaskItem`, `ToolCallCard`, `ConfirmationCard`.
-   Use semantic variants: `primary`, `secondary`, `danger`, `ghost`; avoid one-off hex values in components.
-   Theme switching updates root CSS variables. Do not duplicate theme-specific values across components.
-   Use realistic sample tasks, e.g. `Send the revised proposal to Maya`; never lorem ipsum.
-   Keep Classic and Agent visually related through shared shell, typography, tokens and spacing.
-   Test at 360px, 768px, 1024px and 1440px in both themes, plus keyboard-only navigation.
