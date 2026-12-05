# Incident resolution workflow

Apply immediate security blocking before opening the resolution workflow. A resolution, recommendation, or approval never overrides AgentGuard policy or native restrictions.

| Step | Operator or agent action | Evidence to record |
| --- | --- | --- |
| 1. Understand | Identify the problem and expected behavior. | Incident summary and trigger |
| 2. Locate | Identify the affected resource, tool, and execution context. | Redacted resource reference and correlation IDs |
| 3. Verify | Confirm the issue using available evidence. | Reproduction or observations and confidence limits |
| 4. Find a safe solution | Select a policy-compliant remedy and obtain any required authorization. | Proposed remedy, applicable rule, and authorization |
| 5. Implement | Let the original coding agent implement the authorized solution under existing controls. | Action outcome and associated events |
| 6. Test and verify | Test the outcome and investigate any further failures. | Test procedure, expected and actual results, remaining failures |

Record the final test results with the incident. Leave it open when a required check fails or evidence is missing. Mark it resolved only when the successful evidence supports closure. Reopen it if later evidence invalidates that conclusion.
