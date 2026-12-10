/** Level maths and milestones, a port of Android core/Levels.kt. */
export const Levels = {
  /** XP from [level] to the next: 250, 300, 350 … capped at 1,500. */
  costOf: (level: number) => Math.min(250 + 50 * (level - 1), 1500),
  totalFor(level: number) { let t = 0; for (let l = 1; l < level; l++) t += Levels.costOf(l); return t },
  levelFor(xp: number) { let level = 1, left = xp; while (left >= Levels.costOf(level)) { left -= Levels.costOf(level); level++ } return level },
  titleFor: (level: number) =>
    level >= 50 ? 'legend' : level >= 40 ? 'iron' : level >= 30 ? 'veteran' : level >= 20 ? 'dedicated' : level >= 10 ? 'committed' : level >= 5 ? 'regular' : 'rookie',
  ringFor: (level: number) => (level >= 50 ? 'gold' : level >= 30 ? 'silver' : level >= 5 ? 'bronze' : null),
  starsFor: (level: number) => (level < 60 ? 0 : Math.floor((level - 50) / 10)),
  rewards: [[5, 'ring_bronze'], [10, 'theme_ember'], [15, 'icon_ember'], [20, 'trophy_iron'], [25, 'theme_aurora'], [30, 'trophy_silver'], [40, 'theme_obsidian_gold'], [50, 'trophy_gold']] as [number, string][],
  flames: [[0, 'orange'], [12, 'blue'], [26, 'violet'], [52, 'white_gold']] as [number, string][],
  flamesFor: (best: number) => Levels.flames.filter(([w]) => best >= w).map(([, c]) => c),
}
