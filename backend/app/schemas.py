from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from .profiling import phase

Digest = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]
Identifier = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9_.-]{1,64}$")]
Label = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9 ._-]{0,79}$")]
Count = Annotated[int, Field(ge=0, le=2**53 - 1)]
Stage = Literal["understand", "locate", "verify", "find-solution", "implement", "test"]
STAGES = ("understand", "locate", "verify", "find-solution", "implement", "test")


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Tokens(Strict):
    input: Count
    output: Count


class Event(Strict):
    schemaVersion: Literal[1]
    eventId: Digest
    eventType: Literal["SessionStart", "SessionEnd", "PreToolUse", "PostToolUse", "PostModelRequest", "PermissionRequest"]
    timestamp: str
    sessionId: Digest
    toolCallId: Digest | None = None
    toolName: Literal["Bash", "apply_patch", "other"] | None = None
    actionCategory: Literal["patch", "shell", "mcp", "other"] | None = None
    decision: Literal["allow", "deny"] | None = None
    executionStatus: Literal["observed", "allowed", "blocked", "executed", "failed", "pending-approval", "unknown"]
    policyId: Identifier | None = None
    policyVersion: Identifier | None = None
    severity: Literal["low", "medium", "high"] | None = None
    incidentId: Digest | None = None
    sanitizedResource: Literal["workspace-resource"] | None = None
    reasonCode: Literal["destructive", "sensitive", "protected", "boundary", "tool", "repeat", "budget",
                        "approval", "unsupported", "internal", "allowed"] | None = None
    durationMs: Count | None = None
    hookElapsedMs: Count | None = None
    sessionCallCount: Count | None = None
    repetitionCount: Count | None = None
    tokenUsage: Tokens | None = None
    labTaskId: Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{32}$")] | None = None

    @property
    def occurred(self):
        return datetime.fromisoformat(self.timestamp).astimezone(UTC)

    @model_validator(mode="after")
    def validate_event(self):
        if len(self.timestamp) > 40 or datetime.fromisoformat(self.timestamp).utcoffset() is None:
            raise ValueError("Timestamp must include a timezone")
        states = {
            "SessionStart": {"observed"}, "SessionEnd": {"observed"},
            "PreToolUse": {"allowed", "blocked"}, "PostToolUse": {"executed", "failed", "unknown"},
            "PostModelRequest": {"observed", "failed"}, "PermissionRequest": {"pending-approval"},
        }
        if self.executionStatus not in states[self.eventType]:
            raise ValueError("Invalid execution state")
        if self.eventType in {"PreToolUse", "PostToolUse"} and not self.toolCallId:
            raise ValueError("Missing tool call identifier")
        if self.eventType == "PreToolUse":
            if self.decision != ("deny" if self.executionStatus == "blocked" else "allow"):
                raise ValueError("Decision is inconsistent")
            if self.decision == "deny" and (not self.incidentId or not self.severity or not self.reasonCode):
                raise ValueError("Missing denial evidence")
        elif self.decision or self.incidentId:
            raise ValueError("Unexpected decision or incident")
        if self.tokenUsage and self.eventType != "PostModelRequest":
            raise ValueError("Unexpected token usage")
        if self.labTaskId and self.eventType != "SessionStart":
            raise ValueError("Unexpected task correlation")
        return self


class Batch(Strict):
    events: Annotated[list[Event], Field(min_length=1, max_length=100)]

    @model_validator(mode="wrap")
    @classmethod
    def profile_validation(cls, value, handler):
        with phase("validate"):
            return handler(value)


class Enrollment(Strict):
    displayName: Label | None = None
    harness: Literal["codex"]
    harnessVersion: Identifier
    pluginVersion: Identifier
    capabilities: Annotated[list[Literal["hooks", "token-usage", "approval-observations"]], Field(max_length=8)] = []


class Heartbeat(Strict):
    expectedAgentId: Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{32}$")] | None = None
    degraded: bool = False
    backlog: Count = 0
    dropped: Count = 0


class Rule(Strict):
    id: Identifier
    name: Annotated[str, Field(min_length=1, max_length=400)]
    description: Annotated[str, Field(min_length=1, max_length=400)]
    recommendation: Annotated[str, Field(min_length=1, max_length=400)]
    enabled: bool
    kind: Literal["destructive", "sensitive", "protected", "boundary", "tool", "repeat", "budget", "approval"]
    match: Annotated[list[Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9_*./:-]{1,256}$")]], Field(max_length=128)]
    decision: Literal["allow", "deny"]
    severity: Literal["low", "medium", "high"]
    priority: Annotated[int, Field(ge=-(2**53 - 1), le=2**53 - 1)]
    threshold: Annotated[int, Field(ge=1, le=10000)] | None = None
    windowMs: Annotated[int, Field(ge=1, le=3600000)] | None = None

    @model_validator(mode="after")
    def validate_rule(self):
        if self.decision == "allow" and self.kind != "tool":
            raise ValueError("Only tool rules may allow an action")
        if self.kind in {"repeat", "budget"} and self.threshold is None:
            raise ValueError("Missing threshold")
        if self.kind == "repeat" and self.windowMs is None:
            raise ValueError("Missing repetition window")
        return self


class Policy(Strict):
    version: Identifier
    rules: Annotated[list[Rule], Field(min_length=1, max_length=128)]

    @model_validator(mode="after")
    def distinct_rules(self):
        if len({rule.id for rule in self.rules}) != len(self.rules):
            raise ValueError("Policy rule IDs must be unique")
        return self


class PolicyWrite(Strict):
    name: Label | None = None
    configuration: Policy | None = None
    active: bool | None = None
    target: Identifier | None = None


class Acknowledgment(Strict):
    policyId: Identifier
    version: Identifier
    digest: Digest
    status: Literal["applied", "rejected"]


class Evidence(Strict):
    agentId: Identifier
    stage: Stage
    eventId: Digest
    outcome: Literal["pass", "fail"]


class BatchReceipt(Strict):
    acknowledged: list[Digest]
    inserted: Count


class EnrollmentReceipt(Strict):
    agentId: Identifier
    credential: str


class HeartbeatReceipt(Strict):
    heartbeatSeconds: int
    connection: Literal["connected", "degraded"]


class PolicyDelivery(Strict):
    policyId: Identifier
    version: Identifier
    digest: Digest
    configurationText: str


class StoredEvent(Strict):
    sequence: int
    agent_id: Identifier
    id: Digest
    session_id: Digest
    tool_call_id: Digest | None
    kind: str
    occurred_at: datetime
    received_at: datetime
    payload: Event


class EventPage(Strict):
    items: list[StoredEvent]
    nextCursor: int
