# How to run amongPolypotes

## Run a game (no terminal needed)

You need a computer (Windows or Mac) that stays on during the game, and an internet connection.

1. **Install Docker Desktop** (free): https://www.docker.com/products/docker-desktop/ , and open it once
   so it finishes setting up.
2. **Make a free ngrok account**: https://dashboard.ngrok.com/signup . ngrok gives the game a public
   `https://` link, so phones can join from anywhere (4G or Wi-Fi) and use their camera.
   - Copy your token from **Your Authtoken**: https://dashboard.ngrok.com/get-started/your-authtoken
   - Optional: copy your free fixed domain from **Domains** (https://dashboard.ngrok.com/domains).
     With it, the game link stays the same every time.
3. **Download this project** (GitHub: Code → Download ZIP) and unzip it.
4. **Double-click `start.bat`** (Windows) or **`start.command`** (Mac).
   The first time takes a few minutes. Then the browser opens the setup page
   (http://localhost:3000/setup).
   - Mac: if it says the file can't be opened, right-click it → Open.
5. **On the setup page**: paste the ngrok token, add the fixed domain if you have one, choose a host
   code, and click **Save and get the link**.
6. The page shows the **game link** and a **QR code**: players scan it with their phone to join.
   Free ngrok links show a warning page the first time on each phone: tap **Visit Site**.
7. Click **Open the host page** and type your host code. From the host page you:
   - print the badges and the mission QR codes (and set where each mission is),
   - check players in (each player scans a badge), then start the game.

Next time, just double-click `start.bat` / `start.command` again: the token, the host code, the badges
and the missions are remembered (they are in the `data` folder: keep it, and don't share it, it holds
the token). To stop the game, double-click `stop.bat` / `stop.command`.

To change the token, the domain or the host code: open http://localhost:3000/setup → **Change settings**.
The setup page only opens on the computer running the game, never through the game link.

## For developers (with a terminal)

    npm install
    npm run dev                 # restarts on file changes, http://localhost:3000
    npm run badges              # data/badges.html, printable badges (also from the host page)
    npm run missions-qr         # data/missions.html, printable mission codes (also from the host page)

The public link is opened by the server itself: open http://localhost:3000/setup and paste the ngrok
token (or set `NGROK_AUTHTOKEN`, and `NGROK_DOMAIN` for a fixed domain). No `ngrok` program needed.

Missions without a game:

    http://localhost:3000/missions
    http://localhost:3000/missions?m=robot-maze
    http://localhost:3000/missions?m=tower
    http://localhost:3000/missions?m=flood
    http://localhost:3000/missions?m=leaky-ball

On a phone on the same Wi-Fi: http://<computer ip>:3000/missions (the tilt mission needs the https link).

In Docker by hand: `docker compose up -d --build`, `docker compose logs -f`, `docker compose down`.
