---
marp: true
theme: marpora-mono
paginate: true
---

<!-- _class: title -->
<!-- _paginate: false -->

# Zero-Copy Parsers
Designing fast, predictable state machines in Rust

Systems Workshop · Session 02

<!-- Introduce the workshop goal: parsing 1M lines/sec with zero heap allocations on the hot path. -->

---

## Why Zero-Copy Matters

- Avoids per-token `String` allocations on the critical path
- Keeps working sets inside L1/L2 CPU caches
- Makes worst-case tail latency deterministic under load

<div class="callout">
Titles stay locked at the top of every slide so code listings and bullet lists never shift your eyes.
</div>

<!-- Highlight that allocation-free slices (&[u8]) also simplify lifetime reasoning. -->

---

## Anatomy of a Slice Scanner

```rust
pub struct Scanner<'a> {
    bytes: &'a [u8],
    cursor: usize,
}

impl<'a> Scanner<'a> {
    pub fn next_line(&mut self) -> Option<&'a [u8]> {
        let rest = self.bytes.get(self.cursor..)?;
        let len = rest.iter().position(|&b| b == b'\n').unwrap_or(rest.len());
        self.cursor += len + usize::from(len < rest.len());
        Some(&rest[..len])
    }
}
```

<!-- Walk through how cursor advances past the newline without copying bytes. -->

---

<!-- _class: statement -->

# Measure cache misses before tuning instructions.

<!-- Remind participants to profile with perf or Instruments before micro-optimizing. -->

---

## Trade-Offs in Practice

<div class="columns">
<div>

### Borrowed Slices (`&'a [u8]`)
- Zero heap allocations
- Bound to input buffer lifetime
- Ideal for single-pass validation

</div>
<div>

### Owned Arena (`Bump`)
- Decouples output from input buffer
- Contiguous memory with O(1) reset
- Great for ASTs and long-lived IR

</div>
</div>

<!-- Compare when to borrow directly vs. when an arena allocator is worth it. -->

---

## Benchmark Summary

| Implementation | Throughput | Heap Allocs |
| --- | --- | --- |
| Naive `split('\n')` | 410 MB/s | 1.2M / sec |
| `Scanner<'a>` | 2.8 GB/s | 0 / sec |
| SIMD `memchr` | 9.4 GB/s | 0 / sec |

<!-- Point out the 23x speedup from eliminating allocations and scanning with memchr. -->

---

<!-- _class: closing -->

# git checkout bench-02

Open `benches/scanner.rs` and run `cargo bench`.

<!-- Direct attendees to the hands-on benchmark exercise. -->
