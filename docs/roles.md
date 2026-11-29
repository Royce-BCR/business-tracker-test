# Stage 3, Part C: people and roles

**Roles:** `admin`, `member`, `finance`, `technical`. The database already restricts the admin screens (Activity, Version history, the people list). This part adds role-based visibility inside the portal and an admin screen to add and manage people.

> **This is for focus and for preventing mistakes. It is not secrecy.** The whole business is one document (one database row). The database can decide who may read or write that row, not which sections of it. Anyone who can sign in could, with the browser's developer tools, read all of it. View-only screens are a soft lock in the page (fields disabled, add/change/delete buttons refused with a message). The admin-only data (activity log, snapshots, people) *is* enforced by the database.

## Database contract the portal is built against (the admin writes this SQL)

| Call | Contract |
|---|---|
| `app_members.role` | accepts `admin`, `member`, `finance`, `technical` |
| `rpc admin_create_member(p_email, p_display_name, p_role)` | admin only; one row `{user_id, email, temp_password}`; errors `not allowed`, `email already exists`, `bad role` |
| `rpc admin_set_member(p_user_id, p_role, p_active, p_display_name)` | admin only; ok; an admin cannot demote or deactivate themselves |
| `rpc admin_reset_password(p_user_id)` | admin only; `{temp_password}` |
| `app_whoami()` | unchanged shape; now returns the four roles |

The portal accepts the one-row result either as a one-item list (PostgREST's usual shape) or as a bare object. Errors come back as `message` and are shown as plain text.

## ROLE_ACCESS (one constant in `index.html`, block `BT:js-roles`)

`edit` = can use it, `view` = can open it but it is read-only, `–` = hidden (removed from every menu, refused as a direct link, left out of lists, pickers and dashboards).

| Screen (tab) | Admin | Member | Finance | Technical | Placement note |
|---|---|---|---|---|---|
| Today | edit | edit | edit | edit | |
| Calendar (`capacity`) | edit | edit | – | edit | capacity |
| Capacity (`capreport`) | edit | edit | – | edit | capacity |
| Month summary | edit | edit | edit | – | finance figures |
| Dashboard | edit | edit | edit | – | finance sees the finance widgets only (see below) |
| Reports | edit | edit | edit | – | |
| Contacts | edit | edit | **view** | **view** | as specified |
| Companies | edit | edit | **view** | **view** | *judgement:* the other half of "CRM contacts" (a contact page links to its company) |
| CRM Projects (`crmprojects`) | edit | edit | – | edit | jobs |
| CRM Tasks (`crm`) | edit | edit | – | edit | *judgement:* holds the job tasks |
| Lead Pipeline, Sales Pipeline | edit | edit | – | – | sales |
| Quotes (`quotations`) | edit | edit | edit | **view** | as specified |
| Customer invoices (`invoicing`) | edit | edit | edit | – | as specified |
| Project Pipeline | edit | edit | – | edit | projects |
| Suppliers | edit | edit | – | edit | Operations |
| Orders and deliveries | edit | edit | – | edit | Operations |
| Supplier invoices | edit | edit | edit | – | *judgement:* supplier bills are accounts payable, so they sit with Finance although the menu lists them under Operations |
| Assets | edit | edit | – | edit | *judgement:* the equipment register is Operations |
| Cash flow, Transactions, Bank Reconciliation, Profit and loss, Balance sheet, Budget and forecast, Ageing, Classify, Pricing Model | edit | edit | edit | – | the Finance group |
| Business tasks, Business costs, Business Plan | edit | edit | – | – | Business group (unchanged for admin and member) |
| Settings | edit | edit | General only | General only | Activity and Admin stay admin only |

Admin and member see everything (a member still lacks the admin-only Settings screens, as before).

## What "hidden" covers

- **Menus:** the sidebar, the collapsed rail, favourites, the phone bottom bar and the More sheet. A group with no visible page disappears. The phone bar is drawn from this role's pages only (what the person saved is left alone).
- **Direct links and openers:** `activateTab`, `navOpen`, and the openers for leads, deals, projects, suppliers, orders and invoices refuse a screen or record the role cannot see (a short message, back to Today).
- **Lists and pickers:** the task "linked records" picker lists only records on visible screens.
- **Cross-links:** a link chip whose target is on a hidden screen goes dead (greyed, not clickable); its text stays because it is part of the visible record.
- **Dashboard (finance):** the pipeline, lead funnel, lost leads and upcoming-projects cards, the "Needs attention" card (mixes leads, quotes and projects), the KPI tiles for hidden screens and every lead/sales/project row link are left out.
- **Today:** the "Jobs behind" card (finance), the "Cash today" and month summary cards (technical), and the buttons that open hidden screens.
- **View-only screens:** a "View only" note at the top, fields disabled (search and filters stay usable), and buttons whose label is an add/change/delete verb (`+`, Add, New, Create, Delete, Remove, Save, Send, Issue, Approve, Void, Merge, Import, Build, Mark, Record, Convert, Archive, Edit, …) are refused with a message. This is a soft lock by design.
- **Account menu:** shows the role and a small "Viewing as <role>" line.

## People screen (Settings → Admin → People), admin only

List (name, email, role, can sign in), change role, turn sign-in on or off, rename, **Reset password**, and **Add a person** (email, display name, role). A temporary password is shown **once** in a read-only field with a Copy button and "Ask them to sign in and use Change password straight away." Closing the dialog empties the field and removes it. It is never written to the activity log (which records who was added or reset), local storage, the console, the saved document or the page afterwards. Non-admins see none of this and the portal makes none of these calls for them.

## Not verified

The three `admin_*` functions and the widened role check do not exist yet, so the portal was tested against a local stub of the contract (`tests/roles/stub.js`, test code only, not SQL). The real functions' exact result shape, error wording for "cannot demote yourself", and Supabase Auth behaviour for the temporary password need a check once the SQL is applied.
