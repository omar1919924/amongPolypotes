# amongPolypotes

A real-life Among Us-like game played on phones (designed for Polytech Nice-Sophia).

## Stack
- Node.js + Express, plain JavaScript, ES modules (`import`, `"type": "module"`).
- `server.js` is the server entry point. The client is static files in `public/`.
- Socket.IO arrives in slice A2.

## Run
- `npm install`
- `npm run dev` restarts on file changes (`node --watch`). `npm start` runs it plainly.
- Port 3000 by default; set the `PORT` env var to change it.

## Workflow
- Build one slice from `slicing.md` at a time, in order.
- Each slice's "Done:" line is its acceptance test. Verify it before moving on.
- Don't build ahead of the current slice.
- Ask before committing.
