# Native enforcement coverage

| Surface | Evidence and boundary |
| --- | --- |
| apply_patch | Live Windows Codex/MXC allowed edit, protected denial, unchanged hash and same-target sandbox control. |
| PowerShell literal commands | Live native invocation of a safe literal command. Grammar coverage remains limited to supported verbs and literal arguments. |
| Sensitive shell reads | Live synthetic .env read denied. No real credential file was accessed. |
| Protected shell writes | A native PowerShell write to a protected synthetic target was denied and the target hash stayed unchanged. |
| Repeated native calls | The fourth identical shell call was denied. The three permitted invocations each had an observed native command outcome. |
| Unauthorized MCP | Live disposable stdio tool call was intercepted. No marker file was created. The test does not establish coverage for every MCP server or hosted path. |
| Session budget | After the uploader applied an approved policy, two distinct native shell calls executed and the third was denied under that policy version. |
| Permission observations | Hook contract verified directly. A live escalation approval observation remains unverified. The fixture uses native MXC with approval policy set to never. |
| Hosted tools and interactive continuation | Hosted paths and later write_stdin calls remain outside the fresh local pre-hook guarantee. |
| Hook process crash | Native fault fixture demonstrates that Codex can proceed after a hook crash. Retain native sandboxing. |

The telemetry labels retain unknown execution outcomes unless Codex provides sufficient evidence. Native raw command output stays outside ingestion and application diagnostics.
