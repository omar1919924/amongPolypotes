# L1: the game in a container, so nobody needs Node or a terminal (start.bat / start.command run it).
# node:22-slim (Debian, glibc): the ngrok agent package (@ngrok/ngrok) ships a native binary built for glibc.
FROM node:22-slim

WORKDIR /app
ENV NODE_ENV=production PORT=3000

# Dependencies first, so a code change doesn't reinstall them.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

# data/ (badges, mission codes, saved game, settings, bans, setup) is mounted from the project folder
# by docker-compose.yml, so it survives a rebuild and printed badges stay valid.
EXPOSE 3000
CMD ["node", "server.js"]
