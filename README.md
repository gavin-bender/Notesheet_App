# Notesheet

An exam notesheet and cheat sheet organizer for [Obsidian](https://obsidian.md). Take blocks, formulas, theorems, and definitions from your vault notes and organize them onto an exam-ready notesheet formatted for printing.

---

## ✨ Features

- **Front and Back Pages** are shown together so you can drag cards directly between them.
- **Color-Coded Categories**:
  - Assign categories (e.g. *Formulas*, *Definitions*, *Theorems*, *Examples*, *Constants*, or custom ones) to any card.
  - Set a category from a card's **More** menu. Its color appears on the card border.
  - Use **Layout → Category titles** to show or hide category headings.
  - Use **More → Manage categories** to create, rename, and color categories.
- **Select Blocks from Any Note**:
  - Right-click any selection or block in an open note: choose **"Notesheet: Add to Front (Page 1)"** or **"Notesheet: Add to Back (Page 2)"**.
  - Use the Command Palette: `Notesheet: Add selected block to front (page 1)`.
  - Use **Add → Import from note** to preview and pull linked blocks from your vault.
- **Seamless Two-Way Live Sync**:
  - **Edit in your note ➡️ Notesheet updates**: When you modify a block in your class notes, the notesheet card updates in real-time.
  - **Edit on the notesheet ➡️ Note updates**: Click the pencil icon on any card on the cheat sheet, edit the content, and save. It automatically updates the source note file in your vault!
  - Uses native Obsidian block anchors (`^block-id`) so your markdown files remain 100% standard, clean, and portable.
- **Exam Print & PDF Optimization (`@media print`)**:
  - Strict pagination: Page 1 (Front) and Page 2 (Back) have forced page breaks.
  - Multi-column density: 2, 3, or 4 columns to cram maximum formulas cleanly.
  - Typography controls: Adjustable font size (6.5pt to 12pt) and margins (Tight, Compact, Normal) for high-density cheat sheets.
  - Full LaTeX math rendering ($...$ and $$...$$), tables, callouts, lists, and syntax-highlighted code blocks.
  - **Print / PDF** previews both pages with the current paper and layout settings.

---

## Installation

Notesheet 1.18.0 requires Obsidian 1.16.2 or later. To install a review build manually, copy `main.js`, `manifest.json`, and `styles.css` from its GitHub release into `.obsidian/plugins/notesheet/` in your vault, then restart Obsidian and enable **Notesheet** under **Settings → Community plugins**. Use your vault's configured folder if it differs from `.obsidian`.

If you previously installed Notesheet under the `obsidian-notesheet` ID, disable that copy first and keep its folder and `data.json` in place. On first load, the new plugin copies your active sheet, new-sheet defaults, and other saved settings. Your existing notesheets open in the new version. Reassign any custom Notesheet hotkeys in **Settings → Hotkeys**, since Obsidian stores them by plugin ID.

## 🚀 Getting Started

### 1. Opening or Creating a Notesheet
- Click the **Notesheet** icon on the left ribbon (or run `Notesheet: Create exam sheet` from the Command Palette `Cmd/Ctrl + P`).
- Give your notesheet a title (e.g. `Physics 240 Midterm`, `EECS 280 Exam Review`).
- The interactive Notesheet view will open in a split leaf side-by-side with your notes.

### 2. Adding Blocks from Your Notes
There are two easy ways to populate your notesheet:
- **Push from Note**:
  1. Open any class note.
  2. Select text within a formula, table, or paragraph, or place your cursor in the block.
  3. Right-click and choose **"Notesheet: Add to Front (Page 1)"** or **"Notesheet: Add to Back (Page 2)"**.
  4. The block is immediately linked with a unique `^block-id` and placed on your cheat sheet.
- **Pull from Sheet**:
  1. Open **Add** and choose **Front** or **Back**.
  2. Choose **New card** to write a standalone card, or **Import from note** to browse your vault.
  3. For a linked import, choose a note and click **Add linked block** beside the block.

### 3. Two-Way Sync in Action
- **Card to Note**: Click the pencil icon on any card on the notesheet to edit formulas or shorten text. When you hit **Save & Sync** (or press `Cmd/Ctrl + Enter`), the source note in your vault is updated automatically.
- **Note to Card**: If you refine your class notes during lecture, the changes sync directly to the notesheet cards without having to re-import anything.
- **Jump to Note**: Use the card's **More → Open source note** action.
- **Refresh**: Use the sheet's **More → Refresh from source notes** to check all linked cards.
- **Insert**: The card editor's **Insert** menu adds icons to either field and images from the vault or your device. You can also paste an image into the content field.

### 4. Customizing Exam Density & Layout
- **Layout** contains paper, margins, columns, Fit Page, font size, density, borders, background, and title settings.
- **More → Show pages** focuses on **Front** or **Back**. Choose **Both** to show both pages and drag between them.
- Drag within a column, across columns, or onto the other page. The insertion line shows where the card will land. The card's **More** menu also offers **Move up**, **Move down**, and a move to the other page.

### 5. Printing for the Exam
1. In desktop Obsidian, click **Print / PDF** on the toolbar.
2. The print preview dialog opens with:
   - Page 1 printing the **Front** page.
   - Page 2 printing the **Back** page.
   - Exact paper size (US Letter or A4) with tight margins.
3. For a handwritten sheet, turn on **Trace Print** in the preview. Both sides keep the card outlines and category colors, with blank headings and dotted writing guides.
4. Click **Print / Save PDF**. Choose your printer or save a PDF from the system print dialog. The Obsidian command palette also offers **Notesheet: Print or export both pages to PDF** for direct printing.

---

## 🛠️ Development & Building

To build the plugin from source:

```bash
# Install dependencies
npm ci

# Build the release files and run the tests
npm run build
npm test
npx tsc --noEmit

# Run dev watch mode
npm run dev
```

Set `NOTESHEET_DEV_PLUGIN_DIR` to an existing test vault plugin folder to copy watch builds there automatically. The production build writes its output to the project directory.

The install needs three files:
- `main.js`: Plugin logic and bundling
- `manifest.json`: Obsidian plugin manifest
- `styles.css`: Sheet styling and `@media print` rules

## Web edition

Open the [Notesheet web app](https://gbender.com/notesheet/) in your browser. Create a sheet, add cards to the front and back, and enter Markdown or LaTeX in each card. Drag a card by its grip with a mouse or finger. The insertion line shows where it will land. On a phone or tablet, hold the card near the top or bottom of the screen to scroll between pages. The card editor also lets you choose a side or column.

- **Import** opens an existing `.notesheet.md` as a new editable sheet. Text from linked cards comes with the sheet as a standalone copy. Vault links, attachments, and live sync are specific to the Obsidian plugin.
- **Import** also opens ordinary Markdown files. Pick the blocks you want and choose a side to add them to the current sheet.
- **Download editable file** saves a `.notesheet.md` that can be opened by the web app or Obsidian plugin. The browser autosaves sheets on the current device and site. Download an editable copy for backups or to switch devices.
- The dropdown beside the sheet title shows front and back previews of saved sheets. Select a preview to open it, or choose **New Notesheet**. Edit the title directly to rename the current sheet.
- **Settings** opens the top-right card with layout controls. Choose **Manage categories** to add, rename, recolor, or remove a category for the current sheet. Assign it from the card editor’s **Category** field.
- **Print / PDF** opens a preview of the front and back. Enable **Trace Print** for blank headings, card outlines, and dotted writing guides. Choose **Print / Save PDF** to open the browser print dialog. If a side exceeds the page limit, move cards or adjust the layout before printing.

See the [web feature audit](docs/web-feature-audit.md) for the editing and printing workflows in both editions.

From the same checkout, use Node.js 22 or newer to build the web edition:

```bash
npm ci
npm run build:web
```

Serve or publish the contents of `dist/web/` on any static host, including under a URL subdirectory. The build includes the JavaScript, CSS, and math fonts. Opening the built HTML requires an HTTP or HTTPS server. The existing `npm run build` command still produces the Obsidian plugin.

Run `npm run test:web` after the web build to exercise it in an installed Google Chrome. Set `NOTESHEET_CHROME_PATH` to use a specific Chrome or Chromium executable.

With Playwright WebKit installed, set `NOTESHEET_WEB_ENGINE=webkit` to run the editing and print-control checks in WebKit.

### Web deployment

The homelab serves the contents of `dist/web/` from the `notesheet/` directory under the `gbender.com` portfolio web root. Build on the homelab and publish the hashed JavaScript, CSS, and fonts before replacing `index.html`.

The [old GitHub Pages editor](https://gavin-bender.github.io/Notesheet_App/) stays available so students can recover sheets stored in that browser. Use **Download editable file** there, then **Import** at the new address. The Pages branch contains the legacy build and migration notice.

## License

[MIT](LICENSE)
