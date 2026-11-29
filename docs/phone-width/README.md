# Part A: phone page width

**Cause (found with `tests/phone-width/measure.js`):** two things forced the page wider than the screen.
1. **Today** (the cause of the 525 px layout on a 390 px phone): the date strip (`‹ Sunday 29 November ›`) used a one-column-`1fr` grid, whose minimum width is its content, and the date text cannot wrap. The controls row under it (List/Board, All/To-dos, Arrange, panel, Focus, ⋯) was then squeezed against it and also could not shrink. Together they measured 525 px.
2. **CRM & tasks**: the “Due … to …” filter is a label holding two date boxes that could not wrap (409 px).

**Fix (CSS only, phone widths only):** the grid column is `minmax(0,1fr)`; the date may shrink (clamped font, then an ellipsis); the Today controls stack as three short rows; the CRM due-date boxes wrap. Nothing else changed.

**Desktop unchanged:** `tests/phone-width/desktop-diff.js` screenshots Today, CRM, Quotes, Contacts and Settings at 1280 and 1024 px with the old and new file: all 10 pixel-identical.

**Verification:** `before.md` / `after.md` list `document.documentElement.scrollWidth` against the viewport for 29 screens plus Settings sections, an open quote with long unbroken text, a long-named contact, Today's three views, Today's sticky bar and the open menu, at 360, 390 and 430 px (153 measurements each).

| | Sideways-scrolling measurements |
|---|---|
| Before | 20 of 153 (Today 525 px at every width; CRM 409 px at 360 and 390) |
| After | 0 of 153 |

Wide tables (invoices, suppliers, …) already scroll inside their own box and were not touched.
