# Agent Lab launcher security

The dashboard has no runner command channel. Each local launch requires the operator to inspect instructions, the selected installation, the canonical disposable workspace and the permission profile. The launcher stays within `tests/.day1-live/lab/<slot>/workspace`, uses only the reviewed isolated plugin, preserves MXC and refuses privilege escalation. An atomic local run lock limits the slot to one active invocation. An exclusive marker prevents retry of the same task in that slot.

Task IDs are correlation markers, not credentials or cryptographic proof of user intent. The installation credential remains in the uploader, and its authenticated agent ID gates accepted task evidence. Copy the task file only to a trusted machine. Keep state outside the disposable workspace. Delete the local packet when it is no longer required.

The launcher classifies raw CLI output in memory and prints only diagnostic codes and the process exit code. It imposes a 180-second subprocess timeout and attempts owned process-tree shutdown on timeout or Ctrl+C. Full descendant cancellation, timeout receipts and live privilege approval are unverified. Native hook process failures can still fail open. Hosted and unhooked execution paths retain the existing coverage limits.
