# Mytab

Mytab is a personal browser-tab collection workspace. It turns open browser tabs into saved, grouped shortcuts so the user's current browsing session can be reduced without losing context.

## Language

**Space**:
A named workspace that contains one user's grouped saved tabs.
_Avoid_: Board, project

**Group**:
A named section inside a **Space** that clusters related saved tabs.
_Avoid_: Folder, category

**Saved tab**:
A stored shortcut created from an open browser tab or a manually entered URL.
_Avoid_: Bookmark, link, card

**Browser tab**:
An open tab in the current browser window that has not yet been collected into the active **Space**.
_Avoid_: Saved tab, bookmark

**Browser tab group**:
A native browser tab group in the current window that clusters live **Browser tabs**.
_Avoid_: Tab group, Group

**Pinned browser tab**:
A **Browser tab** pinned in the browser window because the user expects it to stay in the session.
_Avoid_: Fixed tab, pinned saved tab

**Mytab page**:
The browser tab that shows Mytab's own workspace entrypoint.
_Avoid_: Browser tab, Saved tab

**Content stage**:
The center column where the active **Space**, its **Groups**, and **Saved tabs** are arranged.
_Avoid_: Main panel, board

**Workspace backup**:
A complete portable snapshot of all **Spaces**, **Groups**, and **Saved tabs** in the workspace.
_Avoid_: Space export, sync payload

**Sync root**:
A browser bookmark folder owned by Mytab that bounds bookmark-based sync for **Spaces**, **Groups**, and **Saved tabs**.
_Avoid_: Root bookmark folder, mytab folder

**Remote workspace snapshot**:
A portable **Workspace backup** stored outside the browser so another device can import the same workspace state.
_Avoid_: S3 source of truth, remote database

**Workspace version**:
A timestamp that marks the latest known change to the local **Sync root** contents.
_Avoid_: App version, schema version

## Relationships

- A **Sync root** contains zero or more **Spaces**.
- A browser bookmark folder placed directly inside the **Sync root** becomes a **Space**.
- The **Sync root** is the source of truth for synced **Spaces**, **Groups**, and **Saved tabs**.
- A **Remote workspace snapshot** mirrors a **Workspace backup** without replacing the **Sync root** as the source of truth.
- A **Remote workspace snapshot** is refreshed when the user runs a manual sync or backup action, or when automatic sync chooses the local **Sync root** as newer.
- A **Workspace version** is compared with a **Remote workspace snapshot** version to choose whether automatic sync applies remote changes or uploads local changes.
- A **Space** contains zero or more **Groups**.
- A **Group** contains zero or more **Saved tabs**.
- A **Space**, **Group**, or **Saved tab** synced from browser bookmarks keeps the identity of its source bookmark node.
- Browser bookmarks placed outside a **Group** inside the **Sync root** are unsupported sync items until the user moves them into a **Group**.
- Browser bookmark folders placed inside a **Group** are unsupported sync items and are not recursively synced.
- A **Browser tab** becomes a **Saved tab** when the user collects it into a **Group**.
- Multiple **Browser tabs** can be collected together into a new timestamp-named **Group**.
- A **Pinned browser tab** can be collected manually into a **Group**, but bulk collection skips **Pinned browser tabs**.
- A **Group** can be reordered within a **Space**.
- A **Group** can be moved from one **Space** to another with its **Saved tabs**.
- Opening a **Group** creates **Browser tabs** from its **Saved tabs** without removing the **Saved tabs**.
- A **Saved tab** can be reordered within a **Group** or moved to another **Group** in the same **Space**.
- A **Saved tab** can be edited by changing its title or URL.
- Deleting a **Saved tab** removes only the stored shortcut and does not close any **Browser tab**.
- Organizing **Browser tabs** reorders the collectable **Browser tabs** in the current browser window by domain and does not create, remove, or change any **Saved tabs**.
- If the target window currently has any **Browser tab groups**, organizing **Browser tabs** first ungroups all **Browser tab groups** in that window, then sorts the **Browser tabs** by domain, and finally re-applies auto-grouping by base domain (reusing the existing grouping rules without affecting other windows or **Saved tabs**).
- **Browser tabs** are organized first by base domain, then by second- and third-level domains; deeper domains are grouped by their nearest third-level domain. Base domains use the first three octets (`a.b.c`) for IPv4 addresses (sorting within the same `a.b.c` by the full IPv4 address), while preserving IPv6 addresses and common multi-part public suffixes (such as `.com.cn` and `.co.uk`). Tabs with the same domain key are further ordered segment-by-segment by URL path (case-insensitively and numerically), preserving original order when both domain and path segments match.
- Auto-grouping **Browser tabs** operates only on unpinned, ungrouped HTTP/HTTPS **Browser tabs** in the target window; it formats each **Browser tab group** title by stripping trailing `.com` and `.com.cn` suffixes from the base domain (e.g., `github.com` displays as `github`, `alpha.com.cn` displays as `alpha`), merges matching ungrouped **Browser tabs** into an existing **Browser tab group** whose title matches the formatted title (falling back to the full base domain, preserving its color and collapsed state even for a single tab), creates a new expanded **Browser tab group** with the formatted title only when at least 3 ungrouped **Browser tabs** share that base domain without an existing match, and leaves already-grouped **Browser tabs**, **Pinned browser tabs**, **Mytab pages**, non-HTTP/HTTPS tabs, and **Saved tabs** untouched.
- If auto-grouping **Browser tabs** makes no grouping changes in the target window (neither creating a new group nor merging into an existing one) and at least one **Browser tab group** exists in that window, it ungroups all **Browser tab groups** in that window without affecting other windows, **Pinned browser tabs**, or **Saved tabs**.
- A **Mytab page** is not a collectable **Browser tab** and keeps its browser position when **Browser tabs** are organized.
- Opening a duplicate **Mytab page** in a browser window keeps the current **Mytab page** and closes other **Mytab pages** in that window.
- A **Space** can be reordered within the workspace.
- The **Content stage** shows exactly one active **Space** at a time.
- Importing a **Workspace backup** replaces all current **Spaces** with the backup contents.
- Exporting a **Workspace backup** captures all current **Spaces** in their listed order.

## Example dialogue

> **Dev:** "When a **Browser tab** is dragged into a **Group**, should it stay open in the browser?"
> **Domain expert:** "No — once it becomes a **Saved tab**, remove the original **Browser tab** from the session."

> **Dev:** "When all current **Browser tabs** are collected into a new **Group**, should those tabs stay open in the browser?"
> **Domain expert:** "No — bulk collection follows the same rule as single-tab collection: remove the original **Browser tabs** from the session."

> **Dev:** "Should a **Pinned browser tab** be collected when the user saves all current **Browser tabs** into a new **Group**?"
> **Domain expert:** "No — pinned tabs are meant to stay in the browser session unless the user collects one manually."

## Flagged ambiguities

- "tab" can mean either **Browser tab** or **Saved tab**. Use **Browser tab** for live browser state and **Saved tab** for collected shortcuts.
- "fixed tab" means **Pinned browser tab** when referring to a browser-pinned live tab; it does not mean a **Saved tab** that cannot move.
- "organize tabs" means reordering **Browser tabs** in the browser window; it does not mean sorting **Saved tabs** inside a **Group**.
- "group" can mean either a Mytab **Group** (a section of **Saved tabs** inside a **Space**) or a **Browser tab group** (a native Chrome tab group for live **Browser tabs**). Use **Browser tab group** when referring to native browser tab groups.
