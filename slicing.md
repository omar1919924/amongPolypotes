Slice 1: Lobby

Players enter a name and join, and the server assigns a playerId (saved in localStorage).
A host page shows the list of players live, with a “Start” button.
Done when: 3 phones appear in the host’s list.

Slice 2: Roles

On Start, the server randomly picks 1 imposter (more later) and sends each player a private role event.
The phone shows “Crewmate” or “Imposter”.
Done when: each phone sees its own role and nobody else’s.

Slice 3: Badges + kill (the core loop)

Generate one token per player and print the QR codes.
Add the in-app scanner for the imposter, with a kill {token} event.
The server checks role, cooldown and alive state, then sends you_died to the victim, whose phone locks on a dead screen.
Done when: a real scan kills a real player.

Slice 4: Reconnect

Identify players by playerId instead of socket.id, and restore state when they reconnect.
Fallback: scan your own badge to get your identity back.

Slice 5: Win condition

When all crewmates are dead, the imposter wins.
Show a game-over screen.

Slice 6 (after the first playtest): the social part

Body report, emergency meeting and voting, then tasks.