const growth = {
  target: 'Maintain initially',
  detail: 'Consider a small increase only if your lifts stall for 2–3 weeks despite good training and recovery.',
};

const climbing = {
  target: 'Maintain and fuel climbing',
  detail: 'Keep your weight trend steady and fuel project sessions.',
};

const muscleUp = {
  target: 'Maintain for skill practice',
  detail: 'Use a steady weight trend while building repeatable pulls, transitions, and dips.',
};

const maintenance = {
  target: 'Maintain',
  detail: 'Use your recent average to track a steady weight trend.',
};

const phases = [
  { start: '2027-01-01', name: 'Transition', ...maintenance },
  { start: '2027-01-04', name: 'Muscle growth I', ...growth },
  { start: '2027-02-15', name: 'Muscle-up foundations', ...muscleUp },
  { start: '2027-04-05', name: 'Climbing project I', ...climbing },
  { start: '2027-05-24', name: 'Muscle growth II', ...growth },
  { start: '2027-07-12', name: 'Summer maintenance', ...maintenance },
  { start: '2027-08-30', name: 'Climbing project II', ...climbing },
  { start: '2027-10-18', name: 'Muscle-up practice', ...muscleUp },
  { start: '2027-12-06', name: 'Maintenance and review', ...maintenance },
] as const;

export function getWeightPhaseGuidance(day: string) {
  if (day < phases[0].start || day > '2027-12-31') return undefined;
  for (let index = phases.length - 1; index >= 0; index--) {
    if (day >= phases[index].start) return phases[index];
  }
}
