// The robotics maze: the map and the wall collisions. No drawing here (see robotMaze.js).
// Positions are in tiles (floats): tile (x, y) covers [x, x+1) × [y, y+1).
//
// Hand-picked layout: the shortest route from S to E is 54 tiles, about 13.5 s at full speed,
// so an 18 s round needs clean steering (13 s is the best possible).

const LAYOUT = [
  '#############',
  '#S#         #',
  '# ### ##### #',
  '#     #     #',
  '####### #####',
  '#     # #   #',
  '# # # # ### #',
  '#   # # #   #',
  '# ### # # # #',
  '#     #   # #',
  '# ###### ## #',
  '#           #',
  '# ###########',
  '#   #       #',
  '### ### ### #',
  '#       #  E#',
  '#############',
];

export function loadMaze(layout = LAYOUT) {
  const maze = { cols: layout[0].length, rows: layout.length, walls: [], start: null, end: null };
  layout.forEach((line, y) => {
    maze.walls.push([...line].map((ch) => ch === '#'));
    const s = line.indexOf('S');
    const e = line.indexOf('E');
    if (s >= 0) maze.start = { x: s + 0.5, y: y + 0.5 };
    if (e >= 0) maze.end = { x: e + 0.5, y: y + 0.5 };
  });
  return maze;
}

export function isWall(maze, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= maze.cols || ty >= maze.rows) return true;
  return maze.walls[ty][tx];
}

// Does a circle (center x, y, radius r) touch a wall tile?
function hitsWall(maze, x, y, r) {
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (!isWall(maze, tx, ty)) continue;
      const cx = Math.max(tx, Math.min(x, tx + 1)); // closest point of the tile
      const cy = Math.max(ty, Math.min(y, ty + 1));
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) return true;
    }
  }
  return false;
}

// Moves the robot by (dx, dy) tiles, sliding along walls. When a move is blocked, the robot is
// nudged toward the nearest open corridor, so turning into a side corridor doesn't need
// pixel-perfect aim on a phone. Returns the new { x, y }.
export function moveRobot(maze, pos, dx, dy, r) {
  let { x, y } = pos;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 0.04));
  const sx = dx / steps;
  const sy = dy / steps;
  const assist = Math.hypot(sx, sy); // how far a nudge may go per step

  for (let i = 0; i < steps; i++) {
    if (sx) {
      if (!hitsWall(maze, x + sx, y, r)) x += sx;
      else if (Math.abs(sx) >= Math.abs(sy)) y = nudge(maze, x, y, Math.sign(sx), 0, r, assist);
    }
    if (sy) {
      if (!hitsWall(maze, x, y + sy, r)) y += sy;
      else if (Math.abs(sy) >= Math.abs(sx)) x = nudge(maze, x, y, 0, Math.sign(sy), r, assist);
    }
  }
  return { x, y };
}

// Blocked while going in direction (dirX, dirY): slide sideways toward the center of the nearest
// tile that opens in that direction. Returns the new sideways coordinate.
function nudge(maze, x, y, dirX, dirY, r, amount) {
  const horizontal = dirX !== 0;
  const along = horizontal ? x : y; // the coordinate we're moving along
  const side = horizontal ? y : x; // the coordinate we slide on
  const here = Math.floor(along);
  const sideTile = Math.floor(side);

  let best = null;
  for (const t of [sideTile, sideTile - 1, sideTile + 1]) {
    const open = horizontal
      ? !isWall(maze, here, t) && !isWall(maze, here + dirX, t)
      : !isWall(maze, t, here) && !isWall(maze, t, here + dirY);
    if (open && (best === null || Math.abs(t + 0.5 - side) < Math.abs(best + 0.5 - side))) best = t;
  }
  if (best === null) return side;

  const target = best + 0.5;
  const next = side + Math.sign(target - side) * Math.min(amount, Math.abs(target - side));
  const ok = horizontal ? !hitsWall(maze, x, next, r) : !hitsWall(maze, next, y, r);
  return ok ? next : side;
}
