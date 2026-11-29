---
marp: true
theme: marpora-nordic
paginate: true
---

<!-- _class: title -->
<!-- _paginate: false -->

# Architecture Review
Service boundaries, latency budgets, and rollout plan

Platform Engineering · Q4

<!-- Introduce the scope of the review and the three decisions we need today. -->

---

## System Goals & Constraints

- Keep p99 read latency under **35 ms** across all regions
- Isolate tenant storage without cross-region write locks
- Zero-downtime schema migrations for active workspaces

<div class="callout">
Every slide title stays anchored at the top so dense tables and short summaries align cleanly.
</div>

<!-- Emphasize that p99 latency and zero-downtime migrations are non-negotiable constraints. -->

---

## Request Lifecycle

<div class="flow">
  <span>1. Edge Verify</span>
  <span>2. Route Shard</span>
  <span>3. Read Replica</span>
  <span>4. Stream Diff</span>
</div>

Most requests resolve at step 3 without touching the primary write coordinator.

<!-- Walk through the four stages and note where caching applies. -->

---

<!-- _class: statement -->

# Simplicity scales better than cleverness.

<!-- Pause for questions before diving into the two-column trade-off analysis. -->

---

## Storage Options Compared

<div class="columns">
<div>

### Single-Region Primary
- Strong read-after-write guarantees
- Simple operational runbook
- Higher cross-continent read latency

</div>
<div>

### Regional Read Replicas
- Sub-20 ms local reads globally
- Requires explicit staleness budgets
- Clean failover per availability zone

</div>
</div>

<!-- Recommend Regional Read Replicas with a 500 ms staleness budget for non-billing reads. -->

---

## Rollout Milestones

| Phase | Target | Verification |
| --- | --- | --- |
| Canary | 5% internal traffic | Error budget &amp; p99 |
| Regional | US &amp; EU clusters | Synthetic failover |
| Global | 100% production | 7-day soak test |

<!-- Confirm owners and dates for each rollout gate. -->

---

<!-- _class: closing -->

# Ready for sign-off.

Next review: Thursday 10:00 UTC

<!-- Ask for final approval on the migration schedule. -->
