---
title: "Custom UDP Server vs. Godot ENet: A Cloud Benchmark of Multiplayer Server Capacity"
date: 2026-10-04
description: "A cloud benchmark of a custom C++ UDP server and Godot's ENet server with up to 300 bot clients, comparing ping, snapshot gaps, CPU and tick rate."
showToc: true
TocOpen: false
draft: false
hidemeta: false
comments: false
author: "Carlos Nunez"
searchHidden: false
disableShare: true
mermaid: true
math: true
---
> **Update (December 2026):** The final paper is done. Jump to the [Simulator](#nodestrike-simulator), read the full text in [Final Results](#final-results), or download the [PDF](/papers/NodeStrike_Custom_UDP_vs_Godot_ENet.pdf).

In this post I'll walk through how NodeStrike uses a custom UDP implementation to power online multiplayer in Godot—and why that matters.

## Implementations Using ENet

Godot ships with its own high-level networking layer built on ENet. It covers sync data, RPCs, and connection management out of the box. Because it's engine-native, running a server means you need a headless Godot executable—which adds overhead even when graphics and audio are stripped.

### Peer-to-Peer (ENet — Godot)

{{< rawhtml >}}
<figure class="article-figure">
<div class="mermaid">
flowchart LR
    subgraph PeerA["Peer A (Godot)"]
        A1["ENetMultiplayerPeer"]
        A2["Game Logic"]
    end
    subgraph PeerB["Peer B (Godot)"]
        B1["ENetMultiplayerPeer"]
        B2["Game Logic"]
    end
    A1 -- "ENet: connect to B IP:port" --> B1
    B1 -- "ENet: connect to A IP:port" --> A1
    A2 -- "send input/state" --> A1
    B2 -- "send input/state" --> B1
    A1 -- "receive remote state" --> A2
    B1 -- "receive remote state" --> B2

    classDef godot fill:#8b5cf6,stroke:#6d28d9,color:#fff
    classDef logic fill:#3b82f6,stroke:#1d4ed8,color:#fff

    class A1,B1 godot
    class A2,B2 logic
</div>
<figcaption>Direct ENet connection between two Godot peers.</figcaption>
</figure>
{{< /rawhtml >}}

Direct peer-to-peer works well for simple or local network games, but it has real limits:

- **Network restrictions** — many home routers block unsolicited inbound connections, making direct peer connections unreliable outside local networks.
- **Host authority** — all state originates from Peer A, so if the host drops, the session dies.

For online play a relay server resolves the routing problem:

{{< rawhtml >}}
<figure class="article-figure">
<div class="mermaid">
flowchart LR
    subgraph PeerA["Peer A (Godot)"]
        A1["ENetMultiplayerPeer"]
        A2["Game Logic"]
    end
    subgraph PeerB["Peer B (Godot)"]
        B1["ENetMultiplayerPeer"]
        B2["Game Logic"]
    end
    subgraph Relay["Relay Server (acts like VPN)"]
        R1["Forward traffic between peers"]
    end
    subgraph Wrapper["Matchmaking / API Wrapper"]
        W1["Friend Finder / Session Manager"]
    end
    A1 -- "Connect via relay" --> R1
    B1 -- "Connect via relay" --> R1
    R1 -- "Forward packets" --> A1
    R1 -- "Forward packets" --> B1
    A2 -- "send input/state" --> A1
    B2 -- "send input/state" --> B1
    A1 -- "receive remote state" --> A2
    B1 -- "receive remote state" --> B2
    W1 -- "Provides peer addresses / relay info" --> A1
    W1 -- "Provides peer addresses / relay info" --> B1

    classDef godot fill:#8b5cf6,stroke:#6d28d9,color:#fff
    classDef logic fill:#3b82f6,stroke:#1d4ed8,color:#fff
    classDef relay fill:#f87171,stroke:#dc2626,color:#fff
    classDef match fill:#10b981,stroke:#047857,color:#fff

    class A1,B1 godot
    class A2,B2 logic
    class R1 relay
    class W1 match
</div>
<figcaption>Peers exchange game state through a relay after matchmaking.</figcaption>
</figure>
{{< /rawhtml >}}

---

## Peer-to-Server

A central authoritative server is a cleaner model for online multiplayer: all clients connect to one endpoint, the server owns state, and any client can join or drop without taking others down.

### Godot Client → Godot Server (ENet)

One approach keeps everything inside the Godot ecosystem. A Python HTTP API acts as a matchmaker: when a client asks for a game, the API spins up a headless Godot instance and returns its port.

{{< rawhtml >}}
<figure class="article-figure">
<div class="mermaid">
flowchart LR
    Peer["Godot Peer (Client)"]
    API["Python Server (HTTP API)"]
    Manager["Godot Instance Manager"]
    GS["Godot Server Instance"]

    Peer -->|"HTTP Request: Get Port"| API
    API --> Manager
    Manager -->|"Launches Instance"| GS
    API -->|"Returns Port"| Peer
    Peer -->|"Game Connection"| GS

    classDef client fill:#3b82f6,stroke:#1d4ed8,color:#fff
    classDef server fill:#f87171,stroke:#dc2626,color:#fff
    classDef infra fill:#10b981,stroke:#047857,color:#fff
    classDef api fill:#facc15,stroke:#ca8a04,color:#000

    class Peer client
    class GS server
    class Manager infra
    class API api
</div>
<figcaption>A Python API starts a headless Godot server and returns its port to the client.</figcaption>
</figure>
{{< /rawhtml >}}

The downside: each Godot server instance still carries full engine overhead, which limits how many concurrent games a single host can support.

### Godot → Custom Server (C++ / Go / Python UDP)

> **This is the core approach for NodeStrike.** Bypassing ENet lets us write only the code we actually need—no scene tree, no physics tick, no engine overhead.

For reference material on raw UDP: [UDP server–client implementation in C/C++](https://www.geeksforgeeks.org/cpp/udp-server-client-implementation-c/)

**Why UDP over TCP?**
- **Lower latency** — no handshake or retransmission delay; stale packets are simply dropped.
- **Higher throughput** — less per-packet overhead means more state updates per second.
- **Scalability** — a single-threaded UDP loop can handle hundreds of clients without thread-contention or kernel TCP buffers becoming a bottleneck.

---

## The NodeStrike Benchmarking Project

To rigorously compare a custom C++ UDP server against Godot's ENet under identical load, NodeStrike was built to scale from a handful of clients up to hundreds. Here is what that work involved.

### Phase 1 — Moving from Azure to GCP

Azure's student quotas, restricted regions, and connection-drop issues made large-scale VM fleets impractical. Switching to Google Cloud Platform (GCP) gave us stable, fast VM provisioning and teardown at the scale required.

### Phase 2 — Automation Scripts

Three Python tools drive the whole pipeline:

| Script | Role |
|:---|:---|
| `gcp_nodestrike_fleet.py` | Provisions 1 server VM + 3 client VMs, uploads and compiles code, runs tests, downloads logs, tears everything down. |
| `discpatch.py` | Orchestrates a test campaign—ramps client counts slowly (1 → 10 → 11 → … → 300), holding each state for a set window to find the exact degradation threshold. |
| `analyze_granular_results.py` | Processes millions of data points into CSV files and HTML reports covering CPU, tick rate, ping, and failure events. |

### Phase 3 — Protocol Fixes

Before running the large tests, critical issues were found and fixed:

- **8-bit player ID overflow** — the C++ server used `uint8_t` IDs, which would wrap around after 255 players. Upgraded to 32-bit IDs and added packet chunking to stay within MTU.
- **Godot ENet payload size** — ENet was sending full Dictionary snapshots. Switched to a packed `PackedByteArray` binary format, dramatically cutting CPU load.
- **C++ ping measurement** — the server was reporting 0 ms latency because no round-trip timing existed. Added a ping/pong packet system for accurate latency under load.

### Phase 4 — Final Benchmark

With both protocol fixes in, the full benchmark ran 8 times per server: a ladder from 1 to 300 clients and 20-minute holds at 180, 260, 270 and 300 clients. Early quick runs made it look like ENet fell apart after about 148 clients, but the full runs showed otherwise. The full paper, with its results and graphs, is in [Final Results](#final-results).

---

## Running the Tools

After authenticating with `gcloud auth login`, run a full test campaign with the dispatcher:

```powershell
python ".\southfire server\discpatch.py" `
  --project tonal-feat-507919-j7 `
  --profile granular `
  --execute
```

By default this tests both ENet and C++ from 1 up to 300 clients, holding each count for 10 seconds and repeating 3 times. Reports are saved automatically to `bench_results_gcp/`.

---

## NodeStrike Simulator

NodeStrike is the small grid game behind the benchmark: every client is a bot that moves one tile per 20 Hz tick and reports its position, and the server answers each client with a snapshot of all players. Drag the client count past about 160 with the ENet server and watch gaps appear, while the C++ server stays clean; ping is slightly lower on ENet. Ping, gaps, CPU and tick rate come from the paper's measurements.

{{< nodestrike-sim >}}

## Final Results

Below is the full text of the final paper, **Custom UDP Server vs. Godot ENet: A Cloud Benchmark of Multiplayer Server Capacity**, by Carlos L. Nunez (Department of Computer Science and Engineering, Shippensburg University; mentor: Dr. Girard; CSC 499 Senior Research Methods, Fall 2026).

📄 **[Download the full paper (PDF, 23 pages)](/papers/NodeStrike_Custom_UDP_vs_Godot_ENet.pdf)**

### Abstract {#paper-abstract}

Developers who build multiplayer games in Godot must choose between the engine’s built-in ENet dedicated server and a custom server written outside the engine. We compare a custom C++ UDP server with Godot’s ENet headless server under the same workload, NodeStrike, a 20×20 grid game in which every client is a bot that moves one tile per 20 Hz tick and reports its position to the server. Both servers run on Google Cloud with one server VM and three client VMs. Two tests are used: a progressive ladder that adds clients from 1 to 300, run eight times per backend, and a 20-minute hold at fixed loads of 180 to 300 clients, run eight times per backend and target. We measure latency, packet handling (snapshots received per client per second), clients dropped, and server tick rate. ENet had slightly lower ping (0.5–2.2 ms) at every load, but the C++ server had far fewer missed snapshots, which for ENet grew into the thousands per run above about 160 clients; neither server dropped a client up to 300, and the client machines, not the servers, set that limit.

*Index Terms*—game networking, UDP, ENet, Godot, tick rate, server capacity, benchmarking

### I. Introduction {#sec-intro}

The Godot game engine ships with a built-in multiplayer API built on ENet, a UDP-based reliability library <a href="#ref-1">[1]</a>, and also exposes PacketPeerUDP for connecting clients to custom servers over raw UDP <a href="#ref-2">[2]</a>. ENet provides remote procedure calls, scene synchronization, automatic packet reliability, and connection management out of the box, but its dedicated server runs as a full Godot engine instance <a href="#ref-3">[3]</a>, carrying overhead that pure networking may not require. A custom C++ UDP server eliminates that overhead and gives the developer full control, at the cost of manually reimplementing what ENet provides by default.

The problem this paper addresses is the lack of a controlled comparison between these two backends in the context of a Godot client. Developers currently rely on assumptions, forum posts, and benchmarks from unrelated engines. We did not find a published study that isolates how Godot’s ENet dedicated server performs against a C++ UDP server when both serve the same Godot client under identical workloads.

This paper produces that comparison with three components: a custom C++ UDP server, a headless Godot ENet dedicated server, and a shared Godot client that can connect to either backend. A demo game, NodeStrike, provides a consistent network workload, and an automated benchmarking tool on Google Cloud scales the client count in controlled increments, up to 300 clients. We record and compare latency, packet handling (snapshots received per client per second and skipped snapshots), clients dropped, and server tick rate across both backends.

We ask three research questions, one for each hypothesis in <a href="#sec-hyp">Section III</a>: does ping differ between the two servers, do snapshot gaps differ, and do the servers drop different numbers of clients? In short, ENet had a slightly lower ping (by 0.5–2.2 ms) but far more snapshot gaps above about 160 clients, and neither server dropped a client up to 300 clients, where the client machines rather than the servers reached their limit.

The contributions of this paper are: (1) a custom C++ UDP server and a Godot ENet server driven by the same Godot client; (2) an automated test harness on Google Cloud; (3) 8 ladder runs per server and 8 hold runs per server and target; and (4) hypothesis tests on all three measures. <a href="#table-i">Table I</a> shows how the paper is organized: <a href="#sec-intro">Sections I</a> and <a href="#sec-background">II</a> cover the problem and the literature, <a href="#sec-hyp">Section III</a> the hypotheses, <a href="#sec-client">Sections IV</a>–<a href="#sec-results">IX</a> the implementation, the experiment and the results, and <a href="#sec-tests">Sections X</a>–<a href="#sec-conclusion">XII</a> the tests, discussion and conclusion.

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-i">
<figcaption><span class="paper-table-label">Table I.</span> How this paper is organized (the four research phases).</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Phase</th><th style="text-align:left">What it covers</th><th style="text-align:left">Sections</th></tr></thead><tbody><tr><td style="text-align:left">Analysis</td><td style="text-align:left">Problem, literature review, primary objective</td><td style="text-align:left"><a href="#sec-intro">I</a>, <a href="#sec-background">II</a></td></tr><tr><td style="text-align:left">Hypothesis</td><td style="text-align:left">Goals, hypotheses, factors, performance metrics</td><td style="text-align:left"><a href="#sec-hyp">III</a></td></tr><tr><td style="text-align:left">Synthesis</td><td style="text-align:left">Implementation, experiment design, experimentation, reduced results</td><td style="text-align:left"><a href="#sec-client">IV</a>–<a href="#sec-results">IX</a></td></tr><tr><td style="text-align:left">Validation</td><td style="text-align:left">Hypothesis tests, discussion, limitations, future work, conclusion</td><td style="text-align:left"><a href="#sec-tests">X</a>–<a href="#sec-conclusion">XII</a></td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

### II. Background and Related Work {#sec-background}

Multiplayer game networking is rarely visible to the player but plays a critical role in multiplayer communication. Multiplayer development is one of the more demanding areas of game development, requiring careful consideration of latency, scalability, and reliability. Two main options are available to developers building a multiplayer game with the Godot engine: the built-in ENet-based high-level networking system, or a custom UDP server backend.

#### A. Godot’s ENet stack

The Godot engine has a built-in high-level multiplayer API; it is built on top of ENet, a UDP-based networking library. Aukstakalnis describes the resulting ENet-based peer-to-server architecture as one in which “the game players interact with the client, while the server is a stripped-down version that updates the game to the clients” <a href="#ref-1">[1, p. 4]</a>. This is essentially a headless server, exported as a version of the Godot project that runs without audio or a graphical interface, leaving a process that runs game logic and relays state updates to clients. While this approach is simple and supports rapid early development, it later introduces architectural constraints, most notably that the server runs as an instance of the engine itself, carrying overhead that may not be needed for pure networking tasks.

Aukstakalnis further notes that ENet provides convenient high-level abstractions such as remote procedure calls (RPCs), automatic packet reliability, and event-controlled callbacks such as on-connect and on-disconnect handlers <a href="#ref-1">[1]</a>. According to the Godot Engine documentation on dedicated server exports, this headless mode is officially supported, but the developer must manage the game logic carefully to keep client-only code from running on the server. To handle this, Godot can be started with `--headless` and lets a project read its own command-line arguments, so the project can define a flag (here `--role=server`) that tells the code to run in server mode <a href="#ref-3">[3]</a>. The Godot Engine documentation also describes a different route for developers who want to implement their own server: lower-level networking with raw UDP, TCP, or HTTP <a href="#ref-2">[2]</a>.

The same thesis by Aukstakalnis summarizes the trade-off well: “Godot offers a high-level multiplayer API to facilitate the creation of multiplayer games in addition to supporting low-level networking via common protocols like UDP, TCP, HTTP, and SSL. Low-level networking is flexible and necessary for custom server implementations, but it usually takes much more time and knowledge to set up” <a href="#ref-1">[1, p. 6]</a>. This source provides the baseline that this paper quantifies: the convenience of ENet versus the possible performance gains of a custom low-overhead UDP server written in the mid-level systems language C++.

#### B. Transport protocol: TCP versus UDP

The selection between the User Datagram Protocol (UDP) and the Transmission Control Protocol (TCP) is fundamental to any discussion of multiplayer networking performance. Al-Dhief et al. provide a comparison and conclude that UDP exhibits significantly lower latency than TCP due to its connectionless, no-order delivery model <a href="#ref-4">[4, p. 173]</a>. UDP itself adds only port numbers and a checksum to each datagram; it has no connections, acknowledgements or ordering <a href="#ref-16">[16]</a>. TCP carries built-in mechanics for packet retransmission, ordering, and congestion control, which retain data integrity and may be valuable for other applications but introduce significant delay in applications that must respond in real time.

In the context of multiplayer games, the reliability that TCP provides is largely unnecessary. Most updates to game state, such as player positions, input events, and world state, are superseded by the next update. A retransmitted packet from a previous frame has no value if it arrives late. UDP is therefore the better choice for the real-time gameplay loop, with sequence numbering layered on top by the application where order matters; applications that use UDP are expected to handle loss, ordering and timeouts themselves <a href="#ref-17">[17]</a>. This matters because players notice delay: Claypool and Claypool show that latency lowers player performance, and that how much latency a game tolerates depends on the kind of game <a href="#ref-5">[5]</a>.

#### C. Implementation language for a custom server

There are many programming languages available for implementing a custom UDP server outside of the Godot engine. Retunsky benchmarked simple network proxies written in C, C++, Rust, Go, Java, and Python and compared them in two overlapping groups: C, C++, and Rust as the high-performance languages, which performed about the same, and Rust, Go, Java, and Python as the memory-safe languages, where Rust had the most stable latency and Java and Python could not keep up with the highest request rate <a href="#ref-6">[6]</a>. Rust is deliberately placed in both groups, because it is both fast and memory-safe. This classification emphasizes a fundamental trade-off between raw execution speed and the safety assurances offered by higher-level languages.

Arboleda, Arias, and Riveros add to this analysis by showing that C++ is materially more efficient than Python for parallel, I/O-bound workloads. This finding supports C++ as a strong choice for a high-performance game server expected to handle multiple clients simultaneously <a href="#ref-7">[7, p. 8]</a>. Zehra et al. reach a similar conclusion in a memory and time comparison between C++ and Python <a href="#ref-8">[8]</a>. A UDP server in C++ also needs nothing beyond the standard sockets API. Stevens, Fenner, and Rudoff show that a basic UDP server is only a socket, a bind to a port, and a loop of receive and send calls <a href="#ref-9">[9, ch. 8]</a>, which is a useful comparison point against what ENet provides.

#### D. Network topology

How the network is designed plays an important role in how it functions; network topology in a multiplayer game can affect performance characteristics and scalability. Çelik and Seçinti examine peer-to-peer implementations and client-server topologies in the context of a multiplayer game. Their findings indicate that peer-to-peer implementations carry significant issues with synchronization, cheating, and latency, and that they constrain achievable client limits <a href="#ref-10">[10, p. 48]</a>. In a dedicated server topology, or client-server arrangement, all clients communicate independently with the server, which determines the game state. This arrangement is preferred for more competitive multiplayer experiences.

Ahde’s thesis on real-time multiplayer server implementation in Unity provides a practical examination of dedicated server design: on one hand a server that handles the logic and processing, and on the other a server that handles the bandwidth and traffic management <a href="#ref-11">[11, p. 22]</a>. This paper adopts the dedicated-server topology in its simplest form, with one server process serving all connected clients.

#### E. Packet loss, buffer bloat, and heartbeats

Latency in a UDP server is not a single number but a distribution that depends on how the server’s receive queue is managed under load. When packets arrive faster than the application can drain the socket buffer, queuing delay grows, and eventually new packets are dropped at the kernel level rather than enqueued. Excessive buffering, known as buffer bloat, is a documented cause of high latency under load <a href="#ref-12">[12]</a>. Another concern is detecting silent client disconnections; UDP’s connectionless nature means the server cannot distinguish between a client that has stopped sending and one whose network has dropped. To address this, the standard architectural mitigation is a heartbeat mechanism: each client transmits a small, periodic packet, and the server evicts any client from which no heartbeat has been received within a predefined, configurable timeout.

#### F. Ticks and snapshots

A <em>tick</em> is one pass through the server’s main loop. NodeStrike runs 20 ticks per second (20 Hz), so every tick lasts 50 ms. In each tick the server does the same thing: it reads the position updates that arrived from the clients, updates its table of player positions, and sends the result back. That result is the <em>snapshot</em>, a copy of the game state at that tick, which here is the position of every player (16 + 12<i>N</i> bytes for <i>N</i> players, <a href="#table-ii">Table II</a>). Running the server on a fixed tick and sending state as snapshots is the usual design for real-time multiplayer games <a href="#ref-13">[13]</a>–<a href="#ref-15">[15]</a>.

<a href="#fig-01">Fig. 1</a> shows one tick. In panel A the dashed vertical lines mark the 50 ms tick boundaries, the shaded bar is the work done inside the tick (receive, update, send), and the arrow at the end of the bar is the snapshot leaving the server. Because the server sends one snapshot per tick, 20 ticks per second means each client should receive 20 snapshots per second. Panels B and C show what changes when there are more clients: the bar gets longer, and once it no longer fits in 50 ms (panel C) each tick starts late, as soon as the previous one ends, so fewer snapshots are sent per second. Only if the server falls more than a whole tick behind does it skip ahead to the next due time (<a href="#sec-thefix">Section VIII-B6</a>).

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-ii">
<figcaption><span class="paper-table-label">Table II.</span> Terms used in this paper.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Term</th><th style="text-align:left">Meaning in NodeStrike</th></tr></thead><tbody><tr><td style="text-align:left">Hz (hertz)</td><td style="text-align:left">Times per second. NodeStrike runs at 20 Hz, i.e. 20 ticks per second.</td></tr><tr><td style="text-align:left">Tick</td><td style="text-align:left">One server cycle: read incoming client updates, update the player table, send a snapshot. Fixed at 50 ms (1000/20).</td></tr><tr><td style="text-align:left">Snapshot</td><td style="text-align:left">A capture of the game state at one tick: every player’s position at that instant. The server sends it to each client (16 + 12<i>N</i> bytes for <i>N</i> players, split into datagrams of at most 1,200 bytes). Each arrival updates the client’s current ping reading and gap count.</td></tr><tr><td style="text-align:left">Latency / ping</td><td style="text-align:left">How long data takes to travel. Round-trip time (RTT) is there and back. In the game client, ping is the time from sending its last position update until the next snapshot arrives, so it includes waiting for the server’s next 50 ms tick.</td></tr><tr><td style="text-align:left">Gap / loss</td><td style="text-align:left">Each snapshot has a sequence number; a missing number means a snapshot was lost or dropped.</td></tr><tr><td style="text-align:left">Effective tick rate</td><td style="text-align:left">Ticks the server actually completes per second. Healthy ≈ 20 Hz; below 18 Hz is treated as overloaded.</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-01"><a href="/papers/nodestrike/fig-01.svg"><img style="max-width:811px" src="/papers/nodestrike/fig-01.svg" alt="Timeline of server ticks: healthy, busy and overloaded cases" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 1. Schematic of a server tick (illustrative timings, not measured data). Each tick the server receives client positions, updates its player table, and sends a snapshot; at 20 Hz it has 50 ms for all of it. If the work per tick grows with the number of clients and passes 50 ms (panel C), the tick is not done when the next one is due, so the next tick starts late, as soon as the previous one ends, and the ticks run back to back (see <a href="#sec-arch">Section VI</a> and the tick schedule in <a href="#fig-22">Fig. 22</a>). Fewer snapshots are sent each second, so clients receive fewer updates and see worse ping. In the runs both servers held 20 Hz, so this case did not occur.*

#### G. Summary

The literature reviewed here establishes a foundation for this paper: a comparison of a custom C++ UDP server backend against Godot’s built-in ENet dedicated server implementation. The existing body of work confirms that UDP is the appropriate transport protocol for real-time multiplayer games, that C++ offers a measurable performance advantage over higher-level languages for server-side I/O tasks, and that Godot’s ENet system, while functional and convenient, carries architectural constraints inherent to its design as a stripped-down game engine instance. Together, these sources provide the theoretical grounding necessary to design, implement, and benchmark both server variants against consistent metrics of latency, packet handling, and client capacity.

### III. Hypotheses, Factors and Metrics {#sec-hyp}

The goal of this study is to compare the C++ UDP server and the Godot ENet server on the measures that matter most to a player (<a href="#fig-02">Fig. 2</a>). We chose ping, snapshot gaps and clients dropped because they are simple to measure and they are what a player notices most directly: ping is how quickly the game responds, a gap is a moment where the game state is missing, and a dropped client is a player who is kicked out of the game. We expected the C++ server to outperform the Godot server on all three, because it does not run the Godot engine and carries none of its overhead. <a href="#table-iii">Table III</a> states one null and one alternative hypothesis for each measure, and <a href="#table-iv">Table IV</a> lists the factors, the variables held constant and the metrics.

The goals form a tree (<a href="#fig-02">Fig. 2</a>). Goal 1.1 is the pilot: the progressive ladder (1 to 300 clients) was run first, and the hold targets (180, 260, 270 and 300 clients) were chosen from it, at the counts where the servers were doing noticeably more work, where the gaps rose sharply and where latency changed most. Goal 1.2 is the measurement: 8 ladder runs per server and 8 hold runs per server and target. Each run gives one value per measure, so every test compares 8 values against 8 at a significance level of α = 0.05, two-sided (<a href="#sec-tests">Section X</a>). For the ladder, “low” and “high” load are 10–150 and 200–299 clients; this split was chosen from the ladder data after the runs, not planned beforehand (<a href="#sec-tests">Section X</a>).

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-02"><a href="/papers/nodestrike/fig-02.svg"><img style="max-width:471px" src="/papers/nodestrike/fig-02.svg" alt="Goal tree: Goal 1 split into the pilot ladder and the measured runs, which test hypotheses H1 to H3" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 2. Goal tree. The pilot ladder (Goal 1.1) chose the hold targets; the measured runs (Goal 1.2) test one null hypothesis for each primary measure.*

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-iii">
<figcaption><span class="paper-table-label">Table III.</span> Hypotheses, one pair for each primary measure.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Measure</th><th style="text-align:left">Null hypothesis (H<sub>0</sub>)</th><th style="text-align:left">Alternative (H<sub>1</sub>)</th></tr></thead><tbody><tr><td style="text-align:left">H1 Latency</td><td style="text-align:left">Mean ping does not differ between the two servers.</td><td style="text-align:left">The C++ server has lower ping, and the difference grows with the number of clients.</td></tr><tr><td style="text-align:left">H2 Packet gaps</td><td style="text-align:left">The number of snapshot gaps does not differ.</td><td style="text-align:left">The ENet server has more gaps, and the difference grows with the number of clients.</td></tr><tr><td style="text-align:left">H3 Clients dropped</td><td style="text-align:left">Both servers drop the same number of clients.</td><td style="text-align:left">The C++ server drops fewer clients as the number of clients grows.</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-iv">
<figcaption><span class="paper-table-label">Table IV.</span> Factors, controlled variables and performance metrics.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Kind</th><th style="text-align:left">Name</th><th style="text-align:left">Values or unit</th></tr></thead><tbody><tr><td style="text-align:left">Factor</td><td style="text-align:left">Server backend</td><td style="text-align:left">C++ UDP server; Godot ENet server</td></tr><tr><td style="text-align:left">Factor</td><td style="text-align:left">Number of clients</td><td style="text-align:left">1–300 (ladder); 180, 260, 270, 300 (hold)</td></tr><tr><td style="text-align:left">Factor</td><td style="text-align:left">Test type</td><td style="text-align:left">Ladder (10 s per step); hold (20 min)</td></tr><tr><td style="text-align:left">Held constant</td><td style="text-align:left">Machines, network</td><td style="text-align:left">e2-standard-2 server, three n2-standard-4 client VMs, one zone</td></tr><tr><td style="text-align:left">Held constant</td><td style="text-align:left">Workload</td><td style="text-align:left">Same <code>main.gd</code> bots, NodeStrike, 20 Hz tick, 16 + 12<i>N</i> B snapshot</td></tr><tr><td style="text-align:left">Primary metric</td><td style="text-align:left">Ping</td><td style="text-align:left">ms, last send until next snapshot</td></tr><tr><td style="text-align:left">Primary metric</td><td style="text-align:left">Snapshot gaps</td><td style="text-align:left">missing sequence numbers, per run</td></tr><tr><td style="text-align:left">Primary metric</td><td style="text-align:left">Clients dropped</td><td style="text-align:left">clients removed after 5 s of silence</td></tr><tr><td style="text-align:left">Secondary</td><td style="text-align:left">Tick rate, server CPU, snapshots/s</td><td style="text-align:left">Hz; %; per client per second</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

### IV. Implementation: Godot Client and ENet Server {#sec-client}

#### A. System architecture

The benchmark consists of three software components and one instrument layer. The first component is the shared Godot client, which implements both an ENet transport path using the built-in `ENetMultiplayerPeer` class and a raw UDP transport path using the `PacketPeerUDP` class. The client sends its NodeStrike player state upstream and applies the game state that the server relays back downstream. The second component is the Godot ENet headless dedicated server, which is the same Godot project started in the server role without a window, running NodeStrike server logic and managing connections through ENet. The third component is the custom C++ UDP dedicated server, which binds a UDP socket on a configurable port, maintains a client registry indexed by IP and port, and relays the latest state of every player to all registered clients on a fixed tick interval (<a href="#fig-03">Fig. 3</a>). The bots move themselves; neither server moves players, both collect the positions the clients send and relay them.

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-03"><a href="/papers/nodestrike/fig-03.svg"><img style="max-width:485px" src="/papers/nodestrike/fig-03.svg" alt="The C++ UDP server and the ENet headless server, each serving Godot clients" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 3. The two backends under test and the shared Godot client. The same client script talks to the C++ server over raw UDP and to the Godot ENet server through ENet.*

The instrumentation layer exists independently of the two backends under test. It is comprised of a per-client benchmarking logger that records packet counts, skipped snapshot numbers and ping for each test state, per-second server telemetry and per-VM CPU, memory and network use, and a Python runner that creates the Google Cloud machines and scales the population of headless Godot clients in controlled increments (<a href="#sec-data">Section VII</a>).

#### B. Classes and components

<a href="#table-v">Table V</a> lists the Godot classes and C++ calls each backend uses.

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-v">
<figcaption><span class="paper-table-label">Table V.</span> Classes and components used by the two backends.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Classes</th><th style="text-align:left">Side</th><th style="text-align:left">Purpose</th></tr></thead><tbody><tr><td style="text-align:left"><code>ENetMultiplayerPeer</code></td><td style="text-align:left">ENet backend</td><td style="text-align:left">ENet connection used as the multiplayer peer (server and ENet clients)</td></tr><tr><td style="text-align:left"><code>MultiplayerAPI</code></td><td style="text-align:left">ENet backend</td><td style="text-align:left">handles <code>@rpc</code> calls and peer connect and disconnect events</td></tr><tr><td style="text-align:left"><code>PacketPeerUDP</code></td><td style="text-align:left">Shared client</td><td style="text-align:left">sends and receives raw UDP packets from the Godot client</td></tr><tr><td style="text-align:left"><code>socket</code>, <code>bind</code>, <code>recvfrom</code>, <code>sendto</code></td><td style="text-align:left">C++ backend</td><td style="text-align:left">POSIX socket calls used to create the UDP listener, accept packets, and broadcast state</td></tr><tr><td style="text-align:left">Client registry</td><td style="text-align:left">C++ backend</td><td style="text-align:left">in-memory map from client IP and port to player state, used to track connected clients and the time each was last heard from</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

#### C. What was built from scratch

What was made from scratch in this project:

- A C++ UDP server with a single-threaded receive loop, client registry, fixed-tick state broadcast, silence-based eviction, and a binary packet format for player state and snapshots.
- A Python runner that creates the Google Cloud machines, scales headless Godot client instances in controlled increments, and aggregates per-client metrics from each instance.
- A shared Godot client capable of switching between the ENet transport path and the raw UDP transport path with no changes to NodeStrike game logic.
- The NodeStrike demo game itself, including a grid map, bot logic for client-side movement toward a goal tile, and minimal client-side rendering for verification.

The Godot side is one Godot 4.7 project, NodeStrike, with one script, `main.gd` (about 860 lines), that runs every role (<a href="#fig-04">Fig. 4</a>). The role is chosen with command-line flags:

- `--transport=udp|enet`
- `--role=client|server`
- `--address`, `--port`, `--udp-only`
- `--enet-snapshot=binary|variant`

A client spawns a bot, picks a goal tile, moves one tile per tick from its own 20 Hz timer and sends its position every tick, as an 18-byte STATE datagram over UDP or as a remote procedure call over ENet. In ENet server mode the same script creates an ENet multiplayer peer (up to 2,048 clients), runs a 20 Hz timer, drops clients that have been silent for more than 5 s and, every tick, sends one snapshot to every peer by remote procedure call. Headless benchmark clients draw nothing; they print ping, packets sent and received, and snapshot gaps. Two smaller scripts, `enet_server.gd` and `enet_client.gd`, form a simpler ENet pair that the benchmark does not use.

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-04"><a href="/papers/nodestrike/fig-04.svg"><img style="max-width:515px" src="/papers/nodestrike/fig-04.svg" alt="One Godot script, main.gd, started as a UDP client, an ENet client or an ENet server" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 4. The Godot project. One script is started in different modes. A UDP client talks to the separate C++ server; an ENet client talks to the same project started as an ENet server.*

#### D. The NodeStrike workload

NodeStrike is a small grid game intended to produce a consistent and easy-to-scale network workload (<a href="#fig-05">Fig. 5</a>). Players spawn on a 20×20 grid map. Each client is a bot that picks a goal tile and moves toward it one tile per 20 Hz tick; on reaching the goal it picks a new one. The game requires only two pieces of synchronized state per tick: the position of every player and the goal tile of every player. The bot’s only output is its own position and goal. This minimizes the complexity of the network behavior and simplifies the game so that it is easier to measure performance between backends rather than the game logic. <a href="#fig-06">Fig. 6</a> shows how the server’s table of players reaches each client, and <a href="#fig-07">Fig. 7</a> how one snapshot is packed.

{{< rawhtml >}}
<figure class="paper-diagram paper-diagram-photo" id="fig-05"><a href="/papers/nodestrike/fig-05.svg"><img style="max-width:1041px" src="/papers/nodestrike/fig-05.svg" alt="Two screenshots of the NodeStrike client on its 20 by 20 grid: when joining and while running" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 5. The NodeStrike client (redrawn from a client started in a window; headless benchmark clients draw nothing). The board is the 20×20 grid. (a) When it joins, the only player in view is the client’s own, with its goal. (b) While running, each tick every bot moves one tile toward its goal; the server’s snapshot tells each client where every other player is, and the client only draws it. Each player’s pale hollow square is that player’s goal.*

{{< rawhtml >}}
<figure class="paper-diagram paper-diagram-photo" id="fig-06"><a href="/papers/nodestrike/fig-06.svg"><img style="max-width:875px" src="/papers/nodestrike/fig-06.svg" alt="Server player table and client view side by side, linked by snapshots and position updates" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 6. Server and client side by side (redrawn). The server keeps every player in a table (a Godot Dictionary, id → position and goal). Every tick it packs the table into bytes and sends it. Each client unpacks the bytes into its own table of the same name and draws it, so the two screens show the same players and follow each other, about one network trip apart. The client’s only extra is the white outline on its own square. Going the other way, each client sends only its own row.*

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-07"><a href="/papers/nodestrike/fig-07.svg"><img style="max-width:902px" src="/papers/nodestrike/fig-07.svg" alt="Byte layout of one ENet snapshot: 16-byte header and a 12-byte block per player" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 7. How one snapshot is packed (ENet backend, default binary format). The server writes the header and then one 12-byte block per player into one byte array with `encode_u32`/`encode_u16` and sends it as a remote procedure call. The client reads the same positions back with `decode_u32`/`decode_u16`. Header byte 6 (H) is a display flag: it is 1 while the `H` key overlay is switched on at a windowed server, so that every client draws the same overlay, and 0 otherwise; it is always 0 in the benchmark, which runs headless. Byte 7 (ver) is the snapshot format version, which a client checks before reading. The alternative `--enet-snapshot=variant` sends the same rows as a list of dictionaries, with the keys `id, x, y, gx, gy` sent as text each time.*

### V. Implementation: C++ UDP Server {#sec-cpp}

#### A. Packet format

The custom C++ UDP service uses a format that defines how each packet is parsed and delivered. Each packet begins with a one-byte message type and a one-byte protocol version, followed by a payload that depends on the type of data being sent (<a href="#table-vi">Table VI</a> and <a href="#fig-08">Fig. 8</a>). JOIN is sent by a client requesting to join, and the server answers with an ACK that carries the player id. STATE is sent by a connected client every tick with its position, a timestamp, a sequence number, and its goal tile. TICK is the snapshot that the server broadcasts to every client: a 16-byte header followed by 12 bytes (id, position and goal) for each player, split into datagrams of at most 1,200 bytes. No separate INPUT, HEARTBEAT, or DISCONNECT message is used: the STATE message sent every tick already tells the server that the client is alive, and a client that goes silent is evicted by timeout. In contrast to this custom approach, the ENet transport path utilizes Godot’s native packet serialization, and its snapshot is a byte array of the same size. While this methodology diverges from the custom C++ implementation, it maintains a degree of functional equivalence sufficient for the comparative requirements of the benchmark.

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-08"><a href="/papers/nodestrike/fig-08.svg"><img style="max-width:484px" src="/papers/nodestrike/fig-08.svg" alt="Byte layouts and hex examples of the JOIN, ACK and STATE messages" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 8. Messages sent upstream (JOIN, STATE) and the acknowledgement (ACK) of the C++ server protocol. The snapshot (TICK) layout is shown in <a href="#fig-07">Fig. 7</a>. Top: the layout of each message (a box is as wide as its field, one unit per byte). Bottom: an example of each message, with its values and its bytes in hexadecimal. Every message starts with t, a one-byte message type (for example STATE or JOIN), and v, a one-byte protocol version. JOIN asks to join; ACK answers with the new player id; STATE carries the player’s tile position (x, y), the time it was sent (timestamp), a count of STATE messages sent so far (number) and its goal tile (gx, gy).*

#### B. Heartbeat and client eviction

To address the challenge of silent disconnections, the server records a high-resolution timestamp for each client every time it receives a message from it. A client sends its state every tick (20 times per second), so this also serves as the heartbeat. Once per tick, the server compares the current system time against the last-seen timestamp of every registered client, evicting any client whose silence exceeds a predefined threshold. This timeout is set to five seconds to maintain functional equivalence with the ENet server, ensuring that connection management remains comparable across both backends (<a href="#fig-09">Fig. 9</a>).

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-09"><a href="/papers/nodestrike/fig-09.svg"><img style="max-width:935px" src="/papers/nodestrike/fig-09.svg" alt="Timeline of a client going silent and being removed after 5 seconds" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 9. How a client is dropped (schematic, not to scale). Every STATE message a client sends resets the server’s “last seen” time for it, so the STATEs sent every tick act as a heartbeat. Once per tick the server checks the time since last seen; after more than 5 s of silence the client is removed from the player table and gets no more snapshots. Both servers use the same rule. A client that only falls behind but still sends STATE is never dropped; it shows up as late snapshots and gaps instead. Clients dropped counts the clients removed this way during a run (not the clean shutdown at the end): 0 for both servers, in every ladder and every 20-minute hold.*

#### C. Program structure

The C++ server is one file, `server/main.cpp` (about 590 lines) of C++17, using plain POSIX sockets on one thread. It identifies a player by its network address, not by anything the client sends. Its main loop waits for a packet until the next tick is due (at most 5 ms), reads everything that is waiting, and runs a tick when one is due (<a href="#fig-10">Fig. 10</a>). A tick drops clients silent for more than 5 s and sends a snapshot to every client, split into datagrams of at most 1,200 bytes (<a href="#table-vi">Table VI</a>). If the server ever falls more than a whole tick behind, it skips the missed ticks and schedules the next one from the current time, so an overloaded tick is dropped rather than run late (<a href="#sec-arch">Section VI</a>). Once a second it prints one telemetry line (tick number, players, packets and bytes in and out), which the benchmark records; a separate terminal display, `tui/tui.cpp`, can show it live.

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-vi">
<figcaption><span class="paper-table-label">Table VI.</span> Messages of the C++ server protocol. Snapshots larger than 1,200 bytes are split into several datagrams.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Message</th><th style="text-align:left">Direction</th><th style="text-align:right">Size</th><th style="text-align:left">Contents</th></tr></thead><tbody><tr><td style="text-align:left">JOIN</td><td style="text-align:left">client to server</td><td style="text-align:right">2 B</td><td style="text-align:left">type, version</td></tr><tr><td style="text-align:left">ACK</td><td style="text-align:left">server to client</td><td style="text-align:right">6 B</td><td style="text-align:left">type, version, player id</td></tr><tr><td style="text-align:left">STATE</td><td style="text-align:left">client to server</td><td style="text-align:right">18 B</td><td style="text-align:left">position, timestamp, number, goal</td></tr><tr><td style="text-align:left">TICK (snapshot)</td><td style="text-align:left">server to client</td><td style="text-align:right">16 + 12N B</td><td style="text-align:left">header, then id, position and goal for each of N players</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-10"><a href="/papers/nodestrike/fig-10.svg"><img style="max-width:499px" src="/papers/nodestrike/fig-10.svg" alt="Clients, Linux kernel receive and send buffers, and the C++ server loop" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 10. Data flow between the clients, the kernel socket buffers and the C++ server. The server program has no queue of its own: packets wait in the kernel’s receive and send buffers (shaded cells), which drop or block when full.*

### VI. Server Architecture Comparison {#sec-arch}

The biggest difference between the two servers is what runs inside them. The C++ server is one small program that only handles the network, while the ENet server is the whole Godot game running without a screen. Both do the same job every tick: read what the clients sent, update the player table and relay it as a snapshot to every client. The subsections below show what each one runs, what one tick does, and why the work grows quickly with the number of clients (<a href="#table-vii">Table VII</a> compares them side by side, and <a href="#fig-11">Fig. 11</a> shows the messages one player and the server exchange).

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-vii">
<figcaption><span class="paper-table-label">Table VII.</span> The two backends side by side.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left"></th><th style="text-align:left">C++ UDP server</th><th style="text-align:left">Godot ENet server</th></tr></thead><tbody><tr><td style="text-align:left">Networking</td><td style="text-align:left">raw UDP datagrams</td><td style="text-align:left">ENet through Godot’s multiplayer peer</td></tr><tr><td style="text-align:left">Default port</td><td style="text-align:left">7777</td><td style="text-align:left">7778</td></tr><tr><td style="text-align:left">Tick timing</td><td style="text-align:left">fixed-timestep schedule: each tick is due at an exact multiple of 50 ms, so it runs at 20 ticks per second (see <a href="#sec-fixes">Section VIII</a>)</td><td style="text-align:left">Godot timer that fires every 50 ms and keeps its timetable (20 ticks per second)</td></tr><tr><td style="text-align:left">Join</td><td style="text-align:left">JOIN message, ACK with player id</td><td style="text-align:left">connection handled by ENet; the peer id is the player id</td></tr><tr><td style="text-align:left">Position update</td><td style="text-align:left">18-byte STATE datagram (position, timestamp, number, goal), sent every tick</td><td style="text-align:left"><code>submit_state</code> remote procedure call (unreliable) with the same fields, sent every tick</td></tr><tr><td style="text-align:left">Snapshot</td><td style="text-align:left">16 + 12N bytes, split into datagrams of at most 1,200 B</td><td style="text-align:left">16 + 12N bytes (binary format, header padded from 8 to 16 bytes so both sizes match), one remote procedure call</td></tr><tr><td style="text-align:left">Client eviction</td><td style="text-align:left">silent for 5 s</td><td style="text-align:left">silent for 5 s</td></tr><tr><td style="text-align:left">Latency measure</td><td style="text-align:left">game client’s ping: last send until next snapshot</td><td style="text-align:left">same Godot client script, same measure</td></tr><tr><td style="text-align:left">Telemetry</td><td style="text-align:left">one line per second</td><td style="text-align:left">periodic server statistics</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-11"><a href="/papers/nodestrike/fig-11.svg"><img style="max-width:899px" src="/papers/nodestrike/fig-11.svg" alt="Sequence diagram of messages between one player and the server, with one lost TICK" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 11. Messages between one player and the server (C++ protocol names, <a href="#table-vi">Table VI</a>; the ENet backend sends the same information by remote procedure calls). After JOIN and ACK, the player sends a STATE and the server sends a TICK snapshot every tick, 20 times a second. Ping is the time from the last STATE until the next snapshot arrives; a lost snapshot shows up as a missing number.*

#### A. Headless mode and engine overhead

Both servers run headless on a Google Cloud machine. In a normal Godot client, the engine runs five subsystems: rendering, audio, physics, game logic, and networking. In headless mode, rendering and audio are disabled, but physics, game logic, and networking continue to execute inside the engine process (<a href="#fig-12">Fig. 12</a>). The custom C++ UDP server runs only the networking layer and the minimum logic required to keep the player table and relay it. This difference in engine overhead is precisely what the benchmark is designed to characterize.

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-12"><a href="/papers/nodestrike/fig-12.svg"><img style="max-width:455px" src="/papers/nodestrike/fig-12.svg" alt="Engine subsystems in a normal Godot client and in a headless server" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 12. What the Godot engine runs in a normal client and in headless mode. The C++ server runs only a networking layer and the minimum game logic.*

#### B. One tick, step by step

Every 50 ms the server does the same five things, in this order (<a href="#fig-13">Fig. 13</a>). If steps 1 to 4 take less than 50 ms, it waits for the next tick. If they take longer, the next tick starts late, as soon as the work is done (<a href="#fig-14">Fig. 14B</a>); only if the server falls more than a whole tick behind does it skip ahead.

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-13"><a href="/papers/nodestrike/fig-13.svg"><img style="max-width:503px" src="/papers/nodestrike/fig-13.svg" alt="The five steps of a server tick in a loop: receive, drop and update, snapshot, send, wait" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 13. The server tick. Steps 1 to 4 are the work; step 5 is spare time. The more clients there are, the longer steps 3 and 4 take. Neither server moves the players: the bots move themselves, and the server keeps and relays their latest positions.*

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-14"><a href="/papers/nodestrike/fig-14.svg"><img style="max-width:954px" src="/papers/nodestrike/fig-14.svg" alt="Timing of one C++ server tick at 300 clients, and an overloaded tick" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 14. Work inside one server tick. (A) The five steps of one 20 Hz tick of the C++ server at 300 clients and how full the kernel receive buffer is during the tick. The work takes roughly a quarter of the tick, in line with the measured server CPU; the send step grows fastest with the number of clients, and while it runs no packets are read. (B) An overloaded tick: tick 1 is not done at 50 ms, so tick 2 starts late, as soon as tick 1 ends, and tick 3 is back on time. Only a server that falls more than a whole tick behind skips ahead (<a href="#fig-22">Fig. 22</a>), and then fewer than 20 snapshots leave that second. Timings are illustrative; both servers held 20 Hz at every tested load.*

#### C. Why more clients means much more work {#sec-morework}

Each snapshot lists every player, and every client gets one. So when the number of clients <i>N</i> doubles, each snapshot gets about twice as big and there are twice as many to send: the work grows about four times. <a href="#fig-15">Fig. 15</a> shows the amount of data this means for the C++ server (snapshot of 16 + 12<i>N</i> bytes sent to <i>N</i> clients, 20 times a second).

<div id="fig-15" class="paper-anchor"></div>

{{< paperchart id="fig:growth" >}}

*Fig. 15. Data the server must send each second as clients are added (calculated from the packet format; ENet is similar). Tripling the clients from 100 to 300 multiplies the data about nine times.*

#### D. How clients end up responding less (and recovering) {#sec-chain}

A client counts as <em>responding</em> if it received at least one new snapshot during the measurement period. While the server keeps up, every client gets a snapshot every tick. Once the work per tick is too much, snapshots arrive late, get skipped, or pile up behind each other, and some clients stop receiving any. <a href="#fig-16">Fig. 16</a> shows the chain of events, <a href="#fig-17">Fig. 17</a> shows what one client sees, and <a href="#fig-18">Fig. 18</a> shows where a snapshot can be lost.

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-16"><a href="/papers/nodestrike/fig-16.svg"><img style="max-width:515px" src="/papers/nodestrike/fig-16.svg" alt="Chain of events with few clients versus too many clients" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 16. Left: a server that keeps up. Right: how adding clients leads to fewer clients responding. The dashed arrows show that removing load reverses it.*

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-17"><a href="/papers/nodestrike/fig-17.svg"><img style="max-width:884px" src="/papers/nodestrike/fig-17.svg" alt="Snapshots received over ten ticks: healthy, struggling and not responding clients" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 17. What one client receives over ten ticks (500 ms, schematic). Each column is one tick, and the dot is the snapshot the server should send in it. Healthy: all ten arrive on time. Struggling: six arrive late (the arrow shows how late) and four never arrive, which the client counts as gaps. Not responding: none arrive, so the client is counted as not responding.*

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-18"><a href="/papers/nodestrike/fig-18.svg"><img style="max-width:1012px" src="/papers/nodestrike/fig-18.svg" alt="Path of a snapshot from server VM to client VM, with the five places it can be lost" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 18. How a snapshot is lost and how it is counted. A snapshot can be lost at five places between the server program and the bot; the bot detects the loss only as a gap in the snapshot sequence numbers, which is the “packet gaps” measure. Dashed boxes: lost snapshots.*

### VII. Experimental Method {#sec-data}

All runs use one server VM and three client VMs on Google Cloud (the server on an e2-standard-2 machine, the clients on n2-standard-4 machines), and every reported run used the binary ENet snapshot format.

#### A. Main measures

Three measures are the main focus of the study (<a href="#table-viii">Table VIII</a>). The rest of the data (CPU, memory, network use, server counters and every other column collected) is kept and still matters: it is used to explain why the main measures change. A tick-rate drop is the warning sign that one of the three is failing.

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-viii">
<figcaption><span class="paper-table-label">Table VIII.</span> The three main measures, and the tick-rate warning sign. All other collected data supports them.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Measure</th><th style="text-align:left">Plain meaning</th><th style="text-align:left">On the charts</th></tr></thead><tbody><tr><td style="text-align:left">Latency (ping proxy)</td><td style="text-align:left">Time from the client’s last position update until the next snapshot arrives, in milliseconds. Not a true round trip. Lower is better.</td><td style="text-align:left">Ping in milliseconds</td></tr><tr><td style="text-align:left">Packet handling</td><td style="text-align:left">How many packets the server receives and sends each second without losing or delaying them. A healthy client gets one snapshot per tick, about 20 per second.</td><td style="text-align:left">Snapshots received per client per second (20 is perfect)</td></tr><tr><td style="text-align:left">Clients dropped (client limit)</td><td style="text-align:left">Clients the server removes after 5 s of silence. Fewer is better; the client limit is the count at which clients start being dropped.</td><td style="text-align:left">Clients dropped per run (0 for both servers in every run)</td></tr><tr><td style="text-align:left">Tick rate (warning sign)</td><td style="text-align:left">Ticks the server completes per second. 20 Hz is healthy; below 18 Hz means the server is falling behind.</td><td style="text-align:left">Server ticks per second, with an 18 Hz line</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

#### B. Two kinds of test

We run two kinds of test, because they answer different questions.

- <strong>Progressive (granular) ladder.</strong> Start with one client and add clients one step at a time, holding each step for a short time (10 s in the October runs). The state list is 1 client, then 10, 11, 12, up to 300: 292 states per backend. Question: at what client count does the server stop keeping up?
- <strong>Hold.</strong> Ramp up to a target client count (targets 180, 260, 270 and 300), stop adding clients, and keep them connected for 20 minutes, measured in 120 windows of 10 s. Question: does the server stay stable at a fixed load? The targets were chosen from the ladder (<a href="#sec-hyp">Section III</a>).

<a href="#fig-19">Fig. 19</a> shows the two tests side by side.

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-19"><a href="/papers/nodestrike/fig-19.svg"><img style="max-width:506px" src="/papers/nodestrike/fig-19.svg" alt="Schematic of the progressive ladder and the hold test" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 19. The two kinds of test (schematic). The ladder keeps adding clients and shows where performance breaks. The hold stops at a target and shows whether performance stays steady.*

#### C. How the data is collected

<a href="#fig-20">Fig. 20</a> shows where a test runs. A Python script automates every run:

1. It creates one server VM and three client VMs on Google Cloud.
2. It starts the server (the C++ UDP server, or the Godot ENet server in headless mode).
3. It gives each client VM a plan: a list of states, each with a total client target and a duration. The client VMs start bot clients so that the total matches the plan, and each bot plays the NodeStrike game. Every bot is the same Godot client (`main.gd`): in UDP mode it talks to the C++ server and in ENet mode to the Godot server, so both servers are driven by the same client code.
4. During every state, each client counts what it sent and received, checks the snapshot sequence numbers for gaps, and measures ping about once per second.
5. The server writes one telemetry row per second (tick count, players connected, packets and bytes in and out). Each VM also records CPU, memory and network use every second.
6. When the run ends, all files are downloaded to the local control machine, the VMs are deleted, and analysis scripts merge the repetitions and count the clients dropped in each run.

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-20"><a href="/papers/nodestrike/fig-20.svg"><img style="max-width:892px" src="/papers/nodestrike/fig-20.svg" alt="Test setup: a local control machine, one server VM and three client VMs in one Google Cloud zone" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 20. Where a test runs. The runner on the local control machine creates one server VM and three client VMs, starts the server, tells each client VM how many bots to run, and downloads the results afterwards. The bots and the server talk to each other over the cloud’s private network (a switch). Each client VM runs about a third of the bots, so the server sees all of them as one crowd.*

Gaps and incomplete snapshots are indicators of protocol-level loss, not measured network packet-loss percentages. Both backends count a gap the same way. The server numbers its snapshots, and both send them as unreliable messages (raw datagrams for the C++ server, an `@rpc(..., "unreliable")` call for ENet), so a lost snapshot is never resent. A snapshot counts as received only when it is complete: for the C++ server every datagram of it must arrive (up to four at 300 clients; an incomplete snapshot is dropped once four newer ones are waiting), and for ENet the one message must arrive whole. When a snapshot arrives whose number is more than one above the last one received, the skipped numbers are counted as gaps. A snapshot that arrives late, after a newer one, is thrown away and stays counted as a gap. Ping is read when a complete snapshot has been processed.

#### D. What the charts show

Every chart plots the same four things for both backends:

- <strong>Latency:</strong> average ping.
- <strong>Packet handling:</strong> snapshots received per client per second.
- <strong>Clients responding:</strong> how many clients are still getting answers.
- <strong>Tick rate:</strong> server ticks per second.

On the ladder charts the horizontal axis is the number of clients, so each point is one client count. On the hold charts it is time, so each point is one 10 s window.

#### E. What the measurements can and cannot show

Ping in this study is not a true round trip. It is measured by the client, from its last position update until the next snapshot arrives, so it shows how the clients and the server communicate, including the wait for the server’s next 50 ms tick (<a href="#fig-11">Fig. 11</a>). It is therefore useful for comparing the two servers, not as a network latency. Because ping is not matched to a particular update, a snapshot that the server built before the client’s last update can still be counted as the answer to it; a true round trip would need the server to echo the update’s number or timestamp. Snapshot gaps show that a snapshot went missing, but not where it was lost: the bot only sees a missing sequence number (<a href="#fig-18">Fig. 18</a>). Gaps are therefore protocol-level losses, not measured network packet loss. Clients dropped counts only clients that went silent for more than 5 s; a client that falls behind but keeps sending is not dropped. The other limits of the study are discussed in <a href="#sec-limits">Section XI-D</a>.

#### F. Precision limits {#sec-precision}

<a href="#table-ix">Table IX</a> gives the precision of each measured quantity; a conclusion is only as precise as the coarsest quantity it relies on. Ping is the coarsest: the client records it in whole milliseconds, so its resolution is 1 ms. The 50 ms snapshot interval is a different thing. It is not a measurement resolution but part of what the ping proxy measures, because a reading includes the wait for the next snapshot (<a href="#sec-data">Section VII</a>). A single 1 ms reading cannot separate the two servers by a millisecond or two. Each run, however, averages thousands of readings, and the hypothesis tests compare the averages of 8 runs per server (<a href="#sec-tests">Section X</a>). At that level ENet’s ping proxy was 0.5 to 2.2 ms lower at every load. The difference is real but small, and it holds for this proxy, not for a true network round trip.

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-ix">
<figcaption><span class="paper-table-label">Table IX.</span> Granularity of each measured quantity. The precision limit of a conclusion is set by the coarsest quantity it relies on.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Quantity</th><th style="text-align:left">Granularity</th><th style="text-align:left">Where the limit comes from</th></tr></thead><tbody><tr><td style="text-align:left">Ping proxy</td><td style="text-align:left">1 ms</td><td style="text-align:left">The client records whole milliseconds. Snapshots are sent every 50 ms; that wait is part of each reading, not its resolution. One reading cannot separate the backends by a few ms; averaged over a run and compared over 8 runs, the difference in the proxy is real but small (limiting quantity).</td></tr><tr><td style="text-align:left">Server tick rate</td><td style="text-align:left">0.01 Hz</td><td style="text-align:left">Computed from 9–10 samples in each 10 s window.</td></tr><tr><td style="text-align:left">Snapshots per client per second</td><td style="text-align:left">0.01</td><td style="text-align:left">Count over a 10 s window divided by the clients.</td></tr><tr><td style="text-align:left">Packet gaps</td><td style="text-align:left">1 snapshot</td><td style="text-align:left">Integer count of skipped snapshot numbers.</td></tr><tr><td style="text-align:left">Clients responding</td><td style="text-align:left">1 client</td><td style="text-align:left">Whole clients.</td></tr><tr><td style="text-align:left">CPU</td><td style="text-align:left">0.1 %</td><td style="text-align:left">Sampled once per second and averaged over the window.</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

#### G. Runs

<a href="#table-x">Table X</a> lists the runs. Granular ramps with <i>N</i><sub>max</sub> = 300 give 292 states per backend (1 plus 10 through 300).

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-x">
<figcaption><span class="paper-table-label">Table X.</span> Runs used in the results. The progressive ladder is eight complete runs per backend, each run a separate pass from 1 to 300 clients (one repetition each). The C++ server is driven by Godot UDP clients and the ENet server by Godot ENet clients. The hold tests are eight runs per backend and target, each a 20-minute hold (one repetition each) after a ramp-up of 10 clients per 10 s.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Date (2026)</th><th style="text-align:left">Type</th><th style="text-align:left">Backend</th><th style="text-align:left">Counts</th><th style="text-align:right">Time/state</th><th style="text-align:right">Runs</th><th style="text-align:left">Status</th></tr></thead><tbody><tr><td style="text-align:left">Oct 23–24</td><td style="text-align:left">Progressive ladder (granular)</td><td style="text-align:left">C++ server, ENet server</td><td style="text-align:left">1, 10–300</td><td style="text-align:right">10 s</td><td style="text-align:right">8 runs</td><td style="text-align:left">ok</td></tr><tr><td style="text-align:left">Oct 24</td><td style="text-align:left">Hold</td><td style="text-align:left">C++ server, ENet server</td><td style="text-align:left">180, 260, 270, 300</td><td style="text-align:right">20 min hold</td><td style="text-align:right">8 runs</td><td style="text-align:left">ok</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

### VIII. Problems Found in the First Runs, and How They Were Fixed {#sec-fixes}

After the first complete set of runs we found two problems that made the comparison between the C++ and the ENet server unfair, plus some measurement quirks. This section explains, for each one, what it was, why it happened, how it was fixed, and what it means for the first-round data. All results in <a href="#sec-results">Section IX</a> come from the corrected runs (8 progressive-ladder runs and 8 hold runs per backend, with the patches below applied); the first-round data is not used.

#### A. Overview

<a href="#table-xi">Table XI</a> lists the problems and what was done about each.

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-xi">
<figcaption><span class="paper-table-label">Table XI.</span> The problems found in the first runs.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Problem</th><th style="text-align:left">Why it mattered</th><th style="text-align:left">Fix</th><th style="text-align:left">Status</th></tr></thead><tbody><tr><td style="text-align:left">C++ ticks drifted to about 19 Hz</td><td style="text-align:left">C++ did about 5% fewer ticks per second than ENet</td><td style="text-align:left">Fixed-timestep tick schedule</td><td style="text-align:left">Fixed</td></tr><tr><td style="text-align:left">Snapshot sizes differed (8 vs 16 header bytes)</td><td style="text-align:left">ENet sent slightly smaller packets than C++</td><td style="text-align:left">ENet header padded to 16 bytes</td><td style="text-align:left">Fixed</td></tr><tr><td style="text-align:left">Slow ENet states and a last-state artifact</td><td style="text-align:left">ENet rates were measured over longer windows; the last ladder state was inflated</td><td style="text-align:left">Rates use the real state length; the last ladder state is left out</td><td style="text-align:left">Handled</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

#### B. Problem 1: the C++ tick drifted below 20 Hz

##### 1) What we saw

Both servers are meant to tick at 20 Hz. In the first round the ENet server ticked at about 20 Hz, but the C++ server ticked at about 19.4 Hz with few clients and fell to about 18.9 Hz at 300 clients. Over a second that is roughly 5% fewer ticks and snapshots, so C++ was doing slightly less work than ENet.

##### 2) Why it happened: the stopwatch

The C++ loop starts a tick as soon as it notices that 50 ms have passed, and then restarts its timer from that moment. If it notices 2 ms late, the next 50 ms are counted from the late moment, so the delay is never made up and each tick is 52 ms after the last. In one second that is 1000/52 ≈ 19.2 ticks instead of 20. With more clients each pass through the loop does more work, so the check for the next tick comes later and the drift grows. In the measured data the tick falls from about 51.5 ms (about 1.5 ms late) with few clients to about 52.9 ms (about 2.9 ms late) at 300 clients. The ENet server uses a Godot timer, which keeps its timetable, so it does not drift.

##### 3) The drift in one picture

<a href="#fig-21">Fig. 21</a> counts the ticks of both servers side by side. Each dot is one tick and the number is the tick count.

{{< rawhtml >}}
<figure class="paper-diagram" id="fig-21"><a href="/papers/nodestrike/fig-21.svg"><img style="max-width:1017px" src="/papers/nodestrike/fig-21.svg" alt="Tick counts over one second for the C++ server with a stopwatch and the ENet server with a timetable" loading="lazy"></a></figure>
{{< /rawhtml >}}

*Fig. 21. Counting ticks, C++ against ENet (schematic, each tick noticed 2 ms late). Every dot is one tick and the number is the tick count. The C++ loop restarts its stopwatch at each tick, so its ticks are 52 ms apart and it has counted only 19 ticks after one second. The Godot timer keeps its 50 ms timetable, so its tick 20 arrives at exactly 1000 ms. After 10 ticks the C++ server is already 20 ms behind, and the gap keeps growing.*

##### 4) A worked example

Say every tick is noticed 2 ms late.

- <strong>Stopwatch (C++ as first built).</strong> Ticks land at 0, 52, 104, 156, … ms. After 10 ticks the server is 20 ms behind the ideal schedule, and after one second it has completed only 19 ticks.
- <strong>Timetable (ENet, and the C++ fix).</strong> Ticks are aimed at 50, 100, 150, … ms. A late tick is followed by an on-time one, so after one second exactly 20 ticks have been completed.

##### 5) The code behind it {#sec-codebehind}

In the first version of the C++ server the line that caused the drift was `last_tick = now;`: each tick restarted the 50 ms count from the moment the tick was noticed, like a stopwatch, instead of from the time the tick was due, like a timetable. <a href="#fig-22">Fig. 22</a> shows the fixed code.

##### 6) The fix {#sec-thefix}

Two changes were made in `server/main.cpp`. First, the next tick is scheduled at an exact multiple of 50 ms after the previous due time, so lateness does not add up. Second, the wait for packets now ends when the next tick is due (at most 5 ms), so ticks are noticed sooner. If the server ever falls more than a whole tick behind, it resynchronizes instead of firing a burst of ticks. <a href="#fig-22">Fig. 22</a> shows the real code, including the resynchronization check.

<div id="fig-22" class="paper-anchor"></div>

```cpp
// fixed code (server/main.cpp, excerpts)

// before the loop: the tick schedule
const auto tick_period = std::chrono::duration_cast<Clock::duration>(
                             std::chrono::duration<double>(TICK_SEC));
auto next_tick = Clock::now() + tick_period;

while (true) {
    // sleep until the next tick is due (at most 5 ms) so ticks are not late
    auto until_tick_us = std::chrono::duration_cast<std::chrono::microseconds>(
        next_tick - Clock::now()).count();
    if (until_tick_us < 0)    until_tick_us = 0;
    if (until_tick_us > 5000) until_tick_us = 5000;
    // ... wait for packets for until_tick_us, then read every waiting packet ...

    // 20 Hz tick
    auto now = Clock::now();
    if (now >= next_tick) {
        next_tick += tick_period;
        if (next_tick <= now)            // fell more than a tick behind: resync
            next_tick = now + tick_period;
        // ... tick: drop silent clients, broadcast snapshots ...
    }
}
```

*Fig. 22. The fixed-timestep tick schedule in the C++ server (excerpts from `server/main.cpp`). The key change is `next_tick += tick_period`: the next tick is due one period after the previous due time, not after the moment the tick was noticed.*

##### 7) Result of the fix

In a 30-second local test the original server ticked at 19.67 Hz and the fixed server at 20.000 Hz. In the corrected cloud runs the C++ server ticked at 20.00 Hz at every client count (<a href="#sec-ladder">Section IX-B</a>).

#### C. Problem 2: snapshots of different size

Both servers send every client a snapshot of all players, 12 bytes per player, plus a header. The C++ header was 16 bytes and the ENet binary header only 8, so each C++ snapshot was 8 bytes larger. The difference is tiny (<a href="#table-xii">Table XII</a>) but it is an unnecessary difference between the two backends, so the ENet header was padded to 16 bytes (bytes 8 to 15 are reserved and zero; the first 8 bytes are unchanged). Both transports now send 16 + 12N bytes.

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-xii">
<figcaption><span class="paper-table-label">Table XII.</span> Size of one snapshot sent to one client.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:right">Players N</th><th style="text-align:right">C++ (bytes)</th><th style="text-align:right">ENet before (bytes)</th><th style="text-align:right">ENet now (bytes)</th></tr></thead><tbody><tr><td style="text-align:right">100</td><td style="text-align:right">1,216</td><td style="text-align:right">1,208</td><td style="text-align:right">1,216</td></tr><tr><td style="text-align:right">200</td><td style="text-align:right">2,416</td><td style="text-align:right">2,408</td><td style="text-align:right">2,416</td></tr><tr><td style="text-align:right">300</td><td style="text-align:right">3,616</td><td style="text-align:right">3,608</td><td style="text-align:right">3,616</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

#### D. Measurement quirks noticed

- <strong>Slow ENet states.</strong> When ENet was overloaded, a “10 s” ladder state actually lasted about 27 s, because the harness waited for slow client logs. Rates are computed over the real length, so they are correct.
- <strong>The last ladder state.</strong> The last state (300 clients) has no later state to measure its length from, so the nominal 10 s was used while its counters covered about 27 s. This inflated its snapshot rate (up to about 30 per second, which cannot be real at 20 ticks per second).

The last ladder state is left out of the corrected ladder plots and tables (<a href="#sec-ladder">Section IX-B</a>).

#### E. What changes in the corrected runs

- The C++ server ticks at 20 Hz (fixed-timestep schedule).
- Both servers send 16 + 12N byte snapshots.
- 8 progressive-ladder runs per backend and 8 hold runs per backend and target were made again with both patches applied.

Both fixes are applied in every run reported in <a href="#sec-results">Section IX</a>.

### IX. Results {#sec-results}

#### A. How the runs were summed up

Both tests combine 8 complete runs per backend. For the ladder, each of the 292 client counts is paired with the same count in the other runs. For the holds, each 10 s state is paired by its position in the ramp-up or hold. For the ladder, the mean, lowest and highest run are reported; for the holds, the median and the 25th to 75th percentile, because a single run can have a short burst that would pull the mean. For every run we also count the clients the server dropped. Hold run 5 needed a second attempt. In the first attempt the test harness could not reach one client VM over SSH to give it the start signal for the ENet hold at 270 clients, so that hold never started; this was a failure of the harness, not of either server, and the other seven holds in that attempt had finished normally. A run is only complete with all eight holds, so the whole of run 5 was repeated and the first attempt is not used. Mixing in its seven finished holds would have made run 5 a different mix of attempts at different targets, so every one of the 8 runs at every target comes from a complete attempt.

#### B. Test 1, progressive ladder: granular runs (both patches applied) {#sec-ladder}

<a href="#fig-23">Fig. 23</a> and <a href="#table-xiii">Tables XIII</a> and <a href="#table-xiv">XIV</a> show the eight ladder runs of each server.

<em>Latency.</em> Ping rose slowly with load on both servers, from about 28–29 ms at 100 clients to 37–39 ms at 299 clients. ENet’s ping was lower than the C++ server’s at almost every client count, by about 0.5 ms below 150 clients and about 1.7 ms from 200 to 299 clients.

<em>Packet gaps.</em> The C++ server had no gaps at any selected client count, and only 5 gaps in total over all eight runs (run 8). ENet had almost none up to about 155 clients; from about 160 clients its gaps rose with almost every step (<a href="#fig-23">Fig. 23</a>), to 145 per 10 s state at 299 clients, and each ENet run totalled 3,807 to 6,951 gaps.

<em>Clients dropped and tick rate.</em> Neither server dropped a client in any of the 16 ladder runs, and 100% of clients kept responding at every count (<a href="#table-xiv">Table XIV</a>). Both servers held 20 Hz throughout. At 299 clients the server CPU was only 13% (C++) and 17% (ENet), while the client VMs averaged 88% (C++ clients) and 94% (ENet clients), close to their limit (<a href="#fig-24">Fig. 24</a>), so the ladder ended at the limit of the test machines, not of either server.

<em>Conclusion for Test 1.</em> The ladder suggests that the two servers differ in latency and in packet gaps, but not in clients dropped: we can reject H<sub>0</sub> for H1 (<i>p</i> ≤ 0.001) and for H2 (<i>p</i> ≈ 0.0002 at 200–299 clients; at 10–150 clients <i>p</i> = 0.037, which does not survive a Bonferroni correction, <a href="#sec-tests">Section X</a>), but we cannot reject H<sub>0</sub> for H3. The latency difference runs in the opposite direction to H1 (ENet is lower), while the gap difference matches H2, and the graphs suggest that it grows with the number of clients (this growth is described, not tested). Neither server reached its client limit below 300 clients (tests in <a href="#sec-tests">Section X</a>).

<div id="fig-23" class="paper-anchor"></div>

{{< paperchart id="fig:ladder" >}}

*Fig. 23. Test 1, progressive ladder (granular batch, both patches applied; server on an e2-standard-2 VM, three n2-standard-4 client VMs, 10 s per client count; the 1-client warm-up state and the last state, 300 clients, are left out: the last state has no later state to time it by, so its counters cover a longer period than 10 s, see <a href="#sec-fixes">Section VIII</a>). Each line is the mean of 8 runs and the band spans the lowest to the highest run. The C++ server is driven by Godot UDP clients and the ENet server by Godot ENet clients. Ping is measured by the Godot client (time from its last send until a snapshot arrives), not a true round trip. Packet gaps are skipped snapshot numbers summed over all clients in a state. Grey dashed lines: 20 snapshots per second and the 18 Hz tick threshold.*

<div id="fig-24" class="paper-anchor"></div>

{{< paperchart id="fig:clientcpu" >}}

*Fig. 24. CPU use on the progressive ladder (mean of 8 runs). The client VMs approach their limit near 300 clients (88% and 94%), while the server VMs stay at or below 17%, so the test stopped at the limit of the client machines.*

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-xiii">
<figcaption><span class="paper-table-label">Table XIII.</span> Ladder results at selected client counts, summed up over 8 runs (10 s per state). Ping, Snap/s and Gaps show the mean and, in brackets, the lowest and highest run. Resp. = clients responding (mean); Ping = the Godot client’s ping proxy; Snap/s = snapshots received per client per second; Gaps = skipped snapshot numbers in that state; Tick = server ticks per second; Srv CPU = server CPU.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Backend</th><th style="text-align:right">Clients</th><th style="text-align:right">Resp. (%)</th><th style="text-align:right">Ping, ms</th><th style="text-align:right">Snap/s</th><th style="text-align:right">Gaps</th><th style="text-align:right">Tick (Hz)</th><th style="text-align:right">Srv CPU (%)</th></tr></thead><tbody><tr><td style="text-align:left">C++ server</td><td style="text-align:right">100</td><td style="text-align:right">100.0</td><td style="text-align:right">29 (26–31)</td><td style="text-align:right">19.9 (19.9–20.0)</td><td style="text-align:right">0 (0–0)</td><td style="text-align:right">20.00</td><td style="text-align:right">4.4</td></tr><tr><td style="text-align:left">C++ server</td><td style="text-align:right">150</td><td style="text-align:right">100.0</td><td style="text-align:right">30 (29–32)</td><td style="text-align:right">19.9 (19.8–19.9)</td><td style="text-align:right">0 (0–0)</td><td style="text-align:right">20.00</td><td style="text-align:right">6.4</td></tr><tr><td style="text-align:left">C++ server</td><td style="text-align:right">200</td><td style="text-align:right">100.0</td><td style="text-align:right">33 (32–35)</td><td style="text-align:right">19.8 (19.7–19.9)</td><td style="text-align:right">0 (0–0)</td><td style="text-align:right">20.00</td><td style="text-align:right">8.9</td></tr><tr><td style="text-align:left">C++ server</td><td style="text-align:right">250</td><td style="text-align:right">100.0</td><td style="text-align:right">35 (33–37)</td><td style="text-align:right">19.6 (19.5–19.9)</td><td style="text-align:right">0 (0–0)</td><td style="text-align:right">20.00</td><td style="text-align:right">10.2</td></tr><tr><td style="text-align:left">C++ server</td><td style="text-align:right">299</td><td style="text-align:right">100.0</td><td style="text-align:right">39 (38–41)</td><td style="text-align:right">19.0 (18.8–19.3)</td><td style="text-align:right">0 (0–0)</td><td style="text-align:right">20.00</td><td style="text-align:right">13.3</td></tr></tbody><tbody><tr><td style="text-align:left">ENet server</td><td style="text-align:right">100</td><td style="text-align:right">100.0</td><td style="text-align:right">28 (25–30)</td><td style="text-align:right">19.9 (19.9–20.0)</td><td style="text-align:right">0 (0–0)</td><td style="text-align:right">20.01</td><td style="text-align:right">4.7</td></tr><tr><td style="text-align:left">ENet server</td><td style="text-align:right">150</td><td style="text-align:right">100.0</td><td style="text-align:right">30 (28–31)</td><td style="text-align:right">19.9 (19.9–19.9)</td><td style="text-align:right">0 (0–1)</td><td style="text-align:right">20.01</td><td style="text-align:right">7.8</td></tr><tr><td style="text-align:left">ENet server</td><td style="text-align:right">200</td><td style="text-align:right">100.0</td><td style="text-align:right">33 (32–34)</td><td style="text-align:right">19.8 (19.8–19.9)</td><td style="text-align:right">10 (7–16)</td><td style="text-align:right">20.00</td><td style="text-align:right">9.5</td></tr><tr><td style="text-align:left">ENet server</td><td style="text-align:right">250</td><td style="text-align:right">100.0</td><td style="text-align:right">33 (33–34)</td><td style="text-align:right">19.7 (19.5–19.8)</td><td style="text-align:right">38 (20–85)</td><td style="text-align:right">20.00</td><td style="text-align:right">13.5</td></tr><tr><td style="text-align:left">ENet server</td><td style="text-align:right">299</td><td style="text-align:right">100.0</td><td style="text-align:right">37 (36–40)</td><td style="text-align:right">18.9 (18.4–19.1)</td><td style="text-align:right">145 (116–201)</td><td style="text-align:right">19.99</td><td style="text-align:right">16.6</td></tr></tbody></table></div>
<p class="paper-table-note">Snap/s is below 20 even where Gaps is 0 and the tick rate is 20.00 Hz (for example 19.0 for the C++ server at 299 clients). The two numbers do not cover the same window. Snap/s is the change in each client’s received count between its once-per-second log lines at the start and end of a state, divided by the measured state length and by every target client, including the client that joins during that state; on top of that, near 300 clients the client VMs run at about 90% CPU, so a client can read its snapshots late. Snap/s therefore under-reads in the short 10 s ladder states, while the gap count, taken from sequence numbers, is not affected. The ENet server shows the same drop; over a 20-minute hold the same measure reads 19.96 to 20.00 (<a href="#table-xv">Table XV</a>), and Snap/s is not used in the hypothesis tests.</p>
</figure>
{{< /rawhtml >}}

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-xiv">
<figcaption><span class="paper-table-label">Table XIV.</span> Per run, over the ladder (291 states, 1 and 10 to 299 clients): snapshot gaps summed over all states, and clients dropped.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:right"></th><th colspan="2" style="text-align:center">C++ server</th><th colspan="2" style="text-align:center">ENet server</th></tr><tr><th style="text-align:right">Run</th><th style="text-align:right">Gaps</th><th style="text-align:right">Clients dropped</th><th style="text-align:right">Gaps</th><th style="text-align:right">Clients dropped</th></tr></thead><tbody><tr><td style="text-align:right">1</td><td style="text-align:right">0</td><td style="text-align:right">0</td><td style="text-align:right">4,257</td><td style="text-align:right">0</td></tr><tr><td style="text-align:right">2</td><td style="text-align:right">0</td><td style="text-align:right">0</td><td style="text-align:right">3,807</td><td style="text-align:right">0</td></tr><tr><td style="text-align:right">3</td><td style="text-align:right">0</td><td style="text-align:right">0</td><td style="text-align:right">5,367</td><td style="text-align:right">0</td></tr><tr><td style="text-align:right">4</td><td style="text-align:right">0</td><td style="text-align:right">0</td><td style="text-align:right">6,951</td><td style="text-align:right">0</td></tr><tr><td style="text-align:right">5</td><td style="text-align:right">0</td><td style="text-align:right">0</td><td style="text-align:right">4,722</td><td style="text-align:right">0</td></tr><tr><td style="text-align:right">6</td><td style="text-align:right">0</td><td style="text-align:right">0</td><td style="text-align:right">4,267</td><td style="text-align:right">0</td></tr><tr><td style="text-align:right">7</td><td style="text-align:right">0</td><td style="text-align:right">0</td><td style="text-align:right">5,847</td><td style="text-align:right">0</td></tr><tr><td style="text-align:right">8</td><td style="text-align:right">5</td><td style="text-align:right">0</td><td style="text-align:right">4,710</td><td style="text-align:right">0</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

#### C. Test 2, hold at 300 clients {#sec-hold300}

<a href="#fig-25">Fig. 25</a> follows both servers for 20 minutes at 300 clients, with no clients added after the ramp-up.

<em>Findings.</em> Both servers stayed stable for the whole hold: every client kept responding, each received about 20 snapshots per second, and the tick rate stayed at 20 Hz (lowest 10 s median 19.98 Hz). The C++ server’s ping stayed near 39 ms and ENet’s near 37 ms. The C++ server had almost no gaps (median 0 per run over the hold, highest run 8), while ENet’s gaps started near 70 per 10 s window and levelled off near 95 after about 2 minutes, 11,391 per run (median), which is 0.16% of the snapshots expected. Between about minutes 8 and 10, ENet’s median gaps rose slightly (to about 105–110 per window) while its CPU rose from about 16% to 17.5%. Separately, one ENet run had a short burst of about 2,000 gaps in one window near minute 7.3, which the median line does not show; the cause was not found. Server CPU averaged about 11% for C++ and 16% for ENet.

<em>Conclusion for the 300-client hold.</em> At the highest load both servers were stable for 20 minutes and neither dropped a client, so we cannot reject H<sub>0</sub> for H3. ENet’s ping was 2.2 ms lower (H1: reject H<sub>0</sub>, <i>p</i> < 0.001, opposite direction) and its gaps were far higher (H2: reject H<sub>0</sub>, <i>p</i> ≈ 0.0002), which suggests that H2 holds at sustained load and that the gap difference does not fade with time.

<div id="fig-25" class="paper-anchor"></div>

{{< paperchart id="fig:hold300" >}}

*Fig. 25. Test 2, hold at 300 clients (server on an e2-standard-2 VM, three n2-standard-4 client VMs). The clients are added first (ramp-up, 10 clients every 10 s) and the plot starts when the last client has joined; it then covers the 20-minute hold with no new clients. Each line is the median of 8 runs and the band spans the 25th to the 75th percentile. Packet gaps are skipped snapshot numbers summed over all clients in a 10 s window. Ping is the Godot client’s ping proxy, not a true round trip. Grey dashed lines: 20 snapshots per second and the 18 Hz tick threshold.*

#### D. Test 2, hold at every target {#sec-holdall}

<a href="#fig-26">Fig. 26</a> and <a href="#table-xv">Table XV</a> compare the four hold targets.

<em>Findings.</em> In all 64 hold runs (8 per server and target) no client was dropped, every client responded and the servers kept 20 Hz. Ping grew with the target for both servers, from 32.1 to 39.1 ms for C++ and from 31.4 to 36.9 ms for ENet, and ENet was lower at every target. The C++ server had a median of 0 gaps at every target; only one run, at 260 clients, had a burst (1,175 gaps). ENet already showed gaps at the lowest target, 180 clients (median 465 per run, 0.01% of expected), and they rose with every target: 3,372 at 260, 4,756 at 270 and 11,391 at 300 (0.16%).

<em>Conclusion for the holds.</em> At every target we can reject H<sub>0</sub> for H1 (<i>p</i> ≤ 0.002) and for H2 (<i>p</i> ≈ 0.0002), and we cannot reject H<sub>0</sub> for H3 (<i>p</i> = 1.0). The results suggest that ENet keeps a small ping advantage at every load, that its snapshot gaps start below 180 clients and, as the graphs suggest, grow with load while the C++ server stays near zero, and that neither server drops clients up to 300 (<a href="#table-xvi">Table XVI</a>).

<div id="fig-26" class="paper-anchor"></div>

{{< paperchart id="fig:holdall" >}}

*Fig. 26. Test 2, packet gaps (left) and latency (right) during the 20-minute hold at 180, 260, 270 and 300 clients. Each line is the median of 8 runs and the band spans the 25th to the 75th percentile. Gaps are skipped snapshot numbers summed over all clients in a 10 s window.*

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-xv">
<figcaption><span class="paper-table-label">Table XV.</span> Hold results at each target, from the 8 runs (C++ server with Godot clients; ENet server with ENet clients).</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Server</th><th style="text-align:right">Clients</th><th style="text-align:right">Ping, ms</th><th style="text-align:right">Ping cert. (%)</th><th style="text-align:right">Gaps (20 min)</th><th style="text-align:right">Gaps (% of exp.)</th><th style="text-align:right">Gaps cert. (%)</th><th style="text-align:right">Tick err. (%)</th><th style="text-align:left">Dropped</th></tr></thead><tbody><tr><td style="text-align:left">C++ server</td><td style="text-align:right">180</td><td style="text-align:right">32.1 (0.2)</td><td style="text-align:right">91</td><td style="text-align:right">0 (0–1)</td><td style="text-align:right">0.0000</td><td style="text-align:right">n/a</td><td style="text-align:right">0.00</td><td style="text-align:left">0</td></tr><tr><td style="text-align:left">C++ server</td><td style="text-align:right">260</td><td style="text-align:right">36.2 (0.3)</td><td style="text-align:right">90</td><td style="text-align:right">0 (0–1,175)</td><td style="text-align:right">0.0000</td><td style="text-align:right">n/a</td><td style="text-align:right">0.00</td><td style="text-align:left">0</td></tr><tr><td style="text-align:left">C++ server</td><td style="text-align:right">270</td><td style="text-align:right">37.1 (0.3)</td><td style="text-align:right">91</td><td style="text-align:right">0 (0–0)</td><td style="text-align:right">0.0000</td><td style="text-align:right">n/a</td><td style="text-align:right">0.00</td><td style="text-align:left">0</td></tr><tr><td style="text-align:left">C++ server</td><td style="text-align:right">300</td><td style="text-align:right">39.1 (0.4)</td><td style="text-align:right">90</td><td style="text-align:right">0 (0–8)</td><td style="text-align:right">0.0000</td><td style="text-align:right">n/a</td><td style="text-align:right">0.00</td><td style="text-align:left">0</td></tr></tbody><tbody><tr><td style="text-align:left">ENet server</td><td style="text-align:right">180</td><td style="text-align:right">31.4 (0.5)</td><td style="text-align:right">87</td><td style="text-align:right">465 (353–830)</td><td style="text-align:right">0.0108</td><td style="text-align:right">59</td><td style="text-align:right">0.01</td><td style="text-align:left">0</td></tr><tr><td style="text-align:left">ENet server</td><td style="text-align:right">260</td><td style="text-align:right">34.4 (0.4)</td><td style="text-align:right">89</td><td style="text-align:right">3,372 (3,004–3,771)</td><td style="text-align:right">0.0540</td><td style="text-align:right">76</td><td style="text-align:right">0.00</td><td style="text-align:left">0</td></tr><tr><td style="text-align:left">ENet server</td><td style="text-align:right">270</td><td style="text-align:right">34.9 (0.2)</td><td style="text-align:right">91</td><td style="text-align:right">4,756 (3,867–5,031)</td><td style="text-align:right">0.0734</td><td style="text-align:right">76</td><td style="text-align:right">0.00</td><td style="text-align:left">0</td></tr><tr><td style="text-align:left">ENet server</td><td style="text-align:right">300</td><td style="text-align:right">36.9 (0.4)</td><td style="text-align:right">89</td><td style="text-align:right">11,391 (9,659–14,963)</td><td style="text-align:right">0.1582</td><td style="text-align:right">70</td><td style="text-align:right">0.00</td><td style="text-align:left">0</td></tr></tbody></table></div>
<p class="paper-table-note">Each run is first averaged over its 20-minute hold. Ping shows the median of the 8 run averages with the standard deviation in brackets. Gaps = skipped snapshot numbers summed over all clients and the whole hold: median with the lowest and highest run in brackets; “% of exp.” is the median divided by the snapshots expected (clients × 20 per second × 1200 s). Cert. = certainty (percent) from the 8 run values: one minus the normalized fractional uncertainty (coefficient of variation divided by √8) raised to the scaling factor 0.4; n/a where the median is 0. This certainty is the descriptive score used in this course, not a statistical confidence level; confidence intervals for the ping differences are given in <a href="#sec-tests">Section X</a>. Tick err. = absolute fractional error of the mean server tick rate against the 20 Hz baseline. Every run at every target responded at 100% and received 20 snapshots per client per second (19.96 to 20.00). Dropped = clients dropped per run (0 in every run).</p>
</figure>
{{< /rawhtml >}}

### X. Hypothesis Tests {#sec-tests}

Each run gives one value per measure, so every test compares 8 values from the C++ server against 8 from the ENet server, at a significance level of α = 0.05, two-sided. Ladder ping and gaps are taken over two load ranges, 10–150 and 200–299 clients, and each hold over its whole 20 minutes. The ladder itself is one continuous ramp; the two ranges are only for the analysis and were chosen after the runs, from the ladder data. The first state (1 client) and the last (300 clients, whose timing is wrong, <a href="#sec-fixes">Section VIII</a>) are left out, and 151–199 clients, where ENet’s gaps begin to rise (about 160), is left out so that a clearly low range is compared with a clearly high one. We used the tests suggested for comparing two groups of this kind. Ping is an average, so we used Welch’s <i>t</i> test, which compares two means without assuming the two servers have the same spread. Many runs had 0 gaps, so we used the Mann–Whitney test, which compares the ranks of the two groups (whether one server’s runs tend to have more gaps) rather than their means. Where values are tied, the tie-adjusted normal approximation from Minitab is reported; where the two groups do not overlap at all, the exact <i>p</i> is reported. H3 is stated for clients dropped, but no run dropped any client, so the test compares the number of runs with at least one dropped client, 40 runs per server (8 ladder and 32 hold runs), with Fisher’s exact test. <a href="#table-xvi">Table XVI</a> gives every result and <a href="#fig-27">Fig. 27</a> shows the per-run values behind them.

<em>H1, latency.</em> We can reject H<sub>0</sub> at every load (<i>p</i> ≤ 0.002), but ENet’s ping was lower by 0.5–2.2 ms, so the results suggest that the direction in H1 (C++ lower) is not correct. The 95% confidence intervals for the difference (C++ minus ENet) are 0.25–0.81 ms (ladder 10–150), 1.41–1.99 ms (ladder 200–299) and 0.38–1.27, 1.45–2.23, 1.90–2.46 and 1.82–2.66 ms (holds at 180, 260, 270 and 300); none includes zero. The difference is real but small, and the graphs suggest that it grows with the number of clients, although no test checks that growth.

<em>H2, packet gaps.</em> Without a correction we can reject H<sub>0</sub> at every load (<i>p</i> ≤ 0.037). After the Bonferroni correction below, the result stays significant at 180 clients and above (ladder 200–299 and every hold) but not at 10–150 clients, so the evidence at low load is weak. The difference is small below 150 clients (0.6 against 6.5 gaps per run) and in the thousands above it, so the results suggest that H2 (ENet has more gaps) may be correct; as for H1, the growth with client count is shown by the graphs, not tested.

<em>H3, clients dropped.</em> No run of either server dropped a client (0 of 40 runs each, <i>p</i> = 1.0), so we cannot reject H<sub>0</sub>. The client VMs, not the servers, limited the test.

<em>Multiple comparisons.</em> H1 and H2 are each tested at six loads. With a Bonferroni correction (α = 0.05/6 ≈ 0.008 per test) every result stays significant except H2 at 10–150 clients (<i>p</i> = 0.037, or 0.065 with the exact test without the tie adjustment), so that one result is weak.

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-xvi">
<figcaption><span class="paper-table-label">Table XVI.</span> Hypothesis tests, 8 runs per server at each load (40 per server for H3), α = 0.05, two-sided. Means are over the 8 per-run values. Ping in ms; gaps = missing snapshot numbers per run summed over all clients. Decisions are unadjusted; for the Bonferroni correction, see note c.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Hyp.</th><th style="text-align:left">Measure</th><th style="text-align:left">Load</th><th style="text-align:left">Test</th><th style="text-align:right">C++ mean</th><th style="text-align:right">ENet mean</th><th style="text-align:left">Statistic</th><th style="text-align:left"><i>p</i></th><th style="text-align:left">Decision</th></tr></thead><tbody><tr><td style="text-align:left">H1</td><td style="text-align:left">Ping (ms)</td><td style="text-align:left">Ladder 10–150</td><td style="text-align:left">Welch <i>t</i></td><td style="text-align:right">29.3</td><td style="text-align:right">28.8</td><td style="text-align:left"><i>t</i> = 4.05, df = 13.3</td><td style="text-align:left">0.001</td><td style="text-align:left">Reject H<sub>0</sub> (ENet lower)</td></tr><tr><td style="text-align:left">H1</td><td style="text-align:left">Ping (ms)</td><td style="text-align:left">Ladder 200–299</td><td style="text-align:left">Welch <i>t</i></td><td style="text-align:right">35.8</td><td style="text-align:right">34.1</td><td style="text-align:left"><i>t</i> = 13.05, df = 9.9</td><td style="text-align:left">&lt; 0.001</td><td style="text-align:left">Reject H<sub>0</sub> (ENet lower)</td></tr><tr><td style="text-align:left">H1</td><td style="text-align:left">Ping (ms)</td><td style="text-align:left">Hold 180</td><td style="text-align:left">Welch <i>t</i></td><td style="text-align:right">32.1</td><td style="text-align:right">31.3</td><td style="text-align:left"><i>t</i> = 4.17, df = 9.3</td><td style="text-align:left">0.002</td><td style="text-align:left">Reject H<sub>0</sub> (ENet lower)</td></tr><tr><td style="text-align:left">H1</td><td style="text-align:left">Ping (ms)</td><td style="text-align:left">Hold 260</td><td style="text-align:left">Welch <i>t</i></td><td style="text-align:right">36.1</td><td style="text-align:right">34.3</td><td style="text-align:left"><i>t</i> = 10.18, df = 12.7</td><td style="text-align:left">&lt; 0.001</td><td style="text-align:left">Reject H<sub>0</sub> (ENet lower)</td></tr><tr><td style="text-align:left">H1</td><td style="text-align:left">Ping (ms)</td><td style="text-align:left">Hold 270</td><td style="text-align:left">Welch <i>t</i></td><td style="text-align:right">37.0</td><td style="text-align:right">34.8</td><td style="text-align:left"><i>t</i> = 16.79, df = 13.9</td><td style="text-align:left">&lt; 0.001</td><td style="text-align:left">Reject H<sub>0</sub> (ENet lower)</td></tr><tr><td style="text-align:left">H1</td><td style="text-align:left">Ping (ms)</td><td style="text-align:left">Hold 300</td><td style="text-align:left">Welch <i>t</i></td><td style="text-align:right">39.0</td><td style="text-align:right">36.8</td><td style="text-align:left"><i>t</i> = 11.41, df = 14.0</td><td style="text-align:left">&lt; 0.001</td><td style="text-align:left">Reject H<sub>0</sub> (ENet lower)</td></tr></tbody><tbody><tr><td style="text-align:left">H2</td><td style="text-align:left">Gaps</td><td style="text-align:left">Ladder 10–150</td><td style="text-align:left">Mann–Whitney</td><td style="text-align:right">0.6</td><td style="text-align:right">6.5</td><td style="text-align:left"><i>W</i> = 49.5</td><td style="text-align:left">0.037<sup>a</sup></td><td style="text-align:left">Reject H<sub>0</sub> (ENet more)<sup>c</sup></td></tr><tr><td style="text-align:left">H2</td><td style="text-align:left">Gaps</td><td style="text-align:left">Ladder 200–299</td><td style="text-align:left">Mann–Whitney</td><td style="text-align:right">0</td><td style="text-align:right">4,569</td><td style="text-align:left">exact<sup>b</sup></td><td style="text-align:left">≈ 0.0002</td><td style="text-align:left">Reject H<sub>0</sub> (ENet more)</td></tr><tr><td style="text-align:left">H2</td><td style="text-align:left">Gaps</td><td style="text-align:left">Hold 180</td><td style="text-align:left">Mann–Whitney</td><td style="text-align:right">0.1</td><td style="text-align:right">498</td><td style="text-align:left">exact<sup>b</sup></td><td style="text-align:left">≈ 0.0002</td><td style="text-align:left">Reject H<sub>0</sub> (ENet more)</td></tr><tr><td style="text-align:left">H2</td><td style="text-align:left">Gaps</td><td style="text-align:left">Hold 260</td><td style="text-align:left">Mann–Whitney</td><td style="text-align:right">147</td><td style="text-align:right">3,458</td><td style="text-align:left">exact<sup>b</sup></td><td style="text-align:left">≈ 0.0002</td><td style="text-align:left">Reject H<sub>0</sub> (ENet more)</td></tr><tr><td style="text-align:left">H2</td><td style="text-align:left">Gaps</td><td style="text-align:left">Hold 270</td><td style="text-align:left">Mann–Whitney</td><td style="text-align:right">0</td><td style="text-align:right">4,686</td><td style="text-align:left">exact<sup>b</sup></td><td style="text-align:left">≈ 0.0002</td><td style="text-align:left">Reject H<sub>0</sub> (ENet more)</td></tr><tr><td style="text-align:left">H2</td><td style="text-align:left">Gaps</td><td style="text-align:left">Hold 300</td><td style="text-align:left">Mann–Whitney</td><td style="text-align:right">1</td><td style="text-align:right">11,781</td><td style="text-align:left">exact<sup>b</sup></td><td style="text-align:left">≈ 0.0002</td><td style="text-align:left">Reject H<sub>0</sub> (ENet more)</td></tr></tbody><tbody><tr><td style="text-align:left">H3</td><td style="text-align:left">Runs with a dropped client</td><td style="text-align:left">Ladder and holds</td><td style="text-align:left">Fisher exact</td><td style="text-align:right">0 of 40</td><td style="text-align:right">0 of 40</td><td style="text-align:left">–</td><td style="text-align:left">1.0</td><td style="text-align:left">Cannot reject H<sub>0</sub></td></tr></tbody></table></div>
<p class="paper-table-note"><sup>a</sup> Minitab, adjusted for ties. <sup>b</sup> Every ENet run is above every C++ run. At ladder 200–299 and the 270 hold every C++ value is 0, so Minitab does not run the test; at the 180, 260 and 300 holds Minitab gives the normal approximation (<i>W</i> = 36, <i>p</i> = 0.001). For complete separation the exact permutation <i>p</i> = 2/12,870 ≈ 0.0002. <sup>c</sup> Not significant after a Bonferroni correction for six loads (α = 0.05/6 ≈ 0.008); every other H1 and H2 decision is unchanged by the correction.</p>
</figure>
{{< /rawhtml >}}

<div id="fig-27" class="paper-anchor"></div>

{{< paperchart id="fig:runs" >}}

*Fig. 27. The per-run values behind <a href="#table-xvi">Table XVI</a>. (a) Mean ping of each run: ENet’s runs sit 0.5–2.2 ms below the C++ runs at every load. (b) Total snapshot gaps of each run, plotted as gaps + 1 on a log scale so that runs with 0 gaps (most C++ runs) appear at 1. H3 is not plotted: no run of either server dropped a client.*

### XI. Discussion {#sec-discussion}

Considering the effort each one takes, the Godot ENet server still performs well. It had more packet gaps than the custom C++ server, but the gaps were not severe: every client kept receiving about 20 snapshots per second, no client was dropped, and the server held its 20 Hz tick at every load we tested. Its performance was retained, even though the C++ server kept almost every snapshot.

#### A. What the hypothesis tests suggest

The tests suggest three things. First, the two servers do differ in ping, but in the opposite direction to our hypothesis: ENet’s ping was 0.5 to 2.2 ms lower at every load. The difference is real but small, likely too small for a player to notice: studies of online games find that player performance starts to suffer only at latencies of tens to hundreds of milliseconds, depending on the kind of game <a href="#ref-5">[5]</a>. Second, the C++ server had fewer snapshot gaps. Below about 160 clients the difference was a few gaps per run; above it ENet missed thousands per run, yet at 300 clients that was a median of 0.16% of the snapshots expected (0.21% in the worst run). Third, neither server dropped a client up to 300, so on this measure we found no difference. Taken together, the results suggest that the custom server is more reliable at high client counts, while ENet stays close enough for most games.

#### B. Why the servers differ (likely, not proven)

The tests show that the servers differ, not why, and the experiment compares these two implementations as a whole: language, engine, transport, data structures and scheduling all differ between them, so no single cause can be isolated. The explanations here are therefore likely, not proven. For ENet’s extra gaps there are three likely causes, which may act together. The first is engine overhead: the ENet server is the whole Godot game running without a screen, so every tick it also runs the engine’s scene tree and scripts before its snapshots go out, while the C++ server only handles the network (<a href="#sec-arch">Section VI</a>). In the holds the ENet server used more CPU than the C++ server (about 16% against 11% on average), which fits, but at 16% it was far from overloaded and it held 20 Hz, so overhead alone is a weak explanation. The second is that some gaps are not lost at all: a snapshot that arrives after a newer one is thrown away on purpose and counted as a gap (<a href="#sec-data">Section VII</a>), and ENet’s unreliable messages may arrive out of order. The third is the clients: the client VMs were near their CPU limit (<a href="#fig-24">Fig. 24</a>), and each backend uses a different receive path in the client (remote procedure calls for ENet, `PacketPeerUDP` for the C++ server), so some of ENet’s gaps may come from the client side rather than the server. More clients also means much more work per tick (<a href="#sec-morework">Section VI-C</a>), which fits the gaps appearing only above about 160 clients and then growing with load.

Why ENet’s ping was lower is the most surprising result. Because each client’s 20 Hz timer runs independently of the server’s tick, a constant delay at the server shifts when snapshots arrive but, averaged over many clients, hardly changes the mean time from a client’s last update to the next snapshot. This suggests that the difference lies in the client’s receive path. Reading the client code, one likely candidate is how much work each path does before it records the ping: on the UDP path the client reassembles a snapshot from up to four datagrams, builds a table of all players and then copies that table before reading the clock, while on the ENet path it decodes one message and builds the table once. On client VMs near full CPU, that extra work grows with the number of players and could add a millisecond or two. This is not proven; recording the arrival time at the start of each handler, in a short local run at 10 and 300 clients, would test it. We also do not know why the gaps start near 160 clients rather than earlier, or what caused the short burst of about 2,000 gaps near minute 7 in one ENet run. Profiling both servers and clients would answer these questions (<a href="#sec-future">Section XI-E</a>).

#### C. Trade-off for a Godot developer

Aukstakalnis <a href="#ref-1">[1]</a> describes the trade-off a Godot developer faces: the built-in high-level networking is easy to use, while low-level networking is more flexible but takes much more time and knowledge to set up. Our results put numbers on both sides. The ENet server came for free with the game: Godot already handles joining, timeouts, splitting large messages and the tick timer. For the C++ server we had to write all of that ourselves in about 590 lines, including joining, dropping silent clients, splitting large snapshots and the tick schedule, and our first version had a timing bug that made it tick at about 19 Hz instead of 20 (<a href="#sec-fixes">Section VIII</a>). For that effort the custom server kept almost every snapshot at every load, while ENet gave slightly lower ping and lost a median of 0.16% of its snapshots at 300 clients (0.21% in the worst run). Considering the effort each one takes, we believe Godot’s ENet server is still a good choice for most games. ENet is enough when a few milliseconds of ping matter more than an occasional lost snapshot and the client count stays below about 160; even at 300 clients ENet lost a median of only 0.16% of its snapshots. A custom server pays off when every snapshot matters at high client counts, at the cost of building and maintaining what ENet gives for free.

#### D. Limitations {#sec-limits}

<a href="#table-xvii">Table XVII</a> lists the limits of this study; five matter most for the results. First, the client VMs, not the servers, were the bottleneck: they reached about 100% CPU near 300 clients while the servers used at most 17%, so the tests stop at 300 and neither server’s real limit was reached. This is why we cannot say anything about clients dropped beyond 300, or claim a higher capacity for either server. The busy clients may also have affected the gap counts, as discussed in <a href="#sec-discussion">Section XI</a>. Second, each run took about an hour and the cloud budget allowed about 48 hours in total, so we have only 8 runs per server and target; smaller differences than the ones we found could be missed. Third, the clients were scripted Godot bots playing one game, NodeStrike, so real players or other games may send different traffic. Fourth, all machines were in one cloud zone and one server size, so the network was fast and clean; home internet adds delay and loss that we did not test. Fifth, as <a href="#sec-data">Section VII</a> explains, ping is a proxy rather than a true round trip and gaps are counted at the protocol level, so both are useful for comparing the two servers, not as absolute network measurements.

{{< rawhtml >}}
<figure class="paper-table-figure" id="table-xvii">
<figcaption><span class="paper-table-label">Table XVII.</span> Limitations of this study and their effect on the results.</figcaption>
<div class="paper-table"><table><thead><tr><th style="text-align:left">Limitation</th><th style="text-align:left">Why</th><th style="text-align:left">Effect on the results</th></tr></thead><tbody><tr><td style="text-align:left">One person, one semester</td><td style="text-align:left">All code, runs and analysis by one student</td><td style="text-align:left">Fewer setups tested</td></tr><tr><td style="text-align:left">Two implementations, not one factor</td><td style="text-align:left">Language, engine, transport and scheduling all differ</td><td style="text-align:left">Differences cannot be traced to one cause</td></tr><tr><td style="text-align:left">Long runs, cloud budget</td><td style="text-align:left">Ladder about 1 h per server per run; holds 4 × 20 min; about 48 h of cloud time</td><td style="text-align:left">Only 8 runs per server; small differences can be missed</td></tr><tr><td style="text-align:left">Client VMs are the bottleneck</td><td style="text-align:left">Client VMs reach about 90–94% CPU near 300 clients; servers use at most 17%</td><td style="text-align:left">Tests stop at 300; neither server’s real limit was reached; some gaps may come from the clients</td></tr><tr><td style="text-align:left">Bots and one game</td><td style="text-align:left">Scripted Godot bots, NodeStrike traffic only</td><td style="text-align:left">Real players or other games may behave differently</td></tr><tr><td style="text-align:left">One network, one server size</td><td style="text-align:left">One zone (us-central1-a), e2-standard-2 only</td><td style="text-align:left">Home internet adds delay and loss; other sizes may differ</td></tr><tr><td style="text-align:left">Ping is a proxy</td><td style="text-align:left">Includes the wait for the next 50 ms tick and the VM-to-VM network</td><td style="text-align:left">Not a true round trip; compare between servers only</td></tr><tr><td style="text-align:left">Gaps are protocol-level</td><td style="text-align:left">Counted from sequence numbers at the bot (<a href="#fig-18">Fig. 18</a>)</td><td style="text-align:left">Where a snapshot was lost is not known</td></tr></tbody></table></div>
</figure>
{{< /rawhtml >}}

#### E. Future work {#sec-future}

Five next steps follow from these limits. (1) Find the real client limit by using more or larger client VMs and ramping past 300 clients until one server starts dropping clients. (2) Test real-world networks by adding delay and packet loss (for example with `tc`/`netem`) or by placing clients in other regions, to see whether the C++ server’s gap advantage holds. (3) Profile both servers to explain the differences: why ENet’s ping is lower, why its gaps start near 160 clients, and what caused the gap burst near minute 7. (4) Make the C++ server production-ready, with reliable messages, encryption and reconnects, and measure how much of its advantage remains. (5) Playtest with real players to see whether a 1–2 ms ping difference or the gaps can be noticed at all.

### XII. Conclusion {#sec-conclusion}

This study compared Godot’s built-in ENet dedicated server with a custom C++ UDP server for the same multiplayer game, NodeStrike. Both were run on Google Cloud with up to 300 scripted Godot clients, in a ladder that adds clients step by step (8 runs per server) and in 20-minute holds (8 runs per server and target), measuring ping, snapshot gaps and clients dropped. For latency (H1) we can reject the null hypothesis at every load, but ENet’s ping was 0.5–2.2 ms lower, a difference that is real but small, so the results suggest that the C++ server does not have lower ping. For packet gaps (H2) we can reject the null hypothesis at 180 clients and above, also after a Bonferroni correction; at 10–150 clients the difference was small (0.6 against 6.5 gaps per run) and does not survive the correction, so the evidence there is weak. The C++ server kept almost every snapshot, while ENet’s gaps reached the thousands per run above about 160 clients, a median of 0.16% of its snapshots at 300 clients (0.21% in the worst run); the graphs suggest that this difference grows with the number of clients. For clients dropped (H3) we cannot reject the null hypothesis (<i>p</i> = 1.0): neither server dropped a client up to 300, and the client VMs, not the servers, limited the test, so neither server’s maximum capacity was reached. For a Godot developer, the results suggest that ENet is enough when a few milliseconds of ping matter more than an occasional lost snapshot and the client count stays below about 160, and that a custom server pays off when every snapshot matters at high client counts, at the cost of building what ENet gives for free.

### References {#paper-references}

{{< rawhtml >}}
<ol class="paper-refs">
<li id="ref-1"><span class="paper-ref-num">[1]</span> L. Aukstakalnis, “Server client networking implementation using Godot game engine,” B.S. thesis, Luleå Univ. Technol., Luleå, Sweden, 2024. [Online]. Available: <a href="https://ltu.diva-portal.org/smash/record.jsf?pid=diva2:1885872">https://ltu.diva-portal.org/smash/record.jsf?pid=diva2:1885872</a></li>
<li id="ref-2"><span class="paper-ref-num">[2]</span> Godot Foundation, “PacketPeerUDP,” <em>Godot Engine Documentation</em>. Accessed: Dec. 4, 2026. [Online]. Available: <a href="https://docs.godotengine.org/en/stable/classes/class_packetpeerudp.html">https://docs.godotengine.org/en/stable/classes/class_packetpeerudp.html</a></li>
<li id="ref-3"><span class="paper-ref-num">[3]</span> Godot Foundation, “Exporting for dedicated servers,” <em>Godot Engine Documentation</em>. Accessed: Feb. 27, 2026. [Online]. Available: <a href="https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_dedicated_servers.html">https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_dedicated_servers.html</a></li>
<li id="ref-4"><span class="paper-ref-num">[4]</span> F. T. Al-Dhief <em>et al.</em>, “Performance comparison between TCP and UDP protocols in different simulation scenarios,” <em>Int. J. Eng. Technol.</em>, vol. 7, no. 4.36, pp. 172–176, 2018.</li>
<li id="ref-5"><span class="paper-ref-num">[5]</span> M. Claypool and K. Claypool, “Latency and player actions in online games,” <em>Commun. ACM</em>, vol. 49, no. 11, pp. 40–45, Nov. 2006.</li>
<li id="ref-6"><span class="paper-ref-num">[6]</span> E. Retunsky, “Benchmarking low-level I/O: C, C++, Rust, Golang, Java, Python,” <em>Star Gazers</em>, Feb. 22, 2021. Accessed: Feb. 27, 2026. [Online]. Available: <a href="https://medium.com/star-gazers/benchmarking-low-level-i-o-c-c-rust-golang-java-python-9a0d505f85f7">https://medium.com/star-gazers/benchmarking-low-level-i-o-c-c-rust-golang-java-python-9a0d505f85f7</a></li>
<li id="ref-7"><span class="paper-ref-num">[7]</span> F. J. M. Arboleda, M. R. Arias, and J. A. H. Riveros, “Performance of parallelism in Python and C++,” <em>IAENG Int. J. Comput. Sci.</em>, vol. 50, no. 2, pp. 1–13, 2023.</li>
<li id="ref-8"><span class="paper-ref-num">[8]</span> F. Zehra, M. Javed, D. Khan, and M. Pasha, “Comparative analysis of C++ and Python in terms of memory and time,” <em>Preprints</em>, 2020, doi: 10.20944/preprints202012.0516.v1.</li>
<li id="ref-9"><span class="paper-ref-num">[9]</span> W. R. Stevens, B. Fenner, and A. M. Rudoff, <em>UNIX Network Programming, Vol. 1: The Sockets Networking API</em>, 3rd ed. Boston, MA, USA: Addison-Wesley, 2004.</li>
<li id="ref-10"><span class="paper-ref-num">[10]</span> A. D. Çelik and G. Şeçinti, “Network optimizing software solution for multiplayer gaming,” <em>ITU J. Wireless Commun. Cybersecurity</em>, vol. 1, no. 1, pp. 47–56, 2024.</li>
<li id="ref-11"><span class="paper-ref-num">[11]</span> J. Ahde, “Real-time Unity multiplayer server implementation,” B.Eng. thesis, South-Eastern Finland Univ. Appl. Sci. (Xamk), Kotka, Finland, 2017. [Online]. Available: <a href="https://www.theseus.fi/handle/10024/136944">https://www.theseus.fi/handle/10024/136944</a></li>
<li id="ref-12"><span class="paper-ref-num">[12]</span> J. Gettys and K. Nichols, “Bufferbloat: Dark buffers in the Internet,” <em>ACM Queue</em>, vol. 9, no. 11, 2011.</li>
<li id="ref-13"><span class="paper-ref-num">[13]</span> Unity Technologies, “Ticks and update rates,” <em>Netcode for GameObjects 2.5 Manual</em>. Accessed: Dec. 4, 2026. [Online]. Available: <a href="https://docs.unity3d.com/Packages/com.unity.netcode.gameobjects@2.5/manual/learn/ticks-and-update-rates.html">https://docs.unity3d.com/Packages/com.unity.netcode.gameobjects@2.5/manual/learn/ticks-and-update-rates.html</a></li>
<li id="ref-14"><span class="paper-ref-num">[14]</span> Valve Developer Community, “Source multiplayer networking.” Accessed: Dec. 4, 2026. [Online]. Available: <a href="https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking">https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking</a></li>
<li id="ref-15"><span class="paper-ref-num">[15]</span> Y. W. Bernier, “Latency compensating methods in client/server in-game protocol design and optimization,” presented at the Game Developers Conf., 2001.</li>
<li id="ref-16"><span class="paper-ref-num">[16]</span> J. Postel, “User datagram protocol,” IETF, RFC 768, Aug. 1980.</li>
<li id="ref-17"><span class="paper-ref-num">[17]</span> L. Eggert, G. Fairhurst, and G. Shepherd, “UDP usage guidelines,” IETF, RFC 8085, Mar. 2017.</li>
</ol>
{{< /rawhtml >}}

---

## How Do Different Games Handle Multiplayer?

While building NodeStrike, two broad models emerged:

1. **Real-time / authoritative-server multiplayer**
   A live copy of the game state runs on a server. Players interact with it in real time; every position and action is authoritative. Time and latency matter — a 200 ms spike is immediately felt. Used by shooters, MOBAs, racing games.

2. **Turn-based / message-passing multiplayer**
   State is a set of numbers; turns are transmitted as messages. There is no live simulation — only discrete state transitions. Latency is irrelevant. Used by chess, card games, and other async strategy games.


