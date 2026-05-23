# Version-based automatic S3 sync

Mytab runs automatic S3 sync by comparing the local **Workspace version** with the remote **Workspace backup** version every 60 seconds, then replacing the older side with the newer complete workspace snapshot. When a device has no local version baseline and a remote snapshot already exists, automatic sync waits for the user to run one manual sync direction first, avoiding an unsafe guess that could overwrite the wrong workspace while preserving the whole-workspace replacement model from ADR-0004.
