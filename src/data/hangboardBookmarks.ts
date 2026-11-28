import type { Circuit, GeneratedWorkout } from '@/types/workout';

const board = 'Hangboard';
const grip = ['fingers', 'forearms', 'shoulders'];

function hangSet(id: string, name: string, rounds: number, seconds: number, rest: number, cue: string): Circuit {
  return {
    id, name, rounds, restBetweenRounds: rest, restBetweenExercises: 0,
    totalDuration: rounds * seconds + (rounds - 1) * rest,
    exercises: [{
      id: id + '-hang', name: 'Feet-Supported Open-Hand Hang', duration: seconds,
      description: cue, equipment: [board], muscleGroups: grip,
    }],
  };
}

function session(id: string, name: string, description: string, circuits: Circuit[], restBetweenCircuits: number, cooldown: number, warmup: { march: number; gripPrep: number }): GeneratedWorkout {
  const warmupDuration = warmup.march + warmup.gripPrep;
  const total = warmupDuration + circuits.reduce((sum, circuit) => sum + circuit.totalDuration, 0)
    + (circuits.length - 1) * restBetweenCircuits + cooldown;
  return {
    id, name, description, createdAt: '2026-11-28T12:00:00.000Z', difficulty: 'beginner',
    targetDuration: total, actualDuration: total, equipmentSetUsed: board, equipmentRequired: [board],
    equipment: [{ name: board, notes: 'Use a secure board with large comfortable holds you can reach with both feet supported.' }],
    warmUp: {
      type: 'warmup', totalDuration: warmupDuration,
      exercises: [
        { id: id + '-march', name: 'Brisk March and Arm Swings', duration: warmup.march, description: 'March or walk briskly, swinging your arms until your shoulders and hands feel warm.', muscleGroups: ['legs', 'shoulders'] },
        { id: id + '-prep', name: 'Easy Grip Rehearsal', duration: warmup.gripPrep, description: 'Roll your shoulders and open and close your hands. On large holds, make three gentle 5-second pulls with most of your weight on your feet. Release fully between pulls. Pause for more warm-up if needed.', equipment: [board], muscleGroups: grip },
      ],
    },
    circuits, restBetweenCircuits,
    coolDown: {
      type: 'cooldown', totalDuration: cooldown,
      exercises: [{ id: id + '-release', name: 'Step Away and Shake Out', duration: cooldown, description: 'Walk away from the board and gently shake out your hands.', muscleGroups: grip }],
    },
    estimatedCalories: 25, calorieRange: { low: 15, high: 35 },
    focusAreas: ['climbing', 'grip control'], muscleGroupsTargeted: grip,
    partingWords: 'Record how the last hang felt and how much weight you kept on your feet.',
  };
}

const repeatCue = 'Keep both feet supported and use an open grip. Load smoothly to about 4/10 effort, then release fully at the tone. Stop for finger, elbow, shoulder or right-biceps discomfort.';

export const HANGBOARD_BOOKMARKS = [
  session('saved-hangboard-repeaters', '10-Minute Hangboard Repeaters', 'Practice an even grip across two sets of five. Hang for 7 seconds and rest for 13, with 90 seconds between sets. Keep enough weight on your feet to finish fresh.',
    [1, 2].map(set => hangSet('repeaters-' + set, 'Repeater Set ' + set, 5, 7, 13, repeatCue)), 90, 36, { march: 180, gripPrep: 120 }),
  session('saved-hangboard-singles', '5-Minute Hangboard Singles', 'Practice taking weight smoothly on a large hold. After a three-minute warm-up, do three easy 8-second hangs with 30 seconds of rest between them.',
    [hangSet('controlled-singles', 'Controlled Singles', 3, 8, 30, 'With both feet supported and shoulders lightly engaged, gradually shift weight into an open grip. Hold at about 3/10 effort. Step down smoothly and release. Stop for finger, elbow, shoulder or right-biceps discomfort.')], 0, 36, { march: 90, gripPrep: 90 }),
];
