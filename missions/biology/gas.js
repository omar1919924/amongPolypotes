// Gas leak mission: the maze and the rules. No DOM here (see gasMaze.js), so it can be tested with
// plain node. Walls and collisions come from the robot maze (missions/robotics/maze.js).
//
// The player crosses a contaminated lab from S to E in DURATION_MS. The gas blurs their vision:
// the walls fade out and are invisible from BLIND_AT_MS on, so the player has to remember the maze.
// The player and the start / end stay visible the whole time.
//
// Hand-made layout: the shortest route from S to E is 40 tiles, about 10 s at full speed.

export const RULES = {
  DURATION_MS: 20_000,
  BLIND_AT_MS: 7_000, // walls fully gone after 7 s
  SPEED: 4, // tiles per second at full joystick
  RADIUS: 0.3, // player size, in tiles (corridors are 1 tile wide)
  GOAL_DIST: 0.35, // this close to E (in tiles) = escaped
};

export const LAYOUT = [
  '#############',
  '#S  #     # #',
  '### # ### # #',
  '#   #   #   #',
  '# ##### ### #',
  '#     #   # #',
  '##### # # # #',
  '#   # # #   #',
  '# # # # #####',
  '# #   #     #',
  '# ####### # #',
  '#       # # #',
  '####### # # #',
  '#     # # # #',
  '# ### # ### #',
  '#   #      E#',
  '#############',
];

// How well the walls can be seen: 1 at the start, fading fast from the first second, 0 from BLIND_AT_MS on.
export function visibility(elapsed) {
  const t = Math.min(1, Math.max(0, elapsed / RULES.BLIND_AT_MS));
  return (1 - t) ** 2; // ease-out: fastest at the start
}
