A1. Node project + Express serving “hello”. Done: localhost:3000 shows text.
A2. Add Socket.IO; the server logs “client connected”. Done: the log appears when you open the page.
A3. The client sends “ping”, the server replies “pong”, shown on the page. Done: you see “pong”.
A4. Run ngrok. Done: your phone on 4G sees the pong.

Phase B: Lobby

B1. Name input + Join button; the server stores the player in an array. Done: the server logs the name.
B2. Generate playerId, save it in localStorage, and send it on connect. Done: refreshing keeps the same ID.
B3. The server broadcasts the player list; the page displays it live. Done: 2 tabs see each other.
B4. Separate host page with a Start button (no logic yet). Done: the button logs on the server.

Phase C: Roles

C1. On Start, the server picks 1 random imposter. Done: server log shows who.
C2. Send a private role event to each player. Done: each tab shows only its own role.
C3. Game states (lobby / playing); joining is blocked during play. Done: a late joiner is rejected.

Phase D: Badges

D1. Generate a unique token per player and send it to their own phone. Done: each phone gets a different token.
D2. Show that token as a QR code on the phone (temporary, for testing). Done: the QR renders.
D3. Script that prints a badge page of QR codes. Done: a printable sheet.

Phase E: Scanner

E1. Open the camera in-app (HTTPS) and show the video. Done: the camera works on your phone.
E2. Decode a QR and display its text. Done: scanning a badge shows the token.
E3. Scanner is visible to every player in the game (imposter: scans badges to kill; crewmates: scan mission QR codes); spectators don’t see it. Done: imposter and crewmates both see the button, spectators don’t.

Phase F: Kill

F1. The scan sends kill {token}; the server just logs it. Done: the log shows the token.
F2. The server validates the sender is an imposter and the target is a living player in the game; a QR code that isn’t a player in the game shows “QR code not recognized” to the imposter. Done: a crewmate’s kill is rejected, and scanning a random QR shows the message.
F3. Mark the victim dead and send you_died; the imposter gets a kill confirmation. Done: the victim’s phone shows “You are killed” and the imposter’s phone confirms the kill.
F4. Lock the dead screen (survives refresh). Done: refreshing stays dead.
F5. Kill cooldown (30s). Done: a second scan is rejected until the timer ends.
F6. Cooldown timer displayed on the imposter’s phone. Done: countdown visible.

Phase G: Reconnect

G1. Map players by playerId, not socket.id. Done: a reconnect keeps role and state.
G2. Persist the game state to a JSON file. Done: restarting the server restores the game.
G3. Badge-scan fallback for identity recovery: a phone that lost its ID scans its badge, the host accepts it from a "Disconnected" tab (host in-game tabs: Connected / Dead / Disconnected). Done: mid-game, on a fresh browser, scanning your badge and the host pressing Accept brings back your name and role.

Phase H: End of game

H1. Count alive crewmates. Done: the host page and every player's phone show how many crewmates are still alive, and the number drops after each kill.
H2. Trigger game over when only one crewmate is left (imposter wins; later, with missions: crewmates win by finishing them, imposter wins if time runs out first). Done: the kill that leaves one crewmate ends the game: every phone gets game_over, the host page says "Game over", further kills are refused, and it survives a server restart.
H3. Show the win/lose screen on all phones. Done: at game over every phone shows a full-screen result (imposter: Victory, crewmates alive or dead: Defeat, others: who won) revealing the imposter's name, and it stays after a reload.
H4. Reset to the lobby: an "End game" button on the host page (during a game or after game over) asks for the host code again, then ends the game and clears the players. Done: after confirming with the host code, every phone goes back to the join page, the host page shows an empty lobby, and players join and scan a badge again for the next game.


H5. New game with the same players: a "New game (same players)" button on the host page (during a game it asks for the host code again; after game over it goes at once). Done: everyone goes back to the lobby keeping their name, scans a badge again, and Start begins a fresh game, without deleting data/game.json.

Phase I: adding the missions
I1: develop the robotics mission
I2:develop the computer science mission
I3: Mission QR codes + printable sheet. Done: `npm run missions-qr` writes data/missions.html, one card per mission with its major, name and a big QR; the codes stay the same after a restart.
I4: Each player gets a mission list at Start: all missions are split among the crewmates, the imposter gets a fake list of the same size, each mission shows where its QR code is ("BLOC A" for now). Done: every crewmate sees their missions, every mission is on someone's list, and the lists survive a reload and a server restart.
I5: Scanning a mission QR opens the mission full screen in the game (imposter too). Done: a mission on your list opens and plays; one not on your list says "This mission isn't on your list"; a finished one says "Already done"; Leave goes back to the game.
I6: Finished missions count. Done: finishing a mission ticks it on your list and raises the team progress on every phone and the host page; the imposter's finished mission doesn't count; the last mission ends the game with "Crewmates win: all missions done".
I7: A dead crewmate's unfinished missions go to the alive crewmates (fewest left first). Done: after a kill, the receivers get a "New mission added" notification and see it in their list, the imposter gets a fake one, and the progress total stays the same.
I8: the host maps each mission QR code to a room in Polytech. Done: the host page has a "Mission locations" panel where each mission's room can be typed and saved; players' mission lists show it instead of "BLOC A" (also mid-game), it survives a server restart, and `npm run missions-qr` prints it on each card.

Phase J: game clock + emergency meetings

J1. Game clock: the crewmates have 15 minutes. Done: every phone and the host page show a 15:00 countdown from Start; it survives a reload and a server restart; at 0:00 the game ends with "Imposter wins: time ran out".
J2. Emergency button + meeting pause. Done: living players (imposter too) see the button, locked with a countdown for the first 3 minutes; pressing it shows a full-screen "Emergency meeting" on every phone, the clock stops, an open mission closes, kills and mission scans are refused; after 3 minutes the game resumes with the clock where it was; the caller's button is used up (one meeting per player) and everyone else's is locked for 3 minutes.
J3. Voting + elimination. Done: the meeting screen is a table of the living players + Skip; each living player votes once and their name appears under the player they voted against on every phone; voting ends when all have voted or at 3 minutes; the table stays 10 seconds, then everyone sees who was eliminated and whether they were the imposter (or "Nobody was eliminated" on a tie); a voted-out crewmate gets the death screen and their missions move; a voted-out imposter ends the game with a crewmates' win. Dead players only see a "Meeting in progress" line, then the result.
J4. Host view + recovery. Done: the host page shows "Meeting in progress (x/y voted)"; a meeting survives a server restart and a phone reload (vote kept); a player recovered by badge scan mid-meeting can still vote.

Phase K: shipping (everything the host does must be possible from the host page, no terminal)

K1. Crash and sleep safety. Done: a socket handler or tick that throws is logged and the server keeps running; a phone in a game keeps its screen on (Wake Lock), also the host page.
K2. Game settings from the host page. Done: the host changes game length, kill cooldown and the meeting times in the lobby (panel "Game settings"); the next game uses them, they survive a restart, they are refused during a game, invalid numbers are refused. The env vars (GAME_SECONDS etc.) stay as the defaults.
K3. Badges and printing from the host page. Done: the host adds badges (old printed badges keep working), replaces all badges (old ones stop working, players scan again), and opens the printable badge sheet and mission-code sheet in a new tab, all from the page; refused during a game.
K4. Backup and restore from the host page. Done: the host downloads a kit file (badges, mission codes + locations, settings, bans); importing it on a fresh server brings the same badges and mission codes back.
K5. Host-code lockout. Done: 5 wrong host codes from one address lock host actions for 60 s, even with the right code; a right code first try is not affected.
K6. Number of imposters. Done: with 7+ players the host starts with 2 imposters (stepper next to Start, optional "Make imposter" per ready player); each has their own kill cooldown; one imposter out doesn't end the game; it ends when imposters >= crewmates alive or all imposters are out.
K7. Host adds time and pauses. Done: +1 / +5 min moves every clock; Pause freezes the clock, kills and missions on every phone with a banner, Resume goes on where it was; both survive a reload and a restart.
K8. Host kills and revives. Done: a host kill shows the death screen, moves the missions and drops the crew count; Revive brings the player back; both refused after game over.
K9. Host bans (lobby only; during a game the host uses Kill, K8). Done: a banned player leaves the lobby, their badge is free again, and that browser can't join again (also after End game and a restart) until the host unbans it from the "Banned players" panel; bans are in the backup file.
K10. Tests and docs. Done: `npm test` runs the game, meeting, settings, badge and lockout rules without a server; CLAUDE.md, slicing.md, how_to_run.md say that only starting the server needs a terminal.

Phase L: launch without a terminal (Docker + setup page)

L1. Docker + launchers. Done: double-clicking `start.bat` (Windows) / `start.command` (Mac) builds and starts the game in Docker and opens `http://localhost:3000/setup`; badges and the saved game survive a rebuild; `stop.bat` / `stop.command` stop it.
L2. Setup page + built-in ngrok tunnel + host code. Done: on `/setup`, pasting an ngrok token and choosing a host code shows a working `https://…` link and a join QR; a phone on 4G plays through it; the host page logs in with the chosen code; after a restart the tunnel and code come back by themselves; `/setup` is refused through the ngrok link.
L3. Docs. Done: `how_to_run.md` takes a newcomer from "install Docker Desktop" to a started game with no command typed; CLAUDE.md describes L1–L2.
