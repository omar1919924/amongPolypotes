# amongPolypotes — Full engineering audit

**Review status:** Completed  
**Reviewed commit:** `b6753fa`  
**Code changes:** None  
**Recommendation:** Fix the critical gameplay and synchronization issues before organizing a real game at Polytech.

I reviewed the README, project instructions, development roadmap, server-side game logic, Socket.IO communication, player and host interfaces, all eight missions, persistence, recovery, configuration and deployment scripts.

I also ran isolated simulations against the existing JavaScript modules using synthetic players and simulated clocks. I did not start your production server, modify your saved game, change any source files or create a commit. Your Git working tree remains clean.

One important discovery is that **`docs/RULES.md` exists but is completely empty**. I therefore used `README.md`, `AGENTS.md`, `docs/slicing.md`, the implementation and its comments to establish the intended rules.

Where the intended behavior is unclear, I have classified it as a design decision instead of assuming it is a bug.

---

# 1. Executive summary

The project has a good architectural foundation. The separation between game logic, socket handlers, persistence and individual missions makes the code relatively easy to understand and test.

The biggest weaknesses are the interactions between those systems.

| Area | Assessment |
|---|---|
| Project organization | 🟢 Good |
| Basic lobby and badge assignment | 🟢 Good |
| Basic kill mechanics | 🟢 Good |
| Win conditions | 🔴 Critical problems |
| Mission redistribution | 🔴 Critical problems |
| Mission validation | 🔴 Critical problems |
| Reconnection and synchronization | 🔴 Critical problems |
| Emergency meetings | 🟠 Several problems |
| Multiple imposters | 🟠 Incomplete |
| Host administration | 🟠 Several problems |
| Save and recovery | 🟠 Reliability risks |
| Individual mini-games | 🟡 Generally functional |
| Security and privacy | 🔴 Requires attention |
| Automated testing | 🔴 Missing |
| Documentation | 🔴 Incomplete |

### The most important findings

I reproduced several situations where:

- The crewmates win after the game clock has expired.
- A vote submitted after voting has ended eliminates the imposter.
- Removing an imposter creates additional real missions for the crewmates.
- Killing a crewmate can automatically complete the team's remaining missions.
- A revived player remains stuck on the death screen.
- A phone remains stuck in an emergency meeting that has already finished.
- A server save failure happens without the host knowing.
- A player can complete a mission without the server knowing whether the mini-game was actually won.

There is also a tracked configuration file containing potentially sensitive credentials.

These are sufficient reasons to postpone a large public game until the first fixes are completed.

---

# 2. Understanding the current game

Before fixing anything, we need a shared understanding of what the game currently does.

## 2.1 Game lifecycle

```text
                    SERVER START
                         │
                  Load saved game
                         │
                         ▼
                  ┌─────────────┐
          ┌──────►│    LOBBY    │◄─────────────┐
          │       └──────┬──────┘              │
          │              │                     │
          │       Join with name               │
          │       Scan physical badge          │
          │       Host starts game             │
          │              │                     │
          │              ▼                     │
          │       ┌─────────────┐              │
          │       │   PLAYING   │              │
          │       └──────┬──────┘              │
          │              │                     │
          │     ┌────────┼────────┐            │
          │     ▼        ▼        ▼            │
          │  Missions  Meetings  Host pause    │
          │     │        │        │            │
          │     └────────┼────────┘            │
          │              │                     │
          │       Win condition                │
          │              ▼                     │
          │       ┌─────────────┐              │
          │       │    OVER     │              │
          │       └──────┬──────┘              │
          │              │                     │
          └── New game ──┴── End game ─────────┘
              Keep names      Clear players
```

Internally, the game has three main states.

- `lobby`
- `playing`
- `over`

Additional variables represent meetings, host pauses, deaths, mission progress and cooldowns.

This distinction is important because several bugs come from those additional variables becoming inconsistent with the main state.

## 2.2 Players and identity

Each player currently has multiple identifiers.

| Identifier | Purpose |
|---|---|
| `playerId` | Private player identity |
| `deviceKey` | Browser identity |
| `token` | Physical badge QR code |
| `badgeNumber` | Human-readable badge number |
| `socket.id` | Current network connection |
| `handle` | Temporary identifier used by the host |

Players can join without having a badge. Once they scan a valid badge, they become ready.

When the host starts the game, only ready players participate. Everyone else becomes a spectator.

## 2.3 Roles

The server supports multiple imposters internally.

| Ready players | Maximum imposters supported by server |
|---:|---:|
| 3–6 | 1 |
| 7–9 | 2 |
| 10–12 | 3 |
| 13–15 | 4 |
| 16–18 | 5 |

However, the current host interface always starts a game with one imposter. I explain this discrepancy in the audit below.

## 2.4 Current winning conditions

The server evaluates the following conditions in this order.

| Priority | Condition | Winner |
|---:|---|---|
| 1 | All imposters are dead | Crewmates |
| 2 | Living imposters ≥ living crewmates | Imposters |
| 3 | All counted missions are completed | Crewmates |
| 4 | Game clock reaches zero | Imposters |

The ordering creates an important timing bug.

## 2.5 Missions

There are currently eight missions.

| Major | Mission | Main objective |
|---|---|---|
| Robotics | Robot maze | Reach the charging station |
| Computer Science | Antivirus | Protect the computer |
| Civil Engineering | Build the tower | Stack 12 floors |
| Water Engineering | Flood | Protect the village |
| Water Engineering | Leaky ball | Prevent water loss |
| Water Engineering | Fill the cup | Catch falling water |
| Electronics | Wave correction | Cancel two waves |
| Biology | Gas leak | Escape a disappearing maze |

The server distributes missions between crewmates and gives imposters fake missions.

When a crewmate dies, unfinished missions are redistributed.

## 2.6 Current game settings

I verified the configuration currently stored in your project.

| Setting | Current value |
|---|---:|
| Game duration | 15 minutes |
| Kill cooldown | 30 seconds |
| First meeting availability | **5 seconds** |
| Delay between meetings | 180 seconds |
| Voting duration | 180 seconds |
| Vote reveal duration | 10 seconds |
| Minimum players | 3 |

The five-second meeting delay is still a testing configuration.

---

# 3. Critical bugs — P0

These issues can produce incorrect winners, undermine the game or prevent players from continuing normally.

## BUG-01 — Crewmates can win after time expires

**Severity:** 🔴 Critical  
**Status:** Reproduced

**Files**

- `src/game.js:160–176`
- `src/game.js:457–466`
- `src/ticker.js:9–27`
- `src/sockets.js:280–297`

### Problem

The server checks whether time has expired approximately once every second.

However, completing a mission immediately changes the mission state. The server then evaluates the winning conditions, checking mission completion before timeout.

This creates a window where an action can still affect an expired game.

### Reproduced scenario

1. Crewmates complete seven out of eight missions.
2. The last player is playing the final mission.
3. The clock reaches zero.
4. The player finishes 250 milliseconds later.
5. The server accepts the completion.

**Actual result from my simulation**

```text
Remaining time = 0 ms
Mission accepted = true

Winner = crewmates
Reason = All missions done
```

The README says crewmates must complete missions before the duration expires.

### Fix plan

Create a central server-side deadline check that runs before every gameplay action.

It must apply to:

- Mission scans.
- Mission completion.
- Kills.
- Emergency meetings.
- Host actions that affect the outcome.
- Adding time.

Define the exact deadline rule as `now >= deadline`.

The periodic ticker should continue to update idle games, while incoming actions must independently respect the deadline.

---

## BUG-02 — Kills and host actions remain possible after timeout

**Severity:** 🔴 Critical  
**Status:** Reproduced

**Files**

- `src/game.js:268–287`
- `src/hostControl.js:22–40`
- `src/meeting.js:56–69`

This shares the root cause of BUG-01.

I reproduced:

- A successful kill after time reached zero.
- An emergency meeting accepted after time reached zero.
- A host extending an already-expired game before the ticker processed its ending.

For example, adding one minute after expiration produced the following result.

```text
Time before addition = 0 ms
Addition accepted = true
Time afterwards = 59,950 ms
Game still playing = true
```

A host can also remove the last imposter during this window, potentially changing the winner.

### Fix plan

Apply the same deadline check from BUG-01 before all state-changing operations.

Once time expires, the game must transition to `over` exactly once.

---

## BUG-03 — Killing an imposter creates real crewmate missions

**Severity:** 🔴 Critical  
**Status:** Reproduced

**File:** `src/game.js:329–332, 488–517`

This is one of the most serious game logic errors.

Currently, every death calls `redistributeMissions()`, regardless of the victim's role.

An imposter's missions are fake while they belong to the imposter. Once transferred to a crewmate, they become real counted missions.

### Reproduced scenario

I simulated a seven-player game with two imposters.

| Event | Completed | Total |
|---|---:|---:|
| Before ejecting an imposter | 6 | 8 |
| After ejecting an imposter | 6 | 10 |

The crewmates correctly identified and eliminated an imposter, yet their workload increased.

It can also reveal information about the eliminated player's role through changes in the team progress.

### Fix plan

Separate real mission assignments from fake assignments.

When an imposter dies:

- Remove their active mission.
- Keep or discard their fake mission history according to the agreed rule.
- Never transfer fake missions to crewmates.
- Never change the real team mission count.

**Acceptance test:** Removing an imposter, whether by vote or host action, leaves the team's mission progress unchanged.

---

## BUG-04 — A crewmate's death can automatically win the game

**Severity:** 🔴 Critical  
**Status:** Reproduced

**File:** `src/game.js:488–505`

### Problem

When redistributing an unfinished mission, the server searches for a living crewmate who does not already have that mission.

If nobody qualifies, it silently discards the mission.

This contradicts the acceptance criterion in `docs/slicing.md`, which requires the total to remain unchanged.

It becomes particularly important when there are more crewmates than available mini-games.

### Reproduced scenario

I simulated an 18-player game containing one imposter and 17 crewmates.

| Event | Mission progress |
|---|---:|
| Before the death | 16 / 17 |
| After the death | 16 / 16 |

The server immediately returned:

```text
Winner = crewmates
Reason = All missions done
```

Nobody completed the final mission.

The imposter effectively won the game for the crewmates by eliminating someone.

### Larger-game simulation

I also simulated repeated eliminations down to two remaining crewmates.

| Starting players | Simulations where mission total decreased |
|---:|---:|
| 7 | 0 / 100 |
| 10 | 0 / 100 |
| 15 | 0 / 100 |
| 18 | 100 / 100 |
| 24 | 100 / 100 |
| 32 | 100 / 100 |

These results are for the specific simulated elimination sequence. Other sequences can behave differently.

### Fix plan

Introduce a unique identity for every mission assignment.

For example:

```text
Assignment 001 → Antivirus → Alice
Assignment 002 → Antivirus → Bob
Assignment 003 → Flood     → Charlie
```

Two players may have the same mini-game while owning different assignment instances.

A death transfers assignment ownership. It must never silently delete unfinished work.

---

## BUG-05 — The server cannot verify that a mini-game was won

**Severity:** 🔴 Critical for competitive play  
**Status:** Confirmed by code inspection and rule simulation

**Files**

- `src/game.js:443–466`
- `src/sockets.js:280–297`
- `public/client.js:350–359`
- `public/missionRunner.js:18–37`

Currently, the server verifies that:

- The game is running.
- The player is alive.
- The game is not paused.
- The mission belongs to the player.
- The mission was previously scanned.

It then trusts the phone's completion notification.

There is no server-side knowledge of:

- The attempt's start time.
- The actual mini-game result.
- The elapsed playing time.
- The validity of the attempt.
- Whether the player abandoned the mission.
- Whether an attempt is still current.

This is a fairness problem for a real-life game where players may be tempted to cheat.

### Fix plan

Give each mission attempt a server-managed lifecycle.

```text
ASSIGNED
    │
    ▼
SCANNED
    │
    ▼
IN PROGRESS
    │
    ├── Failed
    ├── Abandoned
    ├── Interrupted
    │
    ▼
COMPLETED
```

Each attempt should have a unique ID, start time, ownership and expiration.

Validate completion against the mission's rules. For a stronger competitive model, use server-verifiable challenge data or deterministic validation for the mini-games where practical.

A minimum duration alone would improve basic consistency but would not establish that a player actually won.

---

## BUG-06 — Reconnecting players can remain permanently stuck

**Severity:** 🔴 Critical  
**Status:** Reproduced with simulated client events

**Files**

- `public/client.js:44–52`
- `public/client.js:63–95`
- `public/client.js:130–225`
- `src/sockets.js:95–128`

This is probably the most important practical issue for a game played on phones throughout a university campus.

Players will move between buildings, lose mobile coverage, switch Wi-Fi networks and temporarily lock their phones.

A complete page reload generally rebuilds the interface correctly. An automatic Socket.IO reconnection can retain obsolete client-side variables and screens.

### Scenarios I reproduced

| Event missed during disconnection | Result after reconnecting |
|---|---|
| Meeting ended | Player remains in the meeting |
| Host resumed the game | Player remains paused |
| Host revived the player | Player remains dead |
| New game started after previous result | Old game-over screen remains |
| Host cleared the lobby | Previous player interface remains |

The problem is that the server frequently sends information only when a condition is true.

For example, a dead player receives `you_died`, but a currently living player does not receive an equivalent event clearing a previous death state.

### Fix plan

Introduce a complete authoritative state message on every connection and reconnection.

It should include:

- Game identifier.
- Game state.
- Player identity and badge.
- Role.
- Alive or dead state.
- Pause state.
- Meeting state.
- Current vote.
- Remaining cooldown.
- Mission assignments.
- Mission progress.
- Game result.

The client must reconcile every relevant variable and screen against that snapshot, including clearing conditions that no longer exist.

**Acceptance test:** A reconnected phone and a freshly refreshed phone must display equivalent game states.

---

## BUG-07 — Votes are accepted after the voting deadline

**Severity:** 🔴 Critical  
**Status:** Reproduced

**Files**

- `src/meeting.js:74–85`
- `src/meetingSockets.js:117–135`
- `src/ticker.js:20–27`

The server checks whether the meeting phase is `voting`, but `castVote()` does not directly check whether the voting deadline has passed.

The ticker changes the phase later.

### Reproduced scenario

```text
Voting deadline passed = true
Vote accepted = true

Meeting result = Imposter eliminated
Winner = Crewmates
```

An expired vote changed the winner of the entire game.

### Fix plan

The server should refuse every vote received at or after `meeting.endsAt`.

The voting phase should transition immediately when the deadline is reached or all eligible players have voted.

---

## BUG-08 — Sensitive configuration is tracked in Git

**Severity:** 🔴 Critical if the credentials are genuine  
**Status:** Confirmed

**File:** `docs/setup.json`

I found a Git-tracked JSON file containing nonempty values for:

- An ngrok authentication token.
- A host code.

I have deliberately avoided displaying or testing those values.

The application normally reads `data/setup.json`, so the tracked file does not appear necessary for normal operation.

The Dockerfile also copies the project into the container, and `.dockerignore` does not exclude this documentation file.

### Fix plan

1. Revoke and replace the ngrok token if genuine.
2. Change the host code.
3. Remove the sensitive file from version control.
4. Replace it with a sanitized example configuration.
5. Exclude sensitive configuration from Git and Docker build contexts.
6. Assess whether the repository's history or distributed copies require additional cleanup.

GitHub also recommends rotating exposed credentials before deciding whether history rewriting is necessary. [GitHub sensitive-data removal guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)

---

# 4. High-priority gameplay and synchronization bugs — P1

These problems may break an individual game session, create unfair advantages or require host intervention.

| ID | Problem | Impact and proposed fix |
|---|---|---|
| **09** | Host cannot choose the number of imposters | The server implements this, but `public/host.js:216–225` always sends only the host code. Add the missing selector and enforce the server-provided maximum. |
| **10** | Host cannot manually select imposters | `src/sockets.js:325–333` supports chosen players. `public/hostLobby.js` provides only Ban buttons. Implement the missing selection interface. |
| **11** | A disconnected ready player still participates | `src/players.js:125–127` checks badge ownership without checking presence. An absent player can become the only imposter or own necessary missions. Show offline ready players and require the host to resolve them before Start. |
| **12** | Abandoned missions remain active on the server | Leave closes the browser interface but sends no cancellation. Add an attempt cancellation event and invalidate the attempt. |
| **13** | Multiple mission attempts can overwrite one another | `src/game.js:451` overwrites `activeMission`. Multiple tabs or overlapping scans can invalidate each other's attempts. Allow one active attempt per player. |
| **14** | Mission completion appears successful before confirmation | `public/missionRunner.js:30–36` displays success before the server acknowledges completion. Display a pending state and wait for confirmation. |
| **15** | A mission can reopen after interruption | The asynchronous module import in `public/missionRunner.js:20` can finish after death, pause or meeting interruption. Cancel obsolete opening operations. |
| **16** | A camera can remain active after death | Reproduced by allowing camera permission to resolve after the player died. `public/scanner.js:35–49` needs cancellation and stream cleanup. |
| **17** | Network loss can prevent voting | Reproduced a lost vote acknowledgement leaving zero voting buttons available for a player who had not voted. Reset pending state from the authoritative meeting snapshot. |
| **18** | Offline actions may execute later | Socket.IO buffers ordinary outgoing events. Old scans, votes and host commands may become obsolete before delivery. Add game and meeting identifiers, deadlines and acknowledgement timeouts. |
| **19** | No disconnected-state interface | The player and host can continue interacting with outdated information. Show a reconnecting banner and disable sensitive actions until synchronization completes. |
| **20** | Recovery requests can overwrite one another | `src/recovery.js:29` replaces an earlier request for the same player. I reproduced approval going to the newer requester. Give each request a unique identity and require explicit host selection. |
| **21** | Recovery requests survive the original player's return | I reproduced a request remaining pending after the original phone reconnected and disconnected again. Invalidate pending requests on reconnection. |
| **22** | Recovery can be approved after game over | Reproduced. `approveRecovery()` does not recheck that the game is playing. Clear pending requests at game over and enforce state checks at approval. |
| **23** | Recovery changes ownership before the new phone confirms success | A failed storage operation or disconnection can leave the player without a working identity. Implement a confirmation step and safe recovery timeout. |
| **24** | Player identity is visibly displayed | `public/index.html:235` and `public/client.js:40` display the supposedly private player ID. Remove this debugging information from the public-facing interface. |
| **25** | Sensitive information is written into logs | The server logs private identifiers, scanned QR values, roles and the host code. Redact production logs and separate development diagnostics. |
| **26** | Changing the host code leaves existing host subscriptions active | `src/setupRoutes.js` changes the code, but existing authenticated sockets remain in the host room. Invalidate existing host sessions when credentials change. |
| **27** | Host code is permanently stored in the browser | `public/host.js:27–29, 127–130` stores the code in localStorage. Provide logout, limited sessions and an explicit remember-device option. |
| **28** | A player can lose access to their badge before the game starts | Recovery is available only while playing. If browser identity is lost during check-in, there is no ordinary host action to release an individual badge without banning the player. Add a lobby badge-release operation. |

---

# 5. Game design and fairness problems

Some of these are intentional implementation choices. They still deserve attention because of how they affect a real-life game.

## DESIGN-01 — Fake missions can reveal the imposter

**Priority:** High

The purpose of fake missions is to make the imposter appear like a normal crewmate.

However, consider two players standing together near a QR code.

1. The imposter completes a fake mission.
2. Their phone shows completion.
3. The global mission counter does not increase.
4. The other player notices.

The global mission counter becomes a way of verifying someone's role.

The issue is especially noticeable in small games.

### Recommendation

Consider one of the following:

- Update global progress at intervals.
- Reveal progress only during meetings.
- Show approximate progress instead of exact completion counts.
- Make immediate mission progress visible only to the host.

My recommendation is to test periodic progress updates first.

---

## DESIGN-02 — Fake mission list sizes are predictable

**Priority:** Medium

`src/game.js:425–432`

For eight missions and three crewmates, assignments might look like this:

| Player | Number of missions |
|---|---:|
| Crewmate A | 3 |
| Crewmate B | 3 |
| Crewmate C | 2 |
| Imposter | 3 |

The imposter always receives the ceiling of the average mission count.

Therefore, a player with two missions can be identified as a legitimate crewmate if the others understand the distribution.

### Recommendation

Make fake mission counts follow the same distribution as real mission counts.

---

## DESIGN-03 — Redistributed missions can reveal roles

**Priority:** Medium

When a crewmate dies, each living imposter can receive an additional fake assignment.

Players comparing the frequency and timing of their new mission notifications may infer role information.

The algorithm also behaves differently when an imposter already has every available mission.

### Recommendation

Review the redistribution visibility and fake assignment policy together with the global progress display.

---

## DESIGN-04 — Mission workload becomes unbalanced

**Priority:** High

The assignment system balances mission counts. It does not account for:

- Mission difficulty.
- Physical distance between rooms.
- Mission failure probability.
- Remaining time.
- Whether a player is connected.

A crewmate receiving three difficult missions in different buildings has a substantially different workload from someone receiving three nearby easy missions.

### Recommendation

Give missions estimated difficulty and location groups. Use those values to improve assignment and redistribution once the basic correctness bugs are fixed.

---

## DESIGN-05 — The game can start with imbalanced settings

**Priority:** High

The settings validation checks individual values but does not check whether the combination is reasonable.

Examples:

| Game duration | First meeting delay | Consequence |
|---:|---:|---|
| 60 seconds | 180 seconds | No meeting becomes available |
| 900 seconds | 3,600 seconds | No meeting becomes available |
| 30 seconds | 5 seconds | Most physical missions become practically impossible |

Similarly, certain combinations of player count, mission count, map size and kill cooldown may heavily favor one team.

### Recommendation

Add warnings for incompatible settings and provide recommended presets.

---

## DESIGN-06 — The first meeting opens after five seconds

**Priority:** High before release

The planned rule is three minutes.

The currently saved value is five seconds, and the fallback in `src/settings.js:27` is also five seconds.

Changing the default alone will not update an existing saved settings file.

### Recommendation

Set the release default and explicitly migrate or review existing saved settings.

---

## DESIGN-07 — The imposter may kill immediately after Start

**Priority:** High — rule decision

The kill cooldown begins only after the first successful kill.

At the beginning of a physical game, all players may still be gathered around the host.

An immediate elimination is possible before everyone has dispersed.

In a three-player game, one successful kill ends the entire game.

### Recommendation

Introduce a configurable initial grace period, potentially 30–60 seconds.

This should be approved as a gameplay rule before implementation.

---

## DESIGN-08 — Emergency meetings can make the game extremely long

**Priority:** High

The main game clock pauses during meetings.

Current settings allow three minutes of voting plus ten seconds of reveal.

With the current 15-minute clock, five meetings can potentially be called with the configured delays.

| Activity | Real-world duration |
|---|---:|
| Normal gameplay | 15 minutes |
| Five meetings | 15 minutes |
| Five reveal phases | 50 seconds |
| **Possible total** | **30 minutes 50 seconds** |

Host pauses and additional time can increase this further.

### Recommendation

Decide whether the advertised game duration means active gameplay time or real-world session duration.

Possible changes include shorter voting, a maximum total number of meetings, or a separate overall session limit.

---

## DESIGN-09 — Reviving a player does not restore their missions

**Priority:** Medium — rule decision

`src/game.js:309–318`

When the host kills a player, their unfinished missions move to other players.

When the host revives them, those missions stay with the recipients.

A revived crewmate can have zero remaining missions.

The current implementation explicitly intends this behavior, but it makes correcting an accidental host kill incomplete.

### Recommendation

Distinguish between:

- Reviving someone as a gameplay action.
- Undoing a mistaken administrative elimination.

An undo should restore the previous consistent state whenever possible.

---

## DESIGN-10 — A disconnected player can block victory

**Priority:** High

A disconnected crewmate remains alive and retains their missions.

They also remain eligible for voting.

Consequences include:

- Meetings waiting for absent players.
- Unfinished missions becoming inaccessible.
- An inactive imposter preventing normal gameplay.
- The host having to kill someone to resolve a connection problem.

### Recommendation

Introduce a disconnected-player policy with a reconnect grace period and explicit host resolution options.

Avoid automatic death immediately on disconnection because unstable campus Wi-Fi would unfairly punish players.

---

## DESIGN-11 — There is no physical meeting gathering phase

**Priority:** Medium — rule decision

This game is intended to be played across a university campus.

Voting starts immediately when a meeting is called.

Players in different buildings may spend much of the available voting time walking back to the meeting point.

### Recommendation

Consider three meeting phases.

```text
Gathering → Discussion and voting → Reveal
```

The host could start voting early once everyone has arrived.

---

## DESIGN-12 — Physical proximity cannot be guaranteed by static QR codes

**Priority:** High for competitive play

Printed QR codes identify badges and missions.

They do not establish that the scanning phone is physically beside the original badge or inside the intended classroom.

This is a limitation of the current physical game design.

### Recommendation

Define an explicit fair-play policy. For a more competitive version, evaluate changing mission challenges, supervised checkpoints or other location-verification mechanisms.

The appropriate solution depends on the desired level of trust between players.

---

# 6. Persistence and server reliability

## BUG-29 — Save failures are invisible to the host

**Severity:** 🟠 High  
**Status:** Reproduced with simulated storage failure

**File:** `src/emit.js:38–44`

The game catches save errors and writes them to the console.

Gameplay continues, and the host receives no warning.

If the server subsequently restarts, recent actions can disappear.

### Fix

Track whether persistence is healthy and display a prominent host warning when a save fails.

Sensitive administrative operations should report whether they were successfully persisted.

---

## BUG-30 — A corrupted save starts a fresh game

**Severity:** 🟠 High

**File:** `src/save.js:13–20`

An unreadable save returns `null`.

The server starts a new lobby and can overwrite the damaged save on subsequent changes.

### Fix

- Preserve the corrupted file.
- Maintain a last-known-good backup.
- Validate the saved structure.
- Provide a recovery message to the host.
- Avoid silently replacing a recoverable game.

---

## BUG-31 — Host actions can save an intermediate game state

**Severity:** 🟠 High

**File:** `src/hostControlSockets.js:75–98, 130–157`

A host kill or revive saves the modified state before evaluating whether that action ends the game.

If a restart occurs between the two saves, the saved state can temporarily represent a game that should already be over.

I verified that the intermediate state is possible in the game module.

### Fix

Use one consistent sequence for every action.

```text
Validate
   ↓
Apply action
   ↓
Evaluate winner
   ↓
Validate resulting state
   ↓
Persist once
   ↓
Notify clients
```

---

## BUG-32 — Backup restoration is not atomic

**Severity:** 🟠 High

**File:** `src/kit.js:80–85`

Backup import writes multiple independent files.

- Badges.
- Mission codes.
- Settings.
- Bans.

If one write fails, the server can end up using a mixture of old and restored configuration.

### Fix

Validate and stage the entire backup before committing changes. Maintain a rollback mechanism for partial failures.

---

## BUG-33 — Badge and mission files can be partially written

**Severity:** 🟠 High

**Files**

- `src/badges.js:45–48`
- `src/missionCodes.js:43–46`

Game saves use a temporary file followed by a rename.

Badge and mission configuration files use direct writes.

Losing either file is particularly expensive because physical QR codes have already been printed.

### Fix

Use a shared atomic file-writing utility for every persistent file.

---

## BUG-34 — Corrupted badge or mission files can prevent startup

**Severity:** 🟠 High

The startup loaders parse badge and mission JSON without sufficient recovery handling or structural validation.

A malformed file can prevent the server from reaching its normal listening state.

### Fix

Validate configuration before starting the game and provide a clear recovery procedure.

Never silently regenerate printed QR codes when an existing file is damaged.

---

## BUG-35 — Active mission attempts survive server restarts

**Severity:** 🟠 High  
**Status:** Reproduced

`src/game.js:341–383`

The server saves the active mission ID, while the actual mini-game state exists only in the browser.

After restoring the server, an old attempt can remain valid even though the mini-game itself has been lost.

### Fix

Either invalidate active attempts on restart or restore them through an explicit, validated attempt-resumption policy.

---

## BUG-36 — Saved games depend on external settings

**Severity:** 🟡 Medium

**Files**

- `src/clock.js:47–49`
- `src/game.js:257–260`
- `src/settings.js`

The saved game contains elapsed time and cooldown timestamps, while the game duration and cooldown values are loaded from external settings.

Replacing or losing the settings file can change an already-started game's rules after restart.

### Fix

Save an immutable copy of the active game's rules when Start is pressed.

Lobby configuration should represent the next game.

---

## BUG-37 — Global exception handling may hide inconsistent state

**Severity:** 🟠 High

**File:** `server.js`

The server catches uncaught exceptions and continues running.

Keeping a live game available is a reasonable objective, but continuing after an unexpected partial mutation can leave the game in an inconsistent state.

### Fix

Handle expected errors close to the operation, isolate socket failures, validate state after mutations and use controlled recovery when an unexpected failure leaves state uncertain.

---

## BUG-38 — A restored backup can leave banned players in the lobby

**Severity:** 🟠 High  
**Status:** Reproduced

**Files**

- `src/adminSockets.js:89–106`
- `src/sockets.js:220–238`
- `src/bans.js`

Importing a backup restores bans and clears badges, but it does not remove existing lobby players who match the restored bans.

The badge-claim operation also does not independently check the ban status.

I reproduced an existing banned player successfully claiming a badge after a simulated restore.

### Fix

Reconcile current players against restored bans and enforce eligibility during badge claiming and game startup.

---

## BUG-39 — A failed ban can still remove a player

**Severity:** 🟡 Medium  
**Status:** Reproduced

**File:** `src/hostControl.js:63–69`

The server removes the player before confirming that the ban can be created.

At the configured maximum of 500 bans, I reproduced:

```text
Player exists before ban = true
Ban successful = false
Player exists afterwards = false
```

### Fix

Validate the ban operation before removing the player, or roll back the removal if the ban fails.

---

## BUG-40 — Badge numbering can make a backup impossible to restore

**Severity:** 🟡 Medium  
**Status:** Reproduced

**Files**

- `src/badges.js:52–65`
- `src/kit.js:43–50`

The import validator allows badge numbers up to 100,000.

The add-badge operation generates numbers above the highest existing number without enforcing that same limit.

I reproduced an initially valid backup becoming invalid after adding a badge and exporting again.

### Fix

Use the same badge-number constraints for generation, import and export.

---

# 7. Meetings and voting issues

In addition to the expired-vote problem, I found the following.

| ID | Issue | Recommended correction |
|---|---|---|
| **41** | Dead players, spectators and unknown connections receive detailed meeting events even though most of the information is hidden by the interface. | Send meeting details only to eligible recipients according to the agreed information policy. |
| **42** | The meeting countdown can display zero while voting remains available. | Disable vote buttons locally at the deadline and enforce it on the server. |
| **43** | A meeting interrupted by server downtime can resume with unexpected timing. | Define whether the reveal and meeting durations continue during downtime, then reconcile overdue phases at startup. |
| **44** | The game resumes before the six-second meeting result overlay disappears. | Decide whether this is protected result time or active gameplay. Synchronize the server and client. |
| **45** | The host sees Kill, Revive and Pause controls during meetings even though the server rejects them. | Disable unavailable controls and display their reason. |
| **46** | Identical player names make public votes and imposter partner names ambiguous. | Include badge numbers wherever player identity matters or require unique names. |
| **47** | An eliminated player's meeting result can immediately disappear behind the death screen or game-over screen. | Include the elimination explanation in the resulting screen. |
| **48** | The host cannot advance a meeting when a disconnected player prevents everyone from voting. | Define a host-controlled end-voting operation if desired. |

### What already works correctly

My tests confirmed that:

- A player cannot vote twice.
- A player cannot vote for themselves.
- Skip ties prevent elimination.
- Votes survive the in-memory save and restore process.
- Votes follow players through identity recovery.
- Previously used meeting permissions remain used after recovery.

These mechanisms should be preserved.

---

# 8. Individual mission audit

I reviewed all eight mini-games, their rule modules, input handling, timers and cleanup.

Overall, the mini-games are among the better-structured parts of the project.

## 8.1 Simulation results

I used deterministic random sequences for repeatable simulations.

| Mission | Test | Result |
|---|---|---|
| Robot maze | Shortest route search | 54 tiles |
| Gas leak | Shortest route search | 40 tiles |
| Antivirus | 100 inactive rounds | 0 wins |
| Antivirus | 100 ideal-input rounds | 100 wins |
| Tower | Perfectly timed placements | Completed in approximately 2.39 seconds |
| Flood | 100 inactive rounds | 0 wins |
| Flood | Correct horizontal canal placement | 100/100 wins in tested rows |
| Fill the cup | 100 inactive rounds | 0 wins |
| Fill the cup | Ideal tracking | 100/100 wins |
| Leaky ball | 1,000 inactive rounds | **62 wins** |
| Wave correction | 1,000 inactive rounds | **9 wins** |

These are game-rule simulations. They do not measure actual human difficulty or phone sensor accuracy.

---

## BUG-49 — Leaky ball can sometimes be completed without playing

**Priority:** 🟡 Medium — balance issue

**File:** `missions/water-engineering/ball.js`

With a fixed downward angle and no player input, 62 out of 1,000 simulated rounds were successful.

The random direction changes can keep the hole sufficiently far from the water.

### Fix plan

Adjust the random movement constraints to guarantee that each round requires player intervention, if that is the intended design.

---

## BUG-50 — Wave correction can occasionally win without interaction

**Priority:** 🟡 Medium — balance issue

**File:** `missions/electronics/waves.js`

Nine out of 1,000 inactive simulated rounds survived the complete duration.

The random phase drift can temporarily correct the wave enough to avoid overload.

### Fix plan

Constrain the challenge generation or require a minimum period of successful player-controlled correction.

---

## BUG-51 — Mini-game timers behave differently on slow devices

**Priority:** 🟠 High

Most missions calculate elapsed time using capped frame durations.

For example, several use:

```javascript
Math.min(50, now - last)
```

At ten frames per second, a real frame takes approximately 100 milliseconds.

With a 50-millisecond cap, the simulation consumes only half the actual elapsed time.

A 20-second challenge can take approximately 40 real seconds.

Meanwhile, the main server clock continues normally.

The robot maze behaves differently because its round deadline uses a direct timestamp difference.

### Fix plan

Separate the following concepts.

- Real elapsed time.
- Physics simulation time.
- Rendering frequency.

Use an authoritative elapsed-time source for mission deadlines and smaller bounded simulation steps for physics.

---

## BUG-52 — Robot maze and Gas leak can accept a late finish

**Priority:** 🟡 Medium

**Files**

- `missions/robotics/robotMaze.js:121–131`
- `missions/biology/gasMaze.js:143–151`

Both missions apply movement and check whether the player reached the goal before checking whether time is exhausted.

A player reaching the goal in the frame that crosses the deadline can win.

### Fix

Define an exact deadline rule and process the final permitted movement interval consistently.

---

## BUG-53 — Leaving a failed mission resets its retry delay

**Priority:** 🟡 Medium

Retry delays are stored in the local mini-game instance.

Closing and reopening a mission creates a fresh instance.

The intended five-second or ten-second failure penalty consequently does not survive reopening or refreshing.

### Fix

If retry delays are mandatory gameplay rules, store the retry deadline in the server-managed mission attempt.

---

## BUG-54 — Gas leak exposes the maze before the timed round

**Priority:** 🟡 Medium

**File:** `missions/biology/gasMaze.js:181–195, 330`

Before pressing Start, the full maze is drawn behind a translucent instruction overlay.

The design documentation says studying the map should cost time.

The implementation allows players to inspect portions of the map before the timer starts.

### Fix

Use an opaque introductory overlay and reveal the map only when the round begins.

---

## BUG-55 — Sensor fallback can become unavailable

**Priority:** 🟡 Medium

**Files**

- `missions/shared/tilt.js`
- `missions/water-engineering/leakyBall.js`

The tilt implementation treats the sensor as available once a valid event has been received.

If sensor events later stop arriving, the fallback buttons can remain hidden.

### Fix

Track the time of the last valid sensor reading. Automatically offer manual controls if data becomes stale.

---

## BUG-56 — Small screens can clip the maze

**Priority:** 🟡 Medium — requires physical-device verification

The maze renderers enforce a minimum tile size of 12 pixels.

A 17-row maze therefore requires at least 204 pixels of vertical space, in addition to the header, joystick and other controls.

Short displays and landscape mode may clip content because the board hides overflow.

### Fix

Make the control sizes and minimum board dimensions responsive to the available viewport.

---

## BUG-57 — Keyboard and touch input can remain active after interruptions

**Priority:** 🟡 Medium

Several input modules rely on receiving the matching key-up or pointer-up event.

These events can be missed when the browser loses focus.

### Fix

Clear input state on:

- Window blur.
- Page visibility change.
- Pointer cancellation.
- Mission cleanup.
- Round restart.

---

## BUG-58 — Flood placement is highly sensitive to the selected row

**Priority:** 🟢 Low — balance observation

In my simulations, a horizontal canal crossing one row produced 100 successful rounds out of 100.

A similar canal placed slightly lower produced only 12 successful rounds out of 100.

This may be an intentional part of the strategy, but the game should communicate the height and flow mechanics clearly enough for a new player to understand why a solution failed.

---

# 9. Missing features compared with the README

These are requirement gaps. Some require a product decision before they can be classified as implementation defects.

| README or roadmap requirement | Current implementation | Status |
|---|---|---|
| Player QR badges | Implemented | ✅ |
| Imposter scans players to eliminate them | Implemented | ✅ |
| Crewmates complete missions | Implemented | ✅ |
| Timed victory | Implemented with deadline bugs | ⚠️ |
| Main missions unlock other missions | No dependency system | ❌ |
| Specific player responsible for main mission | No assignment restriction system | ❌ |
| Host accepts players before Start | Physical badge check-in effectively controls admission, no explicit approval | ⚠️ |
| Host monitors players | Implemented | ✅ |
| Host bans players | Lobby only | ⚠️ |
| Host kills and revives players | Implemented | ✅ |
| Host extends time | Implemented | ✅ |
| Host pauses and resumes game | Implemented | ✅ |
| Host determines imposter count | Server only | ❌ |
| Host manually chooses imposters | Server only | ❌ |
| Automatic imposter assignment | Implemented | ✅ |
| Emergency meetings | Implemented with timing issues | ⚠️ |
| Dead players cannot perform actions | Generally implemented | ✅ |
| Complete written rules | Empty document | ❌ |
| Automated tests from K10 | Missing test script and test suite | ❌ |

## The main mission system needs particular attention

The README explicitly describes missions that must be completed before other players can begin their missions.

Currently, assignments only carry an ID and a completion flag.

```javascript
{ id, done }
```

There is no representation of:

- Locked missions.
- Prerequisites.
- Main missions.
- Required owners.
- Unlocking conditions.

This is a substantial future feature.

It introduces important design questions.

- What happens if the main mission owner dies?
- What happens if they disconnect?
- Can the host reassign the mission?
- Can an imposter receive a fake main mission?
- Does the game start with every other mission locked?

I recommend resolving the existing mission accounting problems before implementing dependencies.

---

# 10. Additional technical and operational issues

| ID | Finding | Priority |
|---|---|---|
| **59** | `package.json` has no `test` script, despite K10 requiring `npm test`. | High |
| **60** | `docs/RULES.md` and `docs/to_be_tested.txt` are empty. | High |
| **61** | `AGENTS.md` does not fully reflect the newer K and L implementation. | Medium |
| **62** | The README contains planned features without distinguishing their implementation status. | Medium |
| **63** | `public/client.js` coordinates many independent UI states manually, making synchronization errors more likely. | High |
| **64** | `src/sockets.js` coordinates many unrelated responsibilities in approximately 455 lines. | Medium |
| **65** | Player names have length validation but no uniqueness policy. | Medium |
| **66** | The server has no explicit lobby player limit corresponding to the available physical badges. | Medium |
| **67** | Synchronous filesystem writes occur frequently and can delay gameplay as player count grows. | Medium |
| **68** | The full host view, including settings and bans, is broadcast on many unrelated player changes. | Medium |
| **69** | The complete voting table is rebuilt on every vote, potentially interrupting interaction in large meetings. | Medium |
| **70** | Multiple new mission notifications replace one another because the toast and highlight each track only one item. | Medium |
| **71** | The Windows and macOS launchers announce successful startup even when their readiness checks time out. | Medium |
| **72** | The stop scripts announce successful shutdown without verifying Docker's exit status. | Low |
| **73** | The setup interface stops polling once the tunnel is online, so later connection problems may not be reflected automatically. | Medium |
| **74** | The server's initial `BADGE_COUNT` loader does not enforce the same limits as host badge creation. | Medium |
| **75** | Host-code input fields on the host page display entered credentials as ordinary text. | Medium |
| **76** | An existing partially edited host settings form can overwrite changes made by another host session. | Medium |
| **77** | Some player identity and browser storage fallbacks cannot guarantee recovery after a refresh. | High |
| **78** | The emergency meeting result uses singular imposter wording even when multiple imposters exist. | Low |
| **79** | The player page still displays `hello` as its main heading. | Low |
| **80** | Real-time operations lack consistent acknowledgement timeouts and retry handling. | High |

These findings include confirmed implementation problems, reliability risks and maintainability observations. They are not 80 independently reproduced failures.

---

# 11. What is already well implemented

There are several good engineering decisions worth preserving.

## Server-side game logic

The server controls the important basic actions, including:

- Role assignment.
- Player eligibility.
- Badge ownership.
- Kill permissions.
- Kill cooldowns.
- Mission ownership.
- Voting eligibility.
- Host action permissions.

This gives us a good foundation for improving game consistency.

## Separation of responsibilities

The following divisions work well:

```text
src/game.js          Game rules
src/meeting.js       Meeting rules
src/clock.js         Clock calculations
src/players.js       Player state
src/sockets.js       Network handlers
src/emit.js          Shared notifications
missions/            Independent mini-games
```

I would preserve this structure.

## Existing behaviors I verified

| Test | Result |
|---|---|
| Immediate second kill rejected | ✅ |
| Dead player calling a meeting rejected | ✅ |
| Dead player starting a mission rejected | ✅ |
| Fake mission completion excluded from team progress | ✅ |
| Individual imposter cooldowns preserved | ✅ |
| Host pause freezes the server clock | ✅ |
| Host pause freezes kill cooldowns | ✅ |
| Clock state survives serialization | ✅ |
| Meeting votes survive serialization | ✅ |
| Recovered player retains voting state | ✅ |
| Duplicate vote rejected | ✅ |
| Previously used meeting permission retained | ✅ |
| Both maze layouts are reachable | ✅ |

The problem is mainly consistency across multiple operations, especially when timing, disconnections and game-state changes interact.

---

# 12. Recommended architecture improvements

I would keep Node.js, Express, Socket.IO and plain JavaScript.

A complete rewrite would introduce unnecessary risk.

## 12.1 Centralize game transitions

Currently, several handlers independently perform actions, check victory, save and broadcast.

I recommend introducing a shared transition coordinator.

```text
             Socket.IO action
                    │
                    ▼
           Validate current state
                    │
                    ▼
             Check deadlines
                    │
                    ▼
             Apply game rule
                    │
                    ▼
          Evaluate win conditions
                    │
                    ▼
          Check state consistency
                    │
                    ▼
               Save state
                    │
                    ▼
             Notify clients
```

Every state-changing operation should follow this sequence.

## 12.2 Introduce game identifiers

Every new game should have a unique `gameId`.

Every meeting should have a unique `meetingId`.

Every mission attempt should have a unique `attemptId`.

This prevents obsolete messages belonging to an earlier game, meeting or mission attempt from affecting a newer one.

## 12.3 Make the server the source of truth

A player reconnecting should receive one complete state representation.

Conceptually:

```javascript
{
  gameId,
  revision,
  state,
  clock,
  paused,
  player: {
    name,
    badgeNumber,
    role,
    alive,
    cooldownLeftMs
  },
  missions,
  missionProgress,
  meeting,
  result
}
```

The client should render itself from that state.

Individual socket events can still provide real-time updates between snapshots.

## 12.4 Introduce game invariants

An invariant is a rule that must always remain true throughout a game.

I recommend enforcing the following.

| ID | Invariant |
|---|---|
| INV-01 | Every participant belongs to exactly one role. |
| INV-02 | Every claimed badge belongs to exactly one player. |
| INV-03 | Every dead player is a participant. |
| INV-04 | Every imposter is a participant. |
| INV-05 | The number of real mission assignments remains constant throughout a game. |
| INV-06 | Completed mission count never decreases. |
| INV-07 | Fake missions never affect real mission progress. |
| INV-08 | Every unfinished real mission has an eligible owner. |
| INV-09 | Dead players cannot have active mission attempts. |
| INV-10 | The gameplay clock cannot run during a pause. |
| INV-11 | No vote is accepted after its deadline. |
| INV-12 | No gameplay action is accepted after game expiration. |
| INV-13 | Every player votes at most once per meeting. |
| INV-14 | A completed game cannot change its winner. |
| INV-15 | Reconnection produces the same authoritative state as a clean reload. |

These rules should become automated tests.

---

# 13. Proposed fix plan

Following your project's slice-by-slice development workflow, I recommend adding a dedicated stabilization phase before implementing new gameplay features.

Each slice should have a clear acceptance test.

## Phase M — Stabilization and correctness

### M1 — Protect credentials

**Addresses:** BUG-08, 24–27, 75.

- Remove sensitive tracked configuration.
- Rotate genuine exposed credentials.
- Redact sensitive logging.
- Remove visible private player IDs.
- Improve host credential handling.

**Done:** No genuine secrets are tracked or copied into distributed builds, and changing the host code invalidates previous host sessions.

### M2 — Establish the automated test suite

**Addresses:** BUG-59.

- Introduce Node's built-in test runner.
- Add an `npm test` command.
- Create isolated game fixtures.
- Introduce controllable test clocks.
- Add regression tests for existing confirmed defects.

**Done:** Tests run without starting a public server or modifying real game data.

### M3 — Correct game expiration and victory

**Addresses:** BUG-01, 02, 07, 31, 42.

- Centralize deadline validation.
- Reject expired gameplay actions.
- Reject expired votes.
- Evaluate the winner consistently.
- Persist completed changes once.

**Done:** A mission, vote or kill submitted after its deadline cannot change the winner.

### M4 — Correct real and fake mission accounting

**Addresses:** BUG-03, 04.

- Introduce unique mission assignment IDs.
- Separate fake and real assignments.
- Preserve mission totals on death.
- Support repeated mini-game assignments.

**Done:** Randomized games with 3–200 players maintain their mission totals through every permitted elimination sequence.

### M5 — Fix mission attempts

**Addresses:** BUG-05, 12–15, 35, 53.

- Create server-managed mission attempts.
- Add cancellation and expiration.
- Validate completion.
- Wait for server confirmation.
- Define retry and interruption behavior.

**Done:** An abandoned, interrupted, expired or obsolete mission attempt cannot be counted.

### M6 — Rebuild reconnect synchronization

**Addresses:** BUG-06, 17–19, 63, 80.

- Add complete state snapshots.
- Add game and meeting identifiers.
- Reconcile client screens.
- Clear obsolete client variables.
- Introduce connection status and acknowledgement handling.

**Done:** Disconnecting and reconnecting during any gameplay phase restores the correct interface without requiring a manual refresh.

### M7 — Strengthen identity recovery and lobby management

**Addresses:** BUG-11, 20–23, 28, 38–39.

- Give recovery requests unique identities and expiration times.
- Cancel stale requests.
- Verify recovery delivery.
- Provide individual badge release.
- Reconcile bans.
- Display disconnected ready players.

**Done:** Recovery restores exactly one intended identity and cannot transfer a player through an obsolete request.

---

## Phase N — Host features and reliability

### N1 — Complete multiple imposter support

- Imposter count selector.
- Manual imposter selection.
- Correct plural wording.
- Individual cooldown testing.
- Multiple imposter victory testing.

**Done:** A seven-player game can be started with two selected imposters entirely through the host page.

### N2 — Improve meetings

- Correct meeting state restoration.
- Improve deadline display.
- Resolve result-screen timing.
- Handle disconnected voters.
- Disable invalid host controls.

**Done:** Every meeting has consistent voting, reveal and completion behavior across all phones.

### N3 — Improve persistence

- Atomic writes for all persistent files.
- Save validation.
- Last-known-good backup.
- Host storage health warnings.
- Consistent backup restoration.
- Snapshot active game settings.

**Done:** Simulated write failures and corrupted files produce recoverable, visible errors without silently losing a game or printed codes.

### N4 — Improve host operations

- Host logout and session management.
- Better player identification.
- Administrative action confirmation.
- Safer revival and badge management.
- Clearer connection indicators.

**Done:** The host can resolve common player and game problems without accessing the terminal.

---

## Phase O — Mission quality and real-device testing

### O1 — Synchronize mission timers

Make all mini-games behave consistently across different frame rates, backgrounding and device performance.

### O2 — Balance the mini-games

Address idle victories, difficulty differences, retry behavior and unfair random sequences.

### O3 — Test mobile devices

Test the game on physical devices under realistic conditions.

- Android Chrome.
- iPhone Safari.
- Smaller phone displays.
- Camera permission denial.
- Tilt permission denial.
- Wi-Fi disconnections.
- Mobile data changes.
- Screen locking.
- Browser backgrounding.
- QR codes printed on paper.

### O4 — Conduct a full multiplayer rehearsal

Run progressively larger sessions.

| Test | Players | Objective |
|---|---:|---|
| Basic | 3 | Minimum game lifecycle |
| Small | 5 | Basic balancing |
| Medium | 7 | Two imposters |
| Standard | 10 | Default badge pool |
| Large | 18 | Duplicate mission redistribution |
| Campus | 30+ | Connectivity and scalability |

---

## Phase P — Complete the game rules

Once the existing behavior is stable:

- Write the actual `docs/RULES.md`.
- Resolve gameplay decisions.
- Implement main mission dependencies.
- Define physical meeting rules.
- Define admission and disconnection policies.
- Balance game duration and cooldowns.
- Update the README and developer documentation.

---

# 14. Automated testing strategy

I recommend a test structure that mirrors the current architecture.

```text
tests/
├── game.test.js
├── clock.test.js
├── players.test.js
├── kills.test.js
├── missions.test.js
├── redistribution.test.js
├── meeting.test.js
├── recovery.test.js
├── reconnect.test.js
├── hostControl.test.js
├── settings.test.js
├── badges.test.js
├── bans.test.js
├── save.test.js
├── kit.test.js
└── missions/
    ├── robotMaze.test.js
    ├── antivirus.test.js
    ├── tower.test.js
    ├── flood.test.js
    ├── leakyBall.test.js
    ├── fillCup.test.js
    ├── waves.test.js
    └── gasMaze.test.js
```

## Essential regression scenarios

| Test | Expected behavior |
|---|---|
| Last mission completed 1 ms before timeout | Crewmates win |
| Last mission completed exactly at timeout | Imposters win under the proposed deadline rule |
| Last mission completed after timeout | Rejected |
| Kill after timeout | Rejected |
| Vote after deadline | Rejected |
| Imposter eliminated | Real mission total unchanged |
| Crewmate eliminated | Real mission total unchanged |
| Last imposter eliminated | Crewmates win |
| Imposters equal living crewmates | Imposters win |
| Recovery after a vote | Previous vote preserved |
| Recovery after game over | Rejected |
| Reconnect after missing Resume | Active game displayed |
| Reconnect after missing Revive | Living player interface displayed |
| Reconnect after missing New game | Lobby displayed |
| Restart during a meeting | Meeting restored consistently |
| Server storage failure | Host alerted |
| Invalid backup | Existing configuration preserved |
| Mission abandoned | Attempt invalidated |
| Multiple simultaneous scans | Only one valid attempt |
| Fake mission completed | No change to real team progress |

I would also add randomized simulations that execute thousands of legal action sequences and check the invariants after every action.

This type of testing is particularly useful for your project because deaths, meetings, recovery, missions and pauses can occur in many different combinations.

---

# 15. Estimated engineering effort

These estimates assume one engineer familiar with the existing codebase. They exclude physical event organization and any significant redesign of the missions.

| Work | Estimated effort |
|---|---:|
| Credentials and privacy | 0.5–1 day |
| Automated testing foundation | 1–2 days |
| Deadline and victory corrections | 0.5–1 day |
| Mission accounting | 1–2 days |
| Mission attempt validation | 2–4 days |
| Reconnection synchronization | 2–3 days |
| Identity recovery and lobby | 1–2 days |
| Multiple imposter interface | 0.5–1 day |
| Meeting improvements | 1–2 days |
| Persistence and backup reliability | 1–2 days |
| Mission balancing | 2–3 days |
| Mobile and multiplayer testing | 2–4 days |
| Documentation | 1–2 days |
| **Total** | **Approximately 16–29 working days** |

The main mission dependency system would require a separate estimate after its rules are defined.

---

# 16. Final recommendation

The project is at a point where stabilization will provide more value than adding another feature.

My recommended order is:

1. **Protect the credentials.**
2. **Build the automated testing foundation.**
3. **Fix deadline and victory correctness.**
4. **Fix mission accounting and redistribution.**
5. **Fix mission attempt validation.**
6. **Fix reconnect and recovery behavior.**
7. Complete the missing host controls.
8. Test on real phones.
9. Introduce the remaining gameplay features.

The first six items are the ones I would prioritize before trusting the game with a real group of students.

### Review limitations

The empty rules document prevents a definitive assessment of every gameplay intention. I also did not perform a live ngrok deployment, physical QR scanning, actual multi-phone sessions or real-device sensor testing. Those remain necessary before release.

The simulations establish several concrete failures, while the inspection findings identify additional risks that need targeted verification during stabilization. A review cannot guarantee the absence of further defects.

**No project files have been modified. No fixes have been applied. No commits have been created.**
