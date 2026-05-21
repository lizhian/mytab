# Remote snapshots use whole-workspace replacement

Mytab stores S3 sync data as complete **Workspace backup** JSON snapshots and applies remote updates by replacing the local **Sync root** children, using last-write-wins when multiple devices upload changes. This matches the existing import/export boundary and avoids fragile cross-device bookmark-node identity merging, accepting that concurrent offline edits can overwrite each other and should be recovered from automatic backups when needed.
