# Bookmark sync root as source of truth

Mytab uses a browser bookmark folder, the **Sync root**, as the source of truth for synced **Spaces**, **Groups**, and **Saved tabs**. This keeps edits made in the browser bookmark manager and edits made in Mytab convergent, while local extension storage remains limited to UI metadata and migration state that browser bookmarks cannot represent.

**Consequences**

- The **Sync root** is tracked by browser bookmark node id, not by name, so users may rename or move the folder after setup.
- The bookmark tree shape defines the workspace: folders directly inside the **Sync root** are **Spaces**, folders directly inside a **Space** are **Groups**, and bookmarks directly inside a **Group** are **Saved tabs**.
- Unsupported bookmark structures inside the **Sync root** are surfaced but not automatically moved or flattened.
- Mytab operations write through the browser bookmarks API and then refresh from the **Sync root** instead of maintaining a second primary workspace copy in extension storage.
- Existing local workspace data is migrated only with user confirmation and retained afterward as a migration backup, not as an active data source.
- Workspace backup import/export is expressed through the **Sync root**: export captures only supported workspace structure, while import replaces the **Sync root** children without deleting the **Sync root** itself.
