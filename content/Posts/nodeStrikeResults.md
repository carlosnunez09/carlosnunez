---
title: "NodeStrike Results: Custom C++ UDP Server vs. Godot ENet"
date: 2026-12-07
description: "Final results of my CSC 499 research: a cloud benchmark of a custom C++ UDP server against Godot's ENet server, up to 300 clients."
showToc: true
TocOpen: false
draft: false
hidemeta: false
comments: false
author: "Carlos Nunez"
searchHidden: false
disableShare: true
---

This is the last post in the NodeStrike series. The [proposal](/posts/nodestrike/) laid out the question and the [execution post](/posts/nodestrikeexecution/) covered how the servers and the test harness were built. The full paper is finished, and this post sums up what it found.

📄 **[Download the full paper (PDF, 23 pages)](/papers/NodeStrike_Custom_UDP_vs_Godot_ENet.pdf)**

**Custom UDP Server vs. Godot ENet: A Cloud Benchmark of Multiplayer Server Capacity**
Carlos L. Nunez, Department of Computer Science and Engineering, Shippensburg University. Mentor: Dr. Girard, CSC 499 Senior Research Methods, Fall 2026.

---

## The short answer

- **Ping:** ENet was slightly faster, by 0.5 to 2.2 ms, at every load.
- **Missed snapshots:** the C++ server kept almost every snapshot. ENet started missing them above about 160 clients, and the misses grew into the thousands per run.
- **Dropped clients:** neither server dropped a single client, all the way to 300.
- **The real limit was the test machines.** At 299 clients the servers were only using 13% (C++) and 17% (ENet) CPU, while the client VMs running the bots were at 88 to 94%. Neither server hit its own ceiling.

So, for a Godot developer: **ENet is enough** when a couple of milliseconds of ping matter more than an occasional lost snapshot and you stay under roughly 160 clients. **A custom server pays off** when every snapshot matters at high client counts, at the cost of building everything ENet gives you for free.

---

## The setup

Both servers ran the same workload, **NodeStrike**: a 20×20 grid where every client is a bot that moves one tile per tick and reports its position. The server runs at **20 Hz** (one tick every 50 ms). Each tick it reads the positions that came in, updates its player table, and sends every client a **snapshot** of where everyone is (16 + 12N bytes for N players).

Everything ran on Google Cloud in one zone: one `e2-standard-2` server VM and three `n2-standard-4` client VMs, all driven by an automated harness.

| Term | Meaning |
|:---|:---|
| Ping | Time from a client's last position update until the next snapshot arrives (includes waiting for the next tick) |
| Gap | A missing snapshot sequence number, meaning that snapshot was lost |
| Tick rate | Ticks the server actually completes per second. Healthy is about 20 Hz |

There were two tests, each run **8 times per server**:

1. **Progressive ladder:** add clients one at a time from 1 up to 300, holding each count for 10 seconds. This shows where performance starts to slip.
2. **20-minute hold:** ramp up to a fixed load (180, 260, 270 or 300 clients) and hold it for 20 minutes with no new clients. This shows whether performance stays steady.

---

## Test 1: progressive ladder

Mean of 8 runs at selected client counts (lowest and highest run in brackets):

| Server | Clients | Ping (ms) | Gaps per 10 s | Tick (Hz) | Server CPU |
|:---|---:|---:|---:|---:|---:|
| C++ | 100 | 29 (26–31) | 0 | 20.00 | 4.4% |
| C++ | 200 | 33 (32–35) | 0 | 20.00 | 8.9% |
| C++ | 299 | 39 (38–41) | 0 | 20.00 | 13.3% |
| ENet | 100 | 28 (25–30) | 0 | 20.01 | 4.7% |
| ENet | 200 | 33 (32–34) | 10 (7–16) | 20.00 | 9.5% |
| ENet | 299 | 37 (36–40) | 145 (116–201) | 19.99 | 16.6% |

Over a whole ladder run, the C++ server missed **0 snapshots in 7 of 8 runs** (5 in the other). ENet missed between **3,807 and 6,951** per run. Both servers kept 100% of clients responding and held 20 Hz the whole way.

---

## Test 2: 20-minute holds

At 300 clients, both servers stayed stable for the full 20 minutes. Every client kept responding, each got about 20 snapshots per second, and the tick rate stayed at 20 Hz.

- **C++:** ping held near 39 ms, with a median of 0 missed snapshots per run.
- **ENet:** ping held near 37 ms, but it missed about 70 to 95 snapshots every 10 seconds, a median of 11,391 per run. That's only 0.16% of all snapshots (0.21% in the worst run), but it never stopped.
- **Server CPU** averaged about 11% for C++ and 16% for ENet.

---

## Hypothesis tests

Each test compares the 8 runs of one server against the 8 runs of the other (α = 0.05, two-sided). Ping used Welch's t test. Gaps used the Mann–Whitney test, since many C++ runs had zero.

| Hypothesis | Load | C++ | ENet | p | Result |
|:---|:---|---:|---:|---:|:---|
| H1: ping differs | Ladder 200–299 | 35.8 ms | 34.1 ms | < 0.001 | Differs, **ENet lower** |
| H1: ping differs | Hold 300 | 39.0 ms | 36.8 ms | < 0.001 | Differs, **ENet lower** |
| H2: gaps differ | Ladder 200–299 | 0 | 4,569 | ≈ 0.0002 | Differs, **ENet more** |
| H2: gaps differ | Hold 300 | 1 | 11,781 | ≈ 0.0002 | Differs, **ENet more** |
| H3: dropped clients differ | All runs | 0 of 40 | 0 of 40 | 1.0 | No difference |

The ping result went the opposite way from what I expected going in: I thought the custom server would win on latency, and it didn't. ENet had lower ping at every load I tested (the paper has all six loads). The gap result matched the prediction. At low loads (10–150 clients) the gap difference was tiny (0.6 vs. 6.5 per run) and doesn't hold up after a Bonferroni correction, so the real difference starts above about 160 clients.

---

## What changed since the execution post

The [execution post](/posts/nodestrikeexecution/) shared early numbers from a single quick run, where ENet looked like it fell apart after about 148 clients. With both protocol fixes applied, 8 full runs per server, and 10 seconds per step, that turned out not to hold: ENet never dropped a client, and its ping stayed at about 40 ms or less. What does hold up is that ENet loses more snapshots as load grows.

---

## Limitations

- The client VMs ran out of CPU before either server did, so neither server's maximum capacity was found.
- Everything ran in one cloud zone on one server size. Home internet adds delay and loss that wasn't tested.
- Ping is a proxy (it includes the wait for the next tick), and gaps are counted at the protocol level. Both are good for comparing the two servers, but they aren't absolute network measurements.

---

## Wrapping up

Considering how much work each one takes, Godot's ENet server is still a good choice for most games. The custom C++ server earns its extra effort when you need every snapshot at high player counts. The full method, all the graphs, and every table are in the [paper](/papers/NodeStrike_Custom_UDP_vs_Godot_ENet.pdf).

Thanks to Dr. Girard for mentoring this project!
