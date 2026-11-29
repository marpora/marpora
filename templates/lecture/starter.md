---
marp: true
theme: marpora-lecture
paginate: true
---

<!-- _class: title -->
<!-- _paginate: false -->

# Data Structures &amp; Algorithms
## Lecture 04 — Trees &amp; Traversal

Course Instructor
Fall Semester

<!-- Welcome students and check that the projector and polling session are live. -->

---

## Today's Agenda

- Review binary tree terminology and node invariants
- Compare recursive **DFS** orders: pre-order, in-order, post-order
- Trace iterative **BFS** using a queue
- Analyze time and space complexity across balanced vs. skewed trees

<!-- Keep this slide brief; spend most of the lecture on live tracing and the poll check. -->

---

## Three Ways to Visit Every Node

<div class="cols3">
<div>

### Pre-order
* **Visit root**
* Traverse left
* Traverse right

</div>
<div>

### In-order
* Traverse left
* **Visit root**
* Traverse right

</div>
<div>

### Post-order
* Traverse left
* Traverse right
* **Visit root**

</div>
</div>

<div class="box">
In a Binary Search Tree, <strong>in-order</strong> traversal yields keys in sorted order.
</div>

<!-- Pause after showing the three orders and ask which order deletes a tree safely (post-order). -->

---

## Breadth-First Search (Level Order)

<div class="cols">
<div>

```cpp
void bfs(Node* root) {
  if (!root) return;
  std::queue<Node*> q;
  q.push(root);
  while (!q.empty()) {
    Node* cur = q.front(); q.pop();
    visit(cur);
    if (cur->left)  q.push(cur->left);
    if (cur->right) q.push(cur->right);
  }
}
```

</div>
<div>

### Complexity

| Measure | Cost |
| --- | --- |
| Time | $O(n)$ |
| Queue space (worst) | $O(n)$ |
| DFS stack (balanced) | $O(\log n)$ |

</div>
</div>

<!-- Point out that a complete binary tree has roughly n/2 leaves in the queue at the last level. -->

---

<!-- _class: clicker -->

## Which traversal visits leaves before their parents?

Assume a non-empty binary tree where every node is printed when visited.

- **A.** Pre-order
- **B.** In-order
- **C.** Post-order
- **D.** Level-order (BFS)

<!-- Give 60 seconds for peer discussion before revealing the answer slide. -->

---

<!-- _class: answer -->

## Answer: C — Post-order

<div class="cols">
<div>

### Why C is correct

- **Post-order** visits `left`, then `right`, then the parent node.
- Useful for freeing memory or evaluating expression trees.

</div>
<div>

### Why others are not

- <span class="bad">Pre-order</span> visits the root first.
- <span class="bad">In-order</span> visits the root before the right subtree.
- <span class="bad">BFS</span> visits shallow parents before deeper leaves.

</div>
</div>

<!-- Walk through a 3-node example on the board if fewer than 75% answered C. -->

---

<!-- _class: divider -->

# Next: Binary Search Trees

Read Chapter 4.3 before Wednesday's lab.

<!-- Remind students about the upcoming lab checkpoint and office hours. -->
