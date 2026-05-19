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

**Content stage**:
The center column where the active **Space**, its **Groups**, and **Saved tabs** are arranged.
_Avoid_: Main panel, board

## Relationships

- A **Space** contains zero or more **Groups**.
- A **Group** contains zero or more **Saved tabs**.
- A **Browser tab** becomes a **Saved tab** when the user collects it into a **Group**.
- A **Saved tab** can be reordered within a **Group** or moved to another **Group** in the same **Space**.
- The **Content stage** shows exactly one active **Space** at a time.

## Example dialogue

> **Dev:** "When a **Browser tab** is dragged into a **Group**, should it stay open in the browser?"
> **Domain expert:** "No — once it becomes a **Saved tab**, remove the original **Browser tab** from the session."

## Flagged ambiguities

- "tab" can mean either **Browser tab** or **Saved tab**. Use **Browser tab** for live browser state and **Saved tab** for collected shortcuts.
