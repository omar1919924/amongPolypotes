# amongPolypotes

A real-life game inspired by social deduction games, played with phones and printed QR codes.
It was designed for the Polytech Nice-Sophia campus, but it can be played in any building.

> **Status:** in development. Every feature below is built; the first full playtest on campus is coming.

## How it plays

- **Join:** players open the game link on their phone and type their name. The host gives each of
  them a printed badge with a QR code, and the player scans it to get in.
- **Roles:** at Start, the game picks the imposter(s) in secret. Each role shows on screen for a few
  seconds, then hides; a "Hold to see my role" button shows it again.
- **Missions:** QR codes are stuck up around the building. Crewmates scan them and play a short
  mini-game on their phone. When every crew mission is done, the crew wins.
- **Kills:** the imposter kills by scanning a player's badge (with a cooldown). A dead player's phone
  locks on a death screen. Their unfinished missions move to a living crewmate.
- **Emergency meetings:** every living player can call one meeting per game. The game pauses,
  everyone votes on their phone, and the player with the most votes is ejected.
- **End:** the crew wins when all missions are done or the imposter is voted out. The imposter wins
  when the 15-minute clock runs out or too few crewmates are left alive.

## The missions

Each mission is a mini-game tied to a Polytech major:

| Major | Mission |
|---|---|
| Robotics | Guide the robot through a maze to its charging station |
| Computer science | Be the antivirus: tap the viruses, let the safe files through |
| Civil engineering | Build a tower by dropping floors from a swinging crane |
| Water engineering | Flood: dig canals and build dikes to save a village from the rain |
| Water engineering | Leaky ball: turn the phone to keep the hole above the water (uses the tilt sensor) |
| Water engineering | Fill the cup under a moving bottle |
| Electronics | Wave correction: keep two sine waves opposite so the output stays flat |
| Biology | Gas leak: find the exit of a maze whose walls fade away |

You can try them without a game at `/missions`.

## The host page

The host runs the game from `/host`, protected by a host code:

- print the player badges and the mission QR codes, and set where each mission is;
- check players in, then start the game;
- follow the game: who is connected, dead or disconnected, the crew count, mission progress, meetings;
- pause and resume, add time, kill or revive a player, ban a player from the lobby;
- end the game, or start a new one with the same players.

Phones that reload or lose their connection get their game back. If the server restarts, the game
picks up where it stopped (it is saved after every change). A player whose phone dies can get back in
by scanning their badge, once the host approves.

## Run it

**No terminal needed:** install Docker Desktop, double-click `start.bat` (Windows) or
`start.command` (Mac), then fill in the setup page with a free ngrok token and a host code.
Step by step: [docs/how_to_run.md](docs/how_to_run.md).

**For developers:**

    npm install
    npm run dev        # http://localhost:3000, restarts on file changes

Then open http://localhost:3000/setup to get a public `https://` link (ngrok) so phones can join.

Never commit your real settings: they are saved in `data/setup.json`, which git ignores.
`docs/setup.example.json` shows the fields.

## Built with

Node.js, Express and Socket.IO on the server; plain JavaScript ES modules and canvas in the browser;
jsQR for the camera scanner; qrcode for the printable sheets; Docker and ngrok to run it anywhere.
