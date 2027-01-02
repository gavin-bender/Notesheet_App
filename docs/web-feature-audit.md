# Notesheet web feature audit

The browser edition uses the same editable notesheet format, categories, card placement, page fitting, and Trace Print geometry as the Obsidian plugin. Its sheet library and defaults stay on the current site and device.

| Obsidian workflow | Web workflow |
| --- | --- |
| Create, open, rename, and save sheets | Open the dropdown beside the title to preview, switch, or create sheets. Edit the title directly to rename it. Edits autosave in local browser storage. |
| Add a standalone card or pull blocks from a note | Add a card to either side, or use **Import** to select blocks from a local Markdown file. |
| Move cards between columns or sides and change card order | Drag a card by its visible grip with a mouse or finger and follow the insertion line, or use **Move to back** or **Move to front** in the card editor. |
| Assign, add, rename, recolor, and remove categories | Use the card editor’s **Category** field and **Settings → Manage categories**. Adjacent repeated titles and category headings are collapsed as in the plugin. |
| Paper size, margins, columns, font size, fit, density, borders, backgrounds, and heading visibility | Use **Settings** and its **Appearance** section. The web edition includes portrait and landscape printing and a page-number toggle. |
| Focus on the front, back, or both sides | Use **Settings → Show pages**. Print preview and PDF always include both sides. |
| Set default layout for new sheets | Adjust a sheet’s layout, then choose **Appearance → Use as new sheet defaults**. |
| Markdown, LaTeX, tables, lists, callouts, and highlighted code blocks | Rendered locally by the browser. Available math commands and code languages depend on the bundled renderers. Collapsible callout syntax prints expanded. |
| Insert icons into a title or card body | Use **Insert → Icon in title** or **Icon in content**. The web picker uses Lucide and recognizes the plugin’s Lucide shortcode format. |
| Insert or paste an image from the device | Use **Insert → Upload images** or paste into the Markdown editor. Images are embedded in the editable sheet. SVG uploads are rasterized locally. |
| Preview, zoom, print, and export a two-page PDF | Use **Print / PDF**. The two-sided preview has zoom and **Fit width** controls. The browser’s print dialog provides PDF export. |
| Create handwritten guides with Trace Print | Turn on **Trace Print** in the preview. Card outlines and category colors remain, with blank headings and dotted guides in place of the text. |
| Open a notesheet as Markdown | **Download editable file** writes an editable `.notesheet.md` using the plugin’s format. |

Vault browsing, vault attachment paths, source-note navigation, Obsidian workspace commands, two-way block syncing, and icon sets supplied by other Obsidian plugins depend on the Obsidian host. In the browser, imported linked cards are editable copies. A vault image can be added by uploading the image from the device. Remote images are displayed as text references so opening an imported sheet does not request them.

The browser regression suite exercises sheet storage and interchange, cards, categories, layout, standard print, and Trace Print. The Obsidian build and its existing test suite cover the shared code paths.
