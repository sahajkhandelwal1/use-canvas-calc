// Keep in sync with calculate_grade_logic in backend/app.py. Callers apply
// manual exclusions and score edits before passing in a projected scenario.
export function isGradeable(assignment) {
  return (
    Number.isFinite(assignment?.points_possible) &&
    assignment.points_possible >= 0 &&
    !assignment.omit_from_final_grade &&
    assignment.grading_type !== 'not_graded'
  )
}

function counts({ assignment, score, excused }) {
  return !excused && isGradeable(assignment) && Number.isFinite(score)
}

function pointsGrade(rows) {
  let earned = 0
  let possible = 0
  for (const { score, assignment } of rows) {
    earned += score
    possible += assignment.points_possible
  }
  return possible ? (earned / possible) * 100 : null
}

export function categoryGrade(submissions, group) {
  const rows = submissions.filter(counts)
  const rules = group?.rules
  if (!rules?.drop_lowest && !rules?.drop_highest) return pointsGrade(rows)

  const protectedIds = new Set(rules.never_drop)
  const kept = []
  const eligible = []
  // Zero-point bonuses have no percentage to rank in automatic drops.
  for (const row of rows) {
    if (row.assignment.points_possible === 0 || protectedIds.has(row.assignment.id)) kept.push(row)
    else eligible.push(row)
  }
  if (!eligible.length) return pointsGrade(kept)

  const percent = (row) => (row.score / row.assignment.points_possible) * 100
  eligible.sort((a, b) => percent(a) - percent(b))
  // Keep at least one eligible score, giving low drops precedence.
  const low = Math.min(rules.drop_lowest || 0, eligible.length - 1)
  const high = rules.drop_highest || 0
  const end = low + high >= eligible.length ? eligible.length : eligible.length - high
  return pointsGrade(kept.concat(eligible.slice(low, end)))
}

export function calculateGradeLogic(assignments, groups) {
  const byId = new Map(groups.map((group) => [group.id, group]))
  const buckets = new Map()
  for (const row of assignments) {
    const id = row.assignment?.assignment_group_id
    if (!buckets.has(id)) buckets.set(id, [])
    buckets.get(id).push(row)
  }

  let totalWeight = 0
  let grade = 0
  for (const [id, submissions] of buckets) {
    const group = byId.get(id)
    const weight = group?.group_weight || 0
    if (!weight) continue
    const average = categoryGrade(submissions, group)
    if (average === null) continue
    totalWeight += weight
    grade += (average * weight) / 100
  }

  // The backend's points-only fallback uses every graded row before automatic drops.
  if (!totalWeight)
    return groups.some((group) => group.group_weight > 0)
      ? null
      : pointsGrade(assignments.filter(counts))
  return totalWeight >= 100 ? grade : (grade / totalWeight) * 100
}

const defaultScale = [
  ['A+', 97],
  ['A', 93],
  ['A-', 90],
  ['B+', 87],
  ['B', 83],
  ['B-', 80],
  ['C+', 77],
  ['C', 73],
  ['C-', 70],
  ['D+', 67],
  ['D', 63],
  ['D-', 60],
  ['F', 0],
]

export function gradingScale(scheme) {
  const custom = (scheme ?? [])
    .map((entry) => [entry.name ?? entry[0], Math.round((entry.value ?? entry[1]) * 10000) / 100])
    .filter(([name, cutoff]) => name && Number.isFinite(cutoff))
    .sort((a, b) => b[1] - a[1])
  return { scale: custom.length ? custom : defaultScale, custom: custom.length > 0 }
}

export function gradeBandIndex(grade, scale) {
  if (grade == null) return -1
  const rounded = Math.round(grade * 100) / 100
  return scale.findIndex(([, cutoff]) => rounded >= cutoff)
}
