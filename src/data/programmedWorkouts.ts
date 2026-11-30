import type {
  ActivityType,
  Circuit,
  CoolDownSection,
  EquipmentItem,
  Exercise,
  GeneratedWorkout,
  WarmUpSection,
} from '@/types/workout';

export type ProgrammedWorkoutSlot = 'Main' | 'Warm-up' | 'Cardio' | 'Snack' | 'Mobility';

export interface ProgrammedWorkout {
  id: string;
  date: string; // YYYY-MM-DD in the user's local calendar
  slot: ProgrammedWorkoutSlot;
  priority: number;
  coachNotes: string;
  workout: GeneratedWorkout;
}

interface HomeProgram {
  date: string;
  dateLabel: string;
  title: string;
  isToday: boolean;
  workouts: ProgrammedWorkout[];
}

type ExerciseSeed = Omit<Exercise, 'id'>;

interface CircuitSeed {
  name: string;
  rounds: number;
  restBetweenRounds: number;
  restBetweenExercises: number;
  exercises: ExerciseSeed[];
}

interface WorkoutSeed {
  id: string;
  date: string;
  name: string;
  description: string;
  difficulty: GeneratedWorkout['difficulty'];
  targetDurationMinutes: number;
  estimatedCalories: number;
  calorieRange: GeneratedWorkout['calorieRange'];
  focusAreas: string[];
  muscleGroupsTargeted: string[];
  warmUp?: ExerciseSeed[];
  circuits?: CircuitSeed[];
  coolDown?: ExerciseSeed[];
  restBetweenCircuits?: number;
  equipmentSetUsed?: string;
  partingWords: string;
  /** Routes the day to a different recorder — 'ride' opens the GPS tracker. */
  activityType?: ActivityType;
}

interface ProgramSeed extends WorkoutSeed {
  slot: ProgrammedWorkoutSlot;
  priority: number;
  coachNotes: string;
}

type Phase = 1 | 2 | 3 | 4 | 5;

const PHASE_LABELS: Record<Phase, string> = {
  1: 'Base',
  2: 'Build',
  3: 'Density',
  4: 'Deload',
  5: 'Peak',
};

const EQUIPMENT_NOTES: Record<string, string> = {
  'Yoga Mat': 'Use for floor work and cool-down stretches.',
  'Resistance Bands': 'Keep one light band ready for shoulders and scapular work.',
  Dumbbells: 'Use the 22.5 lb setting unless the note says to go lighter.',
  'Pull-up Bar': 'Use for pull-ups, scapular pulls, and active hangs.',
  'Jump Rope': 'Optional on low-impact days; substitute fast marching if needed.',
  'Mini Bands': 'Pack one light mini band for hips, shoulders, and simple pulling substitutes.',
  'Gymnastic Rings': 'Set to a stable height before starting.',
  'Weight Vest': 'Use the 20 lb vest only when reps stay crisp.',
  Hangboard: 'Use a comfortable edge and stop if finger pain appears.',
  'Yoga wheel': 'Use for thoracic mobility and chest opening.',
  'Road Bike': 'Use the road bike for steady Zone 2 work.',
  Kettlebell: 'Use the 50 lb kettlebell. Keep swings crisp and use two hands to assist setup whenever needed.',
  'Fitness Ball': 'Inflate firmly and brace it against a clear, non-slip area before trunk or hamstring work.',
  'Hotel Cardio Machine': 'Use whichever hotel option is available: treadmill, bike, elliptical, or rower.',
};

const pad = (value: number) => String(value).padStart(2, '0');

export function getLocalDateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dateFromKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function addDays(dateKey: string, days: number): string {
  const date = dateFromKey(dateKey);
  date.setDate(date.getDate() + days);
  return getLocalDateKey(date);
}

export function formatProgramDateLabel(dateKey: string): string {
  return dateFromKey(dateKey).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function ex(
  name: string,
  duration: number,
  description: string,
  muscleGroups: string[],
  equipment?: string[],
  extras?: Partial<Omit<Exercise, 'id' | 'name' | 'duration' | 'description' | 'muscleGroups' | 'equipment'>>
): ExerciseSeed {
  return {
    name,
    duration,
    description,
    muscleGroups,
    ...(equipment && equipment.length > 0 ? { equipment } : {}),
    ...extras,
  };
}

function sectionDuration(exercises: Exercise[]): number {
  return exercises.reduce((sum, exercise) => sum + exercise.duration, 0);
}

function circuitDuration(circuit: Pick<Circuit, 'rounds' | 'restBetweenRounds' | 'restBetweenExercises' | 'exercises'>): number {
  const exerciseDuration = sectionDuration(circuit.exercises);
  const exerciseRest = Math.max(0, circuit.exercises.length - 1) * circuit.restBetweenExercises;
  const roundDuration = exerciseDuration + exerciseRest;
  const roundRest = Math.max(0, circuit.rounds - 1) * circuit.restBetweenRounds;
  return roundDuration * circuit.rounds + roundRest;
}

function withIds(prefix: string, exercises: ExerciseSeed[]): Exercise[] {
  return exercises.map((exercise, index) => ({
    ...exercise,
    id: `${prefix}-${index + 1}`,
  }));
}

function collectEquipment(
  warmUp: ExerciseSeed[],
  circuits: CircuitSeed[],
  coolDown: ExerciseSeed[]
): string[] {
  const ordered = new Set<string>();
  [...warmUp, ...circuits.flatMap((circuit) => circuit.exercises), ...coolDown].forEach((exercise) => {
    exercise.equipment?.forEach((item) => ordered.add(item));
  });
  return Array.from(ordered);
}

function equipmentItems(names: string[]): EquipmentItem[] {
  return names.map((name) => ({
    name,
    notes: EQUIPMENT_NOTES[name],
  }));
}

function makeWorkout(seed: WorkoutSeed): GeneratedWorkout {
  const warmUpSeeds = seed.warmUp ?? [];
  const circuitSeeds = seed.circuits ?? [];
  const coolDownSeeds = seed.coolDown ?? [];
  const restBetweenCircuits = seed.restBetweenCircuits ?? 45;

  const warmUpExercises = withIds(`${seed.id}-warmup`, warmUpSeeds);
  const circuits: Circuit[] = circuitSeeds.map((circuit, index) => {
    const exercises = withIds(`${seed.id}-c${index + 1}`, circuit.exercises);
    const builtCircuit: Circuit = {
      ...circuit,
      id: `${seed.id}-circuit-${index + 1}`,
      exercises,
      totalDuration: 0,
    };
    return {
      ...builtCircuit,
      totalDuration: circuitDuration(builtCircuit),
    };
  });
  const coolDownExercises = withIds(`${seed.id}-cooldown`, coolDownSeeds);

  const warmUp: WarmUpSection = {
    type: 'warmup',
    exercises: warmUpExercises,
    totalDuration: sectionDuration(warmUpExercises),
  };
  const coolDown: CoolDownSection = {
    type: 'cooldown',
    exercises: coolDownExercises,
    totalDuration: sectionDuration(coolDownExercises),
  };
  const circuitRestTotal = Math.max(0, circuits.length - 1) * restBetweenCircuits;
  const actualDuration =
    warmUp.totalDuration +
    circuits.reduce((sum, circuit) => sum + circuit.totalDuration, 0) +
    circuitRestTotal +
    coolDown.totalDuration;
  const equipmentRequired = collectEquipment(warmUpSeeds, circuitSeeds, coolDownSeeds);

  return {
    id: seed.id,
    createdAt: `${seed.date}T12:00:00.000Z`,
    name: seed.name,
    description: seed.description,
    difficulty: seed.difficulty,
    targetDuration: seed.targetDurationMinutes * 60,
    actualDuration,
    equipmentSetUsed: seed.equipmentSetUsed ?? 'Minimal Home',
    equipmentRequired,
    equipment: equipmentItems(equipmentRequired),
    warmUp,
    circuits,
    coolDown,
    restBetweenCircuits,
    estimatedCalories: seed.estimatedCalories,
    calorieRange: seed.calorieRange,
    focusAreas: seed.focusAreas,
    muscleGroupsTargeted: seed.muscleGroupsTargeted,
    partingWords: seed.partingWords,
    activityType: seed.activityType,
  };
}

function programmedWorkout(seed: ProgramSeed): ProgrammedWorkout {
  return {
    id: seed.id,
    date: seed.date,
    slot: seed.slot,
    priority: seed.priority,
    coachNotes: seed.coachNotes,
    workout: makeWorkout(seed),
  };
}

type StrengthDay = 'monday' | 'tuesday' | 'friday';
type ClimbingWarmUpStyle = 'weekday' | 'long';

const strengthWarmUp = (day: StrengthDay, phase: Phase): ExerciseSeed[] => {
  const commonRamp = ex(
    day === 'friday' ? 'Jump Rope Boxer Step' : 'Jump Rope Easy Bounce',
    phase === 4 ? 35 : 45,
    phase === 4
      ? 'Keep this deliberately easy: relaxed rhythm, soft feet, and no conditioning intent. The goal is just to get moving.'
      : 'Keep the bounce relaxed and quiet. Breathe through the nose if possible and let ankles, calves, and shoulders wake up gradually.',
    ['calves', 'shoulders', 'core'],
    ['Jump Rope']
  );

  if (day === 'monday') {
    return [
      commonRamp,
      ex(
        'Wrist Tendon Glides',
        40,
        'Move through open hand, hook fist, full fist, and straight fist positions. Keep it gentle and precise.',
        ['wrists', 'forearms']
      ),
      ex(
        phase === 2 || phase === 5 ? 'Hangboard Large Edge Shoulder Set' : 'Scapular Pull-ups',
        45,
        phase === 2 || phase === 5
          ? 'Use a large edge, set shoulders down, and add tiny knee lifts. This is a primer, not a hang workout.'
          : 'Hang from the bar and move only through the shoulder blades. Pull shoulders down and away from the ears, then return under control.',
        ['back', 'lats', 'forearms'],
        phase === 2 || phase === 5 ? ['Hangboard'] : ['Pull-up Bar']
      ),
      ex(
        'Hip Hinge Sweep',
        50,
        'Sweep hands down the legs as hips move back, then stand tall and squeeze glutes. Keep shins mostly vertical.',
        ['hamstrings', 'glutes', 'back']
      ),
      ex(
        'Dead Bug Lat Press',
        45,
        'Press hands gently into the floor or a band overhead while alternating slow dead bugs.',
        ['core', 'lats', 'hip flexors'],
        ['Yoga Mat']
      ),
    ];
  }

  if (day === 'tuesday') {
    return [
      commonRamp,
      ex(
        'Ankle Rockers',
        45,
        'Drive the knee forward over the toes without the heel lifting, alternating sides smoothly.',
        ['ankles', 'calves', 'quads'],
        ['Yoga Mat']
      ),
      ex(
        '90/90 Hip Switches',
        50,
        'Rotate between 90/90 positions with tall posture. Use hands for support if needed.',
        ['hips', 'glutes', 'adductors'],
        ['Yoga Mat']
      ),
      ex(
        phase === 5 ? 'Wall Handstand Line Drill' : 'Band Wall Slides',
        45,
        phase === 5
          ? 'Face the wall or use a pike setup and find a straight overhead line without fatigue.'
          : 'Slide arms up the wall against light band tension, keeping ribs down and shoulder blades moving.',
        ['shoulders', 'serratus', 'upper back'],
        phase === 5 ? ['Yoga Mat'] : ['Resistance Bands']
      ),
      ex(
        'Cossack Squat Flow',
        45,
        'Shift side to side with a tall chest. Stay in a range that feels like preparation, not work.',
        ['adductors', 'quads', 'glutes', 'hips'],
        ['Yoga Mat']
      ),
    ];
  }

  return [
    commonRamp,
    ex(
      'Cat-Cow to Thread the Needle',
      phase === 5 ? 60 : 55,
      phase === 5
        ? 'Move through two cat-cow reps, then thread the left arm through and rotate. Switch to the right side halfway.'
        : 'Move through two cat-cow reps, then thread one arm through and rotate. Switch sides halfway.',
      ['thoracic spine', 'shoulders', 'back'],
      ['Yoga Mat'],
      phase === 5 ? { switchSides: true } : undefined
    ),
    ex(
      'Ring Support Scap Shrugs',
      40,
      'Hold an easy ring support or foot-assisted support and move only through the shoulder blades.',
      ['shoulders', 'chest', 'triceps', 'upper back'],
      ['Gymnastic Rings']
    ),
    ex(
      'Inchworm to Cobra',
      55,
      'Walk hands out, briefly open the front body, then walk back with soft knees.',
      ['hamstrings', 'core', 'chest', 'shoulders'],
      ['Yoga Mat']
    ),
    ex(
      phase === 3 ? 'Beast Hover Rock' : 'Bear Crawl Patterning',
      45,
      phase === 3
        ? 'Hover knees one inch and rock slightly forward and back with quiet hips.'
        : 'Crawl slowly forward and back, keeping hips quiet and hands active.',
      ['core', 'shoulders', 'quads', 'wrists'],
      ['Yoga Mat']
    ),
  ];
};

const climbingWarmUp = (phase: Phase, style: ClimbingWarmUpStyle = 'weekday'): ExerciseSeed[] => {
  const activeHang =
    phase === 2 || phase === 5
      ? ex(
          'Hangboard Large Edge Active Hang',
          55,
          'Use a comfortable edge, pull shoulders lightly down, and stop well before finger fatigue.',
          ['forearms', 'lats', 'core'],
          ['Hangboard']
        )
      : ex(
          'Pull-up Bar Active Hang',
          55,
          'Use a comfortable grip, pull shoulders lightly down, and alternate gentle knee lifts.',
          ['forearms', 'lats', 'core'],
          ['Pull-up Bar']
        );

  const base: ExerciseSeed[] = [
    ex(
      style === 'long' ? 'Jump Rope Boxer Step' : 'Jump Rope Easy Bounce',
      45,
      'Use a relaxed rhythm to raise temperature without fatigue. If a rope is inconvenient before climbing, substitute quiet fast feet.',
      ['calves', 'shoulders', 'core'],
      ['Jump Rope']
    ),
    ex(
      style === 'long' ? 'Finger Waves and Wrist CARs' : 'Wrist Pulses and Finger Flicks',
      45,
      'Open and close the hands, then make gentle wrist circles. Keep this easy and restorative.',
      ['forearms', 'wrists']
    ),
    ex(
      phase === 4 ? 'Band Face Pulls' : 'Band Face Pulls with External Rotation',
      55,
      'Pull the band toward eye level, pause, and rotate the knuckles slightly back. Move slowly enough to feel mid-back control.',
      ['upper back', 'rear delts', 'rotator cuff'],
      ['Resistance Bands']
    ),
    activeHang,
    ex(
      style === 'long' ? 'High-Step Rockbacks' : 'Hip CARs Standing',
      phase === 5 && style === 'weekday' ? 60 : 55,
      style === 'long'
        ? 'Set one foot high on a stable surface or floor position and rock in and out of the hip slowly.'
        : phase === 5
          ? 'Draw controlled circles with the left knee, then switch to the right halfway. Hold the wall or rings lightly if needed.'
          : 'Draw controlled circles with one knee, switching sides halfway. Hold the wall or rings lightly if needed.',
      ['hips', 'glutes', 'adductors'],
      ['Yoga Mat'],
      phase === 5 && style === 'weekday' ? { switchSides: true } : undefined
    ),
    ex(
      style === 'long' ? 'Cross-Body Dead Bug' : 'Hollow to Dead Bug Switch',
      55,
      style === 'long'
        ? 'Reach opposite elbow and knee toward each other, then extend slowly without losing rib position.'
        : 'Alternate a short hollow hold with slow dead bugs. Keep the low back gently pressed toward the floor.',
      ['core', 'hip flexors', 'obliques'],
      ['Yoga Mat']
    ),
  ];

  if (style === 'long') {
    return [
      ...base,
      ex(
        'Easy Ring Row Acceleration',
        45,
        'Do a few smooth rows with slightly faster intent on the way up and full control on the way down.',
        ['lats', 'back', 'biceps'],
        ['Gymnastic Rings']
      ),
      ex(
        'Quiet Feet Squat-to-Reach',
        50,
        'Move from a relaxed squat to an overhead reach, staying light through the feet.',
        ['quads', 'glutes', 'thoracic spine'],
        ['Yoga Mat']
      ),
    ];
  }

  return [
    ...base,
    ex(
      'Easy Squat-to-Reach',
      50,
      'Sit into a relaxed squat, then stand and reach overhead. Make the movement fluid and climbing-ready.',
      ['quads', 'glutes', 'thoracic spine'],
      ['Yoga Mat']
    ),
  ];
};

const strengthCoolDown = (day: StrengthDay, phase: Phase): ExerciseSeed[] => {
  if (day === 'monday') {
    return [
      ex(
        'Forearm Extensor Stretch - Right',
        35,
        'Extend the right arm, palm down, and gently flex the wrist until the top of the forearm eases.',
        ['forearms', 'wrists']
      ),
      ex(
        'Forearm Extensor Stretch - Left',
        35,
        'Match the right side with light pressure and slow breathing.',
        ['forearms', 'wrists']
      ),
      ex(
        phase === 4 ? 'Supine Hamstring Strapless Floss' : 'Hamstring Doorway Stretch - Alternating',
        60,
        'Alternate legs with a soft knee and calm breath. Keep the stretch mild enough to relax into.',
        ['hamstrings', 'calves'],
        ['Yoga Mat']
      ),
      ex(
        'Lat Prayer Stretch',
        45,
        'Kneel with hands forward, sink hips back, and breathe into the sides of the ribs.',
        ['lats', 'shoulders'],
        ['Yoga Mat']
      ),
    ];
  }

  if (day === 'tuesday') {
    return [
      ...(phase === 5
        ? [
            ex(
              'Couch Stretch',
              90,
              'Start with the left knee down and gently tuck the pelvis. Switch to the right side halfway and keep the front ribs quiet.',
              ['hip flexors', 'quads'],
              ['Yoga Mat'],
              { switchSides: true }
            ),
          ]
        : [
            ex(
              'Couch Stretch - Right',
              45,
              'Set the right knee on the mat and gently tuck the pelvis. Keep the front ribs quiet.',
              ['hip flexors', 'quads'],
              ['Yoga Mat']
            ),
            ex(
              'Couch Stretch - Left',
              45,
              'Repeat on the left side with the same easy breathing standard.',
              ['hip flexors', 'quads'],
              ['Yoga Mat']
            ),
          ]),
      ex(
        'Yoga Wheel Pec Opener',
        45,
        'Rest over the wheel or mat and let the chest open without forcing the shoulders.',
        ['chest', 'shoulders', 'thoracic spine'],
        ['Yoga wheel']
      ),
      ex(
        'Wrist Flexor Stretch - Alternating',
        45,
        'Gently stretch each palm and finger line after pressing work.',
        ['forearms', 'wrists']
      ),
    ];
  }

  return [
    ...(phase === 5
      ? [
          ex(
            'Pigeon Pose',
            90,
            'Start with the left shin forward and breathe into the outside hip. Switch to the right side halfway without forcing range.',
            ['glutes', 'hips'],
            ['Yoga Mat'],
            { switchSides: true }
          ),
          ex(
            'Supine Twist',
            80,
            'Start with the left knee crossing the body and keep both shoulders heavy. Switch to the right side halfway and slow the breath down.',
            ['back', 'obliques'],
            ['Yoga Mat'],
            { switchSides: true }
          ),
        ]
      : [
          ex(
            'Pigeon Pose - Right',
            45,
            'Set the front shin at a comfortable angle and breathe into the outside hip.',
            ['glutes', 'hips'],
            ['Yoga Mat']
          ),
          ex(
            'Pigeon Pose - Left',
            45,
            'Match the right side without forcing range.',
            ['glutes', 'hips'],
            ['Yoga Mat']
          ),
          ex(
            'Supine Twist - Right',
            40,
            'Let the right knee cross the body and keep shoulders heavy.',
            ['back', 'obliques'],
            ['Yoga Mat']
          ),
          ex(
            'Supine Twist - Left',
            40,
            'Repeat left and slow the breath down.',
            ['back', 'obliques'],
            ['Yoga Mat']
          ),
        ]),
    ex(
      'Box Breathing',
      45,
      'Inhale, hold, exhale, and hold for an even count. Let the session downshift.',
      ['diaphragm', 'nervous system']
    ),
  ];
};

const cardioCoolDown = (phase: Phase): ExerciseSeed[] => {
  const shared = [
    ex('Easy Spin Downshift', 240, 'Back off to an easy spin and let heart rate drift down gradually.', ['cardiovascular system'], ['Road Bike']),
  ];

  if (phase === 5) {
    return [
      ...shared,
      ex(
        'Calf Stretch',
        90,
        'Start on the left with light pressure through the heel. Switch to the right side halfway and keep the exhale long.',
        ['calves'],
        undefined,
        { switchSides: true }
      ),
      ex(
        'Figure-4 Stretch',
        90,
        'Start with the left ankle over the right thigh and breathe into the outside hip. Switch to the right side halfway.',
        ['glutes', 'hips'],
        ['Yoga Mat'],
        { switchSides: true }
      ),
    ];
  }

  if (phase === 1) {
    return [
      ...shared,
      ex('Calf Stretch - Right', 45, 'Long exhale and easy pressure through the heel.', ['calves']),
      ex('Calf Stretch - Left', 45, 'Match the right side.', ['calves']),
      ex('Figure-4 Stretch - Right', 45, 'Cross the right ankle over the left thigh and breathe into the outside hip.', ['glutes', 'hips'], ['Yoga Mat']),
      ex('Figure-4 Stretch - Left', 45, 'Repeat on the left side with relaxed breathing.', ['glutes', 'hips'], ['Yoga Mat']),
    ];
  }

  if (phase === 2 || phase === 3) {
    return [
      ...shared,
      ex('Half-Kneeling Hip Flexor Rock - Right', 45, 'Rock gently forward and back without pinching the front hip.', ['hip flexors', 'quads'], ['Yoga Mat']),
      ex('Half-Kneeling Hip Flexor Rock - Left', 45, 'Repeat on the left side and keep ribs stacked over pelvis.', ['hip flexors', 'quads'], ['Yoga Mat']),
      ex('Thoracic Open Book - Right', 45, 'Lie on the side and rotate the top arm open with a long exhale.', ['thoracic spine', 'chest'], ['Yoga Mat']),
      ex('Thoracic Open Book - Left', 45, 'Repeat left and keep hips stacked.', ['thoracic spine', 'chest'], ['Yoga Mat']),
    ];
  }

  return [
    ...shared,
    ex('Legs-Up Breathing', 90, 'Lie on the back with legs elevated on a wall or chair and let the breath slow.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ex('Ankle Circles Easy', 60, 'Circle both ankles slowly in each direction to downshift the calves after riding.', ['ankles', 'calves']),
  ];
};

const fingerByPhase: Record<Phase, ExerciseSeed> = {
  1: ex(
    'Hangboard 7:3 Repeaters',
    70,
    'Use a comfortable edge. Repeat 7 seconds on, 3 seconds off, staying far from failure and keeping shoulders active.',
    ['forearms', 'lats', 'shoulders'],
    ['Hangboard']
  ),
  2: ex(
    'Hangboard Max Hang Singles',
    60,
    'Do short, high-quality hangs with plenty of rest inside the minute. Stop with two clean reps in reserve.',
    ['forearms', 'lats', 'shoulders'],
    ['Hangboard'],
    { targetReps: 5 }
  ),
  3: ex(
    'Hangboard 6:4 Density Repeaters',
    80,
    'Use a friendly edge and cycle 6 seconds on, 4 seconds off. Keep every rep identical and quiet.',
    ['forearms', 'lats', 'shoulders'],
    ['Hangboard']
  ),
  4: ex(
    'Hangboard Large Edge Easy Repeaters',
    60,
    'Use the easiest useful edge and treat this as tissue practice. No grinding and no failed hangs.',
    ['forearms', 'lats', 'shoulders'],
    ['Hangboard']
  ),
  5: ex(
    'Hangboard Benchmark Repeaters',
    70,
    'Repeat the best Week 1 edge or a slightly harder one only if it feels excellent. Leave the session feeling sharp.',
    ['forearms', 'lats', 'shoulders'],
    ['Hangboard']
  ),
};

const hingeByPhase: Record<Phase, ExerciseSeed[]> = {
  1: [
    ex(
      'Dumbbell Romanian Deadlift',
      45,
      'Hold both dumbbells, push hips back, keep shins mostly vertical, and stand by squeezing glutes.',
      ['hamstrings', 'glutes', 'back'],
      ['Dumbbells'],
      { targetReps: 12 }
    ),
  ],
  2: [
    ex(
      'Single-Leg Dumbbell RDL - Right',
      40,
      'Hold one or two dumbbells, hinge on the right leg, and keep hips square.',
      ['hamstrings', 'glutes', 'core'],
      ['Dumbbells'],
      { targetReps: 8 }
    ),
    ex(
      'Single-Leg Dumbbell RDL - Left',
      40,
      'Repeat on the left leg with the same tempo and balance standard.',
      ['hamstrings', 'glutes', 'core'],
      ['Dumbbells'],
      { targetReps: 8 }
    ),
  ],
  3: [
    ex(
      'Weighted Vest Hip Thrust',
      45,
      'Wear the vest, drive through heels, pause at the top, and keep ribs down.',
      ['glutes', 'hamstrings', 'core'],
      ['Weight Vest', 'Yoga Mat'],
      { targetReps: 15 }
    ),
  ],
  4: [
    ex(
      'Banded Good Morning',
      45,
      'Stand on the band, hinge slowly, and use this as a light posterior chain groove.',
      ['hamstrings', 'glutes', 'back'],
      ['Resistance Bands'],
      { targetReps: 15 }
    ),
  ],
  5: [
    ex(
      'Tempo Dumbbell Romanian Deadlift',
      50,
      'Lower for three seconds, pause for one, and stand strong. Keep the weight close and reps crisp.',
      ['hamstrings', 'glutes', 'back'],
      ['Dumbbells'],
      { targetReps: 10 }
    ),
  ],
};

const pullByPhase: Record<Phase, ExerciseSeed> = {
  1: ex(
    'Pull to Front Lever Tucks',
    40,
    'Pull hard, tuck knees toward the chest, and briefly show a hollow-body line before lowering.',
    ['lats', 'back', 'core'],
    ['Pull-up Bar'],
    { targetReps: 5 }
  ),
  2: ex(
    'Archer Pull-ups',
    40,
    'Pull toward one hand, alternate sides each rep, and keep shoulder blades packed.',
    ['lats', 'back', 'biceps'],
    ['Pull-up Bar'],
    { targetReps: 6 }
  ),
  3: ex(
    'Feet-Elevated Ring Rows',
    45,
    'Set the rings low, keep a plank line, and pull thumbs to ribs with a pause.',
    ['back', 'rear delts', 'biceps'],
    ['Gymnastic Rings'],
    { targetReps: 12 }
  ),
  4: ex(
    'Slow Scapular Pull-up to Hollow Hang',
    40,
    'Do a scapular pull-up, hold a hollow hang, then lower slowly. Keep effort moderate.',
    ['lats', 'lower traps', 'core'],
    ['Pull-up Bar'],
    { targetReps: 6 }
  ),
  5: ex(
    'Chest-to-Bar Pull-ups',
    40,
    'Pull explosively while staying strict. Stop before form changes.',
    ['lats', 'back', 'biceps'],
    ['Pull-up Bar'],
    { targetReps: 6 }
  ),
};

const chestByPhase: Record<Phase, ExerciseSeed> = {
  1: ex(
    'Ring Pushups with Turnout',
    40,
    'Lower under control, press up, and turn rings slightly out at the top.',
    ['chest', 'triceps', 'shoulders', 'core'],
    ['Gymnastic Rings'],
    { targetReps: 10 }
  ),
  2: ex(
    'Ring Dips',
    40,
    'Use a smooth range that keeps shoulders happy. Lock out with rings steady.',
    ['chest', 'triceps', 'shoulders'],
    ['Gymnastic Rings'],
    { targetReps: 8 }
  ),
  3: ex(
    'One-Arm Pushup Progression - Right',
    35,
    'Use a wide stance and elevated hand if needed. Keep hips square and ribs down.',
    ['chest', 'triceps', 'core'],
    ['Yoga Mat'],
    { targetReps: 5 }
  ),
  4: ex(
    'Tempo Pushups',
    40,
    'Lower for three seconds, pause lightly, and press with perfect shoulder position.',
    ['chest', 'triceps', 'shoulders'],
    ['Yoga Mat'],
    { targetReps: 10 }
  ),
  5: ex(
    'Weighted Vest Pushups',
    40,
    'Wear the vest only if reps stay snappy. Keep a rigid plank and full range.',
    ['chest', 'triceps', 'core'],
    ['Weight Vest', 'Yoga Mat'],
    { targetReps: 10 }
  ),
};

const chestFollowUpByPhase: Record<Phase, ExerciseSeed | undefined> = {
  1: undefined,
  2: undefined,
  3: ex(
    'One-Arm Pushup Progression - Left',
    35,
    'Match the right side rep quality and stop before twisting.',
    ['chest', 'triceps', 'core'],
    ['Yoga Mat'],
    { targetReps: 5 }
  ),
  4: undefined,
  5: undefined,
};

const squatByPhase: Record<Phase, ExerciseSeed[]> = {
  1: [
    ex(
      'Pistol Squat - Right Leg',
      35,
      'Use a controlled descent and a light counterbalance if needed.',
      ['quads', 'glutes', 'core'],
      ['Yoga Mat'],
      { targetReps: 6 }
    ),
    ex(
      'Pistol Squat - Left Leg',
      35,
      'Match depth and control on the left side.',
      ['quads', 'glutes', 'core'],
      ['Yoga Mat'],
      { targetReps: 6 }
    ),
  ],
  2: [
    ex(
      'Bulgarian Split Squat - Right Leg',
      40,
      'Hold dumbbells if clean. Drive through the front foot and keep the torso tall.',
      ['quads', 'glutes', 'hamstrings'],
      ['Dumbbells'],
      { targetReps: 8 }
    ),
    ex(
      'Bulgarian Split Squat - Left Leg',
      40,
      'Repeat on the left leg with the same range and tempo.',
      ['quads', 'glutes', 'hamstrings'],
      ['Dumbbells'],
      { targetReps: 8 }
    ),
  ],
  3: [
    ex(
      'Dumbbell Goblet Squat',
      45,
      'Hold one dumbbell at the chest, sit between the knees, and stand fast.',
      ['quads', 'glutes', 'core'],
      ['Dumbbells'],
      { targetReps: 14 }
    ),
  ],
  4: [
    ex(
      'Cossack Squat Alternating',
      45,
      'Move side to side smoothly and keep this mobility-strength focused.',
      ['quads', 'adductors', 'glutes'],
      ['Yoga Mat'],
      { targetReps: 10 }
    ),
  ],
  5: [
    ex(
      'Weighted Vest Pistol Squat - Right Leg',
      35,
      'Use the vest only if control is excellent. Otherwise remove it and own the rep.',
      ['quads', 'glutes', 'core'],
      ['Weight Vest', 'Yoga Mat'],
      { targetReps: 5 }
    ),
    ex(
      'Weighted Vest Pistol Squat - Left Leg',
      35,
      'Match the right side and keep the knee tracking clean.',
      ['quads', 'glutes', 'core'],
      ['Weight Vest', 'Yoga Mat'],
      { targetReps: 5 }
    ),
  ],
};

const tuesdayLowerByPhase: Record<Phase, ExerciseSeed[]> = {
  ...squatByPhase,
  1: [
    ex(
      'Tempo Dumbbell Goblet Squat',
      45,
      'Hold one dumbbell at the chest, lower for three seconds, pause lightly, and stand with clean knee tracking. This is controlled quad work, not another pistol squat day.',
      ['quads', 'glutes', 'core'],
      ['Dumbbells'],
      { targetReps: 10 }
    ),
    ex(
      'Glute Bridge March',
      35,
      'Keep hips level, ribs down, and alternate slow marches without letting the pelvis roll.',
      ['glutes', 'hamstrings', 'core'],
      ['Yoga Mat']
    ),
  ],
  2: [
    ex(
      'Dumbbell Front-Rack Squat',
      45,
      'Hold the dumbbells at shoulder height, sit between the knees, and keep the torso tall. This gives Tuesday a bilateral squat pattern after Monday single-leg work.',
      ['quads', 'glutes', 'core'],
      ['Dumbbells'],
      { targetReps: 10 }
    ),
    ex(
      'Tall-Kneeling Hip Hinge',
      35,
      'Kneel on the mat, push hips back toward heels, then squeeze glutes to return tall. Keep it smooth and restorative.',
      ['glutes', 'hamstrings', 'core'],
      ['Yoga Mat']
    ),
  ],
  3: [
    ex(
      'Reverse Lunge Alternating',
      45,
      'Step back into each lunge with a quiet landing and stand by driving through the front foot. Hold dumbbells only if control stays crisp.',
      ['quads', 'glutes', 'hamstrings', 'core'],
      ['Dumbbells'],
      { targetReps: 10 }
    ),
    ex(
      'Calf Raise with Slow Lower',
      35,
      'Rise smoothly, pause, and lower for three seconds. Use the wall or rings for balance if needed.',
      ['calves', 'feet'],
      [],
      { targetReps: 12 }
    ),
  ],
  4: [
    ex(
      'Supported Split Squat Iso - Alternating',
      45,
      'Use the rings lightly for balance and hold a comfortable split-squat position, alternating sides halfway through.',
      ['quads', 'glutes', 'hip flexors'],
      ['Gymnastic Rings', 'Yoga Mat']
    ),
  ],
  5: [
    ex(
      'Dumbbell Cyclist Squat',
      45,
      'Elevate heels slightly on the mat if comfortable, keep the torso tall, and use a smooth quad-dominant squat.',
      ['quads', 'glutes', 'core'],
      ['Dumbbells', 'Yoga Mat'],
      { targetReps: 12 }
    ),
    ex(
      'Supported Hip Airplane Switches',
      35,
      'Hold the rings lightly, open and close the hip with control, and keep this about coordination rather than fatigue.',
      ['glutes', 'hip stabilizers', 'core'],
      ['Gymnastic Rings']
    ),
  ],
};

const fridayPosteriorByPhase: Record<Phase, ExerciseSeed[]> = {
  1: [
    ex(
      'Weighted Vest Hip Thrust',
      45,
      'Wear the vest if it feels clean, drive through heels, and pause at the top without arching the low back.',
      ['glutes', 'hamstrings', 'core'],
      ['Weight Vest', 'Yoga Mat'],
      { targetReps: 12 }
    ),
  ],
  2: [
    ex(
      'Dumbbell Romanian Deadlift',
      45,
      'Use the bilateral hinge today so Friday does not repeat Monday single-leg balance work. Keep the weights close and reps smooth.',
      ['hamstrings', 'glutes', 'back'],
      ['Dumbbells'],
      { targetReps: 12 }
    ),
  ],
  3: [
    ex(
      'Single-Leg Glute Bridge - Right',
      35,
      'Drive through the right heel, keep hips level, and pause at the top.',
      ['glutes', 'hamstrings', 'core'],
      ['Yoga Mat'],
      { targetReps: 10 }
    ),
    ex(
      'Single-Leg Glute Bridge - Left',
      35,
      'Match the right side with the same tempo and hip height.',
      ['glutes', 'hamstrings', 'core'],
      ['Yoga Mat'],
      { targetReps: 10 }
    ),
  ],
  4: [
    ex(
      'Hamstring Walkouts',
      45,
      'Start from a glute bridge and walk heels out only as far as control allows, then return slowly.',
      ['hamstrings', 'glutes', 'core'],
      ['Yoga Mat'],
      { targetReps: 6 }
    ),
  ],
  5: [
    ex(
      'Long-Lever Glute Bridge',
      45,
      'Set heels farther from the body, keep ribs down, and squeeze glutes without cramping the hamstrings.',
      ['glutes', 'hamstrings', 'core'],
      ['Yoga Mat'],
      { targetReps: 12 }
    ),
  ],
};

function mondayStrength(date: string, phase: Phase): ProgrammedWorkout {
  const phaseLabel = PHASE_LABELS[phase];
  const rounds = phase === 4 ? 2 : 3;
  const chestFollowUp = chestFollowUpByPhase[phase];
  const ringCircuitExercises = [
    pullByPhase[phase],
    chestByPhase[phase],
    ...(chestFollowUp ? [chestFollowUp] : []),
    ...squatByPhase[phase],
    ex(
      phase === 3 ? 'Hollow Body Rocks' : 'Ring L-Sit Hold',
      phase === 3 ? 35 : 30,
      phase === 3
        ? 'Rock from shoulders to hips without losing the hollow shape.'
        : 'Hold a clean L-sit or tuck L-sit with rings quiet and shoulders down.',
      ['core', 'hip flexors', 'shoulders'],
      phase === 3 ? ['Yoga Mat'] : ['Gymnastic Rings']
    ),
  ];

  return programmedWorkout({
    id: `program-2026-07-${phase}-monday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: `${phaseLabel} Monday: lean-mass preservation, posterior chain, and a small finger-strength dose without making climbing the main goal.`,
    name: `${phaseLabel} Metabolic Strength: Hinge and Pull`,
    description:
      'A compact strength session for body composition, posterior chain development, and climbing carryover. It keeps the week broad without turning every day into the same full-body circuit.',
    difficulty: phase === 4 ? 'intermediate' : 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: phase === 4 ? 190 : 235,
    calorieRange: phase === 4 ? { low: 160, high: 220 } : { low: 205, high: 275 },
    focusAreas: ['strength', 'body composition', 'upper body', 'lower body', 'core'],
    muscleGroupsTargeted: ['forearms', 'back', 'lats', 'hamstrings', 'glutes', 'chest', 'quads', 'core'],
    warmUp: strengthWarmUp('monday', phase),
    circuits: [
      {
        name: 'Finger and Hinge Primer',
        rounds,
        restBetweenRounds: phase === 4 ? 75 : 60,
        restBetweenExercises: 15,
        exercises: [
          fingerByPhase[phase],
          ...hingeByPhase[phase],
          ex(
            'Hollow Body Hold',
            40,
            'Press low back toward the floor and hold a shape you can own. Bend knees if the back arches.',
            ['core', 'hip flexors'],
            ['Yoga Mat']
          ),
        ],
      },
      {
        name: 'Rings, Legs, and Core',
        rounds: phase === 4 ? 2 : 3,
        restBetweenRounds: phase === 4 ? 75 : 60,
        restBetweenExercises: 12,
        exercises: ringCircuitExercises,
      },
    ],
    coolDown: strengthCoolDown('monday', phase),
    partingWords:
      'You gave the week a precise opening signal: fingers, back, hinge, push, legs, and core all got useful work. That is the kind of deliberate volume that compounds without wasting time.',
  });
}

function tuesdayStrength(date: string, phase: Phase): ProgrammedWorkout {
  const phaseLabel = PHASE_LABELS[phase];
  const shoulderExercise =
    phase === 1
      ? ex('Pike Handstand Pushups', 35, 'Use a high-hip pike and press the floor away. Keep reps smooth.', ['shoulders', 'triceps', 'upper chest'], ['Yoga Mat'], { targetReps: 8 })
      : phase === 2
        ? ex('Wall Handstand Pushup Negatives', 35, 'Kick to the wall, lower under control, and come down before fatigue changes the line.', ['shoulders', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 4 })
        : phase === 3
          ? ex('Dumbbell Push Press', 40, 'Use a shallow dip and crisp drive, then control the dumbbells back down. This keeps the press powerful without another squat exposure.', ['shoulders', 'triceps', 'core'], ['Dumbbells'], { targetReps: 8 })
          : phase === 4
            ? ex('Half-Kneeling Band Press - Alternating', 45, 'Press a light band forward from half kneeling, alternating sides with control.', ['chest', 'shoulders', 'core'], ['Resistance Bands'], { targetReps: 12 })
            : ex('Strict Handstand Pushup Practice', 35, 'Use the hardest clean variation available today, stopping with perfect control.', ['shoulders', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 5 });

  return programmedWorkout({
    id: `program-2026-07-${phase}-tuesday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: `${phaseLabel} Tuesday: quad-dominant legs, shoulder strength, and antagonist balance after Monday's hinge emphasis.`,
    name: `${phaseLabel} Strength: Squat, Press, and Scapula`,
    description:
      'This session moves stress away from heavy finger work and into knees, shoulders, scapular balance, and trunk control. It preserves muscle while giving the posterior chain a different job than Monday.',
    difficulty: phase === 4 ? 'intermediate' : 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: phase === 4 ? 180 : 225,
    calorieRange: phase === 4 ? { low: 150, high: 215 } : { low: 195, high: 265 },
    focusAreas: ['strength', 'lower body', 'upper body', 'core', 'mobility'],
    muscleGroupsTargeted: ['quads', 'glutes', 'shoulders', 'chest', 'upper back', 'core', 'obliques'],
    warmUp: strengthWarmUp('tuesday', phase),
    circuits: [
      {
        name: 'Squat and Press Block',
        rounds: phase === 4 ? 2 : 3,
        restBetweenRounds: phase === 4 ? 75 : 60,
        restBetweenExercises: 12,
        exercises: [
          ...tuesdayLowerByPhase[phase],
          shoulderExercise,
          ex(
            'Ring Face Pulls',
            40,
            'Pull rings toward the face with elbows high. Pause and feel the rear delts and mid-back.',
            ['upper back', 'rear delts', 'rotator cuff'],
            ['Gymnastic Rings'],
            { targetReps: 12 }
          ),
          ex(
            'Dead Bug with Reach',
            40,
            'Move opposite arm and leg slowly while keeping the ribs heavy and low back quiet.',
            ['core', 'hip flexors'],
            ['Yoga Mat']
          ),
        ],
      },
      {
        name: 'Control Finisher',
        rounds: 2,
        restBetweenRounds: 60,
        restBetweenExercises: 12,
        exercises: [
          ex(
            phase === 4 ? 'Skin the Cat Mobility' : 'Skin the Cat Progression',
            45,
            'Move through the rings slowly and use only the range that feels controlled.',
            ['shoulders', 'back', 'core'],
            ['Gymnastic Rings']
          ),
          ...(phase === 5
            ? [
                ex(
                  'Side Plank',
                  60,
                  'Start on the left, stack shoulders and hips, and press the floor away. Switch to the right side halfway and keep breathing.',
                  ['obliques', 'shoulders', 'glutes'],
                  ['Yoga Mat'],
                  { switchSides: true }
                ),
              ]
            : [
                ex(
                  'Side Plank - Right',
                  30,
                  'Stack shoulders and hips, press the floor away, and breathe.',
                  ['obliques', 'shoulders', 'glutes'],
                  ['Yoga Mat']
                ),
                ex(
                  'Side Plank - Left',
                  30,
                  'Match the right side and avoid letting hips roll open.',
                  ['obliques', 'shoulders', 'glutes'],
                  ['Yoga Mat']
                ),
              ]),
          ex(
            'Band Pull-Aparts',
            40,
            'Keep arms mostly straight and pull the band to the chest with shoulder blades moving cleanly.',
            ['upper back', 'rear delts'],
            ['Resistance Bands'],
            { targetReps: 18 }
          ),
        ],
      },
    ],
    coolDown: strengthCoolDown('tuesday', phase),
    partingWords:
      'That was useful strength without piling more of the exact same stress onto yesterday. Your knees, shoulders, trunk, and scapular control all got a clean signal.',
  });
}

function wednesdayClimbingWarmup(date: string, phase: Phase): ProgrammedWorkout {
  const phaseLabel = PHASE_LABELS[phase];

  return programmedWorkout({
    id: `program-2026-07-${phase}-wednesday-climb-warmup-${date}`,
    date,
    slot: 'Warm-up',
    priority: 1,
    coachNotes: `${phaseLabel} Wednesday: a short climbing primer before the real session. Keep it easy enough that the wall gets your best effort.`,
    name: `${phaseLabel} Climbing Warm-up`,
    description:
      'A shoulder, finger, hip, and trunk activation stack for climbing days. It is designed to prepare movement quality rather than create fatigue.',
    difficulty: 'intermediate',
    targetDurationMinutes: 8,
    estimatedCalories: 45,
    calorieRange: { low: 30, high: 60 },
    focusAreas: ['mobility', 'sports performance', 'upper body', 'core'],
    muscleGroupsTargeted: ['forearms', 'shoulders', 'back', 'lats', 'hips', 'core'],
    warmUp: climbingWarmUp(phase),
    circuits: [],
    coolDown: [],
    restBetweenCircuits: 0,
    partingWords:
      'You are warm, organized, and ready to climb. Save the hard effort for the wall and keep the first routes smooth.',
  });
}

function wednesdaySnack(date: string, phase: Phase): ProgrammedWorkout {
  const phaseLabel = PHASE_LABELS[phase];

  return programmedWorkout({
    id: `program-2026-07-${phase}-wednesday-snack-${date}`,
    date,
    slot: 'Snack',
    priority: 2,
    coachNotes: `${phaseLabel} Wednesday snack: antagonist and mobility work that complements climbing without stealing recovery.`,
    name: `${phaseLabel} Antagonist Snack`,
    description:
      'A small mid-day stack for the muscles climbing underloads: pushing, rotator cuff, trunk extension control, and hips. It should feel like maintenance, not another main workout.',
    difficulty: 'intermediate',
    targetDurationMinutes: 10,
    estimatedCalories: 55,
    calorieRange: { low: 40, high: 75 },
    focusAreas: ['mobility', 'upper body', 'core', 'recovery'],
    muscleGroupsTargeted: ['chest', 'triceps', 'rear delts', 'rotator cuff', 'core', 'hips'],
    warmUp: [],
    circuits: [
      {
        name: 'Antagonist Mini-Circuit',
        rounds: phase === 4 ? 1 : 2,
        restBetweenRounds: 30,
        restBetweenExercises: 8,
        exercises: [
          ex(
            phase === 2 ? 'Ring Support Hold' : 'Ring Pushup Easy Tempo',
            phase === 2 ? 35 : 40,
            phase === 2
              ? 'Hold the top of the rings with shoulders down and elbows locked. Keep it clean and stop early if shaky.'
              : 'Move slowly and keep elbows about 45 degrees from the body.',
            ['chest', 'triceps', 'shoulders', 'core'],
            ['Gymnastic Rings']
          ),
          ...(phase === 5
            ? [
                ex(
                  'Band External Rotation',
                  60,
                  'Start on the left with the elbow pinned near the ribs. Switch to the right side halfway and keep every rep small and controlled.',
                  ['rotator cuff', 'shoulders'],
                  ['Resistance Bands'],
                  { switchSides: true }
                ),
              ]
            : [
                ex(
                  'Band External Rotation - Right',
                  30,
                  'Pin the elbow near the ribs and rotate the hand away slowly.',
                  ['rotator cuff', 'shoulders'],
                  ['Resistance Bands'],
                  { targetReps: 12 }
                ),
                ex(
                  'Band External Rotation - Left',
                  30,
                  'Match the right side with small, controlled reps.',
                  ['rotator cuff', 'shoulders'],
                  ['Resistance Bands'],
                  { targetReps: 12 }
                ),
              ]),
          ex(
            'Reverse Plank',
            35,
            'Open the chest, squeeze glutes, and keep the neck long.',
            ['glutes', 'hamstrings', 'chest', 'shoulders'],
            ['Yoga Mat']
          ),
          ex(
            'Yoga Wheel Chest Opener',
            45,
            'Settle onto the wheel and breathe into the front of the ribs.',
            ['chest', 'thoracic spine'],
            ['Yoga wheel']
          ),
        ],
      },
    ],
    coolDown: [],
    restBetweenCircuits: 0,
    partingWords:
      'That little dose keeps the shoulders balanced and the hips moving. Small maintenance sessions are part of staying climb-ready.',
  });
}

function thursdayCardio(date: string, phase: Phase): ProgrammedWorkout {
  const phaseLabel = PHASE_LABELS[phase];
  const zoneTwoDuration = phase === 4 ? 1800 : 2100;

  return programmedWorkout({
    id: `program-2026-07-${phase}-thursday-cardio-${date}`,
    date,
    slot: 'Cardio',
    priority: 1,
    coachNotes: `${phaseLabel} Thursday: default to steady road-bike Zone 2 for LDL, body composition, and aerobic base. Hit Record Ride and let GPS log it.`,
    name: `${phaseLabel} Zone 2 Road Ride`,
    activityType: 'ride',
    description:
      'A steady road-bike Zone 2 session for aerobic health, LDL support, and body composition. Keep the pace conversational and boring in the best possible way.',
    difficulty: 'intermediate',
    targetDurationMinutes: 45,
    estimatedCalories: phase === 4 ? 300 : 380,
    calorieRange: phase === 4 ? { low: 240, high: 360 } : { low: 310, high: 460 },
    focusAreas: ['cardio', 'endurance', 'longevity', 'body composition'],
    muscleGroupsTargeted: ['quads', 'hamstrings', 'glutes', 'calves', 'core', 'hip flexors'],
    warmUp: [
      ex('Easy Spin Ramp',
        300,
        'Start with a very easy cadence and gradually settle into a smooth rhythm. Keep breathing calm and nasal if possible.',
        ['quads', 'hamstrings', 'glutes', 'calves'],
        ['Road Bike']
      ),
    ],
    circuits: [
      {
        name: 'Zone 2 Block',
        rounds: 1,
        restBetweenRounds: 0,
        restBetweenExercises: 0,
        exercises: [
          ex(
            'Road Bike Zone 2',
            zoneTwoDuration,
            'Ride at a conversational effort, roughly RPE 4-5. You should feel like you could keep going, with steady cadence and no surges.',
            ['quads', 'hamstrings', 'glutes', 'calves', 'cardiovascular system'],
            ['Road Bike']
          ),
        ],
      },
    ],
    coolDown: cardioCoolDown(phase),
    restBetweenCircuits: 60,
    partingWords:
      'That was the kind of quiet aerobic work that pays rent: heart health, metabolic fitness, recovery capacity, and body composition all get a useful signal.',
  });
}

function thursdayHealthSnack(date: string, phase: Phase): ProgrammedWorkout {
  const phaseLabel = PHASE_LABELS[phase];
  const intervalExercise =
    phase === 4
      ? ex('Brisk Walk or Easy Rope', 45, 'Move easily and keep this restorative.', ['calves', 'quads', 'cardiovascular system'], ['Jump Rope'])
      : ex('Jump Rope Pickup', 30, 'Do a short, crisp pickup. Stop before it feels like a workout.', ['calves', 'shoulders', 'core'], ['Jump Rope']);

  return programmedWorkout({
    id: `program-2026-07-${phase}-thursday-health-snack-${date}`,
    date,
    slot: 'Snack',
    priority: 2,
    coachNotes: `${phaseLabel} Thursday optional: mobility plus a tiny conditioning touch if you want more movement volume.`,
    name: `${phaseLabel} Mobility and Pickup Snack`,
    description:
      'A short add-on for mobility, posture, and a small optional conditioning touch. Use this when you want more health-oriented movement without compromising recovery.',
    difficulty: 'beginner',
    targetDurationMinutes: 12,
    estimatedCalories: phase === 4 ? 35 : 55,
    calorieRange: phase === 4 ? { low: 25, high: 50 } : { low: 40, high: 80 },
    focusAreas: ['mobility', 'cardio', 'recovery', 'longevity'],
    muscleGroupsTargeted: ['hips', 'thoracic spine', 'calves', 'shoulders', 'core'],
    warmUp: [],
    circuits: [
      {
        name: 'Health Snack',
        rounds: 2,
        restBetweenRounds: 20,
        restBetweenExercises: 8,
        exercises: [
          ex('Yoga Wheel Thoracic Opener', 45, 'Settle over the wheel and breathe into the front of the ribs.', ['thoracic spine', 'chest'], ['Yoga wheel']),
          ex('Deep Squat Pry', 45, 'Sit into a comfortable squat and gently shift side to side.', ['hips', 'adductors', 'quads'], ['Yoga Mat']),
          intervalExercise,
          ex('Dead Bug Breathing', 45, 'Slow reps with a full exhale and quiet low back.', ['core', 'diaphragm'], ['Yoga Mat']),
        ],
      },
    ],
    coolDown: [],
    restBetweenCircuits: 0,
    partingWords:
      'Good extra movement. These small mobility and conditioning doses make the bigger health goal easier to sustain.',
  });
}

function fridayStrength(date: string, phase: Phase): ProgrammedWorkout {
  const phaseLabel = PHASE_LABELS[phase];
  const rounds = phase === 4 ? 2 : 3;
  const fridayPush =
    phase === 1
      ? ex('Ring Dips', 40, 'Smooth reps with rings quiet. Stop before the shoulder position degrades.', ['chest', 'triceps', 'shoulders'], ['Gymnastic Rings'], { targetReps: 8 })
      : phase === 3
        ? ex('Feet-Elevated Ring Pushups', 40, 'Set the rings low, elevate feet only if shoulders stay happy, and keep a rigid plank line.', ['chest', 'triceps', 'shoulders', 'core'], ['Gymnastic Rings'], { targetReps: 10 })
        : chestByPhase[phase];

  return programmedWorkout({
    id: `program-2026-07-${phase}-friday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: `${phaseLabel} Friday: a second strength exposure with different angles and density from Monday and Tuesday.`,
    name: `${phaseLabel} Strength Density and Core Lock`,
    description:
      'This closes the strength week with rings, vertical pulling, hinge or glute work, and trunk stiffness. It is broad enough for health and lean-mass retention, with useful climbing carryover.',
    difficulty: phase === 4 ? 'intermediate' : 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: phase === 4 ? 185 : 240,
    calorieRange: phase === 4 ? { low: 155, high: 220 } : { low: 205, high: 285 },
    focusAreas: ['strength', 'body composition', 'upper body', 'posterior chain', 'core'],
    muscleGroupsTargeted: ['chest', 'lats', 'back', 'forearms', 'glutes', 'hamstrings', 'shoulders', 'core'],
    warmUp: strengthWarmUp('friday', phase),
    circuits: [
      {
        name: 'Power Pull and Push',
        rounds,
        restBetweenRounds: phase === 4 ? 75 : 60,
        restBetweenExercises: 15,
        exercises: [
          phase === 1 || phase === 4 ? pullByPhase[phase] : fingerByPhase[phase],
          fridayPush,
          ex(
            phase === 3 ? 'Typewriter Pull-ups' : 'Ring Archer Rows',
            40,
            phase === 3
              ? 'Pull up and shift side to side under control. Use fewer reps rather than losing position.'
              : 'Row toward one ring, return, then alternate sides with a rigid body line.',
            ['lats', 'back', 'biceps', 'core'],
            phase === 3 ? ['Pull-up Bar'] : ['Gymnastic Rings'],
            { targetReps: phase === 3 ? 5 : 8 }
          ),
          ex(
            'Ring Knee Tuck',
            35,
            'Support on the rings and tuck knees toward the chest without swinging.',
            ['core', 'hip flexors', 'shoulders'],
            ['Gymnastic Rings'],
            { targetReps: 8 }
          ),
        ],
      },
      {
        name: 'Posterior Chain and Trunk',
        rounds,
        restBetweenRounds: 60,
        restBetweenExercises: 12,
        exercises: [
          ...fridayPosteriorByPhase[phase],
          ex(
            phase === 2 ? 'Weighted Vest Bear Crawl' : 'Bear Crawl Shoulder Tap',
            40,
            'Move slowly with quiet hips. Use the vest only if the crawl stays clean.',
            ['core', 'shoulders', 'quads'],
            phase === 2 ? ['Weight Vest', 'Yoga Mat'] : ['Yoga Mat']
          ),
          ex(
            'Reverse Nordic Lean',
            35,
            'Keep hips extended and lean back only as far as knees tolerate comfortably.',
            ['quads', 'hip flexors', 'core'],
            ['Yoga Mat'],
            { targetReps: 6 }
          ),
        ],
      },
    ],
    coolDown: strengthCoolDown('friday', phase),
    partingWords:
      'Strong finish. You touched power, tendon capacity, posterior chain, and trunk stiffness without just replaying the same workout again.',
  });
}

function saturdaySnack(date: string, phase: Phase): ProgrammedWorkout {
  const phaseLabel = PHASE_LABELS[phase];
  const isMobility = phase === 4;

  return programmedWorkout({
    id: `program-2026-07-${phase}-saturday-snack-${date}`,
    date,
    slot: 'Snack',
    priority: 1,
    coachNotes: `${phaseLabel} Saturday: optional 10-minute movement snack. Keep it fun and leave fresher than you started.`,
    name: isMobility ? `${phaseLabel} Rest-Day Mobility Snack` : `${phaseLabel} Rest-Day Rope Snack`,
    description:
      'A small rest-day session to keep consistency alive without turning Saturday into a training day. Do it easy, or skip it if recovery is calling louder.',
    difficulty: 'beginner',
    targetDurationMinutes: 10,
    estimatedCalories: isMobility ? 35 : 70,
    calorieRange: isMobility ? { low: 25, high: 50 } : { low: 50, high: 95 },
    focusAreas: isMobility ? ['mobility', 'recovery'] : ['cardio', 'mobility', 'coordination'],
    muscleGroupsTargeted: ['calves', 'hips', 'shoulders', 'core'],
    warmUp: [],
    circuits: [
      {
        name: 'Movement Snack',
        rounds: 2,
        restBetweenRounds: 20,
        restBetweenExercises: 5,
        exercises: isMobility
          ? [
              ex('Yoga Wheel Thoracic Opener', 45, 'Relax over the wheel and breathe slowly.', ['thoracic spine', 'chest'], ['Yoga wheel']),
              ex('Deep Squat Pry', 45, 'Sit into a squat and gently shift side to side.', ['hips', 'adductors', 'quads'], ['Yoga Mat']),
              ex('Band Dislocates Easy', 45, 'Use a wide grip and stay relaxed.', ['shoulders', 'chest'], ['Resistance Bands']),
              ex('Dead Bug Breathing', 45, 'Slow reps with a full exhale.', ['core'], ['Yoga Mat']),
            ]
          : [
              ex('Jump Rope Boxer Step', 45, 'Light rhythm, easy shoulders, relaxed jaw.', ['calves', 'shoulders'], ['Jump Rope']),
              ex('Animal Flow Ape Reach', 45, 'Shift into a squat and reach across the body.', ['hips', 'thoracic spine', 'core'], ['Yoga Mat']),
              ex('Fast Feet In Place', 30, 'Quick feet with low impact and soft knees.', ['calves', 'quads', 'core']),
              ex('Yoga Wheel Chest Opener', 45, 'Open the chest and breathe slowly.', ['chest', 'thoracic spine'], ['Yoga wheel']),
            ],
      },
    ],
    coolDown: [],
    restBetweenCircuits: 0,
    partingWords:
      'Tiny session, useful signal. You kept the body moving without spending recovery you need for the next climb.',
  });
}

function sundayClimbingWarmup(date: string, phase: Phase): ProgrammedWorkout {
  const phaseLabel = PHASE_LABELS[phase];

  return programmedWorkout({
    id: `program-2026-07-${phase}-sunday-climb-warmup-${date}`,
    date,
    slot: 'Warm-up',
    priority: 1,
    coachNotes: `${phaseLabel} Sunday: longer climbing day primer. Stay conservative so the session itself can be high quality.`,
    name: `${phaseLabel} Long Climb Warm-up`,
    description:
      'A slightly longer climbing-day warm-up that opens shoulders and hips, primes grip, and turns on trunk tension before a longer wall session.',
    difficulty: 'intermediate',
    targetDurationMinutes: 9,
    estimatedCalories: 55,
    calorieRange: { low: 40, high: 75 },
    focusAreas: ['mobility', 'sports performance', 'upper body', 'core'],
    muscleGroupsTargeted: ['forearms', 'shoulders', 'lats', 'back', 'hips', 'core', 'glutes'],
    warmUp: [
      ...climbingWarmUp(phase, 'long'),
      ex(
        phase === 4 ? 'Easy Ring Row' : 'Explosive Ring Row Primer',
        45,
        phase === 4
          ? 'Row gently and focus on shoulder blade motion.'
          : 'Do crisp ring rows with a fast pull and slow lower. Keep reps low and sharp.',
        ['back', 'rear delts', 'biceps'],
        ['Gymnastic Rings'],
        { targetReps: phase === 4 ? 8 : 6 }
      ),
    ],
    circuits: [],
    coolDown: [],
    restBetweenCircuits: 0,
    partingWords:
      'You are warm without being cooked. Go climb with patience, precision, and enough restraint to finish strong.',
  });
}

function sundayMobility(date: string, phase: Phase): ProgrammedWorkout {
  const phaseLabel = PHASE_LABELS[phase];

  return programmedWorkout({
    id: `program-2026-07-${phase}-sunday-mobility-${date}`,
    date,
    slot: 'Mobility',
    priority: 2,
    coachNotes: `${phaseLabel} Sunday optional: post-climb shoulder, lat, hip, and forearm downshift.`,
    name: `${phaseLabel} Post-Climb Downshift`,
    description:
      'A quiet optional reset for after climbing. It focuses on the tissues that tend to get tight: lats, chest, forearms, hip flexors, and the thoracic spine.',
    difficulty: 'beginner',
    targetDurationMinutes: 12,
    estimatedCalories: 35,
    calorieRange: { low: 25, high: 50 },
    focusAreas: ['mobility', 'recovery', 'flexibility'],
    muscleGroupsTargeted: ['forearms', 'lats', 'chest', 'hip flexors', 'glutes', 'thoracic spine'],
    warmUp: [],
    circuits: [
      {
        name: 'Post-Climb Reset',
        rounds: 1,
        restBetweenRounds: 0,
        restBetweenExercises: 5,
        exercises: [
          ex('Forearm Flexor Stretch - Right', 45, 'Extend the right arm and gently stretch the palm and fingers back.', ['forearms']),
          ex('Forearm Flexor Stretch - Left', 45, 'Repeat on the left with gentle pressure only.', ['forearms']),
          ex('Lat Prayer Stretch', 60, 'Sink hips back and breathe into the side ribs.', ['lats', 'shoulders'], ['Yoga Mat']),
          ex('Supported Heart Opener', 60, 'Use the yoga wheel or mat to open the chest comfortably.', ['chest', 'thoracic spine'], ['Yoga wheel']),
          ex('Pigeon Pose - Right', 60, 'Set the front shin at a comfortable angle and breathe.', ['glutes', 'hips'], ['Yoga Mat']),
          ex('Pigeon Pose - Left', 60, 'Match the right side and stay relaxed.', ['glutes', 'hips'], ['Yoga Mat']),
          ex('Supine Twist - Right', 45, 'Let the right knee cross the body and keep shoulders heavy.', ['back', 'obliques'], ['Yoga Mat']),
          ex('Supine Twist - Left', 45, 'Repeat left and slow the breath down.', ['back', 'obliques'], ['Yoga Mat']),
        ],
      },
    ],
    coolDown: [],
    restBetweenCircuits: 0,
    partingWords:
      'Good downshift. Recovery work is not filler; it is what lets the next high-quality session happen.',
  });
}

function travelDriveReset(date: string, direction: 'Departure' | 'Return'): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-07-travel-${date}-drive-reset`,
    date,
    slot: 'Mobility',
    priority: 1,
    coachNotes: `${direction} driving day: keep the streak alive with joint nutrition, hips, calves, T-spine, and easy circulation.`,
    name: `${direction} Drive-Day Reset`,
    description:
      'A compact travel-day decompression session for long car time. It is deliberately easy: move blood, open hips, and undo sitting without pretending this is a full training day.',
    difficulty: 'beginner',
    targetDurationMinutes: 14,
    estimatedCalories: 45,
    calorieRange: { low: 30, high: 65 },
    focusAreas: ['mobility', 'recovery', 'longevity'],
    muscleGroupsTargeted: ['hips', 'calves', 'thoracic spine', 'shoulders', 'core'],
    equipmentSetUsed: 'Bodyweight Travel',
    warmUp: [],
    circuits: [
      {
        name: 'Car-Seat Antidote',
        rounds: 2,
        restBetweenRounds: 15,
        restBetweenExercises: 5,
        exercises: [
          ex(
            'Walk or March Ramp',
            45,
            'Walk around the lot, march in place, or use quiet fast feet until the legs feel awake.',
            ['calves', 'quads', 'cardiovascular system']
          ),
          ex(
            'Standing Hip CARs',
            40,
            'Draw slow circles with one knee, switching sides halfway. Hold a wall or car door lightly if useful.',
            ['hips', 'glutes', 'core']
          ),
          ex(
            'Standing Lunge Hip Flexor Reach - Right',
            35,
            'Step the right leg back, squeeze the right glute, and reach overhead without arching.',
            ['hip flexors', 'quads', 'lats']
          ),
          ex(
            'Standing Lunge Hip Flexor Reach - Left',
            35,
            'Match the left side with a long exhale and easy range.',
            ['hip flexors', 'quads', 'lats']
          ),
          ex(
            'Mini Band Pull-Aparts or Wall Angels',
            40,
            'Use the mini band if it is handy; otherwise slide arms on a wall and keep ribs quiet.',
            ['upper back', 'rear delts', 'shoulders'],
            ['Mini Bands']
          ),
          ex(
            'Deep Squat Breathing',
            45,
            'Sit into a comfortable squat, shift slightly side to side, and take slow nasal breaths.',
            ['hips', 'adductors', 'ankles', 'diaphragm']
          ),
        ],
      },
    ],
    coolDown: [
      ex('Box Breathing Downshift', 60, 'Use an even inhale, hold, exhale, and hold to leave the session calmer.', ['diaphragm', 'nervous system']),
    ],
    restBetweenCircuits: 0,
    partingWords:
      'That is the right dose for a drive day. You gave the body a reason to feel less folded up without spending tomorrow.',
  });
}

function travelHotelGymMain(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-07-travel-${date}-hotel-gym-main`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes:
      'Travel Friday: use the hotel gym for low-friction aerobic work, then add enough bodyweight strength to feel normal again after the drive.',
    name: 'Travel Hotel Gym Reset',
    description:
      'A hotel-friendly reset that prioritizes Zone 2, posture, and simple strength after car time. Use any cardio machine available and keep the strength block clean rather than heroic.',
    difficulty: 'intermediate',
    targetDurationMinutes: 30,
    estimatedCalories: 220,
    calorieRange: { low: 170, high: 280 },
    focusAreas: ['cardio', 'body composition', 'mobility', 'strength'],
    muscleGroupsTargeted: ['quads', 'glutes', 'calves', 'chest', 'upper back', 'core', 'hips'],
    equipmentSetUsed: 'Hotel Gym + Travel Kit',
    warmUp: [
      ex(
        'Jump Rope Easy Bounce',
        45,
        'Use the rope if there is a good spot. If not, substitute quiet fast feet or a treadmill walk.',
        ['calves', 'shoulders', 'core'],
        ['Jump Rope']
      ),
      ex(
        'Hotel Cardio Ramp',
        180,
        'Start very easy and gradually settle into a conversational rhythm on the treadmill, bike, elliptical, or rower.',
        ['cardiovascular system', 'quads', 'glutes', 'calves'],
        ['Hotel Cardio Machine']
      ),
    ],
    circuits: [
      {
        name: 'Zone 2 Travel Block',
        rounds: 1,
        restBetweenRounds: 0,
        restBetweenExercises: 0,
        exercises: [
          ex(
            'Hotel Cardio Zone 2',
            900,
            'Stay at RPE 4-5: conversational, smooth, and boring in the best way. No intervals today.',
            ['cardiovascular system', 'quads', 'glutes', 'calves'],
            ['Hotel Cardio Machine']
          ),
        ],
      },
      {
        name: 'Post-Drive Strength Reset',
        rounds: 2,
        restBetweenRounds: 30,
        restBetweenExercises: 12,
        exercises: [
          ex(
            'Incline Pushups',
            40,
            'Hands on a bench or bed edge if needed. Keep shoulders down and stop before form changes.',
            ['chest', 'triceps', 'shoulders', 'core'],
            [],
            { targetReps: 12 }
          ),
          ex(
            'Walking Lunge Alternating',
            45,
            'Take controlled steps with a tall chest and quiet knees. Keep it like movement quality, not a sufferfest.',
            ['quads', 'glutes', 'hamstrings', 'core'],
            [],
            { targetReps: 12 }
          ),
          ex(
            'Mini Band Seated Row',
            45,
            'Loop the mini band around the feet, sit tall, and row elbows back with a one-count squeeze.',
            ['upper back', 'lats', 'rear delts'],
            ['Mini Bands'],
            { targetReps: 15 }
          ),
          ex(
            'Dead Bug Reach',
            40,
            'Reach long through opposite arm and leg while keeping the low back quiet.',
            ['core', 'hip flexors'],
            ['Yoga Mat']
          ),
        ],
      },
    ],
    coolDown: [
      ex(
        'Half-Kneeling Hip Flexor Rock - Right',
        45,
        'Tuck the pelvis gently and rock forward and back without pinching.',
        ['hip flexors', 'quads'],
        ['Yoga Mat']
      ),
      ex(
        'Half-Kneeling Hip Flexor Rock - Left',
        45,
        'Match the left side and keep the ribs stacked.',
        ['hip flexors', 'quads'],
        ['Yoga Mat']
      ),
      ex(
        'Thoracic Open Book - Right',
        45,
        'Rotate open with a long exhale and keep hips stacked.',
        ['thoracic spine', 'chest'],
        ['Yoga Mat']
      ),
      ex(
        'Thoracic Open Book - Left',
        45,
        'Repeat left and let the breath slow down.',
        ['thoracic spine', 'chest'],
        ['Yoga Mat']
      ),
    ],
    restBetweenCircuits: 45,
    partingWords:
      'Perfect travel dose: enough aerobic work to support the health goal, enough strength to feel like yourself, and no equipment drama.',
  });
}

function lakeRopePrimalMain(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-07-travel-${date}-rope-primal-main`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes:
      'Lake house Saturday: reintroduce training with rope rhythm and ground-based patterns instead of trying to replace the home gym.',
    name: 'Lake House Rope and Primal Flow',
    description:
      'A fun travel session built around jump rope, animal-flow patterns, hips, shoulders, and trunk control. This starts the lake-house block with athletic movement instead of repetitive calisthenics.',
    difficulty: 'intermediate',
    targetDurationMinutes: 30,
    estimatedCalories: 220,
    calorieRange: { low: 175, high: 280 },
    focusAreas: ['cardio', 'mobility', 'coordination', 'core'],
    muscleGroupsTargeted: ['calves', 'hips', 'quads', 'shoulders', 'chest', 'core', 'glutes'],
    equipmentSetUsed: 'Travel Kit',
    warmUp: [
      ex('Jump Rope Boxer Step', 60, 'Relax the shoulders and find an easy rhythm before the ground work.', ['calves', 'shoulders', 'core'], ['Jump Rope']),
      ex('Wrist Rocks and Palm Lifts', 45, 'Rock gently over the hands, then lift the palms with fingers planted.', ['wrists', 'forearms', 'shoulders'], ['Yoga Mat']),
      ex('Ape Reach Prep', 45, 'Sit into a squat and reach one arm across the body, alternating sides smoothly.', ['hips', 'thoracic spine', 'core'], ['Yoga Mat']),
      ex('Scap Pushup Wave', 40, 'Move only through the shoulder blades, then add a small spine wave if it feels good.', ['serratus', 'upper back', 'shoulders'], ['Yoga Mat']),
    ],
    circuits: [
      {
        name: 'Rope and Ground Flow',
        rounds: 3,
        restBetweenRounds: 40,
        restBetweenExercises: 10,
        exercises: [
          ex('Jump Rope Easy Cruise', 60, 'Stay smooth and aerobic. If calves feel cooked, switch to fast feet.', ['calves', 'cardiovascular system', 'shoulders'], ['Jump Rope']),
          ex('Ape Reach to Lateral Shift', 45, 'Move side to side from a squat and reach across the body with control.', ['hips', 'adductors', 'thoracic spine'], ['Yoga Mat']),
          ex('Frogger Step-Through', 40, 'Step or lightly hop feet outside the hands, then step one foot through to rotate.', ['hips', 'quads', 'core', 'shoulders'], ['Yoga Mat']),
          ex('Side Kick-Through', 35, 'From a beast position, kick one leg through and rotate the torso. Keep it crisp, not rushed.', ['core', 'shoulders', 'obliques'], ['Yoga Mat']),
          ex('Prone Swimmer', 40, 'Lie face down and sweep arms from overhead to hips without shrugging.', ['upper back', 'shoulders', 'thoracic spine'], ['Yoga Mat']),
        ],
      },
      {
        name: 'Trunk Finish',
        rounds: 2,
        restBetweenRounds: 25,
        restBetweenExercises: 8,
        exercises: [
          ex('Quadruped Knee Hover Breath', 35, 'Hover knees one inch and breathe slowly without hips drifting.', ['core', 'quads', 'shoulders'], ['Yoga Mat']),
          ex('Cross-Body Mountain Climber Slow', 40, 'Drive knee toward opposite elbow with quiet hips and controlled tempo.', ['core', 'hip flexors', 'shoulders'], ['Yoga Mat']),
        ],
      },
    ],
    coolDown: [
      ex('90/90 Hip Breathing', 60, 'Settle into 90/90 and breathe into the outside hip, switching sides halfway.', ['hips', 'glutes'], ['Yoga Mat']),
      ex('Child Pose Lat Reach', 60, 'Reach one hand forward and one hand across to open the lats and ribs.', ['lats', 'thoracic spine'], ['Yoga Mat']),
      ex('Calf Wall Stretch - Alternating', 60, 'Alternate sides and keep the pressure easy after rope work.', ['calves', 'ankles']),
    ],
    partingWords:
      'That is exactly the travel-training mood: athletic, light on logistics, and still useful for health and movement quality.',
  });
}

function lakeMobilityFlowMain(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-07-travel-${date}-mobility-flow-main`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes:
      'Travel Sunday: no climbing today, so use the slot for tissue quality, breath, hips, shoulders, and low-intensity trunk work.',
    name: 'Lake House Mobility Flow and Core',
    description:
      'A non-climbing Sunday session that keeps the body moving without pretending you need another hard workout. It uses animal-flow transitions, hip work, and quiet core control.',
    difficulty: 'beginner',
    targetDurationMinutes: 28,
    estimatedCalories: 135,
    calorieRange: { low: 100, high: 175 },
    focusAreas: ['mobility', 'recovery', 'core', 'longevity'],
    muscleGroupsTargeted: ['hips', 'shoulders', 'thoracic spine', 'glutes', 'core', 'wrists'],
    equipmentSetUsed: 'Travel Kit',
    warmUp: [
      ex('Jump Rope Easy Bounce', 45, 'Use this as a temperature ramp only. Keep it very easy.', ['calves', 'shoulders', 'core'], ['Jump Rope']),
      ex('Spinal Wave to Child Pose', 50, 'Move through cat-cow, then sit back into child pose and breathe.', ['spine', 'lats', 'shoulders'], ['Yoga Mat']),
      ex('Ankle Knee Circles', 45, 'Circle knees over ankles in both directions with feet planted.', ['ankles', 'calves', 'quads']),
      ex('Scapular Clock', 45, 'In a plank or quadruped position, move the shoulder blades in small controlled circles.', ['shoulders', 'serratus', 'upper back'], ['Yoga Mat']),
    ],
    circuits: [
      {
        name: 'Sunday Ground Flow',
        rounds: 3,
        restBetweenRounds: 30,
        restBetweenExercises: 8,
        exercises: [
          ex('Slow Beast to Down Dog', 45, 'Hover the knees, then press back into down dog and return with control.', ['shoulders', 'core', 'hamstrings', 'calves'], ['Yoga Mat']),
          ex('Crab Reach Alternating', 45, 'Bridge through the hips and reach one arm overhead, alternating slowly.', ['glutes', 'shoulders', 'thoracic spine', 'core'], ['Yoga Mat']),
          ex('Shinbox to Hip Extension', 45, 'Move through shinbox, then squeeze glutes into a tall hip extension.', ['hips', 'glutes', 'adductors'], ['Yoga Mat']),
          ex('Low Lizard Switch', 45, 'Step into a low lizard position, switch sides, and keep the breath calm.', ['hips', 'hamstrings', 'thoracic spine'], ['Yoga Mat']),
          ex('Mini Band Dead Bug Press', 40, 'Press gently into the band while alternating slow dead bug reps.', ['core', 'lats', 'hip flexors'], ['Mini Bands', 'Yoga Mat']),
        ],
      },
    ],
    coolDown: [
      ex('Supine Figure-4 - Right', 55, 'Breathe into the outside right hip without forcing range.', ['glutes', 'hips'], ['Yoga Mat']),
      ex('Supine Figure-4 - Left', 55, 'Match the left side and let the jaw relax.', ['glutes', 'hips'], ['Yoga Mat']),
      ex('Open-Chain Shoulder CARs', 60, 'Make slow shoulder circles in a pain-free range.', ['shoulders', 'upper back']),
      ex('Legs-Up Breathing', 90, 'Elevate legs on a couch or wall and downshift the nervous system.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords:
      'Good Sunday choice. You skipped the climbing-specific work and still banked mobility, breath, and quality movement.',
  });
}

function lakeBodyweightStrengthA(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-07-travel-${date}-bodyweight-strength-a`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes:
      'Lake house Monday: bodyweight strength with push, legs, posterior chain, rows via mini band, and trunk control.',
    name: 'Lake House Bodyweight Strength A',
    description:
      'A no-home-equipment strength session that keeps the weekly muscle-retention signal alive. It uses tempo, unilateral work, mini-band pulling, and trunk control instead of load.',
    difficulty: 'intermediate',
    targetDurationMinutes: 30,
    estimatedCalories: 210,
    calorieRange: { low: 170, high: 260 },
    focusAreas: ['strength', 'body composition', 'core', 'mobility'],
    muscleGroupsTargeted: ['chest', 'quads', 'glutes', 'hamstrings', 'upper back', 'core', 'calves'],
    equipmentSetUsed: 'Travel Kit',
    warmUp: [
      ex('Jump Rope Easy Bounce', 50, 'Stay light and elastic. Keep this below workout intensity.', ['calves', 'shoulders', 'core'], ['Jump Rope']),
      ex('Inchworm Walkout', 50, 'Walk hands to plank, pause, then walk back with soft knees.', ['hamstrings', 'core', 'shoulders'], ['Yoga Mat']),
      ex('Cossack Pry', 45, 'Shift side to side in a comfortable range and keep heels down if possible.', ['adductors', 'quads', 'hips'], ['Yoga Mat']),
      ex('Mini Band Lateral Walk', 45, 'Use a small step and keep knees tracking over toes.', ['glutes', 'hips'], ['Mini Bands']),
    ],
    circuits: [
      {
        name: 'Bodyweight Strength',
        rounds: 3,
        restBetweenRounds: 50,
        restBetweenExercises: 12,
        exercises: [
          ex('Slow Tempo Pushup', 40, 'Lower for three seconds, pause, and press cleanly. Elevate hands if needed.', ['chest', 'triceps', 'shoulders', 'core'], ['Yoga Mat'], { targetReps: 10 }),
          ex('Squat to Reverse Lunge', 45, 'Do one bodyweight squat, then step back into a reverse lunge and alternate legs.', ['quads', 'glutes', 'hamstrings', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Mini Band Seated Row Tall Posture', 45, 'Loop the band around the feet and row with a one-count squeeze.', ['upper back', 'lats', 'rear delts'], ['Mini Bands'], { targetReps: 15 }),
          ex('Glute Bridge Walkout', 40, 'Bridge up, walk heels away a few inches, then return without dropping hips.', ['hamstrings', 'glutes', 'core'], ['Yoga Mat'], { targetReps: 6 }),
          ex('Hollow Body March', 35, 'Hold a hollow position and alternate slow marches without arching.', ['core', 'hip flexors'], ['Yoga Mat']),
        ],
      },
      {
        name: 'Posture and Calves',
        rounds: 2,
        restBetweenRounds: 25,
        restBetweenExercises: 8,
        exercises: [
          ex('Prone Y-T-W', 45, 'Move through Y, T, and W positions with thumbs up and neck long.', ['upper back', 'rear delts', 'shoulders'], ['Yoga Mat']),
          ex('Side Plank Thread - Right', 35, 'Thread the top arm under the ribs, then rotate open under control.', ['obliques', 'shoulders', 'glutes'], ['Yoga Mat']),
          ex('Side Plank Thread - Left', 35, 'Match the left side and keep hips stacked.', ['obliques', 'shoulders', 'glutes'], ['Yoga Mat']),
          ex('Calf Raise Iso Ladder', 40, 'Rise up, hold briefly, lower slowly, and keep reps springy but controlled.', ['calves', 'feet'], [], { targetReps: 15 }),
        ],
      },
    ],
    coolDown: [
      ex('Kneeling Quad Stretch - Right', 45, 'Tuck pelvis and breathe into the front of the right thigh.', ['quads', 'hip flexors'], ['Yoga Mat']),
      ex('Kneeling Quad Stretch - Left', 45, 'Repeat left with the same easy pressure.', ['quads', 'hip flexors'], ['Yoga Mat']),
      ex('Thread the Needle - Alternating', 60, 'Rotate through the upper back and let shoulders settle.', ['thoracic spine', 'shoulders'], ['Yoga Mat']),
      ex('Hamstring Floss - Alternating', 60, 'Alternate legs with a soft knee and relaxed breath.', ['hamstrings', 'calves'], ['Yoga Mat']),
    ],
    partingWords:
      'That is the lake-house strength template: simple tools, real tissue signal, and enough variation to avoid grinding the same pattern every day.',
  });
}

function lakeRopeCardio(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-07-travel-${date}-rope-cardio`,
    date,
    slot: 'Cardio',
    priority: 1,
    coachNotes:
      'Lake house Tuesday: swap the usual road-bike Zone 2 idea for rope-based aerobic work and shoulder/hip maintenance.',
    name: 'Lake House Rope Cardio and Band Armor',
    description:
      'A jump-rope-forward aerobic session with enough band and mobility work to keep joints happy. Keep most intervals conversational and stop before calves get irritated.',
    difficulty: 'intermediate',
    targetDurationMinutes: 32,
    estimatedCalories: 260,
    calorieRange: { low: 205, high: 330 },
    focusAreas: ['cardio', 'coordination', 'mobility', 'longevity'],
    muscleGroupsTargeted: ['calves', 'quads', 'shoulders', 'upper back', 'hips', 'core'],
    equipmentSetUsed: 'Travel Kit',
    warmUp: [
      ex('Jump Rope Easy Bounce', 60, 'Very easy rhythm. If calves feel tight, use fast marching instead.', ['calves', 'shoulders', 'core'], ['Jump Rope']),
      ex('Ankle Pogos Low Amplitude', 35, 'Tiny elastic bounces with quiet feet and soft knees.', ['calves', 'ankles', 'feet']),
      ex('Mini Band Shoulder Halo', 45, 'Move the band around the head slowly with ribs down.', ['shoulders', 'upper back'], ['Mini Bands']),
      ex('Hip Opener Step-Back', 45, 'Step back, open the hip, and alternate sides smoothly.', ['hips', 'glutes', 'quads']),
    ],
    circuits: [
      {
        name: 'Rope Aerobic Ladder',
        rounds: 6,
        restBetweenRounds: 25,
        restBetweenExercises: 8,
        exercises: [
          ex('Jump Rope Zone 2 Cruise', 95, 'Stay relaxed and conversational. Use boxer step, bounce, or fast feet as needed.', ['calves', 'cardiovascular system', 'shoulders'], ['Jump Rope']),
          ex('Nasal Walk or March', 45, 'Walk around or march slowly until breathing settles.', ['cardiovascular system', 'calves']),
        ],
      },
      {
        name: 'Band Armor',
        rounds: 2,
        restBetweenRounds: 25,
        restBetweenExercises: 8,
        exercises: [
          ex('Mini Band Face Pull', 45, 'Pull toward eye level and rotate knuckles back slightly.', ['upper back', 'rear delts', 'rotator cuff'], ['Mini Bands'], { targetReps: 15 }),
          ex('Mini Band Monster Walk', 45, 'Step forward and back with knees tracking and hips level.', ['glutes', 'hips'], ['Mini Bands']),
          ex('Dead Bug Breathing Reset', 45, 'Slow dead bugs with full exhales and quiet ribs.', ['core', 'diaphragm'], ['Yoga Mat']),
        ],
      },
    ],
    coolDown: [
      ex('Calf Stretch - Right', 45, 'Long exhale and light pressure through the heel.', ['calves']),
      ex('Calf Stretch - Left', 45, 'Match the left side and keep the foot straight.', ['calves']),
      ex('90/90 Hip Switch Downshift', 60, 'Move between sides slowly and stay relaxed.', ['hips', 'glutes'], ['Yoga Mat']),
      ex('Supine Twist Breathing', 60, 'Alternate sides and let the rib cage soften.', ['back', 'obliques'], ['Yoga Mat']),
    ],
    restBetweenCircuits: 45,
    partingWords:
      'That scratches the cardio itch without needing the bike. Keep the calves honest and this can be a great travel staple.',
  });
}

function lakePrimalDensityMain(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-07-travel-${date}-primal-density-main`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes:
      'Lake house Wednesday: animal-flow density with different patterns from Saturday and a trunk emphasis that does not need equipment.',
    name: 'Lake House Primal Density',
    description:
      'A denser ground-movement session built around crawling, lateral travel, rotation, and trunk stiffness. It is fresh, athletic, and still compact.',
    difficulty: 'intermediate',
    targetDurationMinutes: 30,
    estimatedCalories: 230,
    calorieRange: { low: 185, high: 285 },
    focusAreas: ['conditioning', 'mobility', 'core', 'coordination'],
    muscleGroupsTargeted: ['shoulders', 'core', 'hips', 'quads', 'glutes', 'obliques'],
    equipmentSetUsed: 'Travel Kit',
    warmUp: [
      ex('Jump Rope Boxer Step', 50, 'Find rhythm, breathe through the nose if possible, and keep calves relaxed.', ['calves', 'shoulders', 'core'], ['Jump Rope']),
      ex('Wrist Rockers to Palm Lifts', 45, 'Rock forward over hands, then lift palms with fingers down.', ['wrists', 'forearms', 'shoulders'], ['Yoga Mat']),
      ex('Loaded Beast Rock', 45, 'Sit hips toward heels, hover knees, and rock forward and back quietly.', ['quads', 'core', 'shoulders'], ['Yoga Mat']),
      ex('Hip Airplane Switch', 45, 'Open and close the hip while standing, using a wall if needed.', ['glutes', 'hip stabilizers', 'core']),
      ex('Thoracic Reach-Through', 45, 'Thread one arm under, then rotate open and switch sides.', ['thoracic spine', 'shoulders'], ['Yoga Mat']),
    ],
    circuits: [
      {
        name: 'Locomotion Density',
        rounds: 3,
        restBetweenRounds: 45,
        restBetweenExercises: 10,
        exercises: [
          ex('Bear Crawl Compass', 45, 'Crawl forward, sideways, back, and sideways again with hips quiet.', ['core', 'shoulders', 'quads'], ['Yoga Mat']),
          ex('Lateral Ape Travel', 45, 'Travel side to side from a squat, planting hands softly and landing quietly.', ['hips', 'adductors', 'shoulders'], ['Yoga Mat']),
          ex('Crab Toe Touch', 40, 'Lift opposite hand and foot to touch while keeping hips from collapsing.', ['core', 'glutes', 'shoulders'], ['Yoga Mat']),
          ex('Panther Step Back', 40, 'Hover knees and step one foot back at a time with quiet hips.', ['core', 'quads', 'shoulders'], ['Yoga Mat']),
          ex('Cossack Sweep', 45, 'Shift into a side lunge and sweep hands across the floor as the torso rotates.', ['adductors', 'quads', 'thoracic spine'], ['Yoga Mat']),
        ],
      },
      {
        name: 'Trunk Control',
        rounds: 2,
        restBetweenRounds: 25,
        restBetweenExercises: 8,
        exercises: [
          ex('Plank Wave', 40, 'Move from forearm plank to a gentle pike and back without sagging.', ['core', 'shoulders', 'hamstrings'], ['Yoga Mat']),
          ex('Reverse Plank March', 40, 'Hold a reverse plank and alternate slow marches if hip position stays high.', ['glutes', 'hamstrings', 'shoulders', 'core'], ['Yoga Mat']),
          ex('Hollow-to-Arch Roll', 40, 'Roll from hollow to arch under control, scaling with bent knees as needed.', ['core', 'low back', 'glutes'], ['Yoga Mat']),
        ],
      },
    ],
    coolDown: [
      ex('Pigeon Pose - Right', 50, 'Breathe into the outside hip without forcing the knee angle.', ['glutes', 'hips'], ['Yoga Mat']),
      ex('Pigeon Pose - Left', 50, 'Match the left side and keep the breath slow.', ['glutes', 'hips'], ['Yoga Mat']),
      ex('Forearm Flexor Stretch - Alternating', 60, 'Gently stretch palm and finger lines after the ground work.', ['forearms', 'wrists']),
      ex('Crocodile Breathing', 75, 'Lie face down and breathe into the floor to downshift.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords:
      'That was the good kind of weird: coordinated, sweaty, joint-friendly, and very hard to get from standard sets and reps.',
  });
}

function lakeBodyweightStrengthB(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-07-travel-${date}-bodyweight-strength-b`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes:
      'Lake house Thursday: second bodyweight strength exposure with different angles from Monday and no climbing-specific work.',
    name: 'Lake House Bodyweight Strength B',
    description:
      'A second travel strength day using split squats, pike pressing, posterior chain, scapular work, and anti-extension core. It complements Monday without copying it.',
    difficulty: 'intermediate',
    targetDurationMinutes: 30,
    estimatedCalories: 215,
    calorieRange: { low: 175, high: 270 },
    focusAreas: ['strength', 'body composition', 'upper body', 'lower body', 'core'],
    muscleGroupsTargeted: ['quads', 'glutes', 'hamstrings', 'shoulders', 'chest', 'upper back', 'core'],
    equipmentSetUsed: 'Travel Kit',
    warmUp: [
      ex('Jump Rope Easy Bounce', 50, 'Keep it springy and light. This is just the opener.', ['calves', 'shoulders', 'core'], ['Jump Rope']),
      ex('Squat Pry to Tall Reach', 45, 'Sit into a squat, pry gently, then stand and reach tall.', ['hips', 'quads', 'thoracic spine'], ['Yoga Mat']),
      ex('Mini Band No-Money Drill', 45, 'Elbows by ribs, rotate hands apart, and feel shoulder blades settle.', ['rotator cuff', 'upper back'], ['Mini Bands']),
      ex('Hamstring Sweep Walk', 45, 'Step forward, sweep the hands down the front leg, and alternate sides.', ['hamstrings', 'calves', 'glutes']),
    ],
    circuits: [
      {
        name: 'Split Squat and Press',
        rounds: 3,
        restBetweenRounds: 55,
        restBetweenExercises: 12,
        exercises: [
          ex('Split Squat Pulse - Right', 40, 'Hold the bottom half of the range and pulse smoothly without knee irritation.', ['quads', 'glutes', 'hip flexors'], ['Yoga Mat'], { targetReps: 12 }),
          ex('Split Squat Pulse - Left', 40, 'Match the left side with the same range and tempo.', ['quads', 'glutes', 'hip flexors'], ['Yoga Mat'], { targetReps: 12 }),
          ex('Pike Pushup', 40, 'Press the floor away from a high-hip pike. Elevate hands if needed.', ['shoulders', 'triceps', 'upper chest', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Prone Lat Sweep', 45, 'Lie face down and sweep arms from overhead toward hips as if pulling water.', ['lats', 'upper back', 'shoulders'], ['Yoga Mat']),
          ex('Body Saw Forearm Plank', 35, 'Shift forward and back in a forearm plank with ribs down.', ['core', 'shoulders'], ['Yoga Mat']),
        ],
      },
      {
        name: 'Posterior Chain Finish',
        rounds: 2,
        restBetweenRounds: 30,
        restBetweenExercises: 10,
        exercises: [
          ex('Single-Leg Hip Bridge - Right', 35, 'Drive through the right heel and pause at the top.', ['glutes', 'hamstrings', 'core'], ['Yoga Mat'], { targetReps: 10 }),
          ex('Single-Leg Hip Bridge - Left', 35, 'Match the left side and keep hips level.', ['glutes', 'hamstrings', 'core'], ['Yoga Mat'], { targetReps: 10 }),
          ex('Superman Pull', 40, 'Lift lightly, pull elbows toward ribs, then reach long again.', ['low back', 'upper back', 'glutes'], ['Yoga Mat']),
          ex('Mini Band Reverse Fly', 40, 'Pull the band apart with soft elbows and shoulder blades sliding back.', ['rear delts', 'upper back'], ['Mini Bands'], { targetReps: 15 }),
        ],
      },
    ],
    coolDown: [
      ex('Low Lunge Quad Opener - Right', 45, 'Open the front of the right hip and thigh with an easy glute squeeze.', ['quads', 'hip flexors'], ['Yoga Mat']),
      ex('Low Lunge Quad Opener - Left', 45, 'Repeat left and avoid forcing range.', ['quads', 'hip flexors'], ['Yoga Mat']),
      ex('Lat Prayer Stretch', 55, 'Sink hips back and breathe into side ribs.', ['lats', 'shoulders'], ['Yoga Mat']),
      ex('Supine Hamstring Strapless Floss', 60, 'Alternate legs slowly and keep the stretch mild.', ['hamstrings', 'calves'], ['Yoga Mat']),
    ],
    partingWords:
      'Nice close to the lake-house work block. You got a real strength signal with zero home-gym dependency.',
  });
}

const TRAVEL_OVERRIDE_START_DATE = '2026-07-16';
const TRAVEL_OVERRIDE_END_DATE = '2026-07-24';

const TRAVEL_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  travelDriveReset('2026-07-16', 'Departure'),
  travelHotelGymMain('2026-07-17'),
  lakeRopePrimalMain('2026-07-18'),
  lakeMobilityFlowMain('2026-07-19'),
  lakeBodyweightStrengthA('2026-07-20'),
  lakeRopeCardio('2026-07-21'),
  lakePrimalDensityMain('2026-07-22'),
  lakeBodyweightStrengthB('2026-07-23'),
  travelDriveReset('2026-07-24', 'Return'),
];

type AugustPhase = 1 | 2 | 3 | 4;

const AUGUST_PHASE_LABELS: Record<AugustPhase, string> = {
  1: 'Kettlebell Base',
  2: 'Kettlebell Build',
  3: 'Travel Return',
  4: 'Clean and Press Intensification',
};

function augustRopeRamp(duration = 45): ExerciseSeed {
  return ex(
    'Jump Rope Easy Bounce or Fast March',
    duration,
    'Use quiet basic bounces only if both arches feel normal. If either arch feels sensitive, fast-march in place and skip boxer steps today.',
    ['calves', 'feet', 'shoulders', 'core'],
    ['Jump Rope']
  );
}

function augustMondayStrength(date: string, phase: AugustPhase): ProgrammedWorkout {
  const rounds = phase === 3 ? 2 : 3;
  const phaseLabel = AUGUST_PHASE_LABELS[phase];
  const swingByPhase: Record<AugustPhase, ExerciseSeed> = {
    1: ex('Two-Hand Kettlebell Swing', 45, 'Use the 50 lb bell for crisp sets of 10-12. Hinge, snap the hips, and finish each set before speed or back position changes.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 12 }),
    2: ex('Dead-Stop Kettlebell Swing', 45, 'Reset the bell on the floor every 5 reps. Rebuild the hike and keep each rep explosive rather than chasing fatigue.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 10 }),
    3: ex('Kettlebell Swing Technique Set', 40, 'Keep this return-week set submaximal: 8-10 clean reps with relaxed grip and no conditioning chase.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 10 }),
    4: ex('Hardstyle Kettlebell Swing', 45, 'Use the 50 lb bell for 12-15 sharp reps. Stop the set if the bell floats lower or the hinge turns into a squat.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 15 }),
  };
  const hingeByAugustPhase: Record<AugustPhase, ExerciseSeed> = {
    1: ex('Kettlebell Romanian Deadlift', 45, 'Hold the 50 lb bell with both hands, lower for two seconds, and pause briefly at the deepest clean hinge.', ['hamstrings', 'glutes', 'back'], ['Kettlebell'], { targetReps: 10 }),
    2: ex('Kickstand Kettlebell Romanian Deadlift', 60, 'Keep most of the load on the left leg, then switch to the right halfway. Use the back toes only as a kickstand.', ['hamstrings', 'glutes', 'core'], ['Kettlebell'], { switchSides: true }),
    3: ex('Tempo Kettlebell Romanian Deadlift', 45, 'Lower for three seconds, pause, then stand smoothly. Keep the load moderate in feel after travel.', ['hamstrings', 'glutes', 'back'], ['Kettlebell'], { targetReps: 8 }),
    4: ex('Supported Single-Leg Kettlebell RDL', 60, 'Use the rings lightly. Hinge on the left leg, switch to the right halfway, and keep the pelvis square.', ['hamstrings', 'glutes', 'core'], ['Kettlebell', 'Gymnastic Rings'], { switchSides: true }),
  };
  const pullByAugustPhase: Record<AugustPhase, ExerciseSeed> = {
    1: ex('Neutral-Grip Pull-ups', 40, 'Use the most shoulder-friendly grip available and stop with one or two clean reps in reserve.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 7 }),
    2: ex('Typewriter Pull-up Practice', 40, 'Pull high, shift only as far as the shoulders stay packed, and alternate the lead side.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
    3: ex('Feet-Elevated Ring Rows', 45, 'Keep a rigid plank, pull thumbs to ribs, and pause without shrugging.', ['back', 'rear delts', 'biceps'], ['Gymnastic Rings'], { targetReps: 10 }),
    4: ex('Chest-to-Bar Pull-ups', 40, 'Pull explosively while staying strict. End the set before height drops.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 6 }),
  };
  const chestByAugustPhase: Record<AugustPhase, ExerciseSeed> = {
    1: ex('Ring Pushups with Turnout', 40, 'Lower under control, press cleanly, and turn the rings out only after reaching the top.', ['chest', 'triceps', 'shoulders', 'core'], ['Gymnastic Rings'], { targetReps: 10 }),
    2: ex('Weighted Vest Pushups', 40, 'Use the vest only while every rep stays fast and the ribs remain stacked.', ['chest', 'triceps', 'core'], ['Weight Vest', 'Yoga Mat'], { targetReps: 10 }),
    3: ex('Tempo Pushups', 40, 'Lower for three seconds, pause lightly, and press without shoulder discomfort.', ['chest', 'triceps', 'shoulders'], ['Yoga Mat'], { targetReps: 8 }),
    4: ex('Ring Dips', 40, 'Use a shoulder-friendly depth and keep the rings quiet. Leave one clean rep in reserve.', ['chest', 'triceps', 'shoulders'], ['Gymnastic Rings'], { targetReps: 7 }),
  };
  const ballCoreByPhase: Record<AugustPhase, ExerciseSeed> = {
    1: ex('Fitness Ball Stir-the-Pot', 45, 'Set forearms on the ball and draw small circles without letting the ribs flare or low back sag.', ['core', 'shoulders'], ['Fitness Ball', 'Yoga Mat']),
    2: ex('Fitness Ball Pike', 40, 'Start in a plank with shins on the ball, lift the hips under control, and stop before shoulder position changes.', ['core', 'shoulders', 'hip flexors'], ['Fitness Ball', 'Yoga Mat'], { targetReps: 8 }),
    3: ex('Dead Bug Ball Squeeze', 45, 'Press the ball between hands and knees while alternating one arm and leg. Keep the low back quiet.', ['core', 'hip flexors'], ['Fitness Ball', 'Yoga Mat']),
    4: ex('Fitness Ball Body Saw', 45, 'Use forearms on the ball and glide a few inches forward and back while holding a strong plank.', ['core', 'shoulders'], ['Fitness Ball', 'Yoga Mat']),
  };

  return programmedWorkout({
    id: `program-2026-08-${phase}-monday-kb-hinge-pull-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: `${phaseLabel}: the 50 lb kettlebell is the primary hinge load. Keep the whole session around RPE ${phase === 3 ? '6-7' : '7-8'} and stop swings before technique fades.`,
    name: `${phaseLabel}: Hinge, Pull, and Trunk`,
    description: 'A compact posterior-chain session that combines loaded kettlebell hinging, pulling, chest work, medium-edge finger strength, carries, and fitness-ball trunk control.',
    difficulty: phase === 3 ? 'intermediate' : 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: phase === 3 ? 205 : 245,
    calorieRange: phase === 3 ? { low: 170, high: 250 } : { low: 205, high: 300 },
    focusAreas: ['strength', 'posterior chain', 'upper body', 'core', 'grip'],
    muscleGroupsTargeted: ['hamstrings', 'glutes', 'back', 'lats', 'chest', 'forearms', 'core'],
    warmUp: [
      augustRopeRamp(),
      ex('Kettlebell Deadlift Groove', 45, 'Do slow deadlifts from the floor and make the start position repeatable before any swings.', ['hamstrings', 'glutes', 'back'], ['Kettlebell'], { targetReps: 8 }),
      ex('Wrist Tendon Glides', 40, 'Move through open hand, hook fist, full fist, and straight fist positions without strain.', ['wrists', 'forearms']),
      ex('Scapular Pull-ups', 40, 'Move only through the shoulder blades and keep the neck long.', ['lats', 'lower traps', 'shoulders'], ['Pull-up Bar']),
      ex('Dead Bug Lat Press', 45, 'Press the hands down while alternating slow leg reaches and keeping ribs heavy.', ['core', 'lats'], ['Yoga Mat']),
    ],
    circuits: [
      {
        name: 'Kettlebell Strength Circuit',
        rounds,
        restBetweenRounds: phase === 3 ? 75 : 60,
        restBetweenExercises: 12,
        exercises: [swingByPhase[phase], pullByAugustPhase[phase], chestByAugustPhase[phase], hingeByAugustPhase[phase], ballCoreByPhase[phase]],
      },
      {
        name: 'Grip, Carry, and Hamstrings',
        rounds: 2,
        restBetweenRounds: 45,
        restBetweenExercises: 12,
        exercises: [
          ex('Hangboard Medium-Edge 7:3 Repeaters', 70, 'Use the familiar medium edge for controlled 7-second hangs and 3-second rests. Stop immediately for finger or elbow warning signs.', ['forearms', 'lats', 'shoulders'], ['Hangboard']),
          ex('Kettlebell Suitcase March', 60, 'Hold the bell on the left and march without leaning. Switch to the right side halfway.', ['obliques', 'grip', 'hips'], ['Kettlebell'], { switchSides: true }),
          ex('Fitness Ball Hamstring Curl', 45, 'Bridge the hips, curl the ball toward you, and keep the pelvis level.', ['hamstrings', 'glutes', 'core'], ['Fitness Ball', 'Yoga Mat'], { targetReps: 10 }),
          ex('Side Plank Reach', 60, 'Hold the left side plank and reach the top arm under the ribs. Switch to the right halfway.', ['obliques', 'shoulders', 'glutes'], ['Yoga Mat'], { switchSides: true }),
        ],
      },
    ],
    coolDown: [
      ex('Forearm Extensor Stretch - Alternating', 60, 'Use light pressure on the left forearm, then switch to the right halfway.', ['forearms', 'wrists'], undefined, { switchSides: true }),
      ex('Hamstring Doorway Stretch - Alternating', 70, 'Stretch the left hamstring with a soft knee, then switch to the right halfway and keep the range mild.', ['hamstrings', 'calves'], ['Yoga Mat'], { switchSides: true }),
      ex('Lat Prayer Stretch', 50, 'Sink the hips back and breathe into the side ribs.', ['lats', 'shoulders'], ['Yoga Mat']),
    ],
    partingWords: 'That is the hinge load July was missing: strong reps, real posterior-chain tension, and enough restraint to repeat it next week.',
  });
}

function augustTuesdayStrength(date: string, phase: AugustPhase): ProgrammedWorkout {
  const rounds = phase === 3 ? 2 : 3;
  const phaseLabel = AUGUST_PHASE_LABELS[phase];
  const lowerByPhase: Record<AugustPhase, ExerciseSeed> = {
    1: ex('Kettlebell Goblet Squat', 45, 'Hold the 50 lb bell close, sit between the knees, and stand without losing the brace.', ['quads', 'glutes', 'core'], ['Kettlebell'], { targetReps: 10 }),
    2: ex('Goblet Reverse Lunge Alternating', 50, 'Hold the bell at the chest and alternate reverse lunges. Use bodyweight if the rack or knees become the limiter.', ['quads', 'glutes', 'hamstrings', 'core'], ['Kettlebell'], { targetReps: 8 }),
    3: ex('Dumbbell Cyclist Squat', 45, 'Use a moderate dumbbell load and a controlled quad-focused range during the return week.', ['quads', 'glutes', 'core'], ['Dumbbells', 'Yoga Mat'], { targetReps: 10 }),
    4: ex('Tempo Kettlebell Goblet Squat', 50, 'Lower for three seconds, pause, and stand hard while keeping the 50 lb bell close.', ['quads', 'glutes', 'core'], ['Kettlebell'], { targetReps: 8 }),
  };
  const pressSkillByPhase: Record<AugustPhase, ExerciseSeed[]> = {
    1: [
      ex('Kettlebell Clean to Rack - Right', 35, 'Practice one or two clean singles with the 50 lb bell. Keep it close and finish in a quiet rack; do not press yet.', ['glutes', 'back', 'biceps', 'core'], ['Kettlebell'], { targetReps: 2 }),
      ex('Kettlebell Clean to Rack - Left', 35, 'Match the right side with a vertical forearm and no impact on the wrist.', ['glutes', 'back', 'biceps', 'core'], ['Kettlebell'], { targetReps: 2 }),
      ex('Half-Kneeling Dumbbell Press', 70, 'Press the dumbbell on the left for half the interval, then switch right. Build strict pressing strength without forcing the 50 lb bell overhead.', ['shoulders', 'triceps', 'core'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
    ],
    2: [
      ex('Kettlebell Clean to Rack - Right', 35, 'Practice two crisp clean singles and hold the final rack for five seconds.', ['glutes', 'back', 'biceps', 'core'], ['Kettlebell'], { targetReps: 2 }),
      ex('Kettlebell Clean to Rack - Left', 35, 'Match the right side and keep the wrist neutral.', ['glutes', 'back', 'biceps', 'core'], ['Kettlebell'], { targetReps: 2 }),
      ex('Kettlebell Push Press Skill', 70, 'Start on the left and switch right halfway. If the rack is stable, try one 50 lb push press single; otherwise use a 22.5 lb dumbbell strict press.', ['shoulders', 'triceps', 'legs', 'core'], ['Kettlebell', 'Dumbbells'], { switchSides: true, targetReps: 2 }),
    ],
    3: [
      ex('Kettlebell Clean Technique - Right', 35, 'Use easy singles and stop if travel stiffness changes the catch.', ['glutes', 'back', 'biceps', 'core'], ['Kettlebell'], { targetReps: 2 }),
      ex('Kettlebell Clean Technique - Left', 35, 'Match the right side without chasing speed.', ['glutes', 'back', 'biceps', 'core'], ['Kettlebell'], { targetReps: 2 }),
      ex('Half-Kneeling Dumbbell Press', 70, 'Press left, switch halfway, then press right with a quiet rib cage.', ['shoulders', 'triceps', 'core'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
    ],
    4: [
      ex('Kettlebell Clean and Push Press - Right', 40, 'Use one crisp clean and one push press single with the 50 lb bell only if the rack is secure. Lower slowly and stop before grinding.', ['glutes', 'shoulders', 'triceps', 'core'], ['Kettlebell'], { targetReps: 2 }),
      ex('Kettlebell Clean and Push Press - Left', 40, 'Match the right side. Use a dumbbell press if the clean or overhead path is not controlled.', ['glutes', 'shoulders', 'triceps', 'core'], ['Kettlebell', 'Dumbbells'], { targetReps: 2 }),
      ex('Strict Handstand Pushup Practice', 40, 'Accumulate two or three perfect strict reps or controlled eccentrics, stopping well before form breaks.', ['shoulders', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 3 }),
    ],
  };

  return programmedWorkout({
    id: `program-2026-08-${phase}-tuesday-squat-press-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: `${phaseLabel}: build the 50 lb clean and press from clean quality, rack control, and strict supporting volume. No missed or ugly overhead reps.`,
    name: `${phaseLabel}: Squat and Press Skill`,
    description: 'A complementary squat and shoulder session that builds toward a 50 lb clean and press without turning every week into a max test.',
    difficulty: phase === 3 ? 'intermediate' : 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: phase === 3 ? 195 : 225,
    calorieRange: phase === 3 ? { low: 160, high: 235 } : { low: 185, high: 270 },
    focusAreas: ['strength', 'lower body', 'shoulders', 'clean technique', 'core'],
    muscleGroupsTargeted: ['quads', 'glutes', 'shoulders', 'triceps', 'upper back', 'core'],
    warmUp: [
      augustRopeRamp(),
      ex('Ankle Rockers', 45, 'Drive the knee over the toes without lifting the heel and alternate smoothly.', ['ankles', 'calves', 'quads'], ['Yoga Mat']),
      ex('90/90 Hip Switches', 50, 'Rotate through both hips with a tall torso and no forced range.', ['hips', 'glutes', 'adductors'], ['Yoga Mat']),
      ex('Kettlebell Clean Path Drill', 45, 'Use two hands or no load to rehearse a close zipper path and quiet rack position before working singles.', ['hips', 'upper back', 'shoulders', 'core'], ['Kettlebell']),
      ex('Band Wall Slides', 45, 'Keep ribs down while the shoulder blades rotate upward against light band tension.', ['shoulders', 'serratus', 'upper back'], ['Resistance Bands']),
    ],
    circuits: [
      {
        name: 'Squat and Press Progression',
        rounds,
        restBetweenRounds: phase === 3 ? 75 : 65,
        restBetweenExercises: 15,
        exercises: [lowerByPhase[phase], ...pressSkillByPhase[phase], ex('Ring Face Pulls', 40, 'Pull toward eye level, pause, and keep the shoulders away from the ears.', ['upper back', 'rear delts', 'rotator cuff'], ['Gymnastic Rings'], { targetReps: 12 })],
      },
      {
        name: 'Hip Control and Ball Core',
        rounds: 2,
        restBetweenRounds: 40,
        restBetweenExercises: 12,
        exercises: [
          ex('Supported Hip Airplane - Right', 45, 'Use the rings lightly and take the full interval to open and close the right hip for two or three controlled reps.', ['glutes', 'hip stabilizers', 'core'], ['Gymnastic Rings']),
          ex('Supported Hip Airplane - Left', 45, 'Match the right side with the same slow range and pelvis control.', ['glutes', 'hip stabilizers', 'core'], ['Gymnastic Rings']),
          ex('Fitness Ball Crunch with Reach', 45, 'Let the upper back extend over the ball, then curl the ribs toward the pelvis without pulling the neck.', ['core'], ['Fitness Ball'], { targetReps: 12 }),
          ex('Band Pull-Aparts', 40, 'Keep the arms long and finish with the shoulder blades, not the neck.', ['upper back', 'rear delts'], ['Resistance Bands'], { targetReps: 15 }),
        ],
      },
    ],
    coolDown: [
      ex('Couch Stretch', 90, 'Open the left hip and quad, then switch to the right halfway.', ['hip flexors', 'quads'], ['Yoga Mat'], { switchSides: true }),
      ex('Yoga Wheel Pec Opener', 50, 'Let the chest open over the wheel without forcing the shoulders.', ['chest', 'shoulders', 'thoracic spine'], ['Yoga wheel']),
      ex('Wrist Flexor Stretch - Alternating', 50, 'Stretch the left wrist gently, then switch to the right halfway after cleans and pressing.', ['forearms', 'wrists'], undefined, { switchSides: true }),
    ],
    partingWords: 'The goal is one strong 50 lb rep per side, and this is how it gets earned: clean catches, stable racks, and zero wasted grinders.',
  });
}

function augustClimbingWarmup(date: string, long = false): ProgrammedWorkout {
  const exercises = [
    augustRopeRamp(40),
    ex('Finger Waves and Wrist CARs', 45, 'Open and close the hands, then circle the wrists slowly in both directions.', ['forearms', 'wrists']),
    ex('Band Face Pull with External Rotation', 50, 'Pull to eye level and rotate without shrugging.', ['upper back', 'rear delts', 'rotator cuff'], ['Resistance Bands']),
    ex('Hangboard Large-Edge Active Hang', 50, 'Use a large edge and lightly set the shoulders. This is preparation, not a finger-strength set.', ['forearms', 'lats', 'shoulders'], ['Hangboard']),
    ex('Standing Hip CARs', 70, 'Take the full first half on the left hip, then switch to the right and use a wall for balance.', ['hips', 'glutes', 'adductors'], ['Yoga Mat'], { switchSides: true }),
    ex('Cross-Body Dead Bug', 50, 'Extend opposite arm and leg while the ribs stay heavy.', ['core', 'obliques', 'hip flexors'], ['Yoga Mat']),
    ex('Quiet Feet Squat-to-Reach', 45, 'Move fluidly from a relaxed squat to a tall reach without fatigue.', ['quads', 'glutes', 'thoracic spine'], ['Yoga Mat']),
  ];
  if (long) {
    exercises.push(ex('Easy Ring Row Acceleration', 45, 'Do a few smooth rows with faster intent up and full control down.', ['lats', 'back', 'biceps'], ['Gymnastic Rings']));
  }

  return programmedWorkout({
    id: `program-2026-08-climbing-${long ? 'long' : 'weekday'}-${date}`,
    date,
    slot: 'Warm-up',
    priority: 1,
    coachNotes: 'Climbing preparation only. Keep every hang comfortable and arrive at the wall fresher than you started.',
    name: long ? 'August Long Climbing Warm-up' : 'August Climbing Warm-up',
    description: 'A low-fatigue climbing primer for fingers, shoulders, hips, and trunk.',
    difficulty: 'intermediate',
    targetDurationMinutes: long ? 8 : 7,
    estimatedCalories: 55,
    calorieRange: { low: 35, high: 75 },
    focusAreas: ['climbing', 'mobility', 'warm-up'],
    muscleGroupsTargeted: ['forearms', 'shoulders', 'upper back', 'hips', 'core'],
    warmUp: exercises,
    partingWords: 'Warm fingers, awake shoulders, mobile hips. Save the hard work for the wall.',
  });
}

function augustAntagonistSnack(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-08-antagonist-snack-${date}`,
    date,
    slot: 'Snack',
    priority: 2,
    coachNotes: 'Optional after climbing or later in the day. Skip it if shoulders or elbows are already taxed.',
    name: 'August Antagonist and Posture Snack',
    description: 'A brief chest, external-rotation, and posterior-support counterweight to climbing.',
    difficulty: 'intermediate',
    targetDurationMinutes: 8,
    estimatedCalories: 55,
    calorieRange: { low: 35, high: 75 },
    focusAreas: ['antagonist strength', 'shoulder health', 'posture'],
    muscleGroupsTargeted: ['chest', 'rotator cuff', 'rear delts', 'triceps', 'core'],
    circuits: [{
      name: 'Antagonist Mini-Circuit',
      rounds: 2,
      restBetweenRounds: 25,
      restBetweenExercises: 8,
      exercises: [
        ex('Ring Pushup Easy Tempo', 35, 'Use a comfortable angle and smooth reps with no shoulder strain.', ['chest', 'triceps', 'core'], ['Gymnastic Rings'], { targetReps: 8 }),
        ex('Band External Rotation', 60, 'Rotate the left arm for half the interval, then switch right.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
        ex('Reverse Plank', 40, 'Lift the chest and hips while keeping the neck relaxed.', ['posterior chain', 'shoulders', 'triceps'], ['Yoga Mat']),
        ex('Yoga Wheel Chest Opener', 45, 'Breathe over the wheel and let the chest relax.', ['chest', 'thoracic spine'], ['Yoga wheel']),
      ],
    }],
    partingWords: 'Small dose, useful balance. That is enough.',
  });
}

function augustZone2(date: string, phase: AugustPhase): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-08-${phase}-zone-2-${date}`,
    date,
    slot: 'Cardio',
    priority: 1,
    coachNotes: 'Road bike is the default while the arches settle. Hit Record Ride and let GPS log it. A run-walk substitution is fine only when both feet feel completely normal.',
    name: `${AUGUST_PHASE_LABELS[phase]}: Zone 2 Aerobic Base`,
    activityType: 'ride',
    description: 'A repeatable conversational aerobic session for cardiovascular fitness, recovery, and longevity.',
    difficulty: 'intermediate',
    targetDurationMinutes: 45,
    estimatedCalories: 360,
    calorieRange: { low: 285, high: 455 },
    focusAreas: ['cardio', 'Zone 2', 'aerobic base', 'recovery'],
    muscleGroupsTargeted: ['cardiovascular system', 'quads', 'glutes', 'calves'],
    warmUp: [
      ex('Easy Bike Ramp', 180, 'Start very easy and gradually find a smooth cadence.', ['cardiovascular system', 'quads', 'glutes'], ['Road Bike']),
    ],
    circuits: [{
      name: 'Conversational Zone 2',
      rounds: 1,
      restBetweenRounds: 0,
      restBetweenExercises: 0,
      exercises: [ex('Steady Road Bike Zone 2', 2040, 'Ride at a pace where full-sentence conversation remains possible. Keep the first ten minutes almost too easy.', ['cardiovascular system', 'quads', 'glutes', 'calves'], ['Road Bike'])],
    }],
    coolDown: [
      ex('Easy Spin Downshift', 240, 'Back off and let breathing settle gradually.', ['cardiovascular system'], ['Road Bike']),
      ex('Half-Kneeling Hip Flexor Stretch', 90, 'Open the left hip, then switch to the right halfway.', ['hip flexors', 'quads'], ['Yoga Mat'], { switchSides: true }),
      ex('Thoracic Open Book', 90, 'Rotate on the left side, then switch to the right halfway.', ['thoracic spine', 'chest'], ['Yoga Mat'], { switchSides: true }),
    ],
    partingWords: 'Boring in the best way: a clean aerobic deposit with almost no recovery bill.',
  });
}

function augustFridayStrength(date: string, phase: AugustPhase): ProgrammedWorkout {
  const rounds = phase === 3 ? 2 : 3;
  const swingName = phase === 4 ? 'Kettlebell Swing Power Set' : phase === 3 ? 'Dead-Stop Kettlebell Swing' : 'Kettlebell Swing Density Set';
  return programmedWorkout({
    id: `program-2026-08-${phase}-friday-density-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: `${AUGUST_PHASE_LABELS[phase]}: Friday uses different angles from Tuesday and finishes with ball core and loaded carries. Keep RPE ${phase === 3 ? '6-7' : '7-8'}.`,
    name: `${AUGUST_PHASE_LABELS[phase]}: Kettlebell Density and Ball Core`,
    description: 'A whole-body density session with kettlebell power, unilateral legs, horizontal pulling and pushing, crawling, anti-rotation, and fitness-ball core work.',
    difficulty: phase === 3 ? 'intermediate' : 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: phase === 3 ? 210 : 255,
    calorieRange: phase === 3 ? { low: 170, high: 255 } : { low: 215, high: 315 },
    focusAreas: ['strength', 'power', 'conditioning', 'core', 'body composition'],
    muscleGroupsTargeted: ['glutes', 'hamstrings', 'quads', 'back', 'chest', 'shoulders', 'core'],
    warmUp: [
      augustRopeRamp(),
      ex('Cat-Cow to Thread the Needle', 60, 'Move through cat-cow, rotate left, then switch to the right halfway.', ['thoracic spine', 'shoulders', 'back'], ['Yoga Mat'], { switchSides: true }),
      ex('Kettlebell Hike-Pass Rehearsal', 45, 'Practice the hike without standing up, then park the bell cleanly.', ['hamstrings', 'glutes', 'back'], ['Kettlebell']),
      ex('Ring Support Scap Shrugs', 40, 'Use foot assistance if needed and move only through the shoulder blades.', ['shoulders', 'chest', 'upper back'], ['Gymnastic Rings']),
      ex('Bear Crawl Patterning', 45, 'Crawl slowly with quiet hips and active hands.', ['core', 'shoulders', 'quads'], ['Yoga Mat']),
    ],
    circuits: [
      {
        name: 'Power and Strength Density',
        rounds,
        restBetweenRounds: phase === 3 ? 70 : 55,
        restBetweenExercises: 10,
        exercises: [
          ex(swingName, 45, 'Use 10-15 crisp two-hand reps with the 50 lb bell. Park it before power fades.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: phase === 4 ? 15 : 12 }),
          ex('Ring Archer Row', 45, 'Pull toward one ring, alternate emphasis each rep, and keep the pelvis square.', ['back', 'lats', 'biceps', 'core'], ['Gymnastic Rings'], { targetReps: 10 }),
          ex('Weighted Vest Pushup', 40, 'Use the vest only if the plank and shoulder position remain clean.', ['chest', 'triceps', 'core'], ['Weight Vest', 'Yoga Mat'], { targetReps: 10 }),
          ex('Kettlebell Front-Rack Reverse Lunge', 60, 'Rack the bell on the left and lunge for half the interval, then switch to the right. Use goblet hold or bodyweight if needed.', ['quads', 'glutes', 'core'], ['Kettlebell'], { switchSides: true }),
          ex('Fitness Ball Pike or Knee Tuck', 45, 'Use pikes while control is excellent; switch to knee tucks before the shoulders or low back compensate.', ['core', 'shoulders', 'hip flexors'], ['Fitness Ball', 'Yoga Mat']),
        ],
      },
      {
        name: 'Carry and Anti-Rotation Finish',
        rounds: 2,
        restBetweenRounds: 35,
        restBetweenExercises: 10,
        exercises: [
          ex('Band Pallof Press', 60, 'Press away on the left side and resist rotation, then switch right halfway.', ['core', 'obliques', 'shoulders'], ['Resistance Bands'], { switchSides: true }),
          ex('Fitness Ball Hamstring Curl', 45, 'Bridge the hips and curl smoothly without cramping.', ['hamstrings', 'glutes', 'core'], ['Fitness Ball', 'Yoga Mat'], { targetReps: 10 }),
          ex('Bear Crawl Shoulder Tap', 40, 'Hover the knees and alternate shoulder taps with minimal hip shift.', ['core', 'shoulders', 'quads'], ['Yoga Mat']),
          ex('Kettlebell Suitcase March', 60, 'March with the bell on the left, then switch right halfway without leaning.', ['obliques', 'grip', 'hips'], ['Kettlebell'], { switchSides: true }),
        ],
      },
    ],
    coolDown: [
      ex('Pigeon Pose', 90, 'Open the left hip, then switch to the right halfway.', ['glutes', 'hips'], ['Yoga Mat'], { switchSides: true }),
      ex('Supine Twist', 80, 'Rotate left, then switch right halfway and slow the breath.', ['back', 'obliques'], ['Yoga Mat'], { switchSides: true }),
      ex('Crocodile Breathing', 60, 'Breathe into the floor and let the trunk relax.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords: 'Power, muscle, trunk, and conditioning all got a clean signal. Leave a little in the tank for the weekend.',
  });
}

function augustSaturdayMobility(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-08-saturday-mobility-${date}`,
    date,
    slot: 'Mobility',
    priority: 1,
    coachNotes: 'Optional low-cost movement. Use it when sitting, climbing, or Friday strength left the body feeling compressed.',
    name: 'Fitness Ball Mobility and Trunk Reset',
    description: 'A short recovery session for hips, thoracic spine, hamstrings, and easy trunk control.',
    difficulty: 'beginner',
    targetDurationMinutes: 10,
    estimatedCalories: 45,
    calorieRange: { low: 30, high: 65 },
    focusAreas: ['mobility', 'recovery', 'core'],
    muscleGroupsTargeted: ['hips', 'thoracic spine', 'hamstrings', 'core'],
    circuits: [{
      name: 'Ball Reset Flow',
      rounds: 2,
      restBetweenRounds: 15,
      restBetweenExercises: 5,
      exercises: [
        ex('Fitness Ball Thoracic Extension', 50, 'Support the upper back on the ball and breathe into a gentle extension.', ['thoracic spine', 'chest'], ['Fitness Ball']),
        ex('90/90 Hip Switches', 50, 'Move slowly through both hips and use the hands as needed.', ['hips', 'glutes', 'adductors'], ['Yoga Mat']),
        ex('Fitness Ball Dead Bug Press', 45, 'Press hands and knees into the ball while extending one limb at a time.', ['core', 'hip flexors'], ['Fitness Ball', 'Yoga Mat']),
        ex('Adductor Rockback', 60, 'Rock on the left side, then switch right halfway.', ['adductors', 'hips'], ['Yoga Mat'], { switchSides: true }),
      ],
    }],
    partingWords: 'Ten minutes of space and control is plenty for a recovery day.',
  });
}

function augustDriveReset(date: string, direction: 'Departure' | 'Return'): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-08-travel-${direction.toLowerCase()}-${date}`,
    date,
    slot: 'Mobility',
    priority: 1,
    coachNotes: `${direction} travel day. This is specifically for the five-hour car ride; no strength or conditioning obligation.`,
    name: `${direction} Drive Mobility Reset`,
    description: 'A no-equipment hips, spine, and shoulders reset for a long car day.',
    difficulty: 'beginner',
    targetDurationMinutes: 12,
    estimatedCalories: 45,
    calorieRange: { low: 30, high: 65 },
    focusAreas: ['mobility', 'travel recovery', 'circulation'],
    muscleGroupsTargeted: ['hips', 'thoracic spine', 'hamstrings', 'shoulders'],
    circuits: [{
      name: 'Post-Drive Unfold',
      rounds: 2,
      restBetweenRounds: 10,
      restBetweenExercises: 5,
      exercises: [
        ex('Standing Hip Flexor Reach', 60, 'Step the left leg back and reach tall, then switch right halfway.', ['hip flexors', 'quads', 'side body'], undefined, { switchSides: true }),
        ex('Bodyweight Good Morning', 45, 'Hinge slowly with soft knees and stand tall.', ['hamstrings', 'glutes', 'back'], undefined, { targetReps: 12 }),
        ex('World Greatest Stretch', 70, 'Take the left side first, rotate gently, then switch right halfway.', ['hips', 'hamstrings', 'thoracic spine'], undefined, { switchSides: true }),
        ex('Wall or Standing Shoulder Slides', 45, 'Slide the arms overhead while keeping the ribs quiet.', ['shoulders', 'upper back']),
        ex('Deep Squat Breathing', 50, 'Use support if needed and take slow breaths into the back ribs.', ['hips', 'quads', 'ankles', 'diaphragm']),
      ],
    }],
    partingWords: 'The assignment was to undo the car, not prove anything. Done.',
  });
}

function augustCottageDensity(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-08-cottage-density-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'No-equipment cottage session with deliberately brief rests. Keep it at RPE 6-7 and stop short of soreness that would make Monday travel worse.',
    name: 'Cottage No-Equipment Density',
    description: 'A short, dense bodyweight session for legs, pressing, posterior chain, upper back, and trunk with no equipment assumptions.',
    difficulty: 'intermediate',
    targetDurationMinutes: 24,
    estimatedCalories: 180,
    calorieRange: { low: 145, high: 225 },
    focusAreas: ['strength', 'conditioning', 'travel', 'core'],
    muscleGroupsTargeted: ['quads', 'glutes', 'hamstrings', 'chest', 'shoulders', 'upper back', 'core'],
    warmUp: [
      ex('Fast March with Arm Swing', 60, 'Raise temperature without jumping and keep the feet comfortable.', ['hips', 'calves', 'shoulders', 'core']),
      ex('Squat Pry to Reach', 50, 'Sit into a comfortable squat, pry gently, then stand and reach tall.', ['hips', 'quads', 'thoracic spine']),
      ex('Inchworm to Cobra', 50, 'Walk to plank, open the chest gently, and walk back.', ['hamstrings', 'core', 'chest', 'shoulders']),
    ],
    circuits: [{
      name: 'Cottage Density Block',
      rounds: 4,
      restBetweenRounds: 30,
      restBetweenExercises: 8,
      exercises: [
        ex('Reverse Lunge Alternating', 45, 'Alternate smooth reverse lunges and keep the front foot planted.', ['quads', 'glutes', 'hamstrings'], undefined, { targetReps: 12 }),
        ex('Pike Pushup', 40, 'Press from a high-hip position and stop before the head or shoulders lose control.', ['shoulders', 'triceps', 'upper chest', 'core'], undefined, { targetReps: 8 }),
        ex('Single-Leg Hip Bridge Alternating', 50, 'Use the left leg first, then switch right halfway.', ['glutes', 'hamstrings', 'core'], undefined, { switchSides: true }),
        ex('Prone Lat Sweep', 40, 'Sweep the arms from overhead toward the hips while keeping the neck long.', ['lats', 'upper back', 'rear delts']),
        ex('Body Saw Forearm Plank', 40, 'Shift a few inches forward and back without losing rib position.', ['core', 'shoulders']),
      ],
    }],
    coolDown: [
      ex('Low Lunge Quad Opener', 70, 'Open the left hip and quad, then switch right halfway.', ['hip flexors', 'quads'], undefined, { switchSides: true }),
      ex('Child Pose Side Reach', 70, 'Reach left, then right, and breathe into the lats.', ['lats', 'shoulders', 'back'], undefined, { switchSides: true }),
    ],
    partingWords: 'Short rests made that a real session. Now go enjoy the cottage.',
  });
}

function augustCottageFullBodyB(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-08-cottage-full-body-b-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Second no-equipment cottage strength session. Keep it at RPE 6-7, use the mini band only if you brought it, and leave enough in reserve for the return-drive reset tomorrow.',
    name: 'Cottage Full-Body Calisthenics B',
    description: 'A complementary no-equipment full-body session: squat pattern, horizontal push, hamstrings, upper-back work, and lateral trunk strength without climbing-specific prep.',
    difficulty: 'intermediate',
    targetDurationMinutes: 24,
    estimatedCalories: 175,
    calorieRange: { low: 140, high: 220 },
    focusAreas: ['strength', 'conditioning', 'travel', 'core'],
    muscleGroupsTargeted: ['quads', 'glutes', 'hamstrings', 'chest', 'triceps', 'upper back', 'core'],
    warmUp: [
      ex('Fast March with Arm Swing', 60, 'Raise temperature without jumping and keep the feet comfortable.', ['hips', 'calves', 'shoulders', 'core']),
      ex('Lateral Squat Shift', 50, 'Shift gently left and right, keeping one heel down and using a comfortable range.', ['adductors', 'glutes', 'quads']),
      ex('Scapular Pushup', 45, 'Keep elbows straight and glide the shoulder blades without shrugging.', ['serratus', 'shoulders', 'upper back']),
    ],
    circuits: [
      {
        name: 'Cottage Full-Body Block',
        rounds: 3,
        restBetweenRounds: 35,
        restBetweenExercises: 8,
        exercises: [
          ex('Tempo Bodyweight Squat', 45, 'Lower for three seconds, pause briefly, then stand tall with a quiet torso.', ['quads', 'glutes', 'core'], undefined, { targetReps: 10 }),
          ex('Pushup', 40, 'Use floor, knees, or a sturdy counter height that keeps every rep smooth and pain-free.', ['chest', 'triceps', 'shoulders', 'core'], undefined, { targetReps: 8 }),
          ex('Hamstring Walkout', 45, 'Bridge the hips, walk the heels out slowly, then walk them back in with control.', ['hamstrings', 'glutes', 'core']),
          ex('Prone W-to-Reach', 45, 'Lift lightly into a W, pull elbows toward ribs, then reach long without cranking the neck.', ['upper back', 'rear delts', 'lats']),
          ex('Side Plank Knee Drive - Alternating', 50, 'Start on the left side, then switch right halfway. Keep the hips lifted as the top knee drives forward.', ['obliques', 'glutes', 'shoulders', 'core'], undefined, { switchSides: true }),
        ],
      },
      {
        name: 'Optional Mini-Band Finish',
        rounds: 2,
        restBetweenRounds: 20,
        restBetweenExercises: 8,
        exercises: [
          ex('Mini Band Pull-Apart or Prone T Raise', 45, 'If you brought the mini band, pull it apart at chest height; otherwise lift the arms into a prone T with thumbs up.', ['upper back', 'rear delts', 'rotator cuff']),
          ex('Bear Hover Shoulder Tap', 45, 'Hover the knees just off the floor and tap opposite shoulder slowly; raise the knees or use a high plank if needed.', ['core', 'shoulders', 'quads']),
        ],
      },
    ],
    coolDown: [
      ex('Figure-4 Hip Stretch - Alternating', 70, 'Cross the left ankle first, then switch right halfway and keep the stretch easy.', ['glutes', 'hips'], undefined, { switchSides: true }),
      ex('Thread the Needle - Alternating', 70, 'Reach the left arm under first, then switch to the right and breathe into the upper back.', ['upper back', 'shoulders', 'thoracic spine'], undefined, { switchSides: true }),
      ex('Box Breathing', 75, 'Use even inhales, holds, exhales, and holds to downshift.', ['diaphragm', 'nervous system']),
    ],
    partingWords: 'Two cottage strength days, two different jobs, no equipment dependency. Save the optional rope for play, not obligation.',
  });
}

function augustSaturdayJumpRopeVo2(date: string, workIntervalSeconds: 120 | 180): ProgrammedWorkout {
  const intervalMinutes = workIntervalSeconds / 60;
  const isIntroductory = workIntervalSeconds === 120;

  return programmedWorkout({
    id: `program-2026-08-saturday-jump-rope-vo2-${intervalMinutes}min-${date}`,
    date,
    slot: 'Cardio',
    priority: 1,
    coachNotes: `Saturday high-aerobic anchor: 4 x ${intervalMinutes}-minute controlled jump-rope intervals at about RPE 8 with 3 minutes of active recovery. If Saturday is missed, Wednesday after climbing is the fallback; complete it once, not on both days.`,
    name: `${isIntroductory ? 'Introductory' : 'Build'} Jump-Rope VO₂ Intervals: 4 × ${intervalMinutes} Minutes`,
    description: `A controlled high-aerobic jump-rope session with four ${intervalMinutes}-minute work intervals and walking or marching recovery. This is not an all-out effort: heart rate may take 1-2 minutes to rise, and cadence should remain stable through the final interval. Use basic low-bounce or alternating-foot skipping, not boxer step. If foot, calf, Achilles, or knee discomfort appears, or rope coordination becomes the limiting factor, switch to fast low-impact step-ups or running/marching in place. Stop for sharp or escalating pain.`,
    difficulty: 'intermediate',
    targetDurationMinutes: isIntroductory ? 30 : 34,
    estimatedCalories: isIntroductory ? 260 : 310,
    calorieRange: isIntroductory ? { low: 210, high: 320 } : { low: 250, high: 380 },
    focusAreas: ['cardio', 'VO2 max', 'high-aerobic conditioning', 'coordination'],
    muscleGroupsTargeted: ['cardiovascular system', 'calves', 'quads', 'glutes', 'core'],
    warmUp: [
      ex('Brisk Marching Ramp', 120, 'Start easy and build to a brisk march with relaxed arm swing and progressively deeper breathing.', ['cardiovascular system', 'hips', 'calves']),
      ex('Ankle Rockers and Calf Raises', 120, 'Alternate controlled ankle rockers with easy calf raises. Keep the feet relaxed and use a pain-free range.', ['ankles', 'calves', 'feet']),
      ex('Easy Low-Bounce Rope', 120, 'Use basic low-bounce or alternating-foot skipping at an easy pace. Do not use boxer step; fast marching is the no-rope option.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
      ex('Progressive Rope Primer', 120, 'Gradually approach workout cadence without straining. Finish warm, springy, and coordinated rather than fatigued.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
    ],
    circuits: [{
      name: `Controlled 4 × ${intervalMinutes}-Minute High-Aerobic Intervals`,
      rounds: 4,
      restBetweenRounds: 180,
      restBetweenExercises: 0,
      exercises: [
        ex(
          `Jump Rope VO₂ Interval - ${intervalMinutes} Minutes`,
          workIntervalSeconds,
          'Work at about RPE 8/10: hard breathing with only a few words possible, but controlled enough to finish the fourth interval without cadence collapsing. This is not an all-out sprint, and heart rate may take 1-2 minutes to rise. Use basic low-bounce or alternating-foot skipping, not boxer step. During each three-minute round recovery, keep moving with easy walking or marching. If discomfort or coordination limits the rope, substitute fast low-impact step-ups or running/marching in place.',
          ['cardiovascular system', 'calves', 'quads', 'glutes', 'core'],
          ['Jump Rope']
        ),
      ],
    }],
    coolDown: [
      ex('Easy Walking Downshift', 150, 'Walk easily and let breathing and heart rate settle without stopping abruptly.', ['cardiovascular system', 'calves', 'hips']),
      ex('Calf Mobility - Alternating', 90, 'Use a gentle calf stretch on the left, then switch to the right halfway. Stay well below pain.', ['calves', 'ankles'], undefined, { switchSides: true }),
      ex('Standing Recovery Breathing', 60, 'Breathe slowly through the nose if comfortable, lengthening the exhale while the shoulders relax.', ['diaphragm', 'cardiovascular system']),
    ],
    partingWords: `Four controlled ${intervalMinutes}-minute intervals are the win. Record RPE, cadence quality, coordination, and any foot, calf, Achilles, or knee response so the next exposure can progress safely.`,
  });
}

type RemainingAugustClimbingStyle = 'high-step' | 'lock-off' | 'tension' | 'flow';

function augustConjugateClimbingWarmup(
  date: string,
  style: RemainingAugustClimbingStyle
): ProgrammedWorkout {
  const variants: Record<RemainingAugustClimbingStyle, {
    name: string;
    coachNotes: string;
    exercises: ExerciseSeed[];
  }> = {
    'high-step': {
      name: 'High-Step and Compression Climbing Primer',
      coachNotes: 'Climbing preparation only: open the hips, wake up compression, and keep every finger and shoulder drill easy.',
      exercises: [
        augustRopeRamp(40),
        ex('Wrist Rocks and Finger Waves', 45, 'Rock gently through the wrists, then open and close the fingers without fatigue.', ['wrists', 'forearms']),
        ex('Scapular Pull-ups', 40, 'Move only through the shoulder blades and keep the elbows straight.', ['lats', 'lower traps', 'shoulders'], ['Pull-up Bar']),
        ex('Hangboard Large-Edge Active Hang', 45, 'Use a comfortable large edge and lightly set the shoulders. Stop for any finger or elbow warning.', ['forearms', 'lats', 'shoulders'], ['Hangboard']),
        ex('Cossack to High-Step Reach', 60, 'Shift toward the left hip and reach high, then switch toward the right hip halfway.', ['hips', 'adductors', 'quads', 'core'], ['Yoga Mat'], { switchSides: true }),
        ex('Hollow Tuck Compression', 40, 'Pull the knees toward the chest while keeping the low back heavy and shoulders relaxed.', ['core', 'hip flexors'], ['Yoga Mat']),
      ],
    },
    'lock-off': {
      name: 'Lock-Off and Hip-Turn Climbing Primer',
      coachNotes: 'Sunday primer: rehearse quiet lock-off positions and hip turns without creating pull fatigue before climbing.',
      exercises: [
        augustRopeRamp(40),
        ex('Finger Tendon Glides', 40, 'Move through open hand, hook, fist, and straight-fist shapes without squeezing hard.', ['fingers', 'forearms']),
        ex('Band Face Pull to Press-Out', 50, 'Pull to eye level, then press the band forward while the shoulder blades stay controlled.', ['upper back', 'rear delts', 'rotator cuff'], ['Resistance Bands']),
        ex('Foot-Assisted Lock-Off - Alternating', 60, 'Use the feet to hold an easy left-arm lock-off, then switch to the right arm halfway.', ['lats', 'biceps', 'shoulders'], ['Gymnastic Rings'], { switchSides: true }),
        ex('Hip Turn and Flag Step', 60, 'Practice turning the left hip toward an imaginary wall, then switch to the right halfway.', ['hips', 'glutes', 'obliques'], ['Yoga Mat'], { switchSides: true }),
        ex('Dead Bug Band Pulldown', 45, 'Hold a light band toward the thighs while alternating leg reaches and keeping the ribs down.', ['core', 'lats'], ['Resistance Bands', 'Yoga Mat']),
      ],
    },
    tension: {
      name: 'Body-Tension and Flagging Climbing Primer',
      coachNotes: 'Climbing preparation only: connect shoulders, trunk, and hips, but leave grip strength for the wall.',
      exercises: [
        augustRopeRamp(40),
        ex('Wrist CARs and Finger Pulses', 45, 'Circle both wrists slowly, then use easy open-hand finger pulses.', ['wrists', 'forearms']),
        ex('Band Straight-Arm Pulldown', 45, 'Pull the band toward the thighs with straight elbows and ribs stacked.', ['lats', 'shoulders', 'core'], ['Resistance Bands']),
        ex('Active Hang Knee-Tuck Rehearsal', 45, 'Use a comfortable grip for two or three easy knee tucks. Stop well before grip fatigue.', ['lats', 'forearms', 'core'], ['Pull-up Bar']),
        ex('Side Plank Flag Line - Alternating', 60, 'Hold a short left side-plank line, then switch to the right halfway without straining the shoulder.', ['obliques', 'shoulders', 'glutes'], ['Yoga Mat'], { switchSides: true }),
        ex('90/90 Hip Switch to Reach', 55, 'Flow through both hips and add a relaxed overhead reach without forcing range.', ['hips', 'adductors', 'thoracic spine'], ['Yoga Mat']),
      ],
    },
    flow: {
      name: 'Scapular Flow and Quiet-Feet Climbing Primer',
      coachNotes: 'End-of-month climbing primer: smooth scapular rhythm, mobile hips, and precise feet with no pre-climb fatigue.',
      exercises: [
        augustRopeRamp(40),
        ex('Finger Waves and Wrist Extension Rocks', 45, 'Warm the fingers, then rock gently through a pain-free wrist range.', ['fingers', 'wrists', 'forearms']),
        ex('Scapular Pushup Wave', 45, 'Move from protraction to retraction with straight elbows and a quiet trunk.', ['serratus', 'shoulders', 'upper back'], ['Yoga Mat']),
        ex('Easy Ring Row Acceleration', 45, 'Use foot assistance for three or four smooth rows with fast intent up and full control down.', ['lats', 'back', 'biceps'], ['Gymnastic Rings']),
        ex('Shinbox to High-Step Stand', 60, 'Rise from the left shinbox position, then switch to the right halfway and use hand support as needed.', ['hips', 'glutes', 'core'], ['Yoga Mat'], { switchSides: true }),
        ex('Cross-Body Dead Bug', 50, 'Extend opposite arm and leg while the ribs stay heavy and breathing stays easy.', ['core', 'obliques', 'hip flexors'], ['Yoga Mat']),
      ],
    },
  };
  const variant = variants[style];

  return programmedWorkout({
    id: `program-2026-08-conjugate-climbing-${style}-${date}`,
    date,
    slot: 'Warm-up',
    priority: 1,
    coachNotes: variant.coachNotes,
    name: variant.name,
    description: 'A date-specific, low-fatigue climbing primer that changes the movement problem without stealing performance from the wall.',
    difficulty: 'intermediate',
    targetDurationMinutes: 7,
    estimatedCalories: 50,
    calorieRange: { low: 35, high: 70 },
    focusAreas: ['climbing', 'mobility', 'skill', 'warm-up'],
    muscleGroupsTargeted: ['forearms', 'shoulders', 'back', 'hips', 'core'],
    warmUp: variant.exercises,
    partingWords: 'Warm, coordinated, and ready. The climbing session is still the hard work today.',
  });
}

function augustConjugateAntagonistSnack(
  date: string,
  style: 'ring-support' | 'scapular-balance'
): ProgrammedWorkout {
  const isRingSupport = style === 'ring-support';
  return programmedWorkout({
    id: `program-2026-08-conjugate-snack-${style}-${date}`,
    date,
    slot: 'Snack',
    priority: 2,
    coachNotes: 'Optional after climbing or later. Keep this restorative and skip any movement that reproduces shoulder, elbow, wrist, or finger discomfort.',
    name: isRingSupport ? 'Ring Support and Posture Snack' : 'Scapular Balance and Extension Snack',
    description: isRingSupport
      ? 'A small ring-support, serratus, and upper-back dose that balances climbing without becoming another workout.'
      : 'A different low-cost shoulder-balance stack for pressing, external rotation, thoracic extension, and trunk support.',
    difficulty: 'intermediate',
    targetDurationMinutes: 8,
    estimatedCalories: 50,
    calorieRange: { low: 35, high: 70 },
    focusAreas: ['antagonist strength', 'shoulder health', 'posture', 'recovery'],
    muscleGroupsTargeted: ['chest', 'serratus', 'rotator cuff', 'rear delts', 'triceps', 'core'],
    circuits: [{
      name: isRingSupport ? 'Support and Serratus Reset' : 'Scapular Balance Reset',
      rounds: 2,
      restBetweenRounds: 25,
      restBetweenExercises: 8,
      exercises: isRingSupport
        ? [
            ex('Foot-Assisted Ring Support Hold', 35, 'Use the feet to unload the rings, press tall, and keep the rings quiet.', ['chest', 'triceps', 'shoulders', 'core'], ['Gymnastic Rings']),
            ex('Pushup Plus', 35, 'Use a wall, bench, or floor and finish each rep by spreading the shoulder blades.', ['serratus', 'chest', 'triceps'], ['Yoga Mat'], { targetReps: 10 }),
            ex('Ring Reverse Fly Easy Range', 35, 'Use a tall body angle and open the arms only as far as the shoulders stay comfortable.', ['rear delts', 'upper back', 'rotator cuff'], ['Gymnastic Rings'], { targetReps: 8 }),
            ex('Prone Y-T-W', 50, 'Move through Y, T, and W shapes with very light effort and a relaxed neck.', ['lower traps', 'rear delts', 'rotator cuff'], ['Yoga Mat']),
          ]
        : [
            ex('Ring Pushup with Scapular Finish', 35, 'Use an easy angle and add a controlled protraction at the top.', ['chest', 'triceps', 'serratus'], ['Gymnastic Rings'], { targetReps: 8 }),
            ex('Band External Rotation - Alternating', 60, 'Rotate the left arm with light tension, then switch to the right halfway.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
            ex('Reverse Plank March', 40, 'Lift the chest and alternate small marches without shrugging.', ['posterior chain', 'shoulders', 'triceps', 'core'], ['Yoga Mat']),
            ex('Yoga Wheel Thoracic Reach', 45, 'Support the upper back on the wheel and reach overhead without forcing the shoulders.', ['thoracic spine', 'chest', 'shoulders'], ['Yoga wheel']),
          ],
    }],
    partingWords: 'Small maintenance dose complete. Save adaptation capacity for the main sessions.',
  });
}

function augustRingsPowerConjugate(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-08-conjugate-rings-power-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Fresh post-travel conjugate session: kettlebell power, vertical pulling, ring support, loaded posture, and trunk strength. Keep it RPE 6-7 before Saturday intervals.',
    name: 'Conjugate Rings, Pull-ups, and Kettlebell Power',
    description: 'A whole-body return session built around power, ring support, a new pull-up angle, loaded posture, and shoulder-balance work rather than the prior Friday template.',
    difficulty: 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: 235,
    calorieRange: { low: 195, high: 285 },
    focusAreas: ['strength', 'power', 'advanced calisthenics', 'posture', 'core'],
    muscleGroupsTargeted: ['glutes', 'hamstrings', 'lats', 'back', 'chest', 'triceps', 'shoulders', 'core'],
    warmUp: [
      augustRopeRamp(),
      ex('Kettlebell Deadlift to Hike Prep', 45, 'Alternate controlled deadlifts with two or three crisp hike rehearsals.', ['hamstrings', 'glutes', 'back'], ['Kettlebell']),
      ex('Scapular Pull-ups', 40, 'Move only through the shoulder blades and keep the neck long.', ['lats', 'lower traps', 'shoulders'], ['Pull-up Bar']),
      ex('Foot-Assisted Ring Support Scap Press', 40, 'Use the feet and practice pressing tall through quiet rings.', ['shoulders', 'chest', 'triceps'], ['Gymnastic Rings']),
      ex('Half-Kneeling Hip Flexor Reach', 60, 'Open the left hip with a tall reach, then switch to the right halfway.', ['hip flexors', 'quads', 'side body'], ['Yoga Mat'], { switchSides: true }),
    ],
    circuits: [
      {
        name: 'Power, Pull, and Support',
        rounds: 3,
        restBetweenRounds: 60,
        restBetweenExercises: 10,
        exercises: [
          ex('Dead-Stop Kettlebell Swing', 45, 'Use eight to ten crisp reps, rebuild the hike each set, and stop before snap fades.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 10 }),
          ex('Ring Dips', 40, 'Use a shoulder-friendly depth and leave one or two clean reps in reserve.', ['chest', 'triceps', 'shoulders'], ['Gymnastic Rings'], { targetReps: 6 }),
          ex('Commando Pull-ups - Alternating Lead', 40, 'Pull toward one side of the bar, alternate the lead side each rep, and stop before rotation becomes sloppy.', ['lats', 'back', 'biceps', 'obliques'], ['Pull-up Bar'], { targetReps: 6 }),
          ex('Kettlebell Front-Rack March - Alternating', 60, 'March with the bell racked on the left, then switch to the right halfway. Keep the wrist neutral and use two hands to assist the change.', ['core', 'obliques', 'shoulders', 'hips'], ['Kettlebell'], { switchSides: true }),
          ex('Hollow-to-Tuck Rock', 40, 'Rock through a controlled hollow shape and tuck before the low back lifts.', ['core', 'hip flexors'], ['Yoga Mat']),
        ],
      },
      {
        name: 'Posture and Posterior Balance',
        rounds: 2,
        restBetweenRounds: 35,
        restBetweenExercises: 10,
        exercises: [
          ex('Ring Face Pull to External Rotation', 45, 'Pull toward the eyes, rotate smoothly, and keep the neck relaxed.', ['upper back', 'rear delts', 'rotator cuff'], ['Gymnastic Rings'], { targetReps: 10 }),
          ex('Single-Leg Glute Bridge - Alternating', 60, 'Bridge on the left leg, then switch to the right halfway and keep the pelvis level.', ['glutes', 'hamstrings', 'core'], ['Yoga Mat'], { switchSides: true }),
          ex('Band Chop - Alternating', 60, 'Chop from high to low on the left, then switch to the right halfway without twisting the knees.', ['obliques', 'lats', 'shoulders'], ['Resistance Bands'], { switchSides: true }),
        ],
      },
    ],
    coolDown: [
      ex('Forearm Extensor Stretch - Alternating', 60, 'Stretch the left forearm gently, then switch to the right halfway.', ['forearms', 'wrists'], undefined, { switchSides: true }),
      ex('Lat and Triceps Prayer Stretch', 70, 'Bias the left side, then switch toward the right halfway and breathe into the ribs.', ['lats', 'triceps', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
      ex('Crocodile Breathing', 60, 'Breathe into the floor and let the trunk downshift.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords: 'Power, rings, pull-ups, posture, and trunk all got a distinct signal. Leave the legs springy for Saturday.',
  });
}

function augustLeverAndCleanPressConjugate(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-08-conjugate-lever-clean-press-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Monday conjugate emphasis: lever pulling and offset hinging first, then crisp three-rep clean-and-press sets per side. No grinding or wrist impact.',
    name: 'Front Lever, Offset Hinge, and Clean-Press Triples',
    description: 'A climbing-relevant pull and trunk session that pairs lever practice with a new offset hinge angle and treats three clean-and-press reps per side as established training capacity.',
    difficulty: 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: 240,
    calorieRange: { low: 200, high: 290 },
    focusAreas: ['advanced calisthenics', 'strength', 'posterior chain', 'clean and press', 'climbing'],
    muscleGroupsTargeted: ['lats', 'back', 'biceps', 'hamstrings', 'glutes', 'shoulders', 'triceps', 'core'],
    warmUp: [
      augustRopeRamp(),
      ex('Wrist Tendon Glides', 45, 'Move through open hand, hook, fist, and straight-fist shapes without strain.', ['wrists', 'forearms']),
      ex('Scapular Pull-up to Hollow', 45, 'Set the shoulder blades, then briefly connect the ribs and pelvis into a hollow line.', ['lats', 'lower traps', 'core'], ['Pull-up Bar']),
      ex('Kettlebell Kickstand Hinge Groove', 60, 'Hinge with the left leg loaded, then switch to the right halfway using the back toes for balance.', ['hamstrings', 'glutes', 'core'], ['Kettlebell'], { switchSides: true }),
      ex('Ring Pushup Turnout Rehearsal', 40, 'Use an easy angle and practice a quiet turnout only at full support.', ['chest', 'triceps', 'shoulders', 'core'], ['Gymnastic Rings']),
    ],
    circuits: [
      {
        name: 'Lever and Offset Strength',
        rounds: 3,
        restBetweenRounds: 60,
        restBetweenExercises: 12,
        exercises: [
          ex('Tuck Front Lever Pulls', 40, 'Pull from an active hang toward a compact tuck lever and stop before the shoulders lose position.', ['lats', 'back', 'biceps', 'core'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Ring Pushups with Turnout', 45, 'Lower under control, press cleanly, and turn the rings out only at the top.', ['chest', 'triceps', 'shoulders', 'core'], ['Gymnastic Rings'], { targetReps: 10 }),
          ex('Kickstand Kettlebell Romanian Deadlift - Alternating', 60, 'Load the left leg with the back toes down, then switch to the right halfway and keep the pelvis square.', ['hamstrings', 'glutes', 'core'], ['Kettlebell'], { switchSides: true }),
          ex('Fitness Ball Stir-the-Pot', 45, 'Draw small circles in both directions without letting the ribs flare.', ['core', 'shoulders'], ['Fitness Ball', 'Yoga Mat']),
        ],
      },
      {
        name: 'Established Clean-Press Capacity',
        rounds: 2,
        restBetweenRounds: 60,
        restBetweenExercises: 15,
        exercises: [
          ex('50 lb Kettlebell Clean and Press - Right', 50, 'Perform up to three crisp right-side reps with a quiet catch and stable lockout. Stop before grinding or wrist impact.', ['glutes', 'back', 'shoulders', 'triceps', 'core'], ['Kettlebell'], { targetReps: 3 }),
          ex('50 lb Kettlebell Clean and Press - Left', 50, 'Match the right side with up to three crisp left-side reps. Use fewer reps if the rack or overhead path changes.', ['glutes', 'back', 'shoulders', 'triceps', 'core'], ['Kettlebell'], { targetReps: 3 }),
          ex('Ring L-Sit or Tuck Support', 40, 'Press tall through the rings and hold the hardest clean tuck or L-sit variation available.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
        ],
      },
    ],
    coolDown: [
      ex('Forearm and Wrist Reset', 60, 'Move both wrists gently through flexion, extension, and circles.', ['forearms', 'wrists']),
      ex('Hamstring Floss - Alternating', 70, 'Floss the left hamstring gently, then switch to the right halfway without forcing range.', ['hamstrings', 'calves'], ['Yoga Mat'], { switchSides: true }),
      ex('Lat Prayer Breathing', 60, 'Sink back, breathe into the side ribs, and let the shoulders soften.', ['lats', 'shoulders', 'diaphragm'], ['Yoga Mat']),
    ],
    partingWords: 'The clean and press is now training, not a one-rep goal. Quality triples and lever control move the baseline forward.',
  });
}

function augustHandstandSkinTheCatConjugate(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-08-conjugate-handstand-skin-the-cat-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Post-blood-draw session: train after eating and hydrating, keep RPE 6-7, and use this as skill practice rather than a conditioning test.',
    name: 'Handstand Line, Skin the Cat, and Unilateral Legs',
    description: 'A moderate conjugate skill day for vertical pressing, shoulder extension, supported single-leg strength, anti-rotation, and knee-friendly lower-leg capacity.',
    difficulty: 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: 210,
    calorieRange: { low: 170, high: 255 },
    focusAreas: ['advanced calisthenics', 'skill', 'shoulder mobility', 'unilateral strength', 'longevity'],
    muscleGroupsTargeted: ['shoulders', 'triceps', 'back', 'quads', 'glutes', 'calves', 'core'],
    warmUp: [
      augustRopeRamp(),
      ex('Ankle Rockers and Tibialis Raises', 60, 'Alternate smooth ankle rocks with easy wall-supported tibialis raises. Stop if the left knee becomes uncomfortable.', ['ankles', 'tibialis anterior', 'calves', 'knees']),
      ex('Wrist Rocks and Palm Lifts', 45, 'Warm wrist extension gradually and keep pressure comfortable.', ['wrists', 'forearms'], ['Yoga Mat']),
      ex('Wall Handstand Line Drill', 45, 'Use a chest-to-wall or pike setup and practice stacked ribs, hips, and shoulders without fatigue.', ['shoulders', 'core', 'triceps'], ['Yoga Mat']),
      ex('Ring Shoulder-Extension Rehearsal', 45, 'Use low rings and foot support to explore a shallow, pain-free shoulder-extension range.', ['shoulders', 'chest', 'biceps'], ['Gymnastic Rings']),
    ],
    circuits: [
      {
        name: 'Calisthenics Skill Rotation',
        rounds: 3,
        restBetweenRounds: 70,
        restBetweenExercises: 15,
        exercises: [
          ex('Supported Pistol Squat - Right', 45, 'Use the rings for balance and perform controlled right-leg reps with two reps in reserve.', ['quads', 'glutes', 'core'], ['Gymnastic Rings'], { targetReps: 5 }),
          ex('Supported Pistol Squat - Left', 45, 'Use the same assistance on the left and stop for any knee discomfort.', ['quads', 'glutes', 'core'], ['Gymnastic Rings'], { targetReps: 4 }),
          ex('Pike Handstand Pushups', 40, 'Use a high-hip pike or wall-assisted variation and stop before the line changes.', ['shoulders', 'triceps', 'upper chest', 'core'], ['Yoga Mat'], { targetReps: 6 }),
          ex('Skin the Cat Progression', 45, 'Use low rings and foot assistance as needed. Move through a comfortable range without dropping into the shoulders.', ['shoulders', 'lats', 'chest', 'core'], ['Gymnastic Rings'], { targetReps: 3 }),
          ex('Band Pallof Press - Alternating', 60, 'Press from the left side, then switch to the right halfway while resisting rotation.', ['core', 'obliques', 'shoulders'], ['Resistance Bands'], { switchSides: true }),
        ],
      },
      {
        name: 'Knee and Groin Capacity',
        rounds: 2,
        restBetweenRounds: 35,
        restBetweenExercises: 10,
        exercises: [
          ex('Wall Tibialis Raise', 45, 'Lift the toes toward the shins with the heels planted and use a small pain-free range.', ['tibialis anterior', 'ankles'], undefined, { targetReps: 15 }),
          ex('Copenhagen Plank - Alternating', 60, 'Use a short-lever left-side hold, then switch to the right halfway and keep the shoulder stacked.', ['adductors', 'obliques', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
          ex('Band Reverse Fly', 45, 'Open the band at chest height with soft elbows and a relaxed neck.', ['rear delts', 'upper back'], ['Resistance Bands'], { targetReps: 12 }),
        ],
      },
    ],
    coolDown: [
      ex('Couch Stretch - Alternating', 90, 'Open the left hip and quad, then switch to the right halfway.', ['hip flexors', 'quads'], ['Yoga Mat'], { switchSides: true }),
      ex('Wrist Flexor Stretch - Alternating', 60, 'Stretch the left wrist gently, then switch to the right halfway.', ['forearms', 'wrists'], undefined, { switchSides: true }),
      ex('Supine Breathing', 60, 'Lie down and lengthen the exhale until breathing feels settled.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords: 'New skills, different angles, and no need to turn a blood-draw day into a toughness test.',
  });
}

function augustRingTransitionConjugate(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-08-conjugate-ring-transition-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Friday skill-density session: learn a ring transition and kettlebell high-pull pattern at RPE 7, leaving the calves and feet fresh for Saturday intervals.',
    name: 'Ring Transition, Archer Push, and Kettlebell High Pull',
    description: 'A distinct whole-body skill session combining assisted ring-transition mechanics, a new pressing angle, lateral leg strength, kettlebell power, and trunk control.',
    difficulty: 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: 235,
    calorieRange: { low: 195, high: 285 },
    focusAreas: ['advanced calisthenics', 'skill', 'power', 'full body', 'core'],
    muscleGroupsTargeted: ['back', 'lats', 'chest', 'shoulders', 'triceps', 'glutes', 'hamstrings', 'quads', 'core'],
    warmUp: [
      augustRopeRamp(),
      ex('False-Grip Wrist Prep', 50, 'Use the rings lightly to explore a comfortable false-grip angle without loading body weight.', ['wrists', 'forearms'], ['Gymnastic Rings']),
      ex('Kettlebell Hike to High-Pull Path', 45, 'Rehearse a close, powerful path without muscling the bell with the arms.', ['glutes', 'hamstrings', 'upper back'], ['Kettlebell']),
      ex('Ring Support Scap Shrugs', 40, 'Use foot assistance and move only through the shoulder blades.', ['shoulders', 'chest', 'upper back'], ['Gymnastic Rings']),
      ex('Lateral Squat Shift', 60, 'Shift toward the left hip, then the right, keeping both feet planted and the left knee comfortable.', ['adductors', 'quads', 'glutes'], ['Yoga Mat']),
    ],
    circuits: [
      {
        name: 'Transition and Power Skill',
        rounds: 3,
        restBetweenRounds: 60,
        restBetweenExercises: 10,
        exercises: [
          ex('Foot-Assisted Ring Muscle-Up Transition', 45, 'Keep the feet down, pull the rings toward the ribs, and rotate smoothly into a supported dip position.', ['lats', 'back', 'biceps', 'chest', 'triceps'], ['Gymnastic Rings'], { targetReps: 5 }),
          ex('Kettlebell High Pull Technique', 45, 'Use five to eight hip-driven reps with a relaxed grip. Keep the bell close and stop if the arm starts muscling it.', ['glutes', 'hamstrings', 'upper back', 'core'], ['Kettlebell'], { targetReps: 8 }),
          ex('Ring Archer Pushup', 40, 'Shift toward one ring, alternate sides each rep, and use a body angle that keeps both shoulders controlled.', ['chest', 'triceps', 'shoulders', 'core'], ['Gymnastic Rings'], { targetReps: 8 }),
          ex('Supported Cossack Squat - Alternating', 60, 'Use the rings and move toward the left leg, then switch toward the right halfway. Keep the range pain-free.', ['quads', 'glutes', 'adductors'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Ring Body Saw', 45, 'Use forearms or hands in the rings and glide through a short range without sagging.', ['core', 'shoulders', 'lats'], ['Gymnastic Rings']),
        ],
      },
      {
        name: 'Rotation and Shoulder Finish',
        rounds: 2,
        restBetweenRounds: 40,
        restBetweenExercises: 10,
        exercises: [
          ex('Half-Kneeling Dumbbell Windmill - Alternating', 60, 'Hold a light dumbbell on the left and rotate slowly, then switch to the right halfway.', ['obliques', 'shoulders', 'hips'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
          ex('Ring Tuck Support Hold', 40, 'Press tall and float one or both feet only while the rings stay quiet.', ['core', 'hip flexors', 'triceps', 'shoulders'], ['Gymnastic Rings']),
          ex('Band No-Money Drill', 45, 'Rotate the hands apart with elbows near the ribs and the neck relaxed.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { targetReps: 12 }),
        ],
      },
    ],
    coolDown: [
      ex('Pigeon Pose - Alternating', 90, 'Open the left hip, then switch to the right halfway without forcing range.', ['glutes', 'hips'], ['Yoga Mat'], { switchSides: true }),
      ex('Forearm Flexor Stretch - Alternating', 60, 'Stretch the left forearm gently, then switch to the right halfway.', ['forearms', 'wrists'], undefined, { switchSides: true }),
      ex('Box Breathing', 60, 'Use easy equal-count inhales, holds, exhales, and pauses.', ['diaphragm', 'core'], ['Yoga Mat']),
    ],
    partingWords: 'A new ring pathway, a new kettlebell pathway, and enough restraint to hit Saturday well.',
  });
}

function augustConjugateSkillCheckpoint(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-08-conjugate-skill-checkpoint-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'End-of-month conjugate checkpoint, not a max test: repeat established clean-press triples, then sample pull-up, rings, skin-the-cat, pistol, and trunk skills with clean technique.',
    name: 'August Conjugate Whole-Body Skill Checkpoint',
    description: 'A broad quality check across kettlebell power, clean-and-press capacity, advanced pulling, ring support, unilateral legs, shoulder mobility, and trunk strength.',
    difficulty: 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: 245,
    calorieRange: { low: 205, high: 295 },
    focusAreas: ['advanced calisthenics', 'strength', 'clean and press', 'skill checkpoint', 'full body'],
    muscleGroupsTargeted: ['glutes', 'hamstrings', 'quads', 'shoulders', 'triceps', 'back', 'lats', 'chest', 'core'],
    warmUp: [
      augustRopeRamp(),
      ex('Kettlebell Hike and Clean Path Prep', 45, 'Rehearse a crisp hike, then a close clean path with a quiet catch.', ['hamstrings', 'glutes', 'back', 'shoulders'], ['Kettlebell']),
      ex('Ring Support and Turnout Prep', 45, 'Use the feet to assist a tall support and gentle turnout.', ['shoulders', 'chest', 'triceps'], ['Gymnastic Rings']),
      ex('Scapular Pull-up to Tuck', 45, 'Set the shoulder blades and add one or two easy tuck raises.', ['lats', 'shoulders', 'core'], ['Pull-up Bar']),
      ex('Supported Squat-to-Pistol Shift', 45, 'Use the rings to shift toward each leg and check that the left knee feels normal.', ['quads', 'glutes', 'core'], ['Gymnastic Rings']),
    ],
    circuits: [
      {
        name: 'Power, Pull, and Press Baseline',
        rounds: 2,
        restBetweenRounds: 75,
        restBetweenExercises: 15,
        exercises: [
          ex('Two-Hand Kettlebell Swing', 45, 'Use ten to twelve crisp reps and park the bell before power fades.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 12 }),
          ex('Chest-to-Bar Pull-ups', 40, 'Use strict high pulls while speed and shoulder position stay consistent.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Ring Dips', 40, 'Use a controlled shoulder-friendly depth and leave a rep in reserve.', ['chest', 'triceps', 'shoulders'], ['Gymnastic Rings'], { targetReps: 6 }),
          ex('50 lb Kettlebell Clean and Press - Right', 50, 'Perform up to three crisp right-side reps with a quiet catch. No grinding.', ['glutes', 'back', 'shoulders', 'triceps', 'core'], ['Kettlebell'], { targetReps: 3 }),
          ex('50 lb Kettlebell Clean and Press - Left', 50, 'Match the right side with up to three crisp left-side reps and no wrist impact.', ['glutes', 'back', 'shoulders', 'triceps', 'core'], ['Kettlebell'], { targetReps: 3 }),
        ],
      },
      {
        name: 'Mobility, Single-Leg, and Support Skills',
        rounds: 2,
        restBetweenRounds: 50,
        restBetweenExercises: 10,
        exercises: [
          ex('Skin the Cat Progression', 45, 'Use foot assistance and a pain-free shoulder range for two or three controlled reps.', ['shoulders', 'lats', 'chest', 'core'], ['Gymnastic Rings'], { targetReps: 3 }),
          ex('Supported Pistol Squat - Right', 40, 'Use the rings for controlled right-leg reps with no grinding.', ['quads', 'glutes', 'core'], ['Gymnastic Rings'], { targetReps: 5 }),
          ex('Supported Pistol Squat - Left', 40, 'Use the same assistance on the left and stop for any knee warning.', ['quads', 'glutes', 'core'], ['Gymnastic Rings'], { targetReps: 4 }),
          ex('Ring L-Sit or Tuck Support', 35, 'Press tall and hold the hardest clean variation that keeps the rings quiet.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
          ex('Kettlebell Suitcase March - Alternating', 60, 'March with the bell on the left, then switch to the right halfway without leaning.', ['obliques', 'grip', 'hips'], ['Kettlebell'], { switchSides: true }),
        ],
      },
    ],
    coolDown: [
      ex('Forearm and Wrist Reset', 60, 'Move the wrists gently through flexion, extension, and circles.', ['forearms', 'wrists']),
      ex('Yoga Wheel Chest Opener', 55, 'Let the chest and shoulders relax over the wheel.', ['chest', 'shoulders', 'thoracic spine'], ['Yoga wheel']),
      ex('Crocodile Breathing', 70, 'Breathe into the floor and let the whole trunk downshift.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords: 'This is the new baseline: broad skill, strong positions, balanced tissue stress, and no need to chase a one-rep milestone already surpassed.',
  });
}

function buildAugustHomeWeek(startDate: string, phase: AugustPhase): ProgrammedWorkout[] {
  const saturdayDate = addDays(startDate, 5);
  const saturdayWorkout = saturdayDate === '2026-08-22'
    ? augustSaturdayJumpRopeVo2(saturdayDate, 120)
    : saturdayDate === '2026-08-29'
      ? augustSaturdayJumpRopeVo2(saturdayDate, 180)
      : augustSaturdayMobility(saturdayDate);

  return [
    augustMondayStrength(startDate, phase),
    augustTuesdayStrength(addDays(startDate, 1), phase),
    augustClimbingWarmup(addDays(startDate, 2)),
    augustAntagonistSnack(addDays(startDate, 2)),
    augustZone2(addDays(startDate, 3), phase),
    augustFridayStrength(addDays(startDate, 4), phase),
    saturdayWorkout,
    augustClimbingWarmup(addDays(startDate, 6), true),
  ];
}

const AUGUST_TRAVEL_OVERRIDE_START_DATE = '2026-08-14';
const AUGUST_TRAVEL_OVERRIDE_END_DATE = '2026-08-17';

const AUGUST_TRAVEL_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  augustDriveReset('2026-08-14', 'Departure'),
  augustCottageDensity('2026-08-15'),
  augustCottageFullBodyB('2026-08-16'),
  augustDriveReset('2026-08-17', 'Return'),
];

const AUGUST_TRANSITION_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  augustSaturdayMobility('2026-08-01'),
  augustClimbingWarmup('2026-08-02', true),
];

const AUGUST_HOME_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...buildAugustHomeWeek('2026-08-03', 1),
  ...buildAugustHomeWeek('2026-08-10', 2),
  ...buildAugustHomeWeek('2026-08-17', 3),
  ...buildAugustHomeWeek('2026-08-24', 4),
].filter(
  (programmedWorkout) =>
    (programmedWorkout.date < AUGUST_TRAVEL_OVERRIDE_START_DATE ||
      programmedWorkout.date > AUGUST_TRAVEL_OVERRIDE_END_DATE) &&
    programmedWorkout.date < '2026-08-19'
);

const AUGUST_REMAINING_CONJUGATE_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  augustConjugateClimbingWarmup('2026-08-19', 'high-step'),
  augustConjugateAntagonistSnack('2026-08-19', 'ring-support'),
  augustZone2('2026-08-20', 3),
  augustRingsPowerConjugate('2026-08-21'),
  augustConjugateClimbingWarmup('2026-08-23', 'lock-off'),
  augustLeverAndCleanPressConjugate('2026-08-24'),
  augustHandstandSkinTheCatConjugate('2026-08-25'),
  augustConjugateClimbingWarmup('2026-08-26', 'tension'),
  augustConjugateAntagonistSnack('2026-08-26', 'scapular-balance'),
  augustSaturdayJumpRopeVo2('2026-08-27', 120),
  augustRingTransitionConjugate('2026-08-28'),
  augustSaturdayJumpRopeVo2('2026-08-29', 180),
  augustConjugateClimbingWarmup('2026-08-30', 'flow'),
  augustConjugateSkillCheckpoint('2026-08-31'),
];

const AUGUST_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...AUGUST_TRANSITION_PROGRAMMED_WORKOUTS,
  ...AUGUST_HOME_PROGRAMMED_WORKOUTS,
  ...AUGUST_TRAVEL_PROGRAMMED_WORKOUTS,
  ...AUGUST_REMAINING_CONJUGATE_PROGRAMMED_WORKOUTS,
];

type SeptemberPhase = 1 | 2 | 3 | 4 | 5;
type SeptemberStrengthDay = 'monday' | 'tuesday' | 'friday';
type SeptemberClimbingStyle = 'compression' | 'lock-off' | 'tension' | 'flow' | 'footwork';

const SEPTEMBER_PHASE_LABELS: Record<SeptemberPhase, string> = {
  1: 'Bridge',
  2: 'Base',
  3: 'Build',
  4: 'Density',
  5: 'Consolidate',
};

function septemberRopeRamp(duration = 45): ExerciseSeed {
  return ex(
    'Jump Rope Easy Bounce or Fast March',
    duration,
    'Use quiet basic bounce or alternating feet to get warm. Skip boxer step, and switch to fast marching at the first foot, calf, Achilles, or knee warning.',
    ['cardiovascular system', 'calves', 'coordination'],
    ['Jump Rope']
  );
}

function septemberStrengthWarmUp(day: SeptemberStrengthDay, phase: SeptemberPhase): ExerciseSeed[] {
  const rope = septemberRopeRamp(phase === 5 ? 35 : 45);
  if (day === 'monday') {
    return [
      rope,
      ex('Wrist Tendon Glides', 40, 'Move through comfortable wrist and finger positions without loading the right biceps or forearm aggressively.', ['wrists', 'forearms']),
      ex('Scapular Pull-up to Hollow', 40, 'Set the shoulder blades, add a gentle hollow shape, and keep the elbows straight.', ['lats', 'shoulders', 'core'], ['Pull-up Bar']),
      ex('Kettlebell Hinge and Quiet-Catch Groove', 50, 'Rehearse a crisp hinge and close clean path. Keep the catch quiet and the wrist neutral.', ['glutes', 'hamstrings', 'back', 'shoulders'], ['Kettlebell']),
      ex('Dead Bug Lat Press', 45, 'Press the arms into the floor or a light band while alternating legs and keeping the ribs down.', ['core', 'lats'], ['Yoga Mat']),
    ];
  }
  if (day === 'tuesday') {
    return [
      rope,
      ex('Ankle Rockers and Tibialis Raises', 55, 'Alternate ankle rocks with controlled toe raises and keep the left knee comfortable.', ['ankles', 'tibialis anterior', 'calves', 'knees']),
      ex('90/90 Hip Switches', 50, 'Rotate between sides smoothly and stay tall through the trunk.', ['hips', 'glutes'], ['Yoga Mat']),
      ex('Wall Handstand Line Drill', 45, 'Use a pike or chest-to-wall setup and practice a stacked line without fatigue.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
      ex('Band Wall Slides', 45, 'Slide upward while keeping the ribs quiet and the neck relaxed.', ['shoulders', 'serratus', 'upper back'], ['Resistance Bands']),
    ];
  }
  return [
    rope,
    ex('Thoracic Reach-Through - Alternating', 50, 'Rotate left, then right, and breathe into the upper back.', ['thoracic spine', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
    ex('Ring Support Scap Press', 40, 'Set the rings once at the height named for the first circuit and use foot assistance for pain-free scapular motion.', ['shoulders', 'chest', 'upper back'], ['Gymnastic Rings']),
    ex('Half-Kneeling Hip Flexor Reach - Alternating', 60, 'Open the left hip, then switch to the right halfway without arching the back.', ['hip flexors', 'glutes', 'core'], ['Yoga Mat'], { switchSides: true }),
    ex('Kettlebell Hike-Path Rehearsal', 40, 'Practice a close, hip-driven path and park the bell before fatigue.', ['glutes', 'hamstrings', 'upper back'], ['Kettlebell']),
  ];
}

function septemberStrengthCoolDown(day: SeptemberStrengthDay): ExerciseSeed[] {
  if (day === 'monday') {
    return [
      ex('Forearm and Wrist Reset', 55, 'Move both wrists gently through flexion, extension, and circles.', ['forearms', 'wrists']),
      ex('Hamstring Floss - Alternating', 70, 'Floss the left hamstring, then the right, without forcing range.', ['hamstrings', 'calves'], ['Yoga Mat'], { switchSides: true }),
      ex('Lat Prayer Breathing', 60, 'Sink back and breathe into the side ribs while the shoulders soften.', ['lats', 'shoulders', 'diaphragm'], ['Yoga Mat']),
    ];
  }
  if (day === 'tuesday') {
    return [
      ex('Couch Stretch - Alternating', 80, 'Open the left hip and quad, then switch right halfway.', ['hip flexors', 'quads'], ['Yoga Mat'], { switchSides: true }),
      ex('Wrist Flexor Stretch - Alternating', 60, 'Stretch the left forearm gently, then switch to the right without loading the biceps tendon.', ['forearms', 'wrists'], undefined, { switchSides: true }),
      ex('Supine Breathing', 60, 'Lengthen the exhale until the trunk and shoulders settle.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ];
  }
  return [
    ex('Pigeon Pose - Alternating', 80, 'Open the left hip, then switch right halfway without forcing depth.', ['glutes', 'hips'], ['Yoga Mat'], { switchSides: true }),
    ex('Yoga Wheel Chest Opener', 55, 'Relax the chest and upper back over the wheel.', ['chest', 'shoulders', 'thoracic spine'], ['Yoga wheel']),
    ex('Crocodile Breathing', 60, 'Breathe into the floor and let the whole trunk downshift.', ['diaphragm', 'low back'], ['Yoga Mat']),
  ];
}

function septemberMondayStrength(date: string, phase: SeptemberPhase): ProgrammedWorkout {
  const variations: Record<SeptemberPhase, { name: string; coachNotes: string; description: string; circuits: CircuitSeed[]; partingWords: string }> = {
    1: {
      name: 'Recovery Hinge and Scapular Reset',
      coachNotes: 'Bridge-session fallback at RPE 6: restore hinge and pulling positions without testing the Aug. 31 checkpoint again.',
      description: 'A low-cost whole-body reset for hinge mechanics, scapular control, pressing, and trunk stiffness.',
      circuits: [{ name: 'Recovery Strength', rounds: 2, restBetweenRounds: 65, restBetweenExercises: 15, exercises: [
        ex('Kettlebell Deadlift', 45, 'Use eight smooth reps and keep the bell close.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 8 }),
        ex('Neutral-Grip Pull-ups', 35, 'Use crisp reps with two reps in reserve.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 4 }),
        ex('Floor Pushup', 40, 'Use controlled reps and a quiet rib position.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 10 }),
        ex('Dead Bug with Reach', 45, 'Alternate slowly without losing low-back contact.', ['core', 'hip flexors'], ['Yoga Mat']),
      ] }],
      partingWords: 'Restore the shapes and leave fresher than you started.',
    },
    2: {
      name: 'Clean-Press Volume and Horizontal Pull',
      coachNotes: 'Hard-but-clean Monday at RPE 7-8. Six clean-and-press reps are established; use submaximal fours with quiet catches, not a rep test.',
      description: 'Kettlebell power, strong pulling and pressing, submaximal clean-press volume, and targeted L-sit endurance.',
      circuits: [
        { name: 'Power and Pull', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Two-Hand Kettlebell Swing', 40, 'Use ten to twelve crisp reps. Park the bell if power or back position changes.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 12 }),
          ex('Chest-to-Bar Pull-ups', 35, 'Use up to five clean reps and stop before height drops.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Weighted Vest Pushup', 40, 'Use the vest only while the plank stays crisp.', ['chest', 'triceps', 'core'], ['Weight Vest', 'Yoga Mat'], { targetReps: 10 }),
          ex('Fitness Ball Stir-the-Pot', 40, 'Draw small circles in both directions without rib flare.', ['core', 'shoulders'], ['Fitness Ball', 'Yoga Mat']),
        ] },
        { name: 'Quiet-Catch Press and Support', rounds: 2, restBetweenRounds: 70, restBetweenExercises: 15, exercises: [
          ex('50 lb Kettlebell Clean and Press - Right', 55, 'Perform up to four crisp reps with a quiet catch and neutral wrist. Stop before grinding.', ['glutes', 'back', 'shoulders', 'triceps', 'core'], ['Kettlebell'], { targetReps: 4 }),
          ex('50 lb Kettlebell Clean and Press - Left', 55, 'Match the right side only while rack and lockout remain clean.', ['glutes', 'back', 'shoulders', 'triceps', 'core'], ['Kettlebell'], { targetReps: 4 }),
          ex('Ring L-Sit to Tuck Intervals', 45, 'At one stable support height, hold L-sit briefly, switch to tuck before form breaks, and accumulate clean time.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
        ] },
      ],
      partingWords: 'Build repeatable strength from the new baseline; do not spend it on a max.',
    },
    3: {
      name: 'Offset Hinge and Lever Pulls',
      coachNotes: 'Build Monday at RPE 7-8 with offset lower-body loading, lever pulling, and a different pressing angle.',
      description: 'A conjugate pull-and-hinge session using offset stance, lever mechanics, floor pressing, and trunk anti-extension.',
      circuits: [
        { name: 'Offset Strength', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Kickstand Kettlebell Romanian Deadlift - Alternating', 60, 'Load the left leg, then switch right halfway and keep the pelvis square.', ['hamstrings', 'glutes', 'core'], ['Kettlebell'], { switchSides: true }),
          ex('Tuck Front Lever Pulls', 40, 'Pull through a compact range and stop before shoulder position changes.', ['lats', 'back', 'biceps', 'core'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Dumbbell Floor Press - Alternating', 60, 'Press the 30 lb dumbbell on the left, then switch to the right halfway.', ['chest', 'triceps', 'shoulders', 'core'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
          ex('Fitness Ball Body Saw', 40, 'Use a short range and keep the ribs stacked.', ['core', 'shoulders', 'lats'], ['Fitness Ball', 'Yoga Mat']),
        ] },
        { name: 'Carry and Pull Finish', rounds: 2, restBetweenRounds: 45, restBetweenExercises: 12, exercises: [
          ex('Commando Pull-ups - Alternating Lead', 45, 'Alternate which shoulder approaches the bar and keep the reps smooth.', ['lats', 'back', 'biceps', 'core'], ['Pull-up Bar'], { targetReps: 6 }),
          ex('Kettlebell Suitcase March - Alternating', 60, 'March on the left, then switch right halfway without leaning.', ['obliques', 'grip', 'hips'], ['Kettlebell'], { switchSides: true }),
          ex('Hollow-to-Tuck Rock', 40, 'Rock only while the low back stays heavy.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Different angles, same durable patterns: pull, hinge, press, carry, brace.',
    },
    4: {
      name: 'Power Density and Pull-up Grip',
      coachNotes: 'Density Monday at RPE 8 with controlled failure boundaries. Keep swings at 10-12 and leave one clean pull-up rep in reserve.',
      description: 'A dense power circuit with dead-stop swings, changing pull-up grips, floor pressing, rotation, and support strength.',
      circuits: [
        { name: 'Power Density', rounds: 3, restBetweenRounds: 55, restBetweenExercises: 10, exercises: [
          ex('Dead-Stop Kettlebell Swing', 40, 'Reset every rep and use ten powerful repetitions.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 10 }),
          ex('Mixed-Grip Pull-up Set', 40, 'Use a neutral, chin-up, or wide grip that feels strong today and stop one rep early.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Tempo Floor Pushup', 40, 'Lower for three seconds and press smoothly.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Hollow Body Rocks', 35, 'Use small rocks with the low back anchored.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
        { name: 'Rotation and Support', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Heavy-Band Half-Kneeling Chop - Alternating', 60, 'Chop from the left with the purple or next-heavier band, then switch to the right halfway.', ['obliques', 'shoulders', 'hips'], ['Resistance Bands', 'Yoga Mat'], { switchSides: true }),
          ex('Kettlebell Front-Rack March - Alternating', 60, 'March with a quiet rack on the left, then right. Stop if the bell impacts the wrist.', ['core', 'shoulders', 'hips'], ['Kettlebell'], { switchSides: true }),
          ex('Ring L-Sit or Tuck Support', 40, 'Keep one stable support height and accumulate clean hold time before switching to tuck.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
        ] },
      ],
      partingWords: 'Dense does not mean sloppy. Protect the shapes and the density takes care of itself.',
    },
    5: {
      name: 'Clean Positions and Core Deload',
      coachNotes: 'Consolidation Monday at RPE 6: cut volume, rehearse clean positions, and finish with more energy than the prior three Mondays.',
      description: 'A reduced-volume hinge, pull, press, rack, and trunk session to absorb September training.',
      circuits: [
        { name: 'Deload Strength', rounds: 2, restBetweenRounds: 70, restBetweenExercises: 15, exercises: [
          ex('Kettlebell Deadlift', 45, 'Use eight smooth reps with a firm brace.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 8 }),
          ex('Scapular Pull-ups', 35, 'Move only through the shoulder blades.', ['lats', 'lower traps', 'shoulders'], ['Pull-up Bar']),
          ex('Low-Ring Pushup', 40, 'Keep the low rings fixed and use an easy body angle.', ['chest', 'triceps', 'core'], ['Gymnastic Rings'], { targetReps: 8 }),
          ex('Dead Bug with Reach', 45, 'Alternate slowly without losing trunk position.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
        { name: 'Rack and Support Rehearsal', rounds: 2, restBetweenRounds: 45, restBetweenExercises: 12, exercises: [
          ex('Kettlebell Clean to Rack - Alternating', 60, 'Use two quiet catches on the left, then switch to the right halfway. No overhead press today.', ['glutes', 'back', 'shoulders', 'core'], ['Kettlebell'], { switchSides: true, targetReps: 4 }),
          ex('Ring Tuck Support Hold', 35, 'At one support height, press tall and stop before shaking changes the shoulder position.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
        ] },
      ],
      partingWords: 'Consolidation is training too. Bank the month instead of squeezing it dry.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-09-${phase}-monday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${SEPTEMBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: variation.description,
    difficulty: phase === 5 || phase === 1 ? 'intermediate' : 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: phase === 5 ? 205 : 250,
    calorieRange: phase === 5 ? { low: 165, high: 250 } : { low: 205, high: 305 },
    focusAreas: ['strength', 'conjugate training', 'posterior chain', 'pulling', 'core'],
    muscleGroupsTargeted: ['glutes', 'hamstrings', 'back', 'lats', 'chest', 'shoulders', 'core'],
    warmUp: septemberStrengthWarmUp('monday', phase),
    circuits: variation.circuits,
    coolDown: septemberStrengthCoolDown('monday'),
    partingWords: variation.partingWords,
  });
}

function septemberTuesdayStrength(date: string, phase: SeptemberPhase): ProgrammedWorkout {
  const variations: Record<SeptemberPhase, { name: string; coachNotes: string; description: string; circuits: CircuitSeed[]; partingWords: string }> = {
    1: {
      name: 'Post-Checkpoint Recovery Strength',
      coachNotes: 'The Aug. 31 checkpoint was hard and successful. Keep this Tuesday at RPE 6 with no deep ring extension and no near-failure pistols.',
      description: 'A moderate bridge day for lateral hip range, handstand alignment, unilateral pressing, lower-leg capacity, and trunk control.',
      circuits: [
        { name: 'Recovery Skill', rounds: 2, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Supported Cossack Squat - Alternating', 60, 'Use the rings at one stable support height, move into the strong left squat side while the right hamstring lengthens, then switch right halfway.', ['quads', 'glutes', 'adductors', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Wall Handstand Isometric', 35, 'Use a pike or wall position and hold a clean stacked line.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
          ex('Half-Kneeling 30 lb Dumbbell Press - Alternating', 60, 'Press the 30 lb dumbbell on the left, then switch right halfway with ribs stacked.', ['shoulders', 'triceps', 'core'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
          ex('Band Reverse Fly', 40, 'Open the band with a relaxed neck.', ['rear delts', 'upper back'], ['Resistance Bands'], { targetReps: 12 }),
        ] },
        { name: 'Knee and Trunk Capacity', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Wall Tibialis Raise', 40, 'Raise the toes with heels planted and use a pain-free range.', ['tibialis anterior', 'ankles'], undefined, { targetReps: 15 }),
          ex('Side Plank - Alternating', 60, 'Hold left, then right, with the shoulder stacked.', ['obliques', 'shoulders', 'glutes'], ['Yoga Mat'], { switchSides: true }),
          ex('Supported Hip Airplane - Alternating', 70, 'Rotate slowly on the left, then switch to the right halfway with support.', ['glutes', 'hips', 'core'], undefined, { switchSides: true }),
        ] },
      ],
      partingWords: 'Today protects tomorrow: quality positions without borrowing recovery.',
    },
    2: {
      name: 'Tempo Pistols and Handstand Line',
      coachNotes: 'Moderate RPE 6-7. Five unsupported pistols per side are established; train slow quality reps with support nearby, not failure.',
      description: 'Single-leg control, vertical pressing, inversion strength, anti-rotation, and lower-leg durability.',
      circuits: [
        { name: 'Unilateral and Inversion Skill', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Tempo Pistol Squat - Right', 40, 'Use four to five slow right-side reps with the rings nearby for balance.', ['quads', 'glutes', 'core'], ['Gymnastic Rings'], { targetReps: 5 }),
          ex('Tempo Pistol Squat - Left', 40, 'Match the right only while depth and knee tracking stay comfortable.', ['quads', 'glutes', 'core'], ['Gymnastic Rings'], { targetReps: 5 }),
          ex('Elevated Pike Handstand Pushup', 40, 'Use a stable elevation and stop before the head or rib position changes.', ['shoulders', 'triceps', 'upper chest', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Foot-Assisted Ring Inversion to Tuck', 40, 'At one low ring height, invert only to a comfortable tuck. Do not enter a deep German-hang position.', ['shoulders', 'lats', 'core'], ['Gymnastic Rings'], { targetReps: 3 }),
          ex('Band Pallof Press - Alternating', 60, 'Press from the left, then right, and resist rotation.', ['core', 'obliques', 'shoulders'], ['Resistance Bands'], { switchSides: true }),
        ] },
        { name: 'Lower-Leg and Groin Capacity', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Wall Tibialis Raise', 40, 'Use controlled toe raises and stop for any knee warning.', ['tibialis anterior', 'ankles'], undefined, { targetReps: 15 }),
          ex('Copenhagen Plank - Alternating', 60, 'Use a short lever on the left, then switch to the right halfway.', ['adductors', 'obliques', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
          ex('Band Wall Slide', 40, 'Keep the ribs quiet as the arms travel overhead.', ['shoulders', 'serratus', 'upper back'], ['Resistance Bands']),
        ] },
      ],
      partingWords: 'The pistol is now a controlled strength skill, not an asymmetry test.',
    },
    3: {
      name: 'Skater Squat and Shoulder-Line Control',
      coachNotes: 'Build a new unilateral angle at RPE 6-7. Use only shallow, foot-assisted ring extension if the right biceps tendon is completely quiet.',
      description: 'A new single-leg pattern paired with handstand isometrics, symptom-led shoulder extension, and posterior-chain support.',
      circuits: [
        { name: 'New Angles', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Supported Skater Squat - Right', 40, 'Reach the back knee toward the floor with ring support and keep the front knee comfortable.', ['quads', 'glutes', 'core'], ['Gymnastic Rings'], { targetReps: 6 }),
          ex('Supported Skater Squat - Left', 40, 'Match the right with the same support and range.', ['quads', 'glutes', 'core'], ['Gymnastic Rings'], { targetReps: 6 }),
          ex('Wall Handstand Hold with Heel Pull-Away', 40, 'Briefly float one or both heels while keeping the line stacked.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
          ex('Foot-Assisted Shallow Skin-the-Cat Sweep', 35, 'Keep feet available, use only a shallow pain-free range, and skip immediately for any right-biceps tendon signal.', ['shoulders', 'lats', 'chest', 'core'], ['Gymnastic Rings'], { targetReps: 2 }),
          ex('Dead Bug Band Pulldown', 45, 'Keep the arms long and ribs down while alternating legs.', ['core', 'lats'], ['Resistance Bands', 'Yoga Mat']),
        ] },
        { name: 'Posterior Balance', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Single-Leg Glute Bridge - Alternating', 60, 'Bridge on the left, then switch right halfway.', ['glutes', 'hamstrings', 'core'], ['Yoga Mat'], { switchSides: true }),
          ex('Supported Cossack Mobility - Alternating', 70, 'Move into the left squat side first and let the right hamstring lengthen without forcing depth, then switch to the right halfway.', ['adductors', 'quads', 'hips', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Band External Rotation - Alternating', 60, 'Rotate on the left, then right, with the elbow near the ribs.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
        ] },
      ],
      partingWords: 'Novelty earns its place by improving control, not by chasing range.',
    },
    4: {
      name: 'Pistol Eccentrics and Press Density',
      coachNotes: 'Density Thursday at RPE 7: control unilateral lowering and vertical pressing while keeping deep shoulder extension out of the session.',
      description: 'Slow pistol eccentrics, elevated pike pressing, high-ring support, diagonal trunk control, and lower-leg capacity.',
      circuits: [
        { name: 'Controlled Density', rounds: 3, restBetweenRounds: 55, restBetweenExercises: 10, exercises: [
          ex('Pistol Eccentric to Box - Right', 40, 'Lower for four seconds to a safe target, use both legs to stand, and keep two reps in reserve.', ['quads', 'glutes', 'core'], ['Yoga Mat'], { targetReps: 4 }),
          ex('Pistol Eccentric to Box - Left', 40, 'Match the right with a comfortable depth and clean knee tracking.', ['quads', 'glutes', 'core'], ['Yoga Mat'], { targetReps: 4 }),
          ex('Elevated Pike Handstand Pushup', 40, 'Use six to ten controlled reps without losing the stacked shoulder line.', ['shoulders', 'triceps', 'upper chest', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('High-Ring Support Scap Press', 35, 'Keep the rings at one fixed support height and move only through the shoulder blades.', ['shoulders', 'chest', 'triceps'], ['Gymnastic Rings']),
          ex('Heavy-Band Half-Kneeling Chop - Alternating', 60, 'Chop from the left with the purple or next-heavier band, then switch to the right halfway. Keep the trunk controlled for a different angle from Friday Pallof work.', ['obliques', 'shoulders', 'hips'], ['Resistance Bands', 'Yoga Mat'], { switchSides: true }),
        ] },
        { name: 'Tendon-Friendly Finish', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Wall Tibialis Raise', 40, 'Use smooth toe raises in a pain-free range.', ['tibialis anterior', 'ankles'], undefined, { targetReps: 15 }),
          ex('Copenhagen Plank - Alternating', 60, 'Use a short lever on the left, then switch to the right halfway.', ['adductors', 'obliques', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
          ex('Band Reverse Fly', 40, 'Open the band with soft elbows and a relaxed neck.', ['rear delts', 'upper back'], ['Resistance Bands'], { targetReps: 12 }),
        ] },
      ],
      partingWords: 'Own the lowering, own the line, and keep the tendons out of the red.',
    },
    5: {
      name: 'Mobility Strength Deload',
      coachNotes: 'Consolidation Thursday at RPE 5-6. Reduce volume and use the session to check right-hamstring comfort, bilateral Cossack control, knee comfort, and shoulder freshness.',
      description: 'A reduced-volume blend of supported lateral strength, pressing, hip control, scapular work, and trunk coordination.',
      circuits: [
        { name: 'Deload Control', rounds: 2, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Supported Cossack Squat - Alternating', 70, 'Move into the left squat side first while the right hamstring lengthens, then switch to the right without forcing depth.', ['quads', 'glutes', 'adductors', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Half-Kneeling Dumbbell Press - Alternating', 60, 'Press a moderate load on the left, then switch to the right halfway.', ['shoulders', 'triceps', 'core'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
          ex('Supported Hip Airplane - Alternating', 70, 'Rotate slowly on the left, then switch to the right halfway with support.', ['glutes', 'hips', 'core'], undefined, { switchSides: true }),
          ex('Bird Dog with Reach', 45, 'Reach the opposite arm and leg while keeping the pelvis level.', ['core', 'glutes', 'shoulders'], ['Yoga Mat']),
        ] },
        { name: 'Scapular Reset', rounds: 2, restBetweenRounds: 30, restBetweenExercises: 10, exercises: [
          ex('Band Wall Slide', 40, 'Slide upward without rib flare.', ['shoulders', 'serratus', 'upper back'], ['Resistance Bands']),
          ex('Band No-Money Drill', 40, 'Rotate the hands apart with elbows near the ribs.', ['rotator cuff', 'rear delts'], ['Resistance Bands']),
          ex('Wall Tibialis Raise', 35, 'Raise and lower the toes smoothly.', ['tibialis anterior', 'ankles'], undefined, { targetReps: 12 }),
        ] },
      ],
      partingWords: 'The goal is readiness, not fatigue. September is already in the bank.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-09-${phase}-tuesday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${SEPTEMBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: variation.description,
    difficulty: phase === 4 ? 'advanced' : 'intermediate',
    targetDurationMinutes: 30,
    estimatedCalories: phase === 5 || phase === 1 ? 195 : 225,
    calorieRange: phase === 5 || phase === 1 ? { low: 155, high: 240 } : { low: 180, high: 275 },
    focusAreas: ['strength', 'unilateral control', 'handstand', 'mobility', 'longevity'],
    muscleGroupsTargeted: ['quads', 'glutes', 'adductors', 'shoulders', 'triceps', 'upper back', 'core'],
    warmUp: septemberStrengthWarmUp('tuesday', phase),
    circuits: variation.circuits,
    coolDown: septemberStrengthCoolDown('tuesday'),
    partingWords: variation.partingWords,
  });
}

function septemberFridayStrength(date: string, phase: SeptemberPhase): ProgrammedWorkout {
  const variations: Record<SeptemberPhase, { name: string; coachNotes: string; description: string; circuits: CircuitSeed[]; partingWords: string }> = {
    1: {
      name: 'Low-Ring Flow and Kettlebell High Pull',
      coachNotes: 'Set the rings once at low-row/pushup height for circuit one and do not adjust them between exercises. Keep RPE 7 and calves fresh for Saturday.',
      description: 'A fixed-height low-ring circuit paired with kettlebell power, light windmills, and shoulder balance.',
      circuits: [
        { name: 'Fixed Low-Ring Circuit', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Low-Ring Row', 40, 'At the fixed low height, use a body angle that allows ten clean reps.', ['back', 'lats', 'biceps', 'core'], ['Gymnastic Rings'], { targetReps: 10 }),
          ex('Low-Ring Pushup', 40, 'Without moving the rings, turn over and use a controlled pushup angle.', ['chest', 'triceps', 'shoulders', 'core'], ['Gymnastic Rings'], { targetReps: 10 }),
          ex('Low-Ring Body Saw', 40, 'Keep the same ring height and use a short anti-extension range.', ['core', 'shoulders', 'lats'], ['Gymnastic Rings']),
          ex('Kettlebell High Pull Technique', 40, 'Use six to eight hip-driven reps and keep the arm relaxed.', ['glutes', 'hamstrings', 'upper back', 'core'], ['Kettlebell'], { targetReps: 8 }),
        ] },
        { name: 'Rotation and Shoulder Finish', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Half-Kneeling 5 lb Windmill - Alternating', 60, 'Use 5 lb on the left, rotate slowly, then switch to the right halfway.', ['obliques', 'shoulders', 'hips'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
          ex('Kettlebell Suitcase March - Alternating', 60, 'March on the left, then right, without leaning.', ['obliques', 'grip', 'hips'], ['Kettlebell'], { switchSides: true }),
          ex('Band No-Money Drill', 40, 'Rotate the hands apart with a relaxed neck.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { targetReps: 12 }),
        ] },
      ],
      partingWords: 'One ring height, one clean flow, and enough restraint for tomorrow.',
    },
    2: {
      name: 'High-Ring Transition and Support',
      coachNotes: 'Set the rings once around assisted-transition/support height for circuit one. Do not adjust them inside the circuit; use foot assistance to fit every movement.',
      description: 'High-ring transition mechanics, supported dipping, pull-up strength, trunk rotation, and posterior-chain support.',
      circuits: [
        { name: 'Fixed High-Ring Circuit', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 15, exercises: [
          ex('Foot-Assisted Ring Muscle-Up Transition', 45, 'At the fixed height, pull to the ribs and rotate smoothly with the feet helping.', ['lats', 'back', 'biceps', 'chest', 'triceps'], ['Gymnastic Rings'], { targetReps: 5 }),
          ex('Foot-Assisted Ring Dip', 40, 'Keep the same height, use the feet as needed, and stay above any right-biceps or shoulder warning.', ['chest', 'triceps', 'shoulders'], ['Gymnastic Rings'], { targetReps: 6 }),
          ex('Ring Support Knee Raise', 40, 'At the same height, press tall and alternate controlled knee raises.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
          ex('Neutral-Grip Pull-ups', 35, 'Use clean reps with one or two left in reserve.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
        ] },
        { name: 'Rotation and Hamstrings', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Heavy-Band Half-Kneeling Chop - Alternating', 60, 'Chop from the left with the purple or next-heavier band, then switch to the right halfway.', ['obliques', 'shoulders', 'hips'], ['Resistance Bands', 'Yoga Mat'], { switchSides: true }),
          ex('Fitness Ball Hamstring Curl', 45, 'Bridge and curl smoothly without cramping.', ['hamstrings', 'glutes', 'core'], ['Fitness Ball', 'Yoga Mat'], { targetReps: 10 }),
          ex('Band External Rotation - Alternating', 60, 'Rotate on the left, then right, with the elbow near the ribs.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
        ] },
      ],
      partingWords: 'Transitions improve when setup friction disappears. Keep the rings fixed and the reps clean.',
    },
    3: {
      name: 'Low-Ring Archer Strength and Trunk',
      coachNotes: 'Set one low ring height for all three ring movements in circuit one. Keep RPE 7 and avoid heavy leg fatigue before Saturday intervals.',
      description: 'Low-ring archer pulling and pressing, anti-extension, kettlebell high-pull skill, and light rotational strength.',
      circuits: [
        { name: 'Fixed Low-Ring Archer Circuit', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Low-Ring Archer Row', 45, 'At the fixed low height, alternate emphasis and keep the pelvis square.', ['back', 'lats', 'biceps', 'core'], ['Gymnastic Rings'], { targetReps: 8 }),
          ex('Low-Ring Archer Pushup', 45, 'Without adjusting the rings, alternate the pressing emphasis.', ['chest', 'triceps', 'shoulders', 'core'], ['Gymnastic Rings'], { targetReps: 8 }),
          ex('Low-Ring Body Saw', 40, 'Keep the same height and use a short controlled range.', ['core', 'shoulders', 'lats'], ['Gymnastic Rings']),
          ex('Kettlebell High Pull Technique', 40, 'Use a close hip-driven path for six to eight reps.', ['glutes', 'hamstrings', 'upper back', 'core'], ['Kettlebell'], { targetReps: 8 }),
        ] },
        { name: 'Light Rotation and Posterior Balance', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Half-Kneeling 5 lb Windmill - Alternating', 60, 'Use 5 lb on the left, then switch to the right halfway.', ['obliques', 'shoulders', 'hips'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
          ex('Fitness Ball Hamstring Curl', 45, 'Bridge and curl smoothly.', ['hamstrings', 'glutes', 'core'], ['Fitness Ball', 'Yoga Mat'], { targetReps: 10 }),
          ex('Band Face Pull', 40, 'Pull toward the face with a relaxed neck.', ['rear delts', 'upper back', 'rotator cuff'], ['Resistance Bands'], { targetReps: 12 }),
        ] },
      ],
      partingWords: 'Same hardware, new angles, no mid-circuit setup tax.',
    },
    4: {
      name: 'High-Ring Support Density',
      coachNotes: 'Keep one high support/transition ring height for circuit one. Density comes from smooth work, not rushed setup or tendon strain.',
      description: 'A fixed-height high-ring density circuit with transition practice, support strength, pull-ups, and anti-rotation.',
      circuits: [
        { name: 'Fixed High-Ring Density', rounds: 3, restBetweenRounds: 55, restBetweenExercises: 12, exercises: [
          ex('Foot-Assisted Ring Transition', 40, 'Use the feet and rotate smoothly through the fixed ring height.', ['lats', 'back', 'biceps', 'chest', 'triceps'], ['Gymnastic Rings'], { targetReps: 5 }),
          ex('Ring Support Hold', 35, 'At the same height, press tall and stop before the rings shake.', ['shoulders', 'chest', 'triceps', 'core'], ['Gymnastic Rings']),
          ex('Foot-Assisted Ring Dip', 40, 'Keep the same height and use a shoulder-friendly depth.', ['chest', 'triceps', 'shoulders'], ['Gymnastic Rings'], { targetReps: 6 }),
          ex('Chest-to-Bar Pull-ups', 35, 'Use up to five clean reps without chasing failure.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
        ] },
        { name: 'Core and Shoulder Finish', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Heavy-Band Pallof Press - Alternating', 60, 'Press from the left side with a challenging band, then switch to the right halfway.', ['core', 'obliques', 'shoulders'], ['Resistance Bands'], { switchSides: true }),
          ex('Kettlebell Suitcase March - Alternating', 60, 'March on the left, then right, without leaning.', ['obliques', 'grip', 'hips'], ['Kettlebell'], { switchSides: true }),
          ex('Band No-Money Drill', 40, 'Rotate the hands apart and keep the neck relaxed.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { targetReps: 12 }),
        ] },
      ],
      partingWords: 'The density win is a clean circuit with zero setup friction.',
    },
    5: {
      name: 'Ring and Shoulder Deload',
      coachNotes: 'Consolidation Friday at RPE 5-6 with fixed low rings and no deep shoulder extension.',
      description: 'A reduced-volume low-ring and shoulder-balance session.',
      circuits: [{ name: 'Fixed Low-Ring Deload', rounds: 2, restBetweenRounds: 65, restBetweenExercises: 15, exercises: [
        ex('Low-Ring Row', 40, 'Use easy clean reps at one fixed low height.', ['back', 'lats', 'biceps', 'core'], ['Gymnastic Rings'], { targetReps: 8 }),
        ex('Low-Ring Pushup', 40, 'Keep the same height and a comfortable angle.', ['chest', 'triceps', 'core'], ['Gymnastic Rings'], { targetReps: 8 }),
        ex('Low-Ring Body Saw', 35, 'Keep the same height and use a short range.', ['core', 'shoulders'], ['Gymnastic Rings']),
        ex('Band External Rotation - Alternating', 60, 'Switch sides halfway with easy tension.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
      ] }],
      partingWords: 'Easy quality now makes the next cycle stronger.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-09-${phase}-friday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${SEPTEMBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: variation.description,
    difficulty: phase === 5 ? 'intermediate' : 'advanced',
    targetDurationMinutes: 30,
    estimatedCalories: phase === 5 ? 190 : 235,
    calorieRange: phase === 5 ? { low: 150, high: 230 } : { low: 190, high: 285 },
    focusAreas: ['strength', 'rings', 'conjugate training', 'core', 'shoulder health'],
    muscleGroupsTargeted: ['back', 'lats', 'chest', 'shoulders', 'triceps', 'hamstrings', 'core'],
    warmUp: septemberStrengthWarmUp('friday', phase),
    circuits: variation.circuits,
    coolDown: septemberStrengthCoolDown('friday'),
    partingWords: variation.partingWords,
  });
}

function septemberClimbingWarmup(
  date: string,
  phase: SeptemberPhase,
  style: SeptemberClimbingStyle,
  long = false
): ProgrammedWorkout {
  const variants: Record<SeptemberClimbingStyle, { name: string; coachNotes: string; exercises: ExerciseSeed[] }> = {
    compression: {
      name: 'Compression and High-Step Climbing Primer',
      coachNotes: 'Climbing preparation only. Preserve the strong left high-step while letting the right hamstring lengthen gently, and arrive at the wall fresher than you started.',
      exercises: [
        septemberRopeRamp(40),
        ex('Wrist Rocks and Finger Waves', 40, 'Warm the wrists and fingers without squeezing hard.', ['wrists', 'forearms']),
        ex('Scapular Pull-ups', 35, 'Move only through the shoulder blades.', ['lats', 'lower traps', 'shoulders'], ['Pull-up Bar']),
        ex('Large-Edge Active Hang', 35, 'Use a comfortable edge and stop at the first finger, elbow, or right-biceps warning.', ['forearms', 'lats', 'shoulders'], ['Hangboard']),
        ex('Supported Cossack to High-Step Reach', 60, 'Use support, move toward the left first, then switch right halfway without forcing range.', ['hips', 'adductors', 'quads', 'core'], ['Gymnastic Rings'], { switchSides: true }),
        ex('Hollow Tuck Compression', 35, 'Pull the knees in while keeping the low back anchored.', ['core', 'hip flexors'], ['Yoga Mat']),
      ],
    },
    'lock-off': {
      name: 'Lock-Off and Hip-Turn Climbing Primer',
      coachNotes: 'Rehearse quiet lock-offs with foot assistance; do not fatigue the right biceps tendon before climbing.',
      exercises: [
        septemberRopeRamp(40),
        ex('Finger Tendon Glides', 40, 'Move through open hand, hook, fist, and straight-fist shapes without hard squeezing.', ['fingers', 'forearms']),
        ex('Band Straight-Arm Pulldown', 40, 'Pull the band to the thighs while keeping the elbows straight.', ['lats', 'shoulders'], ['Resistance Bands']),
        ex('Foot-Assisted Lock-Off - Alternating', 60, 'Use substantial foot support, hold briefly on the left, then switch to the right halfway. Stop for tendon discomfort.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { switchSides: true }),
        ex('Hip Turn and Flag Step - Alternating', 60, 'Practice a quiet left hip turn and flag, then switch to the right halfway.', ['hips', 'glutes', 'core'], ['Yoga Mat'], { switchSides: true }),
        ex('Dead Bug Cross-Press', 40, 'Press opposite hand and knee together while alternating sides.', ['core', 'hip flexors'], ['Yoga Mat']),
      ],
    },
    tension: {
      name: 'Body-Tension and Flagging Climbing Primer',
      coachNotes: 'Wake up scapular tension and diagonal core control without turning the primer into a pulling workout.',
      exercises: [
        septemberRopeRamp(40),
        ex('Wrist CARs and Finger Pulses', 40, 'Move gently through wrist circles and easy finger pulses.', ['wrists', 'forearms']),
        ex('Scapular Pull-up to Hollow', 40, 'Set the shoulder blades and add a light hollow position.', ['lats', 'shoulders', 'core'], ['Pull-up Bar']),
        ex('Active Hang Knee-Tuck Rehearsal', 40, 'Use a large edge or bar and perform easy knee tucks without tendon strain.', ['lats', 'forearms', 'core'], ['Pull-up Bar']),
        ex('Side Plank Flag Line - Alternating', 60, 'Hold the left side, then switch right halfway and reach the top leg long.', ['obliques', 'glutes', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
        ex('90/90 Hip Switch to Reach', 50, 'Rotate between hips and reach through the new front side.', ['hips', 'glutes', 'thoracic spine'], ['Yoga Mat']),
      ],
    },
    flow: {
      name: 'Scapular Flow and Quiet-Feet Climbing Primer',
      coachNotes: 'Low-fatigue flow for scapulae, hips, and foot placement. Keep every rep easy.',
      exercises: [
        septemberRopeRamp(40),
        ex('Finger Waves and Wrist Extension Rocks', 40, 'Warm the hands with easy motion rather than load.', ['fingers', 'wrists', 'forearms']),
        ex('Scapular Pushup Wave', 40, 'Move smoothly from protraction to retraction with straight arms.', ['serratus', 'upper back', 'shoulders'], ['Yoga Mat']),
        ex('Easy Low-Ring Row Acceleration', 40, 'At one low ring height, use three easy rows with a slightly faster finish. Stop well before fatigue.', ['back', 'lats', 'biceps'], ['Gymnastic Rings']),
        ex('Shinbox to High-Step Stand', 60, 'Rise from the left shinbox, then switch right halfway with control.', ['hips', 'glutes', 'quads'], ['Yoga Mat'], { switchSides: true }),
        ex('Cross-Body Dead Bug', 40, 'Reach opposite arm and leg while keeping the trunk quiet.', ['core', 'hip flexors'], ['Yoga Mat']),
      ],
    },
    footwork: {
      name: 'Quiet-Feet and Lateral-Hip Climbing Primer',
      coachNotes: 'Use this as a movement-quality primer: quiet feet, controlled lateral hip range, and no grip fatigue.',
      exercises: [
        septemberRopeRamp(40),
        ex('Wrist Rocks and Finger Opens', 40, 'Open and close the hands while rocking gently through the wrists.', ['wrists', 'forearms']),
        ex('Band Wall Slides', 40, 'Slide overhead while the ribs stay stacked.', ['shoulders', 'serratus', 'upper back'], ['Resistance Bands']),
        ex('Wall Hip-Turn Rehearsal - Alternating', 60, 'Practice a left hip turn toward the wall, then switch to the right halfway with quiet foot pressure.', ['hips', 'glutes', 'core'], undefined, { switchSides: true }),
        ex('Supported Lateral Squat Shift', 60, 'Shift into the strong left squat side first while the right hamstring lengthens, then switch to the right halfway with support.', ['adductors', 'quads', 'glutes', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
        ex('Standing Calf Balance - Alternating', 50, 'Balance on the left, then the right, with a soft knee and quiet foot.', ['calves', 'ankles', 'feet'], undefined, { switchSides: true }),
      ],
    },
  };
  const variant = variants[style];
  const exercises = long
    ? [...variant.exercises, ex('Long-Exhale Shoulder Reset', 60, 'Let the shoulders soften while the exhale lengthens.', ['shoulders', 'diaphragm'])]
    : variant.exercises;
  return programmedWorkout({
    id: `program-2026-09-${phase}-climbing-${style}-${date}`,
    date,
    slot: 'Warm-up',
    priority: 1,
    coachNotes: variant.coachNotes,
    name: `${SEPTEMBER_PHASE_LABELS[phase]}: ${variant.name}`,
    description: 'A short climbing-specific preparation sequence for fingers, shoulders, hips, core, and movement quality.',
    difficulty: 'intermediate',
    targetDurationMinutes: long ? 9 : 7,
    estimatedCalories: long ? 65 : 50,
    calorieRange: long ? { low: 45, high: 85 } : { low: 35, high: 70 },
    focusAreas: ['climbing', 'mobility', 'skill', 'warm-up'],
    muscleGroupsTargeted: ['forearms', 'shoulders', 'back', 'hips', 'core'],
    warmUp: exercises,
    partingWords: 'Prepared, not pre-fatigued. Save the hard pulling for the wall.',
  });
}

function septemberAntagonistSnack(date: string, phase: SeptemberPhase): ProgrammedWorkout {
  const ringPhase = phase === 2 || phase === 4;
  return programmedWorkout({
    id: `program-2026-09-${phase}-antagonist-snack-${date}`,
    date,
    slot: 'Snack',
    priority: 2,
    coachNotes: ringPhase
      ? 'Optional after climbing. Set the rings once at a low pushup/row height and leave them there for the full circuit.'
      : 'Optional after climbing or later in the day. Stop well before fatigue and keep the right biceps tendon quiet.',
    name: `${SEPTEMBER_PHASE_LABELS[phase]}: ${ringPhase ? 'Fixed Low-Ring Antagonist Snack' : 'Band and Floor Posture Snack'}`,
    description: 'A brief optional antagonist and posture dose for shoulder balance without stealing recovery.',
    difficulty: 'beginner',
    targetDurationMinutes: 8,
    estimatedCalories: 55,
    calorieRange: { low: 35, high: 75 },
    focusAreas: ['antagonist strength', 'shoulder health', 'posture', 'recovery'],
    muscleGroupsTargeted: ['chest', 'rotator cuff', 'rear delts', 'triceps', 'core'],
    circuits: [{
      name: ringPhase ? 'Fixed Low-Ring Balance' : 'Band and Floor Balance',
      rounds: 2,
      restBetweenRounds: 25,
      restBetweenExercises: 8,
      exercises: ringPhase
        ? [
            ex('Low-Ring Pushup Easy Tempo', 35, 'At one fixed low height, use smooth easy reps.', ['chest', 'triceps', 'core'], ['Gymnastic Rings'], { targetReps: 8 }),
            ex('Low-Ring Face Pull', 35, 'Keep the same height and adjust body angle rather than the straps.', ['rear delts', 'upper back', 'rotator cuff'], ['Gymnastic Rings'], { targetReps: 8 }),
            ex('Reverse Plank', 40, 'Lift the chest and hips with a relaxed neck.', ['posterior chain', 'shoulders', 'triceps'], ['Yoga Mat']),
            ex('Band External Rotation - Alternating', 60, 'Rotate on the left, then right, with easy tension.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
          ]
        : [
            ex('Floor Pushup Easy Tempo', 35, 'Use smooth reps with no shoulder strain.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
            ex('Band Reverse Fly', 40, 'Open the band at chest height with soft elbows.', ['rear delts', 'upper back'], ['Resistance Bands'], { targetReps: 12 }),
            ex('Band External Rotation - Alternating', 60, 'Rotate on the left, then right, with the elbow near the ribs.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
            ex('Reverse Plank', 40, 'Lift the chest and hips while keeping the neck relaxed.', ['posterior chain', 'shoulders', 'triceps'], ['Yoga Mat']),
          ],
    }],
    partingWords: 'Small, useful, and optional. Climbing remains the main event.',
  });
}

function septemberZone2(date: string, phase: SeptemberPhase): ProgrammedWorkout {
  const workSeconds: Record<SeptemberPhase, number> = { 1: 1500, 2: 1800, 3: 2100, 4: 2100, 5: 1500 };
  const targetMinutes: Record<SeptemberPhase, number> = { 1: 35, 2: 40, 3: 45, 4: 45, 5: 35 };
  return programmedWorkout({
    id: `program-2026-09-${phase}-zone-2-${date}`,
    date,
    slot: 'Cardio',
    priority: 1,
    coachNotes: 'Keep this genuinely conversational. The August health response supports preserving aerobic consistency; do not turn the weekly anchor into intervals.',
    name: `${SEPTEMBER_PHASE_LABELS[phase]}: Zone 2 Road Ride`,
    activityType: 'ride',
    description: 'A repeatable conversational road-bike session for cardiovascular fitness, recovery, and longevity.',
    difficulty: 'intermediate',
    targetDurationMinutes: targetMinutes[phase],
    estimatedCalories: phase >= 3 && phase <= 4 ? 360 : 300,
    calorieRange: phase >= 3 && phase <= 4 ? { low: 285, high: 455 } : { low: 235, high: 385 },
    focusAreas: ['cardio', 'Zone 2', 'aerobic base', 'recovery', 'longevity'],
    muscleGroupsTargeted: ['cardiovascular system', 'quads', 'glutes', 'calves'],
    warmUp: [
      ex('Easy Bike Ramp', 180, 'Start very easy and gradually find a smooth cadence.', ['cardiovascular system', 'quads', 'glutes'], ['Road Bike']),
    ],
    circuits: [{
      name: 'Conversational Zone 2',
      rounds: 1,
      restBetweenRounds: 0,
      restBetweenExercises: 0,
      exercises: [
        ex('Steady Road Bike Zone 2', workSeconds[phase], 'Ride at a pace where full-sentence conversation remains possible. Keep the first ten minutes almost too easy.', ['cardiovascular system', 'quads', 'glutes', 'calves'], ['Road Bike']),
      ],
    }],
    coolDown: [
      ex('Easy Spin Downshift', 180, 'Back off and let breathing settle gradually.', ['cardiovascular system'], ['Road Bike']),
      ex('Half-Kneeling Hip Flexor Stretch - Alternating', 80, 'Open the left hip, then switch right halfway.', ['hip flexors', 'quads'], ['Yoga Mat'], { switchSides: true }),
      ex('Thoracic Open Book - Alternating', 80, 'Rotate left, then right, and breathe easily.', ['thoracic spine', 'chest'], ['Yoga Mat'], { switchSides: true }),
    ],
    partingWords: 'A clean aerobic deposit with almost no recovery bill.',
  });
}

function septemberMobilitySnack(date: string, phase: SeptemberPhase, sunday = false): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-09-${phase}-${sunday ? 'sunday' : 'thursday'}-mobility-${date}`,
    date,
    slot: 'Mobility',
    priority: 2,
    coachNotes: sunday
      ? 'Optional after climbing or before bed. Keep the right biceps/shoulder stretch shallow and symptom-free.'
      : 'Optional after Zone 2 or later in the day. Give the right hamstring unhurried, pain-free range while preserving the strong left Cossack side.',
    name: `${SEPTEMBER_PHASE_LABELS[phase]}: ${sunday ? 'Post-Climb Downshift' : 'Aerobic-Day Mobility Reset'}`,
    description: 'A brief mobility and breathing option for hips, thoracic spine, calves, and shoulders.',
    difficulty: 'beginner',
    targetDurationMinutes: 10,
    estimatedCalories: 40,
    calorieRange: { low: 25, high: 60 },
    focusAreas: ['mobility', 'recovery', 'breathing', 'joint health'],
    muscleGroupsTargeted: ['hips', 'calves', 'thoracic spine', 'shoulders'],
    circuits: [{
      name: sunday ? 'Post-Climb Reset' : 'Ride Recovery Flow',
      rounds: 2,
      restBetweenRounds: 15,
      restBetweenExercises: 5,
      exercises: sunday
        ? [
            ex('Forearm Flexor Reset - Alternating', 50, 'Use a gentle stretch on the left, then switch to the right while keeping the biceps relaxed.', ['forearms', 'wrists'], undefined, { switchSides: true }),
            ex('Supported Child Pose Side Reach - Alternating', 60, 'Reach left, then right, without forcing shoulder range.', ['lats', 'shoulders', 'thoracic spine'], ['Yoga Mat'], { switchSides: true }),
            ex('90/90 Hip Breathing', 55, 'Switch hip positions between rounds and breathe slowly.', ['hips', 'glutes'], ['Yoga Mat']),
            ex('Supine Twist - Alternating', 60, 'Rotate left, then right, with a long exhale.', ['back', 'obliques'], ['Yoga Mat'], { switchSides: true }),
          ]
        : [
            ex('Calf Stretch - Alternating', 60, 'Stretch the left calf, then right, without forcing range.', ['calves', 'ankles'], undefined, { switchSides: true }),
            ex('Supported Cossack Rock - Alternating', 70, 'Rock into the left squat side while the right hamstring lengthens gently, then switch to the right halfway.', ['adductors', 'quads', 'hips', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
            ex('Thoracic Open Book - Alternating', 60, 'Rotate left, then right, and keep breathing easy.', ['thoracic spine', 'chest'], ['Yoga Mat'], { switchSides: true }),
            ex('Crocodile Breathing', 55, 'Breathe into the floor and let the trunk settle.', ['diaphragm', 'low back'], ['Yoga Mat']),
          ],
    }],
    partingWords: 'Ten easy minutes is plenty when the goal is range and recovery.',
  });
}

function septemberJumpRopeVo2(date: string, phase: 1 | 2 | 3 | 4): ProgrammedWorkout {
  const recoverySeconds: Record<1 | 2 | 3 | 4, number> = { 1: 180, 2: 165, 3: 150, 4: 150 };
  const titles: Record<1 | 2 | 3 | 4, string> = {
    1: 'Foundation Jump-Rope VO₂: 4 × 4 Minutes',
    2: 'Build Jump-Rope VO₂: 4 × 4 Minutes',
    3: 'Controlled Jump-Rope VO₂: 4 × 4 Minutes',
    4: 'September Jump-Rope VO₂ Benchmark: 4 × 4 Minutes',
  };
  const recovery = recoverySeconds[phase];
  return programmedWorkout({
    id: `program-2026-09-${phase}-jump-rope-vo2-4x4-${date}`,
    date,
    slot: 'Cardio',
    priority: 1,
    coachNotes: `Saturday high-aerobic anchor: 4 x 4 minutes at controlled RPE 8 with ${recovery} seconds of active walking or marching between rounds. One scheduled exposure only; Wednesday is a fallback, not a duplicate.`,
    name: titles[phase],
    description: `August's 4 x 3-minute session reached RPE 7 without a pain signal, so September progresses to four controlled 4-minute intervals. Use basic low-bounce or alternating-foot skipping, never boxer step. Keep cadence stable rather than sprinting. If foot, calf, Achilles, knee, or coordination trouble appears, switch to fast low-impact step-ups or running/marching in place and stop for sharp or escalating pain.`,
    difficulty: 'advanced',
    targetDurationMinutes: phase === 1 ? 38 : 37,
    estimatedCalories: 335,
    calorieRange: { low: 270, high: 410 },
    focusAreas: ['cardio', 'VO2 max', 'high-aerobic conditioning', 'coordination'],
    muscleGroupsTargeted: ['cardiovascular system', 'calves', 'quads', 'glutes', 'core'],
    warmUp: [
      ex('Brisk Marching Ramp', 120, 'Start easy and build to a brisk march with relaxed arm swing.', ['cardiovascular system', 'hips', 'calves']),
      ex('Ankle Rockers and Calf Raises', 120, 'Alternate ankle rocks with easy calf raises in a pain-free range.', ['ankles', 'calves', 'feet']),
      ex('Easy Low-Bounce Rope', 120, 'Use basic low-bounce or alternating-foot skipping. Do not use boxer step.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
      ex('Progressive Rope Primer', 120, 'Approach workout cadence gradually and finish coordinated, not tired.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
    ],
    circuits: [{
      name: 'Controlled 4 × 4-Minute High-Aerobic Intervals',
      rounds: 4,
      restBetweenRounds: recovery,
      restBetweenExercises: 0,
      exercises: [
        ex('Jump Rope VO₂ Interval - 4 Minutes', 240, `Work at about RPE 8: hard breathing with only a few words possible, but controlled enough to preserve cadence through round four. During each ${recovery}-second recovery, walk or march easily. Use the low-impact substitution if rope coordination or symptoms become limiting.`, ['cardiovascular system', 'calves', 'quads', 'glutes', 'core'], ['Jump Rope']),
      ],
    }],
    coolDown: [
      ex('Easy Walking Downshift', 150, 'Walk easily and let breathing settle without stopping abruptly.', ['cardiovascular system', 'calves', 'hips']),
      ex('Calf Mobility - Alternating', 90, 'Stretch the left calf, then the right, gently.', ['calves', 'ankles'], undefined, { switchSides: true }),
      ex('Standing Recovery Breathing', 60, 'Lengthen the exhale while the shoulders relax.', ['diaphragm', 'cardiovascular system']),
    ],
    partingWords: 'Four controlled fours are the target. Record RPE, cadence, and every lower-leg signal.',
  });
}

const CAPE_TRAVEL_START_DATE = '2026-09-06';
const CAPE_TRAVEL_END_DATE = '2026-09-12';

function capeDriveReset(date: string, direction: 'Departure' | 'Return'): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-09-cape-${direction.toLowerCase()}-reset-${date}`,
    date,
    slot: 'Mobility',
    priority: 1,
    coachNotes: `${direction} drive day. The calendar carries an eight-hour travel block, so this is a mobility reset rather than a training obligation.`,
    name: `Cape ${direction}: Drive-Day Mobility Reset`,
    description: 'A short, no-equipment sequence to restore circulation and unfold hips, hamstrings, shoulders, and the thoracic spine after the Cape drive.',
    difficulty: 'beginner',
    targetDurationMinutes: 12,
    estimatedCalories: 45,
    calorieRange: { low: 30, high: 65 },
    focusAreas: ['mobility', 'travel recovery', 'circulation', 'longevity'],
    muscleGroupsTargeted: ['hips', 'hamstrings', 'calves', 'thoracic spine', 'shoulders'],
    equipmentSetUsed: 'Bodyweight Travel',
    circuits: [{
      name: 'Drive-Day Unfold',
      rounds: 2,
      restBetweenRounds: 10,
      restBetweenExercises: 5,
      exercises: [
        ex('Walk or March Ramp', 50, 'Walk easily or march in place until the legs feel awake and breathing stays calm.', ['cardiovascular system', 'calves', 'hips']),
        ex('Standing Hip Flexor Reach - Alternating', 60, 'Step the left leg back and reach tall, then switch to the right halfway without arching the low back.', ['hip flexors', 'quads', 'side body'], undefined, { switchSides: true }),
        ex('Bodyweight Good Morning', 45, 'Hinge slowly with soft knees; use the first round to notice the right hamstring without forcing range.', ['hamstrings', 'glutes', 'back'], undefined, { targetReps: 10 }),
        ex('World Greatest Stretch - Alternating', 70, 'Take the left side first, rotate gently, then switch to the right halfway.', ['hips', 'hamstrings', 'thoracic spine'], ['Yoga Mat'], { switchSides: true }),
        ex('Deep Squat Breathing', 50, 'Use a doorframe only if desired and take slow breaths into the back ribs.', ['hips', 'quads', 'ankles', 'diaphragm']),
      ],
    }],
    coolDown: [
      ex('Standing Shoulder and Breath Reset', 60, 'Make easy shoulder circles and lengthen the exhale until the neck and jaw soften.', ['shoulders', 'upper back', 'diaphragm']),
    ],
    restBetweenCircuits: 0,
    partingWords: 'The job was to undo the car, not manufacture fatigue. Go enjoy the Cape.',
  });
}

function capeBodyweightStrengthA(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-09-cape-bodyweight-strength-a-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'First Cape strength day: a compact RPE 7 muscle-retention dose using tempo, unilateral legs, an optional mini-band pull, posterior chain, and trunk control.',
    name: 'Cape Bodyweight Strength A: Push, Legs, and Trunk',
    description: 'A mat-based whole-body strength session that replaces load with controlled tempo and short rests. Finish each set with one or two clean reps in reserve.',
    difficulty: 'intermediate',
    targetDurationMinutes: 30,
    estimatedCalories: 210,
    calorieRange: { low: 170, high: 265 },
    focusAreas: ['strength', 'body composition', 'core', 'travel'],
    muscleGroupsTargeted: ['chest', 'triceps', 'quads', 'glutes', 'hamstrings', 'upper back', 'core'],
    equipmentSetUsed: 'Cape Travel Kit',
    warmUp: [
      ex('Easy Low-Bounce Rope or Fast March', 60, 'Use relaxed low-bounce skipping if space and calves feel good; otherwise march briskly.', ['cardiovascular system', 'calves', 'shoulders', 'core'], ['Jump Rope']),
      ex('Wrist Rocks and Palm Lifts', 45, 'Rock gently over the hands, then lift the palms with fingers planted.', ['wrists', 'forearms', 'shoulders'], ['Yoga Mat']),
      ex('Counterbalanced Cossack Shift', 60, 'Reach the arms forward as you shift left and right. The left squat side has felt strong; let the right hamstring lengthen without chasing depth.', ['adductors', 'quads', 'hamstrings', 'hips']),
      ex('Scapular Pushup Wave', 45, 'Glide the shoulder blades, then add a small spine wave while keeping elbows straight.', ['serratus', 'upper back', 'shoulders'], ['Yoga Mat']),
    ],
    circuits: [
      {
        name: 'Tempo Strength',
        rounds: 3,
        restBetweenRounds: 45,
        restBetweenExercises: 10,
        exercises: [
          ex('Slow Tempo Pushup', 45, 'Lower for three seconds, pause, and press smoothly. Use knees or a sturdy counter only if needed.', ['chest', 'triceps', 'shoulders', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Squat to Reverse Lunge', 50, 'Perform one controlled squat, then one reverse lunge per side with a quiet front knee.', ['quads', 'glutes', 'hamstrings', 'core'], ['Yoga Mat'], { targetReps: 6 }),
          ex('Mini Band Seated Row or Prone Lat Sweep', 45, 'Row a mini band looped around the feet; if the setup is awkward, lie prone and sweep the arms from overhead toward the hips.', ['upper back', 'lats', 'rear delts'], ['Mini Bands', 'Yoga Mat'], { targetReps: 12 }),
          ex('Glute Bridge Walkout', 45, 'Bridge up, walk the heels out two or three small steps, then return without dropping the hips.', ['hamstrings', 'glutes', 'core'], ['Yoga Mat'], { targetReps: 6 }),
          ex('Hollow Body March', 40, 'Hold a compact hollow position and alternate slow marches without arching.', ['core', 'hip flexors'], ['Yoga Mat']),
        ],
      },
      {
        name: 'Posture and Lateral Core',
        rounds: 2,
        restBetweenRounds: 25,
        restBetweenExercises: 8,
        exercises: [
          ex('Prone Y-T-W', 45, 'Move through Y, T, and W positions with thumbs up, shoulder blades active, and neck long.', ['upper back', 'rear delts', 'shoulders'], ['Yoga Mat']),
          ex('Side Plank Thread - Alternating', 60, 'Thread from the left side, then switch to the right halfway while keeping the hips stacked.', ['obliques', 'shoulders', 'glutes'], ['Yoga Mat'], { switchSides: true }),
          ex('Calf Raise Iso Ladder', 45, 'Rise, pause, and lower slowly; keep every rep springy and controlled.', ['calves', 'feet'], undefined, { targetReps: 15 }),
        ],
      },
    ],
    coolDown: [
      ex('Hamstring Floss - Alternating', 70, 'Floss the right hamstring first, then switch left halfway; keep the range easy.', ['hamstrings', 'calves'], ['Yoga Mat'], { switchSides: true }),
      ex('Thread the Needle - Alternating', 60, 'Rotate through the left upper back, then switch right halfway and breathe into the ribs.', ['thoracic spine', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
      ex('Crocodile Breathing', 60, 'Breathe into the mat and let the trunk relax.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords: 'That is the useful travel dose: a real strength signal, no equipment drama, and plenty left for the day.',
  });
}

function capeAnimalFlowSkill(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-09-cape-animal-flow-skill-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Moderate day between strength sessions. Keep this at RPE 5-6: smooth transitions, nasal breathing when practical, and no deep right-biceps or shoulder-extension position.',
    name: 'Cape Animal Flow: Mobility and Ground Skill',
    description: 'A low-friction animal-flow practice for hips, shoulders, rotation, and trunk coordination. The goal is better movement quality, not fatigue.',
    difficulty: 'intermediate',
    targetDurationMinutes: 25,
    estimatedCalories: 155,
    calorieRange: { low: 120, high: 200 },
    focusAreas: ['mobility', 'coordination', 'core', 'recovery'],
    muscleGroupsTargeted: ['hips', 'shoulders', 'thoracic spine', 'glutes', 'core', 'wrists'],
    equipmentSetUsed: 'Cape Travel Kit',
    warmUp: [
      ex('Fast March with Arm Swing', 60, 'Build a little heat while keeping breathing easy.', ['cardiovascular system', 'hips', 'calves', 'shoulders']),
      ex('Spinal Wave to Child Pose', 55, 'Move through cat-cow, then sit back and breathe into the side ribs.', ['spine', 'lats', 'shoulders'], ['Yoga Mat']),
      ex('Loaded Beast Rock', 45, 'Hover the knees only if wrists and shoulders feel good, then rock hips toward heels.', ['quads', 'core', 'shoulders'], ['Yoga Mat']),
      ex('Crab Reach Rehearsal', 45, 'Lift the hips modestly and rotate through the upper back without forcing shoulder extension.', ['glutes', 'thoracic spine', 'shoulders', 'core'], ['Yoga Mat']),
    ],
    circuits: [{
      name: 'Controlled Ground Flow',
      rounds: 4,
      restBetweenRounds: 30,
      restBetweenExercises: 8,
      exercises: [
        ex('Slow Beast to Down Dog', 45, 'Hover, press back to down dog, and return with deliberate shoulder control.', ['shoulders', 'core', 'hamstrings', 'calves'], ['Yoga Mat']),
        ex('Shinbox to Hip Extension', 45, 'Switch the shinbox, then rise into a tall glute squeeze without rushing.', ['hips', 'glutes', 'adductors'], ['Yoga Mat']),
        ex('Frogger Step-Through', 45, 'Step the feet outside the hands, then rotate one foot through; keep the landing quiet.', ['hips', 'quads', 'core', 'shoulders'], ['Yoga Mat']),
        ex('Crab Reach - Alternating', 60, 'Reach from the left arm, then switch to the right halfway with only a comfortable shoulder range.', ['glutes', 'thoracic spine', 'shoulders', 'core'], ['Yoga Mat'], { switchSides: true }),
        ex('Cross-Body Dead Bug', 45, 'Reach opposite arm and leg while the ribs and pelvis stay quiet.', ['core', 'hip flexors'], ['Yoga Mat']),
      ],
    }],
    coolDown: [
      ex('90/90 Hip Breathing', 70, 'Switch the hip position halfway and use long relaxed exhales.', ['hips', 'glutes'], ['Yoga Mat']),
      ex('Open-Chain Shoulder CARs', 60, 'Make slow shoulder circles in a completely comfortable range.', ['shoulders', 'upper back']),
      ex('Legs-Up Breathing', 90, 'Rest the calves on a couch or wall and let the nervous system settle.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords: 'Clean transitions and easy breath were the win. Save the harder output for tomorrow.',
  });
}

function capeBodyweightStrengthB(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-09-cape-bodyweight-strength-b-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Second Cape strength exposure: single-leg control, cautious handstand-pushup re-entry, posterior chain, upper-back posture, and anti-extension core at RPE 7.',
    name: 'Cape Bodyweight Strength B: Handstand and Single-Leg Control',
    description: 'A complementary mat-and-wall strength session. Use a clean chest-to-wall line, make the handstand eccentric shallow, and skip it at the first shoulder or right-biceps warning.',
    difficulty: 'intermediate',
    targetDurationMinutes: 30,
    estimatedCalories: 205,
    calorieRange: { low: 165, high: 260 },
    focusAreas: ['strength', 'handstand skill', 'unilateral control', 'core'],
    muscleGroupsTargeted: ['shoulders', 'triceps', 'quads', 'glutes', 'hamstrings', 'upper back', 'core'],
    equipmentSetUsed: 'Cape Travel Kit',
    warmUp: [
      ex('Easy Low-Bounce Rope or Fast March', 55, 'Use quiet low-bounce skipping or a brisk march; this is only a temperature ramp.', ['cardiovascular system', 'calves', 'shoulders'], ['Jump Rope']),
      ex('Hamstring Sweep Walk', 50, 'Sweep toward the right leg first, then alternate with soft knees and no stretch forcing.', ['hamstrings', 'calves', 'glutes']),
      ex('Squat Pry to Tall Reach', 50, 'Sit into a comfortable squat, shift gently, then stand and reach tall.', ['hips', 'quads', 'thoracic spine']),
      ex('Wall Handstand Line Drill', 60, 'Use chest-to-wall alignment with active shoulders and a short, crisp hold.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
    ],
    circuits: [
      {
        name: 'Single-Leg and Vertical Press',
        rounds: 3,
        restBetweenRounds: 55,
        restBetweenExercises: 12,
        exercises: [
          ex('Reverse Lunge to Knee Drive - Alternating', 60, 'Step back on the left, drive through to balance, then switch to the right halfway.', ['quads', 'glutes', 'hamstrings', 'core'], ['Yoga Mat'], { switchSides: true }),
          ex('Wall Handstand Partial Eccentric', 35, 'From a stable chest-to-wall hold, bend the elbows only a few inches and press back out. Use pike pushups instead if control or comfort is uncertain.', ['shoulders', 'triceps', 'upper chest', 'core'], ['Yoga Mat'], { targetReps: 3 }),
          ex('Single-Leg Hip Bridge - Alternating', 60, 'Drive through the left heel, then switch to the right halfway while keeping the pelvis level.', ['glutes', 'hamstrings', 'core'], ['Yoga Mat'], { switchSides: true }),
          ex('Prone W-to-Reach', 45, 'Pull elbows into a W, then reach long with the neck relaxed.', ['upper back', 'rear delts', 'lats'], ['Yoga Mat']),
          ex('Body Saw Forearm Plank', 40, 'Shift a few inches forward and back while the ribs stay stacked over the pelvis.', ['core', 'shoulders'], ['Yoga Mat']),
        ],
      },
      {
        name: 'Hip and Shoulder Armor',
        rounds: 2,
        restBetweenRounds: 25,
        restBetweenExercises: 8,
        exercises: [
          ex('Mini Band Lateral Walk or Side-Lying Leg Raise', 50, 'Travel left first, then right with the mini band above the knees; without it, perform a left side-lying leg raise, then switch to the right halfway.', ['glutes', 'hips'], ['Mini Bands', 'Yoga Mat'], { switchSides: true }),
          ex('Mini Band No-Money Drill or Prone T Raise', 45, 'Rotate a mini band apart with elbows by the ribs; without it, use a prone T raise with thumbs up.', ['rotator cuff', 'upper back', 'rear delts'], ['Mini Bands', 'Yoga Mat']),
          ex('Side Plank Knee Drive - Alternating', 60, 'Work from the left side, then switch right halfway while keeping the hips lifted.', ['obliques', 'glutes', 'shoulders', 'core'], ['Yoga Mat'], { switchSides: true }),
        ],
      },
    ],
    coolDown: [
      ex('Low Lunge Quad Opener - Alternating', 70, 'Open the left hip and quad, then switch right halfway with an easy glute squeeze.', ['quads', 'hip flexors'], ['Yoga Mat'], { switchSides: true }),
      ex('Supine Hamstring Floss - Alternating', 70, 'Floss the right leg first, then switch left halfway and keep the stretch mild.', ['hamstrings', 'calves'], ['Yoga Mat'], { switchSides: true }),
      ex('Wrist Flexor Reset - Alternating', 60, 'Use light pressure on the left wrist, then switch to the right halfway.', ['wrists', 'forearms'], undefined, { switchSides: true }),
    ],
    partingWords: 'Strong lines, controlled single-leg work, and a careful first step back toward handstand pressing. That is enough.',
  });
}

function capeAerobicBase(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-09-cape-aerobic-base-${date}`,
    date,
    slot: 'Cardio',
    priority: 1,
    coachNotes: 'Travel substitute for the road-bike anchor. Keep this conversational at RPE 4-5; the rope is a short cadence change, not an interval workout.',
    name: 'Cape Aerobic Base: Brisk Walk and Rope Micro-Doses',
    description: 'A portable Zone 2-style session using brisk walking and short low-bounce rope segments. If rope raises breathing too far or bothers the lower legs, march until conversational again.',
    difficulty: 'intermediate',
    targetDurationMinutes: 35,
    estimatedCalories: 260,
    calorieRange: { low: 205, high: 330 },
    focusAreas: ['cardio', 'aerobic base', 'longevity', 'recovery'],
    muscleGroupsTargeted: ['cardiovascular system', 'calves', 'quads', 'glutes', 'core'],
    equipmentSetUsed: 'Cape Travel Kit',
    warmUp: [
      ex('Easy Walking Ramp', 180, 'Start almost too easy and gradually settle into a smooth stride.', ['cardiovascular system', 'hips', 'calves']),
      ex('Ankle Rockers and Calf Raises', 90, 'Alternate ankle rocks with easy calf raises through a comfortable range.', ['ankles', 'calves', 'feet']),
      ex('Easy Low-Bounce Rope Primer or Fast March', 90, 'Use basic low-bounce or alternating-foot skipping; march if space, coordination, or the lower legs disagree.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
    ],
    circuits: [{
      name: 'Conversational Cape Aerobic Block',
      rounds: 4,
      restBetweenRounds: 15,
      restBetweenExercises: 5,
      exercises: [
        ex('Brisk Walk', 240, 'Walk at a pace that still allows full-sentence conversation. Beach or uneven ground should make this slower, not harder.', ['cardiovascular system', 'quads', 'glutes', 'calves']),
        ex('Low-Bounce Rope Cruise or Fast March', 60, 'Use relaxed rope cadence only while breathing stays conversational; otherwise march briskly.', ['cardiovascular system', 'calves', 'shoulders', 'coordination'], ['Jump Rope']),
        ex('Nasal Walk Downshift', 60, 'Walk easily and let breathing settle before the next round.', ['cardiovascular system', 'calves', 'hips']),
      ],
    }],
    coolDown: [
      ex('Easy Walking Downshift', 120, 'Back off gradually rather than stopping abruptly.', ['cardiovascular system', 'calves', 'hips']),
      ex('Calf Stretch - Alternating', 60, 'Stretch the left calf, then switch to the right halfway with light pressure.', ['calves', 'ankles'], undefined, { switchSides: true }),
      ex('Standing Recovery Breathing', 60, 'Lengthen the exhale while the shoulders and jaw relax.', ['diaphragm', 'cardiovascular system']),
    ],
    partingWords: 'A clean aerobic deposit without the bike—and without borrowing from tomorrow.',
  });
}

function capePrimalDensity(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-09-cape-primal-density-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Final Cape training day: RPE 7-8 locomotion density, posterior-chain strength, and trunk control. Stay crisp and leave the return-drive day untouched.',
    name: 'Cape Primal Density: Crawl, Rotate, and Compress',
    description: 'An athletic mat session inspired by the lake-house flow work, with enough density to feel trained and enough control to remain travel-friendly.',
    difficulty: 'intermediate',
    targetDurationMinutes: 28,
    estimatedCalories: 225,
    calorieRange: { low: 180, high: 285 },
    focusAreas: ['conditioning', 'mobility', 'core', 'coordination'],
    muscleGroupsTargeted: ['shoulders', 'core', 'hips', 'quads', 'glutes', 'hamstrings', 'upper back'],
    equipmentSetUsed: 'Cape Travel Kit',
    warmUp: [
      ex('Easy Low-Bounce Rope or Fast March', 55, 'Find a relaxed rhythm without turning the warm-up into conditioning.', ['cardiovascular system', 'calves', 'shoulders'], ['Jump Rope']),
      ex('Wrist Rockers to Palm Lifts', 45, 'Rock forward over the hands, then lift the palms with fingers down.', ['wrists', 'forearms', 'shoulders'], ['Yoga Mat']),
      ex('Ape Reach to Lateral Shift', 50, 'Shift side to side from a squat and rotate through the ribs with control.', ['hips', 'adductors', 'thoracic spine'], ['Yoga Mat']),
      ex('Scapular Pushup Wave', 45, 'Glide the shoulder blades, then add a small spine wave without bending the elbows.', ['serratus', 'upper back', 'shoulders'], ['Yoga Mat']),
    ],
    circuits: [
      {
        name: 'Locomotion Density',
        rounds: 3,
        restBetweenRounds: 40,
        restBetweenExercises: 10,
        exercises: [
          ex('Bear Crawl Compass', 45, 'Crawl forward, sideways, back, and sideways again with quiet hips.', ['core', 'shoulders', 'quads'], ['Yoga Mat']),
          ex('Lateral Ape Travel', 45, 'Travel side to side from a squat, planting the hands softly and landing quietly.', ['hips', 'adductors', 'shoulders'], ['Yoga Mat']),
          ex('Crab Toe Touch', 40, 'Lift opposite hand and foot to touch while keeping the hips active.', ['core', 'glutes', 'shoulders'], ['Yoga Mat']),
          ex('Panther Step Back', 40, 'Hover the knees and step one foot back at a time without twisting the pelvis.', ['core', 'quads', 'shoulders'], ['Yoga Mat']),
          ex('Cossack Sweep', 45, 'Shift left and right with a floor sweep; respect the right hamstring rather than forcing depth.', ['adductors', 'quads', 'hamstrings', 'thoracic spine'], ['Yoga Mat']),
        ],
      },
      {
        name: 'Posterior Chain and Compression',
        rounds: 2,
        restBetweenRounds: 25,
        restBetweenExercises: 8,
        exercises: [
          ex('Hamstring Walkout', 45, 'Bridge the hips, walk the heels away under control, then return before the back takes over.', ['hamstrings', 'glutes', 'core'], ['Yoga Mat']),
          ex('Hollow-to-Arch Roll', 40, 'Roll from hollow to arch with bent knees if needed and no momentum.', ['core', 'low back', 'glutes'], ['Yoga Mat']),
          ex('Prone Swimmer', 45, 'Sweep the arms overhead to the hips with a long neck and no shoulder pinch.', ['upper back', 'rear delts', 'shoulders'], ['Yoga Mat']),
        ],
      },
    ],
    coolDown: [
      ex('Pigeon Pose - Alternating', 70, 'Settle on the left side, then switch right halfway without forcing the knee angle.', ['glutes', 'hips'], ['Yoga Mat'], { switchSides: true }),
      ex('Forearm Flexor Reset - Alternating', 60, 'Use a gentle stretch on the left, then switch to the right halfway.', ['forearms', 'wrists'], undefined, { switchSides: true }),
      ex('Crocodile Breathing', 75, 'Breathe into the mat and let the whole trunk soften.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords: 'That was the capstone: coordinated, sweaty, equipment-light, and still kind to tomorrow’s drive.',
  });
}

const CAPE_TRAVEL_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  capeDriveReset('2026-09-06', 'Departure'),
  capeBodyweightStrengthA('2026-09-07'),
  capeAnimalFlowSkill('2026-09-08'),
  capeBodyweightStrengthB('2026-09-09'),
  capeAerobicBase('2026-09-10'),
  capePrimalDensity('2026-09-11'),
  capeDriveReset('2026-09-12', 'Return'),
];

function buildSeptemberWeek(
  startDate: string,
  phase: 2 | 3 | 4,
  wednesdayStyle: SeptemberClimbingStyle,
  sundayStyle: SeptemberClimbingStyle
): ProgrammedWorkout[] {
  // Keep past prescriptions intact; Tuesday cardio starts with the September 14 week.
  const strengthOffset = startDate >= '2026-09-14' ? 3 : 1;
  const cardioOffset = startDate >= '2026-09-14' ? 1 : 3;
  return [
    septemberMondayStrength(startDate, phase),
    septemberTuesdayStrength(addDays(startDate, strengthOffset), phase),
    septemberClimbingWarmup(addDays(startDate, 2), phase, wednesdayStyle),
    septemberAntagonistSnack(addDays(startDate, 2), phase),
    septemberZone2(addDays(startDate, cardioOffset), phase),
    septemberMobilitySnack(addDays(startDate, cardioOffset), phase),
    septemberFridayStrength(addDays(startDate, 4), phase),
    septemberJumpRopeVo2(addDays(startDate, 5), phase),
    septemberClimbingWarmup(addDays(startDate, 6), phase, sundayStyle, true),
    septemberMobilitySnack(addDays(startDate, 6), phase, true),
  ];
}

const SEPTEMBER_BRIDGE_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  septemberTuesdayStrength('2026-09-01', 1),
  septemberClimbingWarmup('2026-09-02', 1, 'compression'),
  septemberAntagonistSnack('2026-09-02', 1),
  septemberZone2('2026-09-03', 1),
  septemberMobilitySnack('2026-09-03', 1),
  septemberFridayStrength('2026-09-04', 1),
  septemberJumpRopeVo2('2026-09-05', 1),
  septemberClimbingWarmup('2026-09-06', 1, 'flow', true),
  septemberMobilitySnack('2026-09-06', 1, true),
];

const SEPTEMBER_FULL_WEEKS_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...buildSeptemberWeek('2026-09-07', 2, 'lock-off', 'flow'),
  ...buildSeptemberWeek('2026-09-14', 3, 'tension', 'compression'),
  ...buildSeptemberWeek('2026-09-21', 4, 'footwork', 'flow'),
];

const SEPTEMBER_CONSOLIDATION_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  septemberMondayStrength('2026-09-28', 5),
  septemberZone2('2026-09-29', 5),
  septemberMobilitySnack('2026-09-29', 5),
  septemberTuesdayStrength('2026-10-01', 5),
  septemberClimbingWarmup('2026-09-30', 5, 'tension'),
  septemberAntagonistSnack('2026-09-30', 5),
];

const SEPTEMBER_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...SEPTEMBER_BRIDGE_PROGRAMMED_WORKOUTS,
  ...SEPTEMBER_FULL_WEEKS_PROGRAMMED_WORKOUTS,
  ...SEPTEMBER_CONSOLIDATION_PROGRAMMED_WORKOUTS,
].filter(
  (programmedWorkout) =>
    programmedWorkout.date < CAPE_TRAVEL_START_DATE || programmedWorkout.date > CAPE_TRAVEL_END_DATE
).concat(CAPE_TRAVEL_PROGRAMMED_WORKOUTS);

type OctoberPhase = 1 | 2 | 3 | 4;
type OctoberStrengthDay = 'monday' | 'thursday' | 'friday';
type OctoberClimbingStyle = 'flow' | 'compression' | 'tension' | 'footwork';

const OCTOBER_PHASE_LABELS: Record<OctoberPhase, string> = {
  1: 'Base',
  2: 'Build',
  3: 'Density',
  4: 'Consolidate',
};

function octoberInheritedPhase(phase: OctoberPhase): SeptemberPhase {
  return phase === 1 ? 2 : phase === 2 ? 3 : phase === 3 ? 4 : 5;
}

function octoberStrengthWarmUp(day: OctoberStrengthDay, phase: OctoberPhase): ExerciseSeed[] {
  return septemberStrengthWarmUp(
    day === 'thursday' ? 'tuesday' : day,
    octoberInheritedPhase(phase)
  );
}

function octoberStrengthCoolDown(day: OctoberStrengthDay): ExerciseSeed[] {
  return septemberStrengthCoolDown(day === 'thursday' ? 'tuesday' : day);
}

function octoberMondayStrength(date: string, phase: OctoberPhase): ProgrammedWorkout {
  const variations: Record<OctoberPhase, { name: string; coachNotes: string; description: string; circuits: CircuitSeed[]; partingWords: string }> = {
    1: {
      name: 'Animal-Flow Hinge and Pull',
      coachNotes: 'Post-competition base work at RPE 7. Rebuild whole-body rhythm with crisp kettlebell power and the ground-flow style that worked well in September.',
      description: 'A whole-body hinge, pull, press, locomotion, carry, and support session with controlled animal-flow transitions.',
      circuits: [
        { name: 'Hinge, Pull, and Flow', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Two-Hand Kettlebell Swing', 40, 'Use ten to twelve crisp reps. Park the bell when speed, brace, or back position changes.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 12 }),
          ex('Neutral-Grip Pull-ups', 35, 'Use four to five clean reps with one or two reps in reserve.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Dumbbell Floor Press - Alternating', 60, 'Press on the left, then switch right halfway with the ribs stacked.', ['chest', 'triceps', 'shoulders', 'core'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
          ex('Frogger Step-Through', 45, 'Step through smoothly. Use the jumping underkick only when the left knee is completely quiet.', ['hips', 'adductors', 'shoulders', 'core'], ['Yoga Mat']),
        ] },
        { name: 'Carry, Hamstrings, and Support', rounds: 2, restBetweenRounds: 45, restBetweenExercises: 12, exercises: [
          ex('Kettlebell Suitcase March - Alternating', 60, 'March on the left, then switch right halfway without leaning.', ['obliques', 'grip', 'hips'], ['Kettlebell'], { switchSides: true }),
          ex('Fitness Ball Hamstring Curl', 45, 'Keep the hips lifted and curl through a controlled range.', ['hamstrings', 'glutes', 'core'], ['Fitness Ball', 'Yoga Mat']),
          ex('Ring Tuck Support Hold', 40, 'Set the rings once at support height and accumulate clean tuck holds before the shoulders sag.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
        ] },
      ],
      partingWords: 'Return to rhythm, not to testing. Crisp power and coordinated flow are enough.',
    },
    2: {
      name: 'Clean-Press and Lever Strength',
      coachNotes: 'Build at RPE 7-8. Keep clean-and-press work to quiet triples or fours and protect the right biceps line during lever work.',
      description: 'Offset hinge strength, lever pulling, horizontal pressing, clean-and-press practice, and controlled crawling.',
      circuits: [
        { name: 'Offset Lever Strength', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Kickstand Kettlebell Romanian Deadlift - Alternating', 60, 'Load the left side, then switch right halfway and keep the pelvis square.', ['hamstrings', 'glutes', 'core'], ['Kettlebell'], { switchSides: true }),
          ex('Tuck Front Lever Pulls', 40, 'Use a compact range and stop before the shoulder or right-biceps line changes.', ['lats', 'back', 'biceps', 'core'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Tempo Floor Pushup', 40, 'Lower for three seconds and press smoothly with a firm plank.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Fitness Ball Body Saw', 40, 'Use a short range and keep the ribs stacked.', ['core', 'shoulders', 'lats'], ['Fitness Ball', 'Yoga Mat']),
        ] },
        { name: 'Quiet-Catch Press and Crawl', rounds: 2, restBetweenRounds: 65, restBetweenExercises: 15, exercises: [
          ex('50 lb Kettlebell Clean and Press - Right', 55, 'Use three or four crisp reps with a quiet catch and neutral wrist.', ['glutes', 'back', 'shoulders', 'triceps', 'core'], ['Kettlebell'], { targetReps: 4 }),
          ex('50 lb Kettlebell Clean and Press - Left', 55, 'Match the right only while rack and lockout stay clean.', ['glutes', 'back', 'shoulders', 'triceps', 'core'], ['Kettlebell'], { targetReps: 4 }),
          ex('Bear Crawl Compass', 45, 'Crawl forward, sideways, back, and sideways again with quiet hips.', ['core', 'shoulders', 'quads'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Repeatable strength beats a rep test. Finish with clean positions still available.',
    },
    3: {
      name: 'Power and Compression Density',
      coachNotes: 'Dense RPE 8 Monday. Preserve ten crisp swings, one clean pull-up rep in reserve, and enough trunk quality for the final circuit.',
      description: 'A dense full-body power circuit followed by pressing, locomotion, and loaded anti-lateral-flexion work.',
      circuits: [
        { name: 'Power and Compression', rounds: 3, restBetweenRounds: 55, restBetweenExercises: 10, exercises: [
          ex('Dead-Stop Kettlebell Swing', 40, 'Reset every rep and use ten powerful repetitions.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 10 }),
          ex('Mixed-Grip Pull-up Set', 40, 'Choose a strong grip and stop one clean rep before failure.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Weighted Vest Pushup', 40, 'Use the vest only while the plank and shoulder position stay crisp.', ['chest', 'triceps', 'core'], ['Weight Vest', 'Yoga Mat'], { targetReps: 10 }),
          ex('Hollow-to-Tuck Rock', 40, 'Rock only while the low back stays heavy.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
        { name: 'Press, Travel, and Carry', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Half-Kneeling 30 lb Dumbbell Press - Alternating', 60, 'Press on the left, then switch right halfway with the ribs quiet.', ['shoulders', 'triceps', 'core'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
          ex('Lateral Ape Travel', 45, 'Travel side to side with soft hands and a knee-comfortable squat depth.', ['hips', 'adductors', 'shoulders', 'core'], ['Yoga Mat']),
          ex('Kettlebell Front-Rack March - Alternating', 60, 'March with a quiet rack on the left, then switch right halfway.', ['core', 'shoulders', 'hips'], ['Kettlebell'], { switchSides: true }),
        ] },
      ],
      partingWords: 'Density is the stimulus; sloppy reps are not.',
    },
    4: {
      name: 'Hinge, Scapula, and Flow Deload',
      coachNotes: 'True consolidation at RPE 5-6. Cut rounds and complexity while keeping a little flow, pulling, pressing, and support work.',
      description: 'A reduced-volume strength and movement session for hinge mechanics, scapular control, ground flow, and trunk support.',
      circuits: [
        { name: 'Deload Strength Flow', rounds: 2, restBetweenRounds: 70, restBetweenExercises: 15, exercises: [
          ex('Kettlebell Deadlift', 45, 'Use eight smooth reps and keep the bell close.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 8 }),
          ex('Scapular Pull-ups', 35, 'Move only through the shoulder blades.', ['lats', 'lower traps', 'shoulders'], ['Pull-up Bar']),
          ex('Floor Pushup Easy Tempo', 40, 'Use easy controlled reps with two or three in reserve.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Loaded Beast Rock', 45, 'Rock back smoothly with quiet shoulders and a comfortable left-knee angle.', ['shoulders', 'core', 'hips', 'quads'], ['Yoga Mat']),
        ] },
        { name: 'Support Rehearsal', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 12, exercises: [
          ex('Ring Tuck Support Hold', 35, 'At one stable support height, stop before shoulder position changes.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
          ex('Cross-Body Dead Bug', 40, 'Reach opposite arm and leg while the ribs and pelvis stay quiet.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Bank the work. November will benefit more from freshness than from one extra hard set.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-10-${phase}-monday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${OCTOBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: variation.description,
    difficulty: phase === 3 ? 'advanced' : 'intermediate',
    targetDurationMinutes: phase === 4 ? 20 : 30,
    estimatedCalories: phase === 4 ? 205 : 250,
    calorieRange: phase === 4 ? { low: 165, high: 250 } : { low: 205, high: 305 },
    focusAreas: ['strength', 'conjugate training', 'posterior chain', 'pulling', 'movement quality'],
    muscleGroupsTargeted: ['glutes', 'hamstrings', 'back', 'lats', 'chest', 'shoulders', 'core'],
    warmUp: octoberStrengthWarmUp('monday', phase),
    circuits: variation.circuits,
    coolDown: octoberStrengthCoolDown('monday'),
    partingWords: variation.partingWords,
  });
}

function octoberThursdayStrength(date: string, phase: OctoberPhase): ProgrammedWorkout {
  const variations: Record<OctoberPhase, { name: string; coachNotes: string; description: string; circuits: CircuitSeed[]; partingWords: string }> = {
    1: {
      name: 'Slow Single-Leg and Handstand Control',
      coachNotes: 'Compact Thursday at RPE 6-7. Use slow balance work, conservative knee range, and only clean handstand-pushup reps.',
      description: 'Single-leg control, vertical pressing, posture, lateral trunk strength, and lower-leg capacity.',
      circuits: [
        { name: 'Slow Strength Control', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Slow Reverse Lunge to Knee Drive - Alternating', 60, 'Move at near Tai Chi speed on the left, then switch right halfway. Shorten range for any left-knee warning.', ['quads', 'glutes', 'hamstrings', 'core'], ['Yoga Mat'], { switchSides: true }),
          ex('Chest-to-Wall Handstand Pushup Triple', 40, 'Use up to three clean head-to-ground reps only if the line stays controlled; otherwise use partials or pike pushups.', ['shoulders', 'triceps', 'upper chest', 'core'], ['Yoga Mat'], { targetReps: 3 }),
          ex('Band Reverse Fly', 40, 'Open the band with a relaxed neck and quiet ribs.', ['rear delts', 'upper back'], ['Resistance Bands'], { targetReps: 12 }),
          ex('Side Plank Reach - Alternating', 60, 'Reach long from the left side, then switch right halfway.', ['obliques', 'shoulders', 'glutes'], ['Yoga Mat'], { switchSides: true }),
        ] },
        { name: 'Knee and Shoulder Armor', rounds: 2, restBetweenRounds: 30, restBetweenExercises: 10, exercises: [
          ex('Wall Tibialis Raise', 40, 'Use controlled toe raises and stop for any knee warning.', ['tibialis anterior', 'ankles'], undefined, { targetReps: 15 }),
          ex('Supported Cossack Rock - Alternating', 70, 'Move into the strong left squat side while the right hamstring lengthens, then switch right halfway without forcing either knee.', ['adductors', 'quads', 'hips', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Mini Band No-Money Drill', 45, 'Rotate the band apart with elbows by the ribs and no shrugging.', ['rotator cuff', 'upper back', 'rear delts'], ['Mini Bands']),
        ] },
      ],
      partingWords: 'Slow reps expose control without creating a Friday recovery bill.',
    },
    2: {
      name: 'Step-Down and Handstand Float',
      coachNotes: 'Build Thursday at RPE 6-7. Progress handstand balance without grinding and use support to keep single-leg work knee-friendly.',
      description: 'A different unilateral-leg angle paired with handstand balance, light rotation, posterior-chain support, and shoulder balance.',
      circuits: [
        { name: 'Balance and Shoulder Line', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Supported Step-Down - Alternating', 60, 'Lower slowly on the left, then switch right halfway. Use ring support and a pain-free box height.', ['quads', 'glutes', 'core'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Wall Handstand Hold with Heel Pull-Away', 40, 'Float the heels only while the stacked line stays quiet.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
          ex('Half-Kneeling 5 lb Windmill - Alternating', 60, 'Use 5 lb on the left, then switch right halfway and rotate through the upper back.', ['shoulders', 'obliques', 'hips', 'thoracic spine'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
          ex('Dead Bug Band Pulldown', 45, 'Keep the ribs down while the arms anchor a heavy-enough band.', ['core', 'lats'], ['Resistance Bands', 'Yoga Mat']),
        ] },
        { name: 'Posterior and Groin Capacity', rounds: 2, restBetweenRounds: 30, restBetweenExercises: 10, exercises: [
          ex('Single-Leg Glute Bridge - Alternating', 60, 'Drive through the left heel, then switch right halfway with a level pelvis.', ['glutes', 'hamstrings', 'core'], ['Yoga Mat'], { switchSides: true }),
          ex('Short-Lever Copenhagen Plank - Alternating', 60, 'Use the knee-supported version on the left, then switch right halfway.', ['adductors', 'obliques', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
          ex('Band Wall Slide', 40, 'Slide overhead while the ribs remain stacked.', ['shoulders', 'serratus', 'upper back'], ['Resistance Bands']),
        ] },
      ],
      partingWords: 'Own the balance and leave the final rep in reserve.',
    },
    3: {
      name: 'Pistol Tempo and Shoulder Line',
      coachNotes: 'Density Thursday at RPE 7. Keep pistols submaximal, handstand pressing crisp, and the left knee fully symptom-led.',
      description: 'Controlled pistol eccentrics, vertical pressing, anti-rotation, tibialis work, hip stability, and shoulder balance.',
      circuits: [
        { name: 'Controlled Unilateral Density', rounds: 3, restBetweenRounds: 55, restBetweenExercises: 10, exercises: [
          ex('Pistol Eccentric to Box - Alternating', 60, 'Lower on the left, then switch right halfway with support nearby and two reps in reserve.', ['quads', 'glutes', 'core'], ['Gymnastic Rings'], { switchSides: true, targetReps: 6 }),
          ex('Elevated Pike Handstand Pushup', 40, 'Use a stable elevation and stop before the head or rib position changes.', ['shoulders', 'triceps', 'upper chest', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Heavy-Band Half-Kneeling Chop - Alternating', 60, 'Use the purple or next-heavier band on the left, then switch right halfway.', ['obliques', 'shoulders', 'hips'], ['Resistance Bands', 'Yoga Mat'], { switchSides: true }),
          ex('Wall Tibialis Raise', 40, 'Use smooth toe raises through a comfortable range.', ['tibialis anterior', 'ankles'], undefined, { targetReps: 15 }),
        ] },
        { name: 'Hip and Shoulder Finish', rounds: 2, restBetweenRounds: 25, restBetweenExercises: 8, exercises: [
          ex('Supported Hip Airplane - Alternating', 70, 'Rotate slowly on the left, then switch right halfway with support.', ['glutes', 'hips', 'core'], undefined, { switchSides: true }),
          ex('Band External Rotation - Alternating', 60, 'Rotate on the left, then right, with the elbow near the ribs.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
          ex('Dead Bug Cross-Press', 40, 'Press opposite hand and knee together while alternating sides.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Dense, controlled, and joint-aware. Friday should still feel available.',
    },
    4: {
      name: 'Cossack Balance and Posture Deload',
      coachNotes: 'Compact deload at RPE 5-6. Use easy balance, posture, and trunk work; no handstand rep testing.',
      description: 'A reduced-volume lateral-leg, shoulder-line, posture, posterior-chain, and balance session.',
      circuits: [
        { name: 'Deload Control', rounds: 2, restBetweenRounds: 65, restBetweenExercises: 15, exercises: [
          ex('Counterbalanced Cossack Shift - Alternating', 70, 'Hold 5 lb forward, move into the left squat side, then switch right halfway without forcing the left knee or right hamstring.', ['quads', 'glutes', 'adductors', 'hamstrings'], ['Dumbbells'], { switchSides: true }),
          ex('Pike Handstand Isometric', 35, 'Hold a clean shoulder line with feet supported and no pressing today.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
          ex('Band Reverse Fly Easy Tempo', 40, 'Use light tension and a relaxed neck.', ['rear delts', 'upper back'], ['Resistance Bands']),
          ex('Glute Bridge March', 45, 'Alternate feet while keeping the pelvis level.', ['glutes', 'hamstrings', 'core'], ['Yoga Mat']),
          ex('Standing Calf Balance - Alternating', 50, 'Balance on the left, then right, with a soft knee.', ['calves', 'ankles', 'feet'], undefined, { switchSides: true }),
        ] },
      ],
      partingWords: 'Leave warm, aligned, and ready for one final easy strength day.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-10-${phase}-thursday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${OCTOBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: variation.description,
    difficulty: phase === 3 ? 'advanced' : 'intermediate',
    targetDurationMinutes: phase === 4 ? 20 : 30,
    estimatedCalories: phase === 4 ? 190 : 225,
    calorieRange: phase === 4 ? { low: 145, high: 230 } : { low: 180, high: 280 },
    focusAreas: ['strength', 'unilateral control', 'handstand', 'mobility', 'longevity'],
    muscleGroupsTargeted: ['quads', 'glutes', 'hamstrings', 'shoulders', 'upper back', 'core'],
    warmUp: octoberStrengthWarmUp('thursday', phase),
    circuits: variation.circuits,
    coolDown: octoberStrengthCoolDown('thursday'),
    partingWords: variation.partingWords,
  });
}

function octoberFridayStrength(date: string, phase: OctoberPhase): ProgrammedWorkout {
  const variations: Record<OctoberPhase, { name: string; coachNotes: string; description: string; circuits: CircuitSeed[]; partingWords: string }> = {
    1: {
      name: 'Chest-Height Rings and Ground Flow',
      coachNotes: 'RPE 7 Friday. Set the rings once at chest height for the first circuit; use floor and ball substitutions afterward instead of changing straps between rounds.',
      description: 'Fixed-height ring pulling, kettlebell power, ground flow, floor pressing, trunk work, and light rotation.',
      circuits: [
        { name: 'Fixed Chest-Height Pull', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Chest-Height Ring Row', 40, 'Set the rings at chest height and adjust body angle rather than strap length.', ['lats', 'back', 'biceps', 'core'], ['Gymnastic Rings'], { targetReps: 10 }),
          ex('Chest-Height Ring Face Pull', 40, 'Keep the same strap length and step more upright if needed.', ['rear delts', 'upper back', 'rotator cuff'], ['Gymnastic Rings'], { targetReps: 10 }),
          ex('Kettlebell High Pull Technique', 40, 'Drive from the hips and keep the bell close without banging the wrist.', ['glutes', 'hamstrings', 'upper back', 'shoulders'], ['Kettlebell'], { targetReps: 8 }),
          ex('Panther Step Back', 40, 'Hover the knees and step back without twisting the pelvis.', ['core', 'quads', 'shoulders'], ['Yoga Mat']),
        ] },
        { name: 'Floor Press and Trunk', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Floor Archer Pushup - Alternating', 60, 'Shift toward the left arm, then switch right halfway and keep the shoulder comfortable.', ['chest', 'triceps', 'shoulders', 'core'], ['Yoga Mat'], { switchSides: true }),
          ex('Fitness Ball Body Saw', 40, 'Use a short range and keep the ribs stacked.', ['core', 'shoulders', 'lats'], ['Fitness Ball', 'Yoga Mat']),
          ex('Half-Kneeling 5 lb Windmill - Alternating', 60, 'Use 5 lb on the left, then switch right halfway and rotate through the upper back.', ['shoulders', 'obliques', 'hips', 'thoracic spine'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
        ] },
      ],
      partingWords: 'One ring height, no stopwatch fight, and plenty of useful whole-body tension.',
    },
    2: {
      name: 'High-Ring Support and Pull',
      coachNotes: 'RPE 7-8 Friday. Keep high rings fixed for support work, but do not pair support holds directly with dips.',
      description: 'High-ring support, vertical pulling, kettlebell power, trunk tension, posterior-chain assistance, and posture.',
      circuits: [
        { name: 'High-Ring Support and Pull', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('High-Ring Support Hold', 30, 'Press tall at one fixed high-ring setting and stop before shaking changes shoulder position.', ['shoulders', 'chest', 'triceps', 'core'], ['Gymnastic Rings']),
          ex('Chest-to-Bar Pull-ups', 35, 'Use up to five clean reps and stop before height drops.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Kettlebell High Pull Technique', 40, 'Use eight crisp hip-driven reps with a close path.', ['glutes', 'hamstrings', 'upper back', 'shoulders'], ['Kettlebell'], { targetReps: 8 }),
          ex('Hollow Body March', 40, 'Alternate slowly while the low back remains anchored.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
        { name: 'Posterior and Posture Balance', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Heavy-Band Standing Row', 45, 'Pull the heavy band to the ribs without shrugging.', ['back', 'lats', 'biceps'], ['Resistance Bands']),
          ex('Fitness Ball Hamstring Curl', 45, 'Keep the hips lifted and curl smoothly.', ['hamstrings', 'glutes', 'core'], ['Fitness Ball', 'Yoga Mat']),
          ex('Prone W-to-Reach', 45, 'Pull to a W, then reach long with the neck relaxed.', ['upper back', 'rear delts', 'lats'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Support quality first. Dips do not need to follow every hold.',
    },
    3: {
      name: 'Transition and Dip Density',
      coachNotes: 'RPE 8 Friday. There is no support hold before the dip cluster. Keep rings at one high setting, use only two clean dips per cluster, and take the full inter-circuit rest.',
      description: 'A controlled ring-transition and pulling circuit followed by separated dip clusters, upper-back balance, power, and hamstrings.',
      circuits: [
        { name: 'Transition, Pull, and Carry', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Foot-Assisted Ring Transition', 40, 'Use substantial foot assistance and one fixed high-ring setting. Stop before the chest or right-biceps line strains.', ['chest', 'lats', 'biceps', 'triceps', 'core'], ['Gymnastic Rings'], { targetReps: 4 }),
          ex('Chest-to-Bar Pull-ups', 35, 'Use clean reps with one in reserve.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Kettlebell Suitcase March - Alternating', 60, 'March on the left, then switch right halfway without leaning.', ['obliques', 'grip', 'hips'], ['Kettlebell'], { switchSides: true }),
          ex('Hollow Body March', 40, 'Alternate slowly without losing the low-back position.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
        { name: 'Separated Dip and Posterior Finish', rounds: 2, restBetweenRounds: 55, restBetweenExercises: 15, exercises: [
          ex('High-Ring Dip Cluster', 35, 'After the full circuit break, use two clean dips at the same high-ring setting. Add foot assistance before chest tension changes the path.', ['chest', 'triceps', 'shoulders'], ['Gymnastic Rings'], { targetReps: 2 }),
          ex('Heavy-Band Face Pull', 40, 'Pull toward the face with the neck relaxed.', ['rear delts', 'upper back', 'rotator cuff'], ['Resistance Bands']),
          ex('Kettlebell High Pull Technique', 40, 'Use crisp hip drive and stop before arm effort dominates.', ['glutes', 'hamstrings', 'upper back', 'shoulders'], ['Kettlebell'], { targetReps: 8 }),
          ex('Fitness Ball Hamstring Curl', 45, 'Keep the pelvis level and curl under control.', ['hamstrings', 'glutes', 'core'], ['Fitness Ball', 'Yoga Mat']),
        ] },
      ],
      partingWords: 'Hard chest work belongs in a small, clean dose—not a collapsing sequence.',
    },
    4: {
      name: 'Fixed-Ring Pull and Floor-Press Deload',
      coachNotes: 'RPE 5-6 Friday. Keep one chest-height ring setting, cut volume, and use floor pressing rather than another ring adjustment.',
      description: 'A simple fixed-ring pull, floor press, posterior-chain, and shoulder-flow deload.',
      circuits: [
        { name: 'Fixed-Height Deload', rounds: 2, restBetweenRounds: 70, restBetweenExercises: 15, exercises: [
          ex('Chest-Height Ring Row Easy Tempo', 40, 'Use a comfortable body angle at one chest-height setting.', ['lats', 'back', 'biceps', 'core'], ['Gymnastic Rings'], { targetReps: 8 }),
          ex('Floor Pushup', 40, 'Use easy reps with two or three in reserve.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Glute Bridge Walkout', 45, 'Walk the heels away only while the pelvis stays level.', ['hamstrings', 'glutes', 'core'], ['Yoga Mat']),
          ex('Prone Swimmer', 45, 'Sweep the arms overhead to the hips with a long neck and no shoulder pinch.', ['upper back', 'rear delts', 'shoulders'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Finish October with easy quality and no setup friction.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-10-${phase}-friday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${OCTOBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: variation.description,
    difficulty: phase === 3 ? 'advanced' : 'intermediate',
    targetDurationMinutes: phase === 4 ? 20 : 30,
    estimatedCalories: phase === 4 ? 195 : 240,
    calorieRange: phase === 4 ? { low: 150, high: 235 } : { low: 195, high: 295 },
    focusAreas: ['strength', 'rings', 'conjugate training', 'core', 'shoulder health'],
    muscleGroupsTargeted: ['back', 'lats', 'chest', 'shoulders', 'triceps', 'hamstrings', 'core'],
    warmUp: octoberStrengthWarmUp('friday', phase),
    circuits: variation.circuits,
    coolDown: octoberStrengthCoolDown('friday'),
    partingWords: variation.partingWords,
  });
}

function octoberIllnessReturnThursday(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-10-illness-return-thursday-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Monday and Tuesday were missed during an illness, followed by an okay Wednesday climbing session. This is whole-body re-entry, not catch-up volume. Start only if energy is clearly improving, work around RPE 5-6, and stop if the warm-up or first round makes symptoms or unusual fatigue worse.',
    name: 'Recovery Return: Full-Body Re-entry',
    description: 'A recovery-aware full-body session that restores the highest-return patterns from the missed strength day: hinge, squat, horizontal press, row, loaded carry, and trunk control.',
    difficulty: 'intermediate',
    targetDurationMinutes: 27,
    estimatedCalories: 215,
    calorieRange: { low: 165, high: 265 },
    focusAreas: ['strength', 'full body', 'recovery', 'movement quality', 'longevity'],
    muscleGroupsTargeted: ['glutes', 'hamstrings', 'quads', 'back', 'chest', 'shoulders', 'core'],
    warmUp: [
      ex('Easy March or Low-Bounce Rope', 75, 'Build a little temperature at an easy conversational effort. Use marching if bouncing feels wrong today.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
      ex('Cat-Cow to Thoracic Reach', 55, 'Move slowly through the spine and reach only as far as breathing stays easy.', ['back', 'thoracic spine', 'shoulders'], ['Yoga Mat']),
      ex('Kettlebell Deadlift Groove', 60, 'Use light rehearsal reps with a close bell path and steady breathing.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell']),
      ex('Supported Squat to Stand', 55, 'Use the rings or a stable support and choose a left-knee-comfortable depth.', ['quads', 'glutes', 'hips'], ['Gymnastic Rings']),
      ex('Band Pull-Apart to Easy Row', 55, 'Alternate easy pull-aparts and rows without hard squeezing after yesterday\'s climbing.', ['upper back', 'rear delts', 'lats'], ['Resistance Bands']),
    ],
    circuits: [{
      name: 'Full-Body Essentials',
      rounds: 3,
      restBetweenRounds: 75,
      restBetweenExercises: 15,
      exercises: [
        ex('Kettlebell Deadlift', 45, 'Use eight smooth reps. Keep two or three reps in reserve and substitute an unloaded hinge if energy drops.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 8 }),
        ex('Supported Goblet Squat to Box', 50, 'Use a moderate load, ring or chair support, and a pain-free depth for six to eight reps.', ['quads', 'glutes', 'core'], ['Kettlebell', 'Gymnastic Rings'], { targetReps: 8 }),
        ex('Single-Arm Floor Press - Alternating', 60, 'Press on the left, then switch right halfway. Use the kettlebell only if five crisp reps per side feel controlled; otherwise use the heaviest comfortable dumbbell.', ['chest', 'triceps', 'shoulders', 'core'], ['Kettlebell', 'Dumbbells', 'Yoga Mat'], { switchSides: true, targetReps: 10 }),
        ex('Heavy-Band Standing Row', 45, 'Pull to the ribs for ten to twelve smooth reps without turning this into more climbing.', ['back', 'lats', 'biceps'], ['Resistance Bands'], { targetReps: 12 }),
        ex('Kettlebell Suitcase March - Alternating', 60, 'March on the left, then switch right halfway. Stay tall and breathe continuously.', ['obliques', 'grip', 'hips', 'core'], ['Kettlebell'], { switchSides: true }),
      ],
    }],
    coolDown: [
      ex('Hamstring Floss - Alternating', 60, 'Floss the left hamstring, then the right, without forcing range.', ['hamstrings', 'calves'], ['Yoga Mat'], { switchSides: true }),
      ex('Supported Child Pose Side Reach - Alternating', 60, 'Reach left, then right, and keep the shoulders relaxed.', ['lats', 'shoulders', 'thoracic spine'], ['Yoga Mat'], { switchSides: true }),
      ex('Supine Recovery Breathing', 75, 'Use long easy exhales. Finish here rather than adding missed-week volume.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords: 'A successful return should leave you better than you started. Do not chase Monday today.',
  });
}

function octoberIllnessReturnFriday(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-10-illness-return-friday-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'This complements Thursday without repeating its exact loading. Work around RPE 6-7 only if Thursday caused no symptom rebound or unusual fatigue; otherwise rest or use easy mobility. Keep at least one clean rep in reserve throughout.',
    name: 'Recovery Build: Complementary Full-Body Strength',
    description: 'A compact full-body session using hip power, vertical pulling, overhead pressing, supported single-leg strength, and anti-extension trunk work.',
    difficulty: 'intermediate',
    targetDurationMinutes: 26,
    estimatedCalories: 230,
    calorieRange: { low: 180, high: 285 },
    focusAreas: ['strength', 'full body', 'power', 'pulling', 'trunk control'],
    muscleGroupsTargeted: ['glutes', 'hamstrings', 'quads', 'back', 'lats', 'shoulders', 'triceps', 'core'],
    warmUp: [
      ex('Easy March or Low-Bounce Rope', 75, 'Build temperature gradually. Use marching if the lower legs or overall energy are not ready for rope.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
      ex('Wrist Tendon Glides', 40, 'Move through easy hand shapes without hard squeezing.', ['wrists', 'forearms']),
      ex('Scapular Pushup Wave', 45, 'Move smoothly through protraction and retraction with straight arms.', ['serratus', 'upper back', 'shoulders'], ['Yoga Mat']),
      ex('Kettlebell Hinge and Hike-Pass Rehearsal', 55, 'Rehearse a crisp hinge. Stay with deadlifts today if the bell does not feel snappy.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell']),
      ex('Supported Reverse Lunge Rehearsal - Alternating', 60, 'Use support, shallow range, and quiet knee tracking on the left, then switch right halfway.', ['quads', 'glutes', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
    ],
    circuits: [{
      name: 'Complementary Whole-Body Build',
      rounds: 3,
      restBetweenRounds: 70,
      restBetweenExercises: 15,
      exercises: [
        ex('Two-Hand Kettlebell Swing or Deadlift', 40, 'Use ten crisp swings only if the hinge feels fast and breathing is normal; otherwise perform eight controlled deadlifts.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 10 }),
        ex('Neutral-Grip Pull-ups', 35, 'Use three to five clean reps after Wednesday climbing, with at least one rep in reserve.', ['lats', 'back', 'biceps', 'core'], ['Pull-up Bar'], { targetReps: 5 }),
        ex('Half-Kneeling Dumbbell Press - Alternating', 60, 'Press on the left, then switch right halfway. Keep the ribs stacked and use a load that stays smooth.', ['shoulders', 'triceps', 'core', 'hips'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
        ex('Supported Reverse Lunge - Alternating', 60, 'Use six controlled reps on the left, then switch right halfway with support and a left-knee-comfortable range.', ['quads', 'glutes', 'hamstrings', 'core'], ['Gymnastic Rings'], { switchSides: true, targetReps: 12 }),
        ex('Dead Bug Band Pulldown', 45, 'Anchor the band overhead and alternate the legs while the ribs stay quiet.', ['core', 'lats', 'hip flexors'], ['Resistance Bands', 'Yoga Mat']),
      ],
    }],
    coolDown: [
      ex('Half-Kneeling Hip Flexor Stretch - Alternating', 70, 'Open the left hip, then switch right halfway without forcing range.', ['hip flexors', 'quads'], ['Yoga Mat'], { switchSides: true }),
      ex('Forearm and Lat Reset - Alternating', 70, 'Ease the left forearm and lat, then switch right without loading the biceps line.', ['forearms', 'lats', 'shoulders'], undefined, { switchSides: true }),
      ex('Crocodile Breathing', 70, 'Let the breath settle and use how you feel afterward to decide whether Saturday rope is appropriate.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords: 'Cover the week, do not compensate for it. Clean full-body work is enough.',
  });
}

function octoberClimbingWarmup(
  date: string,
  phase: OctoberPhase,
  style: OctoberClimbingStyle,
  long = false
): ProgrammedWorkout {
  const variants: Record<OctoberClimbingStyle, { name: string; coachNotes: string; exercises: ExerciseSeed[] }> = {
    flow: {
      name: 'Ground-Flow and Quiet-Feet Climbing Primer',
      coachNotes: 'Preparation only. Use the September animal-flow success as a mobility primer without turning it into a workout.',
      exercises: [
        septemberRopeRamp(40),
        ex('Finger Waves and Wrist Extension Rocks', 40, 'Warm the hands with easy motion rather than load.', ['fingers', 'wrists', 'forearms']),
        ex('Scapular Pushup Wave', 40, 'Move smoothly from protraction to retraction with straight arms.', ['serratus', 'upper back', 'shoulders'], ['Yoga Mat']),
        ex('Slow Beast to Down Dog', 45, 'Move between a low beast and down dog with quiet shoulders and a comfortable left-knee angle.', ['shoulders', 'core', 'hips', 'hamstrings'], ['Yoga Mat']),
        ex('Shinbox to High-Step Stand', 60, 'Rise from the left shinbox, then switch right halfway with control.', ['hips', 'glutes', 'quads'], ['Yoga Mat'], { switchSides: true }),
        ex('Cross-Body Dead Bug', 40, 'Reach opposite arm and leg while keeping the trunk quiet.', ['core', 'hip flexors'], ['Yoga Mat']),
      ],
    },
    compression: {
      name: 'Compression and High-Step Climbing Primer',
      coachNotes: 'Keep the left knee comfortable and let the right hamstring lengthen without forcing range. Arrive at the wall fresher than you started.',
      exercises: [
        septemberRopeRamp(40),
        ex('Wrist Rocks and Finger Waves', 40, 'Warm the wrists and fingers without squeezing hard.', ['wrists', 'forearms']),
        ex('Large-Edge Active Hang', 35, 'Use a comfortable edge and stop at the first finger, elbow, or right-biceps warning.', ['forearms', 'lats', 'shoulders'], ['Hangboard']),
        ex('Counterbalanced High-Step Reach - Alternating', 60, 'Use a light counterbalance, reach high with the left, then switch right halfway without forcing either knee.', ['hips', 'adductors', 'quads', 'core'], ['Dumbbells'], { switchSides: true }),
        ex('Hollow Tuck Compression', 35, 'Pull the knees in while keeping the low back anchored.', ['core', 'hip flexors'], ['Yoga Mat']),
        ex('Wall Hip-Turn Rehearsal - Alternating', 60, 'Practice a quiet left hip turn, then switch right halfway.', ['hips', 'glutes', 'core'], undefined, { switchSides: true }),
      ],
    },
    tension: {
      name: 'Body-Tension and Flagging Climbing Primer',
      coachNotes: 'Wake up scapular and diagonal trunk tension without accumulating pulling fatigue.',
      exercises: [
        septemberRopeRamp(40),
        ex('Finger Tendon Glides', 40, 'Move through open hand, hook, fist, and straight-fist shapes without squeezing hard.', ['fingers', 'forearms']),
        ex('Scapular Pull-up to Hollow', 40, 'Set the shoulder blades and add a light hollow position.', ['lats', 'shoulders', 'core'], ['Pull-up Bar']),
        ex('Active Hang Knee-Tuck Rehearsal', 40, 'Use a bar or large edge and easy knee tucks without tendon strain.', ['lats', 'forearms', 'core'], ['Pull-up Bar']),
        ex('Side Plank Flag Line - Alternating', 60, 'Hold the left side, then switch right halfway and reach the top leg long.', ['obliques', 'glutes', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
        ex('90/90 Hip Switch to Reach', 50, 'Rotate between hips and reach through the new front side.', ['hips', 'glutes', 'thoracic spine'], ['Yoga Mat']),
      ],
    },
    footwork: {
      name: 'Quiet-Feet and Lateral-Hip Climbing Primer',
      coachNotes: 'Movement-quality primer only: quiet steps, controlled lateral range, and no grip fatigue.',
      exercises: [
        septemberRopeRamp(40),
        ex('Wrist Rocks and Finger Opens', 40, 'Open and close the hands while rocking gently through the wrists.', ['wrists', 'forearms']),
        ex('Band Wall Slides', 40, 'Slide overhead while the ribs stay stacked.', ['shoulders', 'serratus', 'upper back'], ['Resistance Bands']),
        ex('Quiet Step-Through Rehearsal - Alternating', 60, 'Place the left foot softly, then switch right halfway and keep the hips close.', ['hips', 'glutes', 'core'], undefined, { switchSides: true }),
        ex('Supported Lateral Squat Shift', 60, 'Shift left first, then right halfway, respecting the left knee and right hamstring.', ['adductors', 'quads', 'glutes', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
        ex('Standing Calf Balance - Alternating', 50, 'Balance on the left, then right, with a soft knee and quiet foot.', ['calves', 'ankles', 'feet'], undefined, { switchSides: true }),
      ],
    },
  };
  const variant = variants[style];
  const exercises = long
    ? [...variant.exercises, ex('Long-Exhale Shoulder Reset', 60, 'Let the shoulders soften while the exhale lengthens.', ['shoulders', 'diaphragm'])]
    : variant.exercises;
  return programmedWorkout({
    id: `program-2026-10-${phase}-climbing-${style}-${date}`,
    date,
    slot: 'Warm-up',
    priority: 1,
    coachNotes: variant.coachNotes,
    name: `${OCTOBER_PHASE_LABELS[phase]}: ${variant.name}`,
    description: 'A short climbing-specific preparation sequence for fingers, shoulders, hips, core, and movement quality.',
    difficulty: 'intermediate',
    targetDurationMinutes: long ? 9 : 7,
    estimatedCalories: long ? 65 : 50,
    calorieRange: long ? { low: 45, high: 85 } : { low: 35, high: 70 },
    focusAreas: ['climbing', 'mobility', 'skill', 'warm-up'],
    muscleGroupsTargeted: ['forearms', 'shoulders', 'back', 'hips', 'core'],
    warmUp: exercises,
    partingWords: 'Prepared, not pre-fatigued. Save the hard pulling for the wall.',
  });
}

function octoberAntagonistSnack(date: string, phase: OctoberPhase): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-10-${phase}-antagonist-snack-${date}`,
    date,
    slot: 'Snack',
    priority: 2,
    coachNotes: 'Optional after climbing or later in the day. Use band and floor work so no ring-height change is required.',
    name: `${OCTOBER_PHASE_LABELS[phase]}: Band and Floor Posture Snack`,
    description: 'A brief optional antagonist and posture dose for shoulder balance without stealing recovery.',
    difficulty: 'beginner',
    targetDurationMinutes: 8,
    estimatedCalories: 55,
    calorieRange: { low: 35, high: 75 },
    focusAreas: ['antagonist strength', 'shoulder health', 'posture', 'recovery'],
    muscleGroupsTargeted: ['chest', 'rotator cuff', 'rear delts', 'triceps', 'core'],
    circuits: [{ name: 'Band and Floor Balance', rounds: 2, restBetweenRounds: 25, restBetweenExercises: 8, exercises: [
      ex('Floor Pushup Easy Tempo', 35, 'Use smooth reps with no shoulder strain.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
      ex('Band Reverse Fly', 40, 'Open the band at chest height with soft elbows.', ['rear delts', 'upper back'], ['Resistance Bands'], { targetReps: 12 }),
      ex('Band External Rotation - Alternating', 60, 'Rotate on the left, then right, with the elbow near the ribs.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
      ex('Reverse Plank', 40, 'Lift the chest and hips while keeping the neck relaxed.', ['posterior chain', 'shoulders', 'triceps'], ['Yoga Mat']),
    ] }],
    partingWords: 'Small, useful, and optional. Climbing remains the main event.',
  });
}

function octoberZone2(date: string, phase: OctoberPhase): ProgrammedWorkout {
  const workSeconds: Record<OctoberPhase, number> = { 1: 1800, 2: 2100, 3: 2100, 4: 1500 };
  const targetMinutes: Record<OctoberPhase, number> = { 1: 40, 2: 45, 3: 45, 4: 35 };
  return programmedWorkout({
    id: `program-2026-10-${phase}-zone-2-${date}`,
    date,
    slot: 'Cardio',
    priority: 1,
    coachNotes: 'Keep this genuinely conversational. If weather or road conditions are unsafe, substitute the same duration of brisk walking rather than turning the day into intervals.',
    name: `${OCTOBER_PHASE_LABELS[phase]}: Zone 2 Road Ride`,
    activityType: 'ride',
    description: 'A repeatable conversational road-bike session for cardiovascular fitness, recovery, and longevity.',
    difficulty: 'intermediate',
    targetDurationMinutes: targetMinutes[phase],
    estimatedCalories: phase === 2 || phase === 3 ? 360 : 300,
    calorieRange: phase === 2 || phase === 3 ? { low: 285, high: 455 } : { low: 235, high: 385 },
    focusAreas: ['cardio', 'Zone 2', 'aerobic base', 'recovery', 'longevity'],
    muscleGroupsTargeted: ['cardiovascular system', 'quads', 'glutes', 'calves'],
    warmUp: [ex('Easy Bike Ramp', 180, 'Start very easy and gradually find a smooth cadence.', ['cardiovascular system', 'quads', 'glutes'], ['Road Bike'])],
    circuits: [{ name: 'Conversational Zone 2', rounds: 1, restBetweenRounds: 0, restBetweenExercises: 0, exercises: [
      ex('Steady Road Bike Zone 2', workSeconds[phase], 'Ride at a pace where full-sentence conversation remains possible. Keep the first ten minutes almost too easy.', ['cardiovascular system', 'quads', 'glutes', 'calves'], ['Road Bike']),
    ] }],
    coolDown: [
      ex('Easy Spin Downshift', 180, 'Back off and let breathing settle gradually.', ['cardiovascular system'], ['Road Bike']),
      ex('Half-Kneeling Hip Flexor Stretch - Alternating', 80, 'Open the left hip, then switch right halfway.', ['hip flexors', 'quads'], ['Yoga Mat'], { switchSides: true }),
      ex('Thoracic Open Book - Alternating', 80, 'Rotate left, then right, and breathe easily.', ['thoracic spine', 'chest'], ['Yoga Mat'], { switchSides: true }),
    ],
    partingWords: 'A clean aerobic deposit with almost no recovery bill.',
  });
}

function octoberMobilitySnack(date: string, phase: OctoberPhase, sunday = false): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-10-${phase}-${sunday ? 'sunday' : 'tuesday'}-mobility-${date}`,
    date,
    slot: 'Mobility',
    priority: 2,
    coachNotes: sunday
      ? 'Optional after climbing or before bed. Keep forearm, shoulder, and left-knee ranges shallow and symptom-free.'
      : 'Optional after Zone 2 or later in the day. Give the right hamstring unhurried range without forcing the left knee.',
    name: `${OCTOBER_PHASE_LABELS[phase]}: ${sunday ? 'Post-Climb Downshift' : 'Aerobic-Day Mobility Reset'}`,
    description: 'A brief mobility and breathing option for hips, thoracic spine, calves, forearms, and shoulders.',
    difficulty: 'beginner',
    targetDurationMinutes: 10,
    estimatedCalories: 40,
    calorieRange: { low: 25, high: 60 },
    focusAreas: ['mobility', 'recovery', 'breathing', 'joint health'],
    muscleGroupsTargeted: ['hips', 'calves', 'thoracic spine', 'shoulders'],
    circuits: [{ name: sunday ? 'Post-Climb Reset' : 'Ride Recovery Flow', rounds: 2, restBetweenRounds: 15, restBetweenExercises: 5, exercises: sunday
      ? [
          ex('Forearm Flexor Reset - Alternating', 50, 'Use a gentle stretch on the left, then switch to the right.', ['forearms', 'wrists'], undefined, { switchSides: true }),
          ex('Supported Child Pose Side Reach - Alternating', 60, 'Reach left, then right, without forcing shoulder range.', ['lats', 'shoulders', 'thoracic spine'], ['Yoga Mat'], { switchSides: true }),
          ex('90/90 Hip Breathing', 55, 'Switch hip positions between rounds and breathe slowly.', ['hips', 'glutes'], ['Yoga Mat']),
          ex('Supine Twist - Alternating', 60, 'Rotate left, then right, with a long exhale.', ['back', 'obliques'], ['Yoga Mat'], { switchSides: true }),
        ]
      : [
          ex('Calf Stretch - Alternating', 60, 'Stretch the left calf, then right, without forcing range.', ['calves', 'ankles'], undefined, { switchSides: true }),
          ex('Supported Cossack Rock - Alternating', 70, 'Move into the left squat side while the right hamstring lengthens, then switch right halfway without forcing the knee.', ['adductors', 'quads', 'hips', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Thoracic Open Book - Alternating', 60, 'Rotate left, then right, and keep breathing easy.', ['thoracic spine', 'chest'], ['Yoga Mat'], { switchSides: true }),
          ex('Crocodile Breathing', 55, 'Breathe into the floor and let the trunk settle.', ['diaphragm', 'low back'], ['Yoga Mat']),
        ]
    }],
    partingWords: 'Ten easy minutes is plenty when the goal is range and recovery.',
  });
}

function octoberJumpRopeVo2(date: string, phase: OctoberPhase): ProgrammedWorkout {
  const recoverySeconds: Record<OctoberPhase, number> = { 1: 180, 2: 165, 3: 150, 4: 150 };
  const workSeconds = phase === 4 ? 180 : 240;
  const recovery = recoverySeconds[phase];
  const title = phase === 4
    ? 'October Rope Consolidation: 4 × 3 Minutes'
    : `${OCTOBER_PHASE_LABELS[phase]} Jump-Rope VO₂: 4 × 4 Minutes`;
  return programmedWorkout({
    id: `program-2026-10-${phase}-jump-rope-vo2-${phase === 4 ? '4x3' : '4x4'}-${date}`,
    date,
    slot: 'Cardio',
    priority: 1,
    coachNotes: phase === 4
      ? 'Deload the high-aerobic anchor to four controlled 3-minute intervals around RPE 7.'
      : `High-aerobic anchor: four 4-minute intervals around RPE 8 with ${recovery} seconds of active standing, walking, or marching recovery.`,
    name: title,
    description: 'September confirmed that 4-minute rope intervals are useful but still coordination-limited. Hold the fastest cadence that remains repeatable instead of chasing speed. Recover upright or walking; do not use prolonged deep-squat holds that make the legs slow for the next interval. Switch to fast marching or low-impact step-ups for any foot, calf, Achilles, knee, or coordination warning.',
    difficulty: phase === 4 ? 'intermediate' : 'advanced',
    targetDurationMinutes: phase === 4 ? 33 : 37,
    estimatedCalories: phase === 4 ? 290 : 335,
    calorieRange: phase === 4 ? { low: 230, high: 360 } : { low: 270, high: 410 },
    focusAreas: ['cardio', 'VO2 max', 'high-aerobic conditioning', 'coordination'],
    muscleGroupsTargeted: ['cardiovascular system', 'calves', 'quads', 'glutes', 'core'],
    warmUp: [
      ex('Brisk Marching Ramp', 120, 'Start easy and build to a brisk march with relaxed arm swing.', ['cardiovascular system', 'hips', 'calves']),
      ex('Ankle Rockers and Calf Raises', 120, 'Alternate ankle rocks with easy calf raises in a pain-free range.', ['ankles', 'calves', 'feet']),
      ex('Easy Low-Bounce Rope', 120, 'Use basic low-bounce or alternating-foot skipping. Do not use boxer step.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
      ex('Progressive Rope Primer', 120, 'Approach workout cadence gradually and finish coordinated, not tired.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
    ],
    circuits: [{ name: `Controlled 4 × ${workSeconds / 60}-Minute High-Aerobic Intervals`, rounds: 4, restBetweenRounds: recovery, restBetweenExercises: 0, exercises: [
      ex(`Jump Rope VO₂ Interval - ${workSeconds / 60} Minutes`, workSeconds, `Work around RPE ${phase === 4 ? 7 : 8} while cadence remains repeatable. During each ${recovery}-second recovery, stay upright and walk or march easily.`, ['cardiovascular system', 'calves', 'quads', 'glutes', 'core'], ['Jump Rope']),
    ] }],
    coolDown: [
      ex('Easy Walking Downshift', 150, 'Walk easily and let breathing settle without stopping abruptly.', ['cardiovascular system', 'calves', 'hips']),
      ex('Calf Mobility - Alternating', 90, 'Stretch the left calf, then the right, gently.', ['calves', 'ankles'], undefined, { switchSides: true }),
      ex('Standing Recovery Breathing', 60, 'Lengthen the exhale while the shoulders relax.', ['diaphragm', 'cardiovascular system']),
    ],
    partingWords: phase === 4
      ? 'Shorter intervals complete the deload. Finish coordinated and fresh.'
      : 'Four controlled fours are the target. Record RPE, cadence, and every lower-leg signal.',
  });
}

function octoberCompetitionEveMobility(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-10-competition-eve-mobility-${date}`,
    date,
    slot: 'Mobility',
    priority: 1,
    coachNotes: 'Optional competition-eve reset only. Do not add strength, hard hangs, rope intervals, or deep end-range work.',
    name: 'Competition Eve: Easy Mobility and Breathing',
    description: 'A short easy reset for wrists, hips, ankles, and breathing before the October 3 climbing competition.',
    difficulty: 'beginner',
    targetDurationMinutes: 10,
    estimatedCalories: 35,
    calorieRange: { low: 20, high: 50 },
    focusAreas: ['mobility', 'recovery', 'climbing preparation', 'breathing'],
    muscleGroupsTargeted: ['wrists', 'forearms', 'hips', 'calves', 'shoulders'],
    circuits: [{ name: 'Competition-Eve Reset', rounds: 2, restBetweenRounds: 15, restBetweenExercises: 5, exercises: [
      ex('Finger Waves and Wrist CARs', 50, 'Move gently with no hard squeezing.', ['fingers', 'wrists', 'forearms']),
      ex('90/90 Hip Switches Easy', 55, 'Rotate smoothly without forcing the left knee or right hamstring.', ['hips', 'glutes'], ['Yoga Mat']),
      ex('Ankle Rockers and Calf Raises Easy', 55, 'Use a small comfortable range and relaxed tempo.', ['ankles', 'calves', 'feet']),
      ex('Crocodile Breathing', 60, 'Use long exhales and let the trunk settle.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ] }],
    partingWords: 'The work is done. Finish feeling looser than you started.',
  });
}

function octoberCompetitionPrimer(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-10-climbing-competition-primer-${date}`,
    date,
    slot: 'Warm-up',
    priority: 1,
    coachNotes: 'Competition warm-up only. Build temperature and movement confidence without grip fatigue or right-biceps strain.',
    name: 'October Climbing Competition Primer',
    description: 'A progressive pre-competition climbing warm-up for fingers, scapulae, hips, core, and easy pulling.',
    difficulty: 'intermediate',
    targetDurationMinutes: 10,
    estimatedCalories: 70,
    calorieRange: { low: 45, high: 95 },
    focusAreas: ['climbing', 'competition', 'warm-up', 'movement quality'],
    muscleGroupsTargeted: ['forearms', 'shoulders', 'back', 'hips', 'core'],
    warmUp: [
      ex('Progressive March or Easy Rope', 60, 'Build temperature with easy marching or quiet rope. Stop well before breathing becomes hard.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
      ex('Finger Tendon Glides and Wrist Rocks', 60, 'Move through easy hand shapes and wrist angles without hard squeezing.', ['fingers', 'wrists', 'forearms']),
      ex('Scapular Pull-ups', 40, 'Use easy straight-arm scapular motion.', ['lats', 'lower traps', 'shoulders'], ['Pull-up Bar']),
      ex('Large-Edge Active Hang', 40, 'Use a comfortable edge and stop at the first finger, elbow, or right-biceps warning.', ['forearms', 'lats', 'shoulders'], ['Hangboard']),
      ex('Hip Turn to High-Step Reach - Alternating', 70, 'Practice the left side, then switch right halfway with quiet feet and no forced knee depth.', ['hips', 'glutes', 'quads', 'core'], undefined, { switchSides: true }),
      ex('Easy Pull-up Singles', 45, 'Use two or three separated easy reps, nowhere near failure.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 3 }),
      ex('Hollow Tuck Compression', 40, 'Use easy compression without fatigue.', ['core', 'hip flexors'], ['Yoga Mat']),
      ex('Long-Exhale Reset', 45, 'Let the shoulders drop and finish calm and ready.', ['diaphragm', 'shoulders']),
    ],
    partingWords: 'Warm, confident, and fresh. Save every hard effort for the wall.',
  });
}

function octoberPostCompetitionDownshift(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-10-post-competition-downshift-${date}`,
    date,
    slot: 'Mobility',
    priority: 1,
    coachNotes: 'Post-competition recovery only. Skip any position that aggravates the fingers, right biceps, shoulders, or left knee.',
    name: 'Post-Competition Downshift',
    description: 'A gentle whole-body mobility and breathing session after the climbing competition.',
    difficulty: 'beginner',
    targetDurationMinutes: 12,
    estimatedCalories: 45,
    calorieRange: { low: 25, high: 65 },
    focusAreas: ['recovery', 'mobility', 'breathing', 'joint health'],
    muscleGroupsTargeted: ['forearms', 'shoulders', 'back', 'hips', 'calves'],
    circuits: [{ name: 'Easy Recovery Flow', rounds: 2, restBetweenRounds: 20, restBetweenExercises: 5, exercises: [
      ex('Forearm Flexor Reset - Alternating', 60, 'Use a gentle stretch on the left, then switch right halfway.', ['forearms', 'wrists'], undefined, { switchSides: true }),
      ex('Supported Child Pose Side Reach - Alternating', 60, 'Reach left, then right, without forcing the shoulders.', ['lats', 'shoulders', 'thoracic spine'], ['Yoga Mat'], { switchSides: true }),
      ex('90/90 Hip Breathing', 60, 'Switch hip positions between rounds and breathe slowly.', ['hips', 'glutes'], ['Yoga Mat']),
      ex('Calf Stretch - Alternating', 60, 'Stretch the left calf, then right, gently.', ['calves', 'ankles'], undefined, { switchSides: true }),
      ex('Supine Twist - Alternating', 60, 'Rotate left, then right, with a long exhale.', ['back', 'obliques'], ['Yoga Mat'], { switchSides: true }),
    ] }],
    partingWords: 'Recover from the event; do not grade the recovery session.',
  });
}

function buildOctoberWeek(
  startDate: string,
  phase: OctoberPhase,
  wednesdayStyle: OctoberClimbingStyle,
  sundayStyle: OctoberClimbingStyle
): ProgrammedWorkout[] {
  return [
    octoberMondayStrength(startDate, phase),
    octoberZone2(addDays(startDate, 1), phase),
    octoberMobilitySnack(addDays(startDate, 1), phase),
    octoberClimbingWarmup(addDays(startDate, 2), phase, wednesdayStyle),
    octoberAntagonistSnack(addDays(startDate, 2), phase),
    octoberThursdayStrength(addDays(startDate, 3), phase),
    octoberFridayStrength(addDays(startDate, 4), phase),
    octoberJumpRopeVo2(addDays(startDate, 5), phase),
    octoberClimbingWarmup(addDays(startDate, 6), phase, sundayStyle, true),
    octoberMobilitySnack(addDays(startDate, 6), phase, true),
  ];
}

const OCTOBER_COMPETITION_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  octoberCompetitionEveMobility('2026-10-02'),
  octoberCompetitionPrimer('2026-10-03'),
  octoberPostCompetitionDownshift('2026-10-04'),
];

const OCTOBER_TRAINING_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...buildOctoberWeek('2026-10-05', 1, 'flow', 'compression'),
  ...buildOctoberWeek('2026-10-12', 2, 'tension', 'flow'),
  ...buildOctoberWeek('2026-10-19', 3, 'footwork', 'tension'),
  ...buildOctoberWeek('2026-10-26', 4, 'compression', 'flow'),
].filter(
  (programmedWorkout) =>
    programmedWorkout.date <= '2026-10-31' &&
    programmedWorkout.date !== '2026-10-15' &&
    programmedWorkout.date !== '2026-10-16'
);

const OCTOBER_MID_CYCLE_RECOVERY_OVERRIDES: ProgrammedWorkout[] = [
  octoberIllnessReturnThursday('2026-10-15'),
  octoberIllnessReturnFriday('2026-10-16'),
];

const OCTOBER_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...OCTOBER_COMPETITION_PROGRAMMED_WORKOUTS,
  ...OCTOBER_TRAINING_PROGRAMMED_WORKOUTS,
  ...OCTOBER_MID_CYCLE_RECOVERY_OVERRIDES,
];

type NovemberPhase = 1 | 2 | 3 | 4;
type NovemberClimbingStyle = 'flow' | 'compression' | 'tension' | 'footwork';

const NOVEMBER_PHASE_LABELS: Record<NovemberPhase, string> = {
  1: 'Base',
  2: 'Build',
  3: 'Density',
  4: 'Consolidate',
};

function novemberStrengthWarmUp(day: OctoberStrengthDay, phase: NovemberPhase): ExerciseSeed[] {
  return octoberStrengthWarmUp(day, phase);
}

function novemberStrengthCoolDown(day: OctoberStrengthDay): ExerciseSeed[] {
  return octoberStrengthCoolDown(day);
}

function novemberMondayStrength(date: string, phase: NovemberPhase): ProgrammedWorkout {
  const variations: Record<NovemberPhase, { name: string; coachNotes: string; description: string; circuits: CircuitSeed[]; partingWords: string }> = {
    1: {
      name: 'Kettlebell Floor Press and Pull',
      coachNotes: 'Base Monday at RPE 7. Use the kettlebell for unilateral floor pressing because the adjustable dumbbells no longer provide enough load. Keep every press and pull clear of head, neck, shoulder, or right-biceps warning.',
      description: 'A compact whole-body base session for kettlebell power, vertical pulling, unilateral floor pressing, ground flow, hamstrings, and anti-rotation.',
      circuits: [
        { name: 'Power, Pull, and Floor Press', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Two-Hand Kettlebell Swing', 40, 'Use ten to twelve crisp reps and park the bell before speed or brace changes.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 12 }),
          ex('Neutral-Grip Pull-ups', 35, 'Use four to six clean reps with one or two still available.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 6 }),
          ex('Single-Arm Kettlebell Floor Press - Alternating', 60, 'Press on the left, then switch right halfway. Keep the wrist neutral and stop for overhead-pressure or neck warning.', ['chest', 'triceps', 'shoulders', 'core'], ['Kettlebell', 'Yoga Mat'], { switchSides: true }),
          ex('Frogger Step-Through', 45, 'Step through smoothly at a left-knee-friendly depth.', ['hips', 'adductors', 'shoulders', 'core'], ['Yoga Mat']),
        ] },
        { name: 'Hamstrings and Trunk', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Fitness Ball Hamstring Curl', 45, 'Keep the hips lifted and use a controlled curl.', ['hamstrings', 'glutes', 'core'], ['Fitness Ball', 'Yoga Mat']),
          ex('Heavy-Band Pallof Press - Alternating', 60, 'Press from the left anchor, then switch to the right anchor halfway without rotating.', ['core', 'obliques', 'shoulders'], ['Resistance Bands'], { switchSides: true }),
          ex('Ring Tuck Support Hold', 35, 'Use one stable support height and stop before the shoulders sag.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
        ] },
      ],
      partingWords: 'Build from the recovered baseline; no catch-up work is needed.',
    },
    2: {
      name: 'Offset Hinge and Rack Strength',
      coachNotes: 'Build Monday at RPE 7-8. Progress pulling and unilateral pressing without grinding overhead work. Clean only to a quiet rack unless the head, neck, and shoulders feel completely normal.',
      description: 'Offset hinge strength, controlled pulling, kettlebell floor pressing, crawling, rack practice, and compression.',
      circuits: [
        { name: 'Offset Strength', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Kickstand Kettlebell Romanian Deadlift - Alternating', 60, 'Load the left side, then switch right halfway with a square pelvis.', ['hamstrings', 'glutes', 'core'], ['Kettlebell'], { switchSides: true }),
          ex('Chest-to-Bar Pull-up Cluster', 40, 'Use four to six clean reps and stop before the right-biceps line changes.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 6 }),
          ex('Single-Arm Kettlebell Floor Press - Alternating', 60, 'Press on the left, then switch right halfway with a quiet wrist and ribs.', ['chest', 'triceps', 'shoulders', 'core'], ['Kettlebell', 'Yoga Mat'], { switchSides: true }),
          ex('Bear Crawl Compass', 45, 'Crawl in four directions with quiet hips and a comfortable knee angle.', ['core', 'shoulders', 'quads'], ['Yoga Mat']),
        ] },
        { name: 'Rack and Compression', rounds: 2, restBetweenRounds: 50, restBetweenExercises: 12, exercises: [
          ex('50 lb Kettlebell Clean to Rack - Right', 45, 'Use three quiet catches without turning this into a press test.', ['glutes', 'back', 'shoulders', 'core'], ['Kettlebell'], { targetReps: 3 }),
          ex('50 lb Kettlebell Clean to Rack - Left', 45, 'Match the right only while the catch and wrist remain quiet.', ['glutes', 'back', 'shoulders', 'core'], ['Kettlebell'], { targetReps: 3 }),
          ex('Hollow-to-Tuck Rock', 40, 'Rock only while the low back stays heavy.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Add strength through cleaner positions, not through a forced overhead rep.',
    },
    3: {
      name: 'Power and Trunk Density',
      coachNotes: 'Dense Monday at RPE 8. Keep swings crisp, pull-ups submaximal, and pressing horizontal. Finish the second circuit with enough trunk quality left to move cleanly.',
      description: 'A dense whole-body power circuit with pulling, weighted horizontal pressing, compression, locomotion, and loaded anti-lateral-flexion work.',
      circuits: [
        { name: 'Power and Compression', rounds: 3, restBetweenRounds: 55, restBetweenExercises: 10, exercises: [
          ex('Dead-Stop Kettlebell Swing', 40, 'Reset every rep and use ten powerful repetitions.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 10 }),
          ex('Mixed-Grip Pull-up Set', 40, 'Choose a strong grip and stop one clean rep before failure.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Weighted Vest Pushup', 40, 'Use the vest only while the plank and shoulder position stay crisp.', ['chest', 'triceps', 'core'], ['Weight Vest', 'Yoga Mat'], { targetReps: 10 }),
          ex('Hollow Body March', 40, 'Alternate legs without letting the ribs lift.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
        { name: 'Travel and Carry', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Lateral Ape Travel', 45, 'Travel side to side with soft hands and a knee-comfortable squat depth.', ['hips', 'adductors', 'shoulders', 'core'], ['Yoga Mat']),
          ex('Kettlebell Front-Rack March - Alternating', 60, 'March with the bell on the left, then switch right halfway without leaning.', ['core', 'shoulders', 'hips'], ['Kettlebell'], { switchSides: true }),
          ex('Heavy-Band Pallof Press - Alternating', 60, 'Press from the left anchor, then switch to the right anchor halfway.', ['core', 'obliques', 'shoulders'], ['Resistance Bands'], { switchSides: true }),
        ] },
      ],
      partingWords: 'Density is useful only while the positions remain yours.',
    },
    4: {
      name: 'Hinge, Scapula, and Core Deload',
      coachNotes: 'Thanksgiving-week deload at RPE 5-6. Reduce rounds and tension while keeping hinge, scapular, pressing, flow, and direct trunk work.',
      description: 'A reduced-volume whole-body session for hinge mechanics, scapular control, easy pressing, ground flow, and trunk support.',
      circuits: [
        { name: 'Deload Strength Flow', rounds: 2, restBetweenRounds: 70, restBetweenExercises: 15, exercises: [
          ex('Kettlebell Deadlift', 45, 'Use eight smooth reps and keep the bell close.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 8 }),
          ex('Scapular Pull-ups', 35, 'Move only through the shoulder blades with a relaxed neck.', ['lats', 'lower traps', 'shoulders'], ['Pull-up Bar']),
          ex('Floor Pushup Easy Tempo', 40, 'Use controlled reps with two or three still available.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Loaded Beast Rock', 45, 'Rock back smoothly with quiet shoulders and a comfortable left-knee angle.', ['shoulders', 'core', 'hips', 'quads'], ['Yoga Mat']),
        ] },
        { name: 'Core Rehearsal', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Ring Tuck Support Hold', 35, 'Use one stable support height and stop before shoulder position changes.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
          ex('Cross-Body Dead Bug', 40, 'Reach opposite arm and leg while the ribs and pelvis stay quiet.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Leave the holiday week fresher than you entered it.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-11-${phase}-monday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${NOVEMBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: variation.description,
    difficulty: phase === 3 ? 'advanced' : 'intermediate',
    targetDurationMinutes: phase === 4 ? 20 : 30,
    estimatedCalories: phase === 4 ? 205 : 250,
    calorieRange: phase === 4 ? { low: 165, high: 250 } : { low: 205, high: 305 },
    focusAreas: ['strength', 'conjugate training', 'posterior chain', 'pulling', 'trunk strength'],
    muscleGroupsTargeted: ['glutes', 'hamstrings', 'back', 'lats', 'chest', 'shoulders', 'core'],
    warmUp: novemberStrengthWarmUp('monday', phase),
    circuits: variation.circuits,
    coolDown: novemberStrengthCoolDown('monday'),
    partingWords: variation.partingWords,
  });
}

function novemberThursdayStrength(date: string, phase: NovemberPhase): ProgrammedWorkout {
  const variations: Record<NovemberPhase, { name: string; coachNotes: string; circuits: CircuitSeed[]; partingWords: string }> = {
    1: {
      name: 'Loaded Lunge and Handstand Line',
      coachNotes: 'Compact Thursday at RPE 6-7. Add modest load to the reverse lunge, but keep handstand work isometric unless there is no head, neck, shoulder, or wrist warning.',
      circuits: [
        { name: 'Loaded Control', rounds: 3, restBetweenRounds: 55, restBetweenExercises: 12, exercises: [
          ex('Goblet Reverse Lunge - Alternating', 60, 'Use a light dumbbell or vest while lunging on the left, then switch right halfway. Shorten range for knee warning.', ['quads', 'glutes', 'hamstrings', 'core'], ['Dumbbells', 'Weight Vest'], { switchSides: true }),
          ex('Wall Handstand Isometric', 35, 'Hold a stacked line without pressing. Exit for pressure, headache, neck, shoulder, or wrist warning.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
          ex('Band Reverse Fly', 40, 'Open the band with a relaxed neck and quiet ribs.', ['rear delts', 'upper back'], ['Resistance Bands'], { targetReps: 12 }),
          ex('Dead Bug Cross-Press', 40, 'Press hand to opposite knee while the pelvis stays quiet.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
        { name: 'Knee and Lateral Core', rounds: 2, restBetweenRounds: 30, restBetweenExercises: 10, exercises: [
          ex('Wall Tibialis Raise', 40, 'Use controlled toe raises and stop for knee warning.', ['tibialis anterior', 'ankles'], undefined, { targetReps: 15 }),
          ex('Supported Cossack Rock - Alternating', 70, 'Explore the improving left side, then switch right halfway without forcing either knee or the right hamstring.', ['adductors', 'quads', 'hips', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Side Plank Reach - Alternating', 60, 'Reach from the left side, then switch right halfway with a long trunk line.', ['obliques', 'shoulders', 'glutes'], ['Yoga Mat'], { switchSides: true }),
        ] },
      ],
      partingWords: 'A little more leg load, a little less overhead uncertainty.',
    },
    2: {
      name: 'Pistol Sets and Pike Press',
      coachNotes: 'Build Thursday at RPE 7. Treat two to three clean pistol reps per side as the working dose. Use pike pressing by default and full-range handstand-pushup reps only when every warning signal is absent.',
      circuits: [
        { name: 'Low-Rep Control', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Supported Pistol to Box - Alternating', 60, 'Use two or three clean reps on the left, then switch right halfway. Adjust box height and support for the knee.', ['quads', 'glutes', 'hamstrings', 'core'], ['Gymnastic Rings'], { switchSides: true, targetReps: 3 }),
          ex('Elevated Pike Handstand Pushup', 40, 'Use controlled pike reps. Substitute up to three full-range wall reps only when there is no pressure, headache, neck, shoulder, or wrist warning.', ['shoulders', 'triceps', 'upper chest', 'core'], ['Yoga Mat'], { targetReps: 6 }),
          ex('Heavy-Band Half-Kneeling Chop - Alternating', 60, 'Chop from the left anchor, then switch right halfway with the pelvis square.', ['obliques', 'core', 'shoulders'], ['Resistance Bands', 'Yoga Mat'], { switchSides: true }),
          ex('Band Wall Slide', 40, 'Slide overhead only through a symptom-free range with quiet ribs.', ['shoulders', 'serratus', 'upper back'], ['Resistance Bands']),
        ] },
        { name: 'Posterior Balance', rounds: 2, restBetweenRounds: 30, restBetweenExercises: 10, exercises: [
          ex('Supported Hip Airplane - Alternating', 70, 'Open from the left hip, then switch right halfway without forcing the hamstring.', ['glutes', 'hamstrings', 'hips', 'core'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Dead Bug Band Pulldown', 45, 'Anchor a heavy-enough band and keep the ribs down.', ['core', 'lats'], ['Resistance Bands', 'Yoga Mat']),
        ] },
      ],
      partingWords: 'Two excellent pistol reps beat five compromised ones.',
    },
    3: {
      name: 'Loaded Split Stance and Shoulder Balance',
      coachNotes: 'Density Thursday at RPE 7. Keep the leg work loaded but supported, and use shoulder balance rather than high-tension pressing after Monday.',
      circuits: [
        { name: 'Split-Stance Density', rounds: 3, restBetweenRounds: 50, restBetweenExercises: 10, exercises: [
          ex('Front-Rack Reverse Lunge - Alternating', 60, 'Hold a manageable load while lunging on the left, then switch right halfway.', ['quads', 'glutes', 'hamstrings', 'core'], ['Kettlebell'], { switchSides: true }),
          ex('Wall Handstand Heel Pull-Away', 40, 'Float the heels only while the line and head pressure remain quiet.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
          ex('Band External Rotation - Alternating', 60, 'Rotate on the left, then switch right halfway with the elbow near the ribs.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
          ex('Short-Lever Copenhagen Plank - Alternating', 60, 'Use the knee-supported hold on the left, then switch right halfway.', ['adductors', 'obliques', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
        ] },
        { name: 'Lower-Leg and Trunk Finish', rounds: 2, restBetweenRounds: 25, restBetweenExercises: 10, exercises: [
          ex('Wall Tibialis Raise', 40, 'Use smooth toe raises and stop for knee or shin warning.', ['tibialis anterior', 'ankles'], undefined, { targetReps: 15 }),
          ex('Glute Bridge March', 45, 'Keep the pelvis level while alternating legs.', ['glutes', 'hamstrings', 'core'], ['Yoga Mat']),
          ex('Cross-Body Dead Bug', 40, 'Reach opposite arm and leg without lifting the ribs.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Build density without stacking another high-tension press day.',
    },
    4: {
      name: 'Holiday Cossack and Core Reset',
      coachNotes: 'Optional compact Thanksgiving session at RPE 5-6. Keep it restorative, include direct trunk work, and stop well before fatigue changes the head, neck, shoulders, back, or knee.',
      circuits: [
        { name: 'Holiday Movement Reset', rounds: 2, restBetweenRounds: 55, restBetweenExercises: 12, exercises: [
          ex('Counterbalanced Cossack Shift - Alternating', 70, 'Shift into the left side, then switch right halfway with a light counterbalance and no forced depth.', ['adductors', 'quads', 'hips', 'hamstrings'], ['Dumbbells'], { switchSides: true }),
          ex('Wall Handstand Line Drill', 35, 'Use an easy line hold or substitute a pike hold; no pressing is required.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
          ex('Band Reverse Fly Easy Tempo', 40, 'Open the band slowly with a relaxed neck.', ['rear delts', 'upper back'], ['Resistance Bands']),
          ex('Dead Bug with Reach', 40, 'Reach long while the low back stays heavy.', ['core', 'hip flexors'], ['Yoga Mat']),
          ex('Glute Bridge March', 45, 'Alternate legs while the pelvis stays level.', ['glutes', 'hamstrings', 'core'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'A short reset counts. The holiday does not need a training debt.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-11-${phase}-thursday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${NOVEMBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: 'A compact Thursday strength-and-control session designed to complement Monday and leave different tissue stress for Friday.',
    difficulty: 'intermediate',
    targetDurationMinutes: phase === 4 ? 18 : 28,
    estimatedCalories: phase === 4 ? 150 : 215,
    calorieRange: phase === 4 ? { low: 115, high: 190 } : { low: 170, high: 265 },
    focusAreas: ['strength', 'single-leg control', 'shoulder balance', 'core', 'joint health'],
    muscleGroupsTargeted: ['quads', 'glutes', 'shoulders', 'upper back', 'core', 'tibialis anterior'],
    warmUp: novemberStrengthWarmUp('thursday', phase),
    circuits: variation.circuits,
    coolDown: novemberStrengthCoolDown('thursday'),
    partingWords: variation.partingWords,
  });
}

function novemberFridayStrength(date: string, phase: NovemberPhase): ProgrammedWorkout {
  const variations: Record<NovemberPhase, { name: string; coachNotes: string; circuits: CircuitSeed[]; partingWords: string }> = {
    1: {
      name: 'Fixed Rings and Archer Press',
      coachNotes: 'Friday at RPE 7. Set the rings once at chest height, keep pressing on the floor, and preserve the upper-body stimulus that worked on October 9.',
      circuits: [
        { name: 'Fixed Rings and Floor Press', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Chest-Height Ring Row', 45, 'Keep one chest-height strap setting and drive the elbows back.', ['lats', 'back', 'biceps'], ['Gymnastic Rings']),
          ex('Floor Archer Pushup - Alternating', 60, 'Press toward the left, then switch right halfway. Use a wider two-arm version before form changes.', ['chest', 'triceps', 'shoulders', 'core'], ['Yoga Mat'], { switchSides: true }),
          ex('Kettlebell Romanian Deadlift', 45, 'Use a smooth hinge and stop before the back or hamstrings change position.', ['hamstrings', 'glutes', 'back', 'core'], ['Kettlebell']),
          ex('Fitness Ball Body Saw', 40, 'Use a short range with stacked ribs.', ['core', 'shoulders', 'lats'], ['Fitness Ball', 'Yoga Mat']),
        ] },
        { name: 'Rotation and Hamstrings', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Half-Kneeling 5 lb Windmill - Alternating', 60, 'Rotate on the left, then switch right halfway through the upper back.', ['shoulders', 'obliques', 'hips', 'thoracic spine'], ['Dumbbells', 'Yoga Mat'], { switchSides: true }),
          ex('Fitness Ball Hamstring Curl', 45, 'Keep the hips lifted and curl through a controlled range.', ['hamstrings', 'glutes', 'core'], ['Fitness Ball', 'Yoga Mat']),
        ] },
      ],
      partingWords: 'One ring height, strong lats, and a press that earns its place.',
    },
    2: {
      name: 'Transition, Pull, and Separated Dips',
      coachNotes: 'Friday at RPE 7-8. Keep the successful transition and chest-to-bar pairing, then take a full circuit break before submaximal dip clusters.',
      circuits: [
        { name: 'Transition, Pull, and Carry', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Foot-Assisted Ring Transition', 45, 'Use the feet enough to keep the transition smooth and the shoulders comfortable.', ['lats', 'chest', 'triceps', 'shoulders', 'core'], ['Gymnastic Rings']),
          ex('Chest-to-Bar Pull-ups', 40, 'Use five or six clean reps only while the right-biceps line stays quiet.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 6 }),
          ex('Kettlebell Suitcase March - Alternating', 60, 'March with the bell on the left, then switch right halfway without leaning.', ['obliques', 'grip', 'hips'], ['Kettlebell'], { switchSides: true }),
          ex('Hollow Body March', 40, 'Alternate legs while keeping the ribs down.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
        { name: 'Separated Dip and Posterior Finish', rounds: 2, restBetweenRounds: 60, restBetweenExercises: 15, exercises: [
          ex('High-Ring Dip Cluster', 40, 'After the full circuit break, use two or three clean reps with foot assistance available.', ['chest', 'triceps', 'shoulders'], ['Gymnastic Rings'], { targetReps: 3 }),
          ex('Heavy-Band Face Pull', 45, 'Pull toward the eyebrows with external rotation and no shrugging.', ['rear delts', 'upper back', 'rotator cuff'], ['Resistance Bands']),
          ex('Fitness Ball Hamstring Curl', 45, 'Keep the hips lifted and use a controlled curl.', ['hamstrings', 'glutes', 'core'], ['Fitness Ball', 'Yoga Mat']),
        ] },
      ],
      partingWords: 'Keep the transition skill and chest stimulus without repeating September fatigue.',
    },
    3: {
      name: 'Archer Pull and Ground Press Density',
      coachNotes: 'Friday density at RPE 7-8 with different angles from Thursday. Use one chest-height ring setting, horizontal pressing, posterior-chain work, and a separate support finish.',
      circuits: [
        { name: 'Pull, Press, and Hinge', rounds: 3, restBetweenRounds: 55, restBetweenExercises: 10, exercises: [
          ex('Chest-Height Ring Archer Row - Alternating', 60, 'Row toward the left hand, then switch right halfway at one fixed strap height.', ['lats', 'back', 'biceps', 'core'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Tempo Floor Pushup', 40, 'Lower for three seconds and press smoothly.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Kettlebell High Pull Technique', 40, 'Use crisp hip drive and stop below any shoulder or neck warning.', ['glutes', 'hamstrings', 'upper back', 'shoulders'], ['Kettlebell']),
          ex('Fitness Ball Stir-the-Pot', 40, 'Make small circles without letting the low back sag.', ['core', 'shoulders'], ['Fitness Ball', 'Yoga Mat']),
        ] },
        { name: 'Support and Posture', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Ring Tuck Support Hold', 35, 'At support height, accumulate clean time before the shoulders sag.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
          ex('Prone Swimmer', 45, 'Sweep the arms with a long neck and no pinch.', ['upper back', 'rear delts', 'shoulders'], ['Yoga Mat']),
          ex('Kettlebell Suitcase March - Alternating', 60, 'March with the bell on the left, then switch right halfway.', ['obliques', 'grip', 'hips'], ['Kettlebell'], { switchSides: true }),
        ] },
      ],
      partingWords: 'Different angles, clean density, and no overhead grind.',
    },
    4: {
      name: 'Fixed-Ring Pull and Core Deload',
      coachNotes: 'Friday deload at RPE 5-6. Keep one chest-height ring setup, easy floor pressing, a light hinge, and direct trunk work.',
      circuits: [
        { name: 'Fixed-Height Deload', rounds: 2, restBetweenRounds: 65, restBetweenExercises: 15, exercises: [
          ex('Chest-Height Ring Row Easy Tempo', 45, 'Use one fixed ring height and leave several reps in reserve.', ['lats', 'back', 'biceps'], ['Gymnastic Rings']),
          ex('Floor Archer Pushup Easy Range - Alternating', 60, 'Press toward the left, then switch right halfway in an easy range.', ['chest', 'triceps', 'shoulders', 'core'], ['Yoga Mat'], { switchSides: true }),
          ex('Kettlebell Deadlift', 45, 'Use eight smooth reps with a quiet back.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 8 }),
          ex('Bird Dog with Reach', 45, 'Reach long without rotating the pelvis.', ['core', 'glutes', 'shoulders'], ['Yoga Mat']),
          ex('Prone Swimmer', 45, 'Sweep the arms gently with a relaxed neck.', ['upper back', 'rear delts', 'shoulders'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Close the week mobile, organized, and ready to recover.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-11-${phase}-friday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${NOVEMBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: 'A complementary Friday strength session using different pressing, pulling, hinge, and trunk angles from Thursday.',
    difficulty: phase === 3 ? 'advanced' : 'intermediate',
    targetDurationMinutes: phase === 4 ? 20 : 30,
    estimatedCalories: phase === 4 ? 185 : 240,
    calorieRange: phase === 4 ? { low: 145, high: 225 } : { low: 190, high: 295 },
    focusAreas: ['strength', 'rings', 'horizontal pull', 'horizontal press', 'posterior chain', 'core'],
    muscleGroupsTargeted: ['back', 'lats', 'chest', 'triceps', 'hamstrings', 'glutes', 'core'],
    warmUp: novemberStrengthWarmUp('friday', phase),
    circuits: variation.circuits,
    coolDown: novemberStrengthCoolDown('friday'),
    partingWords: variation.partingWords,
  });
}

function novemberClimbingWarmup(
  date: string,
  phase: NovemberPhase,
  style: NovemberClimbingStyle,
  sunday = false
): ProgrammedWorkout {
  const styleExercises: Record<NovemberClimbingStyle, ExerciseSeed[]> = {
    flow: [
      ex('Scapular Pushup Wave', 45, 'Flow through easy scapular motion without fatigue.', ['shoulders', 'serratus', 'upper back'], ['Yoga Mat']),
      ex('Slow Beast to Down Dog', 55, 'Move smoothly through a comfortable shoulder and knee range.', ['shoulders', 'core', 'hips', 'calves'], ['Yoga Mat']),
      ex('Shinbox to High-Step Stand', 60, 'Stand from each side with control and a symptom-free left-knee range.', ['hips', 'glutes', 'quads', 'core'], ['Yoga Mat']),
    ],
    compression: [
      ex('Large-Edge Active Hang', 35, 'Use a comfortable edge and stop at finger, elbow, or right-biceps warning.', ['forearms', 'lats', 'shoulders'], ['Hangboard']),
      ex('Counterbalanced High-Step Reach - Alternating', 60, 'Reach from the left side, then switch right halfway without forcing depth.', ['hips', 'glutes', 'quads', 'core'], ['Dumbbells'], { switchSides: true }),
      ex('Hollow Tuck Compression', 40, 'Compress without turning the primer into a core workout.', ['core', 'hip flexors'], ['Yoga Mat']),
    ],
    tension: [
      ex('Scapular Pull-up to Hollow', 40, 'Use easy shoulder-blade motion and a brief hollow position.', ['lats', 'lower traps', 'core'], ['Pull-up Bar']),
      ex('Side Plank Flag Line - Alternating', 60, 'Build the flag line on the left, then switch right halfway.', ['obliques', 'shoulders', 'glutes'], ['Yoga Mat'], { switchSides: true }),
      ex('Wall Hip-Turn Rehearsal - Alternating', 60, 'Turn the left hip toward the wall, then switch right halfway with quiet feet.', ['hips', 'glutes', 'core'], undefined, { switchSides: true }),
    ],
    footwork: [
      ex('Band Wall Slide', 40, 'Keep the ribs quiet and use a symptom-free overhead range.', ['shoulders', 'serratus', 'upper back'], ['Resistance Bands']),
      ex('Quiet Step-Through Rehearsal - Alternating', 60, 'Step through on the left, then switch right halfway with no impact.', ['hips', 'quads', 'glutes', 'core'], ['Yoga Mat'], { switchSides: true }),
      ex('Standing Calf Balance - Alternating', 50, 'Balance on the left, then switch right halfway with a soft knee.', ['calves', 'ankles', 'feet'], undefined, { switchSides: true }),
    ],
  };
  return programmedWorkout({
    id: `program-2026-11-${phase}-${sunday ? 'sunday' : 'wednesday'}-climbing-${style}-${date}`,
    date,
    slot: 'Warm-up',
    priority: 1,
    coachNotes: 'Low-fatigue climbing preparation only. Finish before grip, pulling, or trunk fatigue. Keep fingers, right biceps, head, neck, shoulders, and left knee symptom-led.',
    name: `${NOVEMBER_PHASE_LABELS[phase]}: ${style === 'flow' ? 'Ground-Flow and Quiet-Feet' : style === 'compression' ? 'Compression and High-Step' : style === 'tension' ? 'Body-Tension and Flagging' : 'Quiet-Feet and Lateral-Hip'} Climbing Primer`,
    description: 'A short climbing primer for temperature, wrists and fingers, scapular control, hips, and trunk position without stealing from the climbing session.',
    difficulty: 'intermediate',
    targetDurationMinutes: 7,
    estimatedCalories: 55,
    calorieRange: { low: 35, high: 75 },
    focusAreas: ['climbing', 'warm-up', 'movement quality', 'mobility', 'joint preparation'],
    muscleGroupsTargeted: ['forearms', 'shoulders', 'back', 'hips', 'core'],
    warmUp: [
      ex('Jump Rope Easy Bounce or Fast March', 60, 'Build temperature gently and stop before breathing becomes hard.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
      ex('Wrist Rocks and Finger Waves', 50, 'Move gently without hard squeezing.', ['wrists', 'forearms', 'fingers']),
      ...styleExercises[style],
    ],
    circuits: [],
    coolDown: [],
    partingWords: sunday ? 'Warm, organized, and ready for the longer climbing session.' : 'Finish fresh enough that the wall still gets every hard effort.',
  });
}

function novemberAntagonistSnack(date: string, phase: NovemberPhase): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-11-${phase}-wednesday-antagonist-${date}`,
    date,
    slot: 'Snack',
    priority: 2,
    coachNotes: 'Optional after climbing or later in the day. Skip for shoulder, elbow, finger, head, neck, or unusual fatigue warning.',
    name: `${NOVEMBER_PHASE_LABELS[phase]}: Band and Floor Posture Snack`,
    description: 'A short optional antagonist and posture session using the floor and bands only.',
    difficulty: 'beginner',
    targetDurationMinutes: 10,
    estimatedCalories: 50,
    calorieRange: { low: 30, high: 70 },
    focusAreas: ['posture', 'antagonist strength', 'shoulder balance', 'recovery'],
    muscleGroupsTargeted: ['chest', 'triceps', 'rear delts', 'rotator cuff', 'core'],
    circuits: [{ name: 'Band and Floor Balance', rounds: 2, restBetweenRounds: 25, restBetweenExercises: 8, exercises: [
      ex('Floor Pushup Easy Tempo', 35, 'Use smooth reps with no shoulder strain.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
      ex('Band Reverse Fly', 40, 'Open the band at chest height with soft elbows.', ['rear delts', 'upper back'], ['Resistance Bands'], { targetReps: 12 }),
      ex('Band External Rotation - Alternating', 60, 'Rotate on the left, then switch right halfway with the elbow near the ribs.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
      ex('Reverse Plank', 40, 'Lift the chest and hips while keeping the neck relaxed.', ['posterior chain', 'shoulders', 'triceps'], ['Yoga Mat']),
    ] }],
    partingWords: 'Small, useful, and always subordinate to climbing recovery.',
  });
}

function novemberZone2(date: string, phase: NovemberPhase): ProgrammedWorkout {
  const workSeconds: Record<NovemberPhase, number> = { 1: 1800, 2: 2100, 3: 2400, 4: 1500 };
  const targetMinutes: Record<NovemberPhase, number> = { 1: 35, 2: 40, 3: 45, 4: 30 };
  const cooldowns: Record<NovemberPhase, ExerciseSeed[]> = {
    1: [
      ex('Calf Stretch - Alternating', 60, 'Stretch the left calf, then switch right halfway.', ['calves', 'ankles'], undefined, { switchSides: true }),
      ex('Thoracic Open Book - Alternating', 60, 'Rotate on the left, then switch right halfway.', ['thoracic spine', 'chest'], ['Yoga Mat'], { switchSides: true }),
    ],
    2: [
      ex('Half-Kneeling Hip Flexor Stretch - Alternating', 80, 'Open the left hip, then switch right halfway.', ['hip flexors', 'quads'], ['Yoga Mat'], { switchSides: true }),
      ex('Supported Child Pose Side Reach - Alternating', 60, 'Reach left, then switch right halfway without forcing the shoulders.', ['lats', 'shoulders', 'thoracic spine'], ['Yoga Mat'], { switchSides: true }),
    ],
    3: [
      ex('Hamstring Floss - Alternating', 70, 'Floss the left leg, then switch right halfway without forcing range.', ['hamstrings', 'calves'], ['Yoga Mat'], { switchSides: true }),
      ex('Crocodile Breathing', 60, 'Let the trunk and breathing settle.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    4: [
      ex('90/90 Hip Breathing', 60, 'Switch hip positions halfway and breathe easily.', ['hips', 'glutes'], ['Yoga Mat']),
      ex('Standing Recovery Breathing', 60, 'Lengthen the exhale and relax the shoulders.', ['diaphragm', 'cardiovascular system']),
    ],
  };
  return programmedWorkout({
    id: `program-2026-11-${phase}-cold-weather-zone-2-${date}`,
    date,
    slot: 'Cardio',
    priority: 1,
    coachNotes: 'Cold-weather aerobic anchor: use a brisk outdoor walk with adequate layers or steady indoor marching. A comfortable-weather road ride of the same duration is equivalent. Keep full-sentence conversation possible.',
    name: `${NOVEMBER_PHASE_LABELS[phase]}: Cold-Weather Zone 2`,
    description: 'A boring, repeatable Zone 2 session that removes the need for an uncomfortably cold road ride. Choose brisk walking, indoor marching, or a comfortable-weather ride and keep the effort conversational.',
    difficulty: 'intermediate',
    targetDurationMinutes: targetMinutes[phase],
    estimatedCalories: phase === 3 ? 330 : 280,
    calorieRange: phase === 3 ? { low: 255, high: 415 } : { low: 210, high: 360 },
    focusAreas: ['cardio', 'Zone 2', 'aerobic base', 'recovery', 'longevity'],
    muscleGroupsTargeted: ['cardiovascular system', 'quads', 'glutes', 'calves'],
    warmUp: [
      ex('Easy Walking or Marching Ramp', 180, 'Start easy and gradually find a smooth conversational pace.', ['cardiovascular system', 'quads', 'glutes', 'calves']),
    ],
    circuits: [{ name: 'Conversational Cold-Weather Zone 2', rounds: 1, restBetweenRounds: 0, restBetweenExercises: 0, exercises: [
      ex('Brisk Zone 2 Walk or Indoor March', workSeconds[phase], 'Stay conversational. Use a road ride only when clothing and conditions make it comfortable and safe.', ['cardiovascular system', 'quads', 'glutes', 'calves']),
    ] }],
    coolDown: [
      ex('Easy Walking Downshift', 180, 'Back off gradually and let breathing settle.', ['cardiovascular system', 'calves', 'hips']),
      ...cooldowns[phase],
    ],
    partingWords: 'The aerobic habit matters more than the machine or the weather.',
  });
}

function novemberMobilitySnack(date: string, phase: NovemberPhase, sunday = false): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-11-${phase}-${sunday ? 'sunday' : 'tuesday'}-mobility-${date}`,
    date,
    slot: 'Mobility',
    priority: 2,
    coachNotes: sunday
      ? 'Optional after climbing or before bed. Keep forearm, shoulder, head, neck, back, and knee ranges easy.'
      : 'Optional after Zone 2. Give the right hamstring unhurried range and keep the left knee symptom-led.',
    name: `${NOVEMBER_PHASE_LABELS[phase]}: ${sunday ? 'Post-Climb Downshift' : 'Aerobic-Day Mobility Reset'}`,
    description: 'A brief optional recovery flow for hips, thoracic spine, calves, forearms, shoulders, and breathing.',
    difficulty: 'beginner',
    targetDurationMinutes: 10,
    estimatedCalories: 40,
    calorieRange: { low: 25, high: 60 },
    focusAreas: ['mobility', 'recovery', 'breathing', 'joint health'],
    muscleGroupsTargeted: ['hips', 'calves', 'thoracic spine', 'shoulders'],
    circuits: [{ name: sunday ? 'Post-Climb Reset' : 'Aerobic-Day Reset', rounds: 2, restBetweenRounds: 15, restBetweenExercises: 5, exercises: sunday
      ? [
          ex('Forearm Flexor Reset - Alternating', 50, 'Reset the left forearm, then switch right halfway.', ['forearms', 'wrists'], undefined, { switchSides: true }),
          ex('Supported Child Pose Side Reach - Alternating', 60, 'Reach left, then switch right halfway without forcing the shoulders.', ['lats', 'shoulders', 'thoracic spine'], ['Yoga Mat'], { switchSides: true }),
          ex('90/90 Hip Breathing', 60, 'Switch hip positions between rounds and breathe slowly.', ['hips', 'glutes'], ['Yoga Mat']),
          ex('Supine Twist - Alternating', 60, 'Rotate left, then switch right halfway with a long exhale.', ['back', 'obliques'], ['Yoga Mat'], { switchSides: true }),
        ]
      : [
          ex('Calf Stretch - Alternating', 60, 'Stretch the left calf, then switch right halfway.', ['calves', 'ankles'], undefined, { switchSides: true }),
          ex('Supported Cossack Rock - Alternating', 70, 'Explore the left side, then switch right halfway without forcing the knee or hamstring.', ['adductors', 'quads', 'hips', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Thoracic Open Book - Alternating', 60, 'Rotate left, then switch right halfway and breathe easily.', ['thoracic spine', 'chest'], ['Yoga Mat'], { switchSides: true }),
          ex('Crocodile Breathing', 55, 'Breathe into the floor and let the trunk settle.', ['diaphragm', 'low back'], ['Yoga Mat']),
        ]
    }],
    partingWords: 'Ten easy minutes is enough when the purpose is recovery.',
  });
}

function novemberJumpRopeVo2(date: string, phase: NovemberPhase): ProgrammedWorkout {
  const recoverySeconds: Record<NovemberPhase, number> = { 1: 180, 2: 165, 3: 150, 4: 150 };
  const workSeconds = phase === 4 ? 180 : 240;
  const recovery = recoverySeconds[phase];
  return programmedWorkout({
    id: `program-2026-11-${phase}-jump-rope-${phase === 4 ? '4x3' : '4x4'}-${date}`,
    date,
    slot: 'Cardio',
    priority: 1,
    coachNotes: phase === 4
      ? 'Deload to four controlled 3-minute intervals around RPE 7.'
      : `High-aerobic anchor: four 4-minute intervals around RPE 8 with ${recovery} seconds of upright walking or marching recovery.`,
    name: phase === 4 ? 'November Rope Consolidation: 4 × 3 Minutes' : `${NOVEMBER_PHASE_LABELS[phase]} Jump-Rope VO₂: 4 × 4 Minutes`,
    description: 'Keep the fastest low-bounce or alternating-foot cadence that remains coordinated and repeatable. Recover upright. Use fast marching or low-impact step-ups for any foot, calf, Achilles, knee, or coordination warning.',
    difficulty: phase === 4 ? 'intermediate' : 'advanced',
    targetDurationMinutes: phase === 4 ? 33 : 37,
    estimatedCalories: phase === 4 ? 290 : 335,
    calorieRange: phase === 4 ? { low: 230, high: 360 } : { low: 270, high: 410 },
    focusAreas: ['cardio', 'VO2 max', 'high-aerobic conditioning', 'coordination'],
    muscleGroupsTargeted: ['cardiovascular system', 'calves', 'quads', 'glutes', 'core'],
    warmUp: [
      ex('Brisk Marching Ramp', 120, 'Start easy and build to a brisk march with relaxed arm swing.', ['cardiovascular system', 'hips', 'calves']),
      ex('Ankle Rockers and Calf Raises', 120, 'Alternate ankle rocks with easy calf raises.', ['ankles', 'calves', 'feet']),
      ex('Easy Low-Bounce Rope', 120, 'Use basic low-bounce or alternating-foot skipping.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
      ex('Progressive Rope Primer', 120, 'Approach workout cadence gradually and finish coordinated.', ['cardiovascular system', 'calves', 'coordination'], ['Jump Rope']),
    ],
    circuits: [{ name: `Controlled 4 × ${workSeconds / 60}-Minute High-Aerobic Intervals`, rounds: 4, restBetweenRounds: recovery, restBetweenExercises: 0, exercises: [
      ex(`Jump Rope VO₂ Interval - ${workSeconds / 60} Minutes`, workSeconds, `Work around RPE ${phase === 4 ? 7 : 8}. During each ${recovery}-second recovery, stay upright and walk or march easily.`, ['cardiovascular system', 'calves', 'quads', 'glutes', 'core'], ['Jump Rope']),
    ] }],
    coolDown: [
      ex('Easy Walking Downshift', 150, 'Walk easily and let breathing settle.', ['cardiovascular system', 'calves', 'hips']),
      ex('Calf Mobility - Alternating', 90, 'Stretch the left calf, then switch right halfway.', ['calves', 'ankles'], undefined, { switchSides: true }),
      ex('Standing Recovery Breathing', 60, 'Lengthen the exhale while the shoulders relax.', ['diaphragm', 'cardiovascular system']),
    ],
    partingWords: phase === 4 ? 'Shorter intervals complete the deload.' : 'Record RPE, coordination, and every lower-leg signal.',
  });
}

function killingtonTravelRope(date: string): ProgrammedWorkout {
  const ropeWorkout = novemberJumpRopeVo2(date, 1);
  const id = `program-2026-11-killington-travel-rope-${date}`;
  return {
    ...ropeWorkout,
    id,
    coachNotes: 'Killington travel protocol. Keep the Saturday high-aerobic anchor: four 4-minute rope intervals around RPE 8 with 3 minutes of upright walking or marching between rounds. Use fast marching if the floor, weather, coordination, or lower legs make rope a poor choice.',
    workout: {
      ...ropeWorkout.workout,
      id,
      name: 'Killington Travel: Jump-Rope VO₂ 4 × 4',
      description: 'A travel-ready high-aerobic session using only a jump rope and enough clear floor space. Low-bounce rhythm beats maximal speed.',
      equipmentSetUsed: 'Killington Travel Kit',
      partingWords: 'Finish coordinated, not cooked; Monday is the primary travel strength day.',
    },
  };
}

function killingtonTravelRecovery(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-11-killington-travel-recovery-${date}`,
    date,
    slot: 'Mobility',
    priority: 1,
    coachNotes: 'Killington travel recovery at RPE 3-4. This replaces the climbing primer with easy mobility, trunk control, and posture. A mat is optional; carpet or a folded towel works.',
    name: 'Killington Travel: Mobility and Core Reset',
    description: 'A low-fatigue bodyweight reset for hips, trunk, shoulders, and posture between Friday strength and Monday travel strength.',
    difficulty: 'beginner',
    targetDurationMinutes: 18,
    estimatedCalories: 70,
    calorieRange: { low: 45, high: 95 },
    equipmentSetUsed: 'Killington Travel Kit',
    focusAreas: ['mobility', 'core', 'recovery', 'posture'],
    muscleGroupsTargeted: ['core', 'glutes', 'hips', 'upper back', 'shoulders'],
    warmUp: [
      ex('Easy Marching and Arm Swing', 120, 'Move easily and let the travel stiffness come down before floor work.', ['cardiovascular system', 'hips', 'shoulders']),
      ex('Cat-Cow Spine Wave', 60, 'Move through a comfortable range without forcing the neck or low back.', ['spine', 'core', 'shoulders'], ['Yoga Mat']),
    ],
    circuits: [{ name: 'Travel Recovery Circuit', rounds: 2, restBetweenRounds: 25, restBetweenExercises: 8, exercises: [
      ex('90/90 Hip Switches', 50, 'Switch sides smoothly and keep the range comfortable for both knees.', ['hips', 'glutes', 'adductors'], ['Yoga Mat']),
      ex('Bird Dog - Alternating', 60, 'Reach long on the left, then switch right halfway without rotating the trunk.', ['core', 'glutes', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
      ex('Glute Bridge March', 45, 'Keep the pelvis level and use a small, controlled march.', ['glutes', 'hamstrings', 'core'], ['Yoga Mat']),
      ex('Knee Side Plank - Alternating', 60, 'Hold on the left, then switch right halfway with a long line from knee to shoulder.', ['obliques', 'glutes', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
      ex('Prone W Lift', 40, 'Lift the hands and elbows lightly while keeping the neck relaxed.', ['upper back', 'rear delts', 'lower traps'], ['Yoga Mat']),
    ] }],
    coolDown: [
      ex('Supported Child Pose Breathing', 75, 'Use the floor, bed, or sofa for support and lengthen the exhale.', ['lats', 'hips', 'shoulders', 'diaphragm'], ['Yoga Mat']),
      ex('Supine Rest Breathing', 75, 'Let the ribs, back, and shoulders settle.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords: 'This is recovery work, not a test. Finish looser than you started.',
  });
}

function killingtonTravelStrength(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-11-killington-travel-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Primary Killington strength session at RPE 7. Make bodyweight effective with unilateral legs, slow tempo, full range, and short rests. Use a band around the feet for rows; stop every set with one or two clean reps available.',
    name: 'Killington Travel: Full-Body Bodyweight Strength',
    description: 'The main vacation strength dose: push, pull, unilateral legs, hamstrings, shoulders, and direct trunk work using bodyweight, one elastic band, and an optional mat.',
    difficulty: 'intermediate',
    targetDurationMinutes: 32,
    estimatedCalories: 240,
    calorieRange: { low: 185, high: 300 },
    equipmentSetUsed: 'Killington Travel Kit',
    focusAreas: ['strength', 'calisthenics', 'unilateral legs', 'pulling', 'core'],
    muscleGroupsTargeted: ['chest', 'back', 'shoulders', 'quads', 'glutes', 'hamstrings', 'core'],
    warmUp: [
      ex('Easy Rope or Marching Warm-Up', 120, 'Skip easily if the space works; otherwise march briskly.', ['cardiovascular system', 'calves', 'hips'], ['Jump Rope']),
      ex('Bodyweight Squat to Reach', 60, 'Sit to a comfortable depth and reach without forcing overhead range.', ['quads', 'glutes', 'hips', 'shoulders']),
      ex('Scapular Pushup', 40, 'Keep the elbows straight and glide through the shoulder blades with a relaxed neck.', ['serratus', 'shoulders', 'core'], ['Yoga Mat']),
      ex('Reverse Lunge Reach - Alternating', 60, 'Step back on the left, then switch right halfway at a knee-friendly depth.', ['quads', 'glutes', 'hip flexors'], undefined, { switchSides: true }),
    ],
    circuits: [
      { name: 'Full-Body Strength Density', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
        ex('Three-Second Tempo Pushup', 50, 'Lower for three seconds and use eight to twelve clean reps. Elevate the hands on a sofa or counter if needed.', ['chest', 'triceps', 'shoulders', 'core'], ['Yoga Mat'], { targetReps: 10 }),
        ex('Bodyweight Split Squat - Alternating', 70, 'Work the left leg, then switch right halfway. Shorten range for any knee warning.', ['quads', 'glutes', 'hamstrings', 'core'], undefined, { switchSides: true }),
        ex('Seated Band Row', 50, 'Loop the band around the feet, sit tall, and pull twelve to twenty reps without leaning back.', ['lats', 'upper back', 'biceps'], ['Resistance Bands'], { targetReps: 15 }),
        ex('Hamstring Walkout', 45, 'Walk the heels away from a bridge only as far as the hamstrings and back stay quiet.', ['hamstrings', 'glutes', 'core'], ['Yoga Mat']),
      ] },
      { name: 'Shoulders and Trunk', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
        ex('Pike Pushup', 40, 'Use six to ten controlled reps. Substitute an incline pushup for pressure, headache, neck, shoulder, or wrist warning.', ['shoulders', 'triceps', 'upper chest', 'core'], ['Yoga Mat'], { targetReps: 8 }),
        ex('Band Pull-Apart', 40, 'Open the band at chest height for twelve to twenty smooth reps with a relaxed neck.', ['rear delts', 'upper back'], ['Resistance Bands'], { targetReps: 15 }),
        ex('Side Plank Knee Drive - Alternating', 60, 'Work the left side, then switch right halfway without losing the trunk line.', ['obliques', 'glutes', 'hip flexors', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
        ex('Hollow Body March', 40, 'Alternate feet while the low back stays heavy; use a dead-bug position if needed.', ['core', 'hip flexors'], ['Yoga Mat']),
      ] },
    ],
    coolDown: [
      ex('Half-Kneeling Hip Flexor Stretch - Alternating', 80, 'Open the left hip, then switch right halfway.', ['hip flexors', 'quads'], ['Yoga Mat'], { switchSides: true }),
      ex('Doorway-Free Chest Opener', 60, 'Clasp the hands behind the back only as far as the shoulders and neck stay easy.', ['chest', 'shoulders']),
      ex('Crocodile Breathing', 60, 'Breathe into the floor and let the trunk settle.', ['diaphragm', 'low back'], ['Yoga Mat']),
    ],
    partingWords: 'One honest full-body strength dose is enough to maintain the signal while you travel.',
  });
}

function killingtonTravelZone2(date: string): ProgrammedWorkout {
  const zone2Workout = novemberZone2(date, 2);
  const id = `program-2026-11-killington-travel-zone-2-${date}`;
  return {
    ...zone2Workout,
    id,
    coachNotes: 'Killington travel aerobic anchor: take a 40-minute brisk walk when conditions are comfortable, or march indoors. Keep full-sentence conversation possible and treat hills as optional rather than a pace test.',
    workout: {
      ...zone2Workout.workout,
      id,
      name: 'Killington Travel: Zone 2 Walk or Indoor March',
      description: 'A simple vacation aerobic session with no equipment requirement. Choose a steady walk or indoor march and keep the effort conversational.',
      equipmentSetUsed: 'Killington Travel Kit',
      partingWords: 'Boring and repeatable is exactly right today.',
    },
  };
}

function killingtonTravelDepartureStrength(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-11-killington-travel-departure-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Compact departure-day strength at RPE 5-6. Keep two or three reps in reserve and avoid leg or shoulder fatigue that would collide with Thursday pistol and pike work.',
    name: 'Killington Travel: Band, Push, and Core Reset',
    description: 'A short second strength touch for pulling, easy pressing, upper-back posture, calves, and trunk control before normal programming resumes.',
    difficulty: 'beginner',
    targetDurationMinutes: 20,
    estimatedCalories: 135,
    calorieRange: { low: 95, high: 180 },
    equipmentSetUsed: 'Killington Travel Kit',
    focusAreas: ['strength maintenance', 'posture', 'pulling', 'core', 'recovery'],
    muscleGroupsTargeted: ['back', 'chest', 'rear delts', 'calves', 'core'],
    warmUp: [
      ex('Easy Marching Reset', 120, 'Move easily and let breathing settle before the circuit.', ['cardiovascular system', 'hips', 'calves']),
      ex('Shoulder Circle and Reach', 60, 'Circle and reach only through a comfortable range.', ['shoulders', 'upper back', 'chest']),
      ex('Bodyweight Good Morning', 60, 'Hinge with soft knees and a long spine.', ['hamstrings', 'glutes', 'back']),
    ],
    circuits: [{ name: 'Departure-Day Strength Touch', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
      ex('Seated Band Row Easy Tempo', 50, 'Loop the band around the feet and use twelve to fifteen smooth reps.', ['lats', 'upper back', 'biceps'], ['Resistance Bands'], { targetReps: 15 }),
      ex('Floor Pushup Easy Tempo', 40, 'Use six to ten comfortable reps with two or three still available.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
      ex('Prone Y-T-W Sequence', 60, 'Move slowly through Y, T, and W shapes with a relaxed neck.', ['upper back', 'rear delts', 'lower traps'], ['Yoga Mat']),
      ex('Single-Leg Calf Raise - Alternating', 60, 'Use a wall lightly for balance, work the left, then switch right halfway.', ['calves', 'ankles', 'feet'], undefined, { switchSides: true }),
      ex('Hollow Body Hold', 35, 'Choose a tuck or long-lever hold that keeps the low back heavy.', ['core', 'hip flexors'], ['Yoga Mat']),
    ] }],
    coolDown: [
      ex('Standing Lat and Side Reach - Alternating', 60, 'Reach left, then switch right halfway without forcing the shoulders.', ['lats', 'obliques', 'shoulders'], undefined, { switchSides: true }),
      ex('90/90 Hip Breathing', 60, 'Switch hip positions halfway and breathe easily.', ['hips', 'glutes'], ['Yoga Mat']),
      ex('Standing Recovery Breathing', 60, 'Lengthen the exhale and leave the session fresh.', ['diaphragm', 'cardiovascular system']),
    ],
    partingWords: 'Finish fresher than you began; normal training resumes tomorrow.',
  });
}

function novemberQualityCheck(date: string): ProgrammedWorkout {
  return programmedWorkout({
    id: `program-2026-11-quality-check-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: 'Submaximal month-end quality check around RPE 7. Compare clean positions, not failure capacity. Stop with one or two reps available and avoid overhead grinding.',
    name: 'November Quality Check: Power, Pull, Press, and Control',
    description: 'A repeatable whole-body quality check for kettlebell power, pull-ups, loaded floor pressing, supported pistols, and trunk compression.',
    difficulty: 'intermediate',
    targetDurationMinutes: 30,
    estimatedCalories: 245,
    calorieRange: { low: 195, high: 300 },
    focusAreas: ['strength', 'movement quality', 'benchmark', 'posterior chain', 'core'],
    muscleGroupsTargeted: ['glutes', 'hamstrings', 'back', 'lats', 'chest', 'quads', 'core'],
    warmUp: novemberStrengthWarmUp('monday', 1),
    circuits: [
      { name: 'Submaximal Quality Check', rounds: 3, restBetweenRounds: 70, restBetweenExercises: 15, exercises: [
        ex('Two-Hand Kettlebell Swing', 40, 'Use twelve crisp reps and stop if power or brace changes.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 12 }),
        ex('Neutral-Grip Pull-ups', 35, 'Use up to five clean reps with one or two still available.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
        ex('Single-Arm Kettlebell Floor Press - Alternating', 60, 'Use five controlled reps on the left, then switch right halfway.', ['chest', 'triceps', 'shoulders', 'core'], ['Kettlebell', 'Yoga Mat'], { switchSides: true, targetReps: 5 }),
        ex('Supported Pistol to Box - Alternating', 60, 'Use two or three clean reps on the left, then switch right halfway with support and a symptom-free depth.', ['quads', 'glutes', 'hamstrings', 'core'], ['Gymnastic Rings'], { switchSides: true, targetReps: 3 }),
      ] },
      { name: 'Compression Finish', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
        ex('Ring L-Sit or Tuck Support', 40, 'Choose the version that preserves a tall shoulder position.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
        ex('Cross-Body Dead Bug', 40, 'Reach opposite arm and leg while the ribs stay quiet.', ['core', 'hip flexors'], ['Yoga Mat']),
      ] },
    ],
    coolDown: novemberStrengthCoolDown('monday'),
    partingWords: 'Leave with useful markers and no recovery debt for December.',
  });
}

function buildNovemberWeek(
  startDate: string,
  phase: NovemberPhase,
  wednesdayStyle: NovemberClimbingStyle,
  sundayStyle: NovemberClimbingStyle
): ProgrammedWorkout[] {
  return [
    novemberMondayStrength(startDate, phase),
    novemberZone2(addDays(startDate, 1), phase),
    novemberMobilitySnack(addDays(startDate, 1), phase),
    novemberClimbingWarmup(addDays(startDate, 2), phase, wednesdayStyle),
    novemberAntagonistSnack(addDays(startDate, 2), phase),
    novemberThursdayStrength(addDays(startDate, 3), phase),
    novemberFridayStrength(addDays(startDate, 4), phase),
    novemberJumpRopeVo2(addDays(startDate, 5), phase),
    novemberClimbingWarmup(addDays(startDate, 6), phase, sundayStyle, true),
    novemberMobilitySnack(addDays(startDate, 6), phase, true),
  ];
}

const NOVEMBER_OPENING_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  novemberClimbingWarmup('2026-11-01', 1, 'flow', true),
  novemberMobilitySnack('2026-11-01', 1, true),
];

const NOVEMBER_TRAINING_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...buildNovemberWeek('2026-11-02', 1, 'footwork', 'compression'),
  ...buildNovemberWeek('2026-11-09', 2, 'tension', 'flow'),
  ...buildNovemberWeek('2026-11-16', 3, 'compression', 'footwork'),
  ...buildNovemberWeek('2026-11-23', 4, 'flow', 'tension'),
];

const KILLINGTON_TRAVEL_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  killingtonTravelRope('2026-11-07'),
  killingtonTravelRecovery('2026-11-08'),
  killingtonTravelStrength('2026-11-09'),
  killingtonTravelZone2('2026-11-10'),
  killingtonTravelDepartureStrength('2026-11-11'),
];

const NOVEMBER_TRAINING_WITH_KILLINGTON_TRAVEL: ProgrammedWorkout[] = [
  ...NOVEMBER_TRAINING_PROGRAMMED_WORKOUTS.filter((workout) => workout.date < '2026-11-07'),
  ...KILLINGTON_TRAVEL_PROGRAMMED_WORKOUTS,
  ...NOVEMBER_TRAINING_PROGRAMMED_WORKOUTS.filter((workout) => workout.date > '2026-11-11'),
];

const NOVEMBER_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...NOVEMBER_OPENING_PROGRAMMED_WORKOUTS,
  ...NOVEMBER_TRAINING_WITH_KILLINGTON_TRAVEL,
  novemberQualityCheck('2026-11-30'),
];

type DecemberPhase = 0 | 1 | 2 | 3 | 4;
type DecemberFullPhase = 1 | 2 | 3 | 4;
type DecemberClimbingStyle = NovemberClimbingStyle;

const DECEMBER_PHASE_LABELS: Record<DecemberPhase, string> = {
  0: 'Bridge',
  1: 'Foundation',
  2: 'Build',
  3: 'Holiday Consolidation',
  4: 'Resensitize',
};

function decemberTemplatePhase(phase: DecemberPhase): NovemberPhase {
  return ({ 0: 1, 1: 2, 2: 3, 3: 4, 4: 2 } as const)[phase];
}

function decemberStrengthWarmUp(day: OctoberStrengthDay, phase: DecemberPhase): ExerciseSeed[] {
  return novemberStrengthWarmUp(day, decemberTemplatePhase(phase));
}

function decemberStrengthCoolDown(day: OctoberStrengthDay): ExerciseSeed[] {
  return novemberStrengthCoolDown(day);
}

function decemberMondayStrength(date: string, phase: DecemberFullPhase): ProgrammedWorkout {
  const variations: Record<DecemberFullPhase, { name: string; coachNotes: string; circuits: CircuitSeed[]; partingWords: string }> = {
    1: {
      name: 'Strict Pull and Floor-Press Foundation',
      coachNotes: 'Foundation Monday at RPE 7. Build pull-up strength with repeatable sets of four to five strict reps, not a max set. Keep the 50 lb floor press around six clean reps per side and finish every set with one or two reps available.',
      circuits: [
        { name: 'Power, Pull, and Press', rounds: 3, restBetweenRounds: 75, restBetweenExercises: 15, exercises: [
          ex('Two-Hand Kettlebell Swing', 40, 'Use twelve crisp reps and park the bell before power or brace changes.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 12 }),
          ex('Strict Neutral-Grip Pull-ups', 40, 'Use four to five static chin-over-bar reps with no kick and one or two clean reps still available.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 5 }),
          ex('Single-Arm Kettlebell Floor Press - Alternating', 60, 'Press six clean reps on the left, then switch right halfway. Keep the wrist and ribs quiet.', ['chest', 'triceps', 'shoulders', 'core'], ['Kettlebell', 'Yoga Mat'], { switchSides: true, targetReps: 6 }),
          ex('Supported Pistol to Box - Alternating', 60, 'Use three controlled reps on the left, then switch right halfway. Adjust support and depth for the knee.', ['quads', 'glutes', 'hamstrings', 'core'], ['Gymnastic Rings'], { switchSides: true, targetReps: 3 }),
        ] },
        { name: 'Compression and Anti-Rotation', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Ring Tuck-to-L-Sit Hold', 40, 'Extend only as far as a tall shoulder position lasts; accumulate clean time rather than chasing a full L-sit.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
          ex('Heavy-Band Pallof Press - Alternating', 60, 'Press from the left anchor, then switch right halfway without rotating.', ['core', 'obliques', 'shoulders'], ['Resistance Bands'], { switchSides: true }),
        ] },
      ],
      partingWords: 'Strong repeatable pull-ups are the target; failure is not required.',
    },
    2: {
      name: 'Paused Pull and Whole-Body Build',
      coachNotes: 'Build Monday at RPE 7-8. Use a brief top pause to make submaximal pull-ups productive, keep the kettlebell press in its proven range, and add lower-body work without turning the session into a grind.',
      circuits: [
        { name: 'Paused Strength', rounds: 3, restBetweenRounds: 75, restBetweenExercises: 15, exercises: [
          ex('Dead-Stop Kettlebell Swing', 40, 'Reset every rep and use ten powerful repetitions.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 10 }),
          ex('Top-Pause Pull-ups', 40, 'Use three to four strict reps with a one-second chin-over-bar pause. Stop before the pause or shoulder position changes.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 4 }),
          ex('Single-Arm Kettlebell Floor Press - Alternating', 60, 'Press six to seven reps on the left, then switch right halfway without losing the rib position.', ['chest', 'triceps', 'shoulders', 'core'], ['Kettlebell', 'Yoga Mat'], { switchSides: true, targetReps: 7 }),
          ex('Front-Rack Reverse Lunge - Alternating', 70, 'Use six controlled reps on the left, then switch right halfway. Add the vest only if posture and knee tracking stay clean.', ['quads', 'glutes', 'hamstrings', 'core'], ['Kettlebell', 'Weight Vest'], { switchSides: true, targetReps: 6 }),
        ] },
        { name: 'Hanging Trunk Finish', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Hanging Knee Raise or Pike', 40, 'Choose a strict knee raise or partial pike with no swing and a comfortable shoulder hang.', ['core', 'hip flexors', 'lats'], ['Pull-up Bar']),
          ex('Cross-Body Dead Bug', 40, 'Reach opposite arm and leg while the ribs stay quiet.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Add quality through pauses and control, not through missed reps.',
    },
    3: {
      name: 'Holiday Hinge and Scapular Deload',
      coachNotes: 'Holiday-week Monday at RPE 5-6. Keep a small pull, hinge, press, and trunk signal while reducing volume enough to absorb the prior two weeks.',
      circuits: [
        { name: 'Deload Strength', rounds: 2, restBetweenRounds: 70, restBetweenExercises: 15, exercises: [
          ex('Kettlebell Deadlift', 45, 'Use eight smooth reps with the bell close and the brace quiet.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 8 }),
          ex('Scapular Pull-ups', 35, 'Move only through the shoulder blades with a relaxed neck.', ['lats', 'lower traps', 'shoulders'], ['Pull-up Bar']),
          ex('Floor Pushup Easy Tempo', 40, 'Use eight controlled reps with several still available.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Loaded Beast Rock', 45, 'Rock back smoothly at a comfortable knee depth.', ['shoulders', 'core', 'hips', 'quads'], ['Yoga Mat']),
        ] },
        { name: 'Easy Trunk Support', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Ring Tuck Support Hold', 30, 'Use one stable support height and stop before the shoulders sag.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
          ex('Dead Bug with Reach', 40, 'Reach long while the low back stays heavy.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'The goal is to leave the holiday week more recovered, not less trained.',
    },
    4: {
      name: 'Strict Pull Resensitization',
      coachNotes: 'Year-end Monday at RPE 7. Return to crisp power and strict pulling after the deload. Use repeatable triples or fours and leave clear reserve for the rest of the week.',
      circuits: [
        { name: 'Power and Strict Pulling', rounds: 3, restBetweenRounds: 80, restBetweenExercises: 15, exercises: [
          ex('Two-Hand Kettlebell Swing', 40, 'Use twelve crisp reps and stop before power fades.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 12 }),
          ex('Strict Pull-up Resensitization Set', 40, 'Use three to four static reps with the same clean bar path each round.', ['lats', 'back', 'biceps'], ['Pull-up Bar'], { targetReps: 4 }),
          ex('Single-Arm Kettlebell Floor Press - Alternating', 60, 'Press six reps on the left, then switch right halfway in the proven pocket.', ['chest', 'triceps', 'shoulders', 'core'], ['Kettlebell', 'Yoga Mat'], { switchSides: true, targetReps: 6 }),
          ex('Slow Supported Reverse Lunge - Alternating', 70, 'Use a three-second descent on the left, then switch right halfway without forcing depth.', ['quads', 'glutes', 'hamstrings', 'core'], ['Kettlebell', 'Gymnastic Rings'], { switchSides: true, targetReps: 6 }),
        ] },
        { name: 'Compression Reset', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Ring L-Sit or Tuck Support', 40, 'Choose the version that keeps the shoulders tall and the breath moving.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
          ex('Heavy-Band Pallof Press - Alternating', 60, 'Press from the left anchor, then switch right halfway without rotating.', ['core', 'obliques', 'shoulders'], ['Resistance Bands'], { switchSides: true }),
        ] },
      ],
      partingWords: 'Finish the year with clean markers and room to build in January.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-12-${phase}-monday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${DECEMBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: 'A compact whole-body Monday with a feedback-informed strict-pull emphasis, kettlebell strength, lower-body control, and direct trunk work.',
    difficulty: phase === 2 ? 'advanced' : 'intermediate',
    targetDurationMinutes: phase === 3 ? 20 : 30,
    estimatedCalories: phase === 3 ? 190 : 250,
    calorieRange: phase === 3 ? { low: 150, high: 235 } : { low: 200, high: 305 },
    focusAreas: ['strength', 'pull-up strength', 'posterior chain', 'horizontal pressing', 'trunk strength'],
    muscleGroupsTargeted: ['glutes', 'hamstrings', 'back', 'lats', 'chest', 'quads', 'core'],
    warmUp: decemberStrengthWarmUp('monday', phase),
    circuits: variation.circuits,
    coolDown: decemberStrengthCoolDown('monday'),
    partingWords: variation.partingWords,
  });
}

function decemberThursdayStrength(date: string, phase: DecemberPhase): ProgrammedWorkout {
  const variations: Record<DecemberPhase, { name: string; coachNotes: string; circuits: CircuitSeed[]; partingWords: string }> = {
    0: {
      name: 'Post-Check Lunge and Handstand Control',
      coachNotes: 'Bridge Thursday at RPE 6-7 after Monday’s quality check. Use controlled lower-body volume and confident handstand positions without pressing to failure.',
      circuits: [{ name: 'Bridge Control', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
        ex('Front-Rack Reverse Lunge - Alternating', 70, 'Use six controlled reps on the left, then switch right halfway. Keep the knee tracking clean.', ['quads', 'glutes', 'hamstrings', 'core'], ['Kettlebell'], { switchSides: true, targetReps: 6 }),
        ex('Wall Handstand Heel Pull-Away', 40, 'Float the heels only while head, neck, shoulders, wrists, and pressure all stay quiet.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
        ex('Band Reverse Fly', 40, 'Open the band for twelve to fifteen smooth reps with a relaxed neck.', ['rear delts', 'upper back'], ['Resistance Bands'], { targetReps: 15 }),
        ex('Dead Bug Cross-Press', 40, 'Press hand to opposite knee while the pelvis stays quiet.', ['core', 'hip flexors'], ['Yoga Mat']),
      ] }],
      partingWords: 'Use the confidence from November without turning it into an overhead test.',
    },
    1: {
      name: 'Tempo Lunge and Handstand Line',
      coachNotes: 'Foundation Thursday at RPE 7. Make the 50 lb lunge more useful with slower tempo and clean reps; keep handstand work skillful and symptom-led.',
      circuits: [
        { name: 'Tempo Legs and Shoulder Line', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Three-Second Front-Rack Reverse Lunge - Alternating', 80, 'Use five slow reps on the left, then switch right halfway. Add the vest only if balance and knee tracking remain easy.', ['quads', 'glutes', 'hamstrings', 'core'], ['Kettlebell', 'Weight Vest'], { switchSides: true, targetReps: 5 }),
          ex('Wall Handstand Line Hold', 40, 'Hold a stacked line and exit for pressure, headache, neck, shoulder, or wrist warning.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
          ex('Band External Rotation - Alternating', 60, 'Rotate on the left, then switch right halfway with the elbow near the ribs.', ['rotator cuff', 'rear delts'], ['Resistance Bands'], { switchSides: true }),
          ex('Short-Lever Copenhagen Plank - Alternating', 60, 'Use the knee-supported hold on the left, then switch right halfway.', ['adductors', 'obliques', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
        ] },
        { name: 'Lower-Leg Balance', rounds: 2, restBetweenRounds: 30, restBetweenExercises: 10, exercises: [
          ex('Wall Tibialis Raise', 40, 'Use smooth toe raises and stop for knee or shin warning.', ['tibialis anterior', 'ankles'], undefined, { targetReps: 15 }),
          ex('Supported Cossack Rock - Alternating', 70, 'Explore the left side, then switch right halfway without forcing either knee or hamstring.', ['adductors', 'quads', 'hips', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
        ] },
      ],
      partingWords: 'Tempo can supply the missing leg stimulus without chasing failure.',
    },
    2: {
      name: 'Pistol and Pike-Press Build',
      coachNotes: 'Build Thursday at RPE 7-8. Keep pistols to excellent low reps, use elevated pike presses for a real but controlled shoulder stimulus, and preserve direct lateral trunk work.',
      circuits: [
        { name: 'Low-Rep Build', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Supported Pistol to Box - Alternating', 60, 'Use three clean reps on the left, then switch right halfway. Adjust support and box height for the knee.', ['quads', 'glutes', 'hamstrings', 'core'], ['Gymnastic Rings'], { switchSides: true, targetReps: 3 }),
          ex('Elevated Pike Handstand Pushup', 45, 'Use six to eight controlled reps. Stop for pressure, headache, neck, shoulder, or wrist warning.', ['shoulders', 'triceps', 'upper chest', 'core'], ['Yoga Mat'], { targetReps: 8 }),
          ex('Heavy-Band Half-Kneeling Chop - Alternating', 60, 'Chop from the left anchor, then switch right halfway with the pelvis square.', ['obliques', 'core', 'shoulders'], ['Resistance Bands', 'Yoga Mat'], { switchSides: true }),
          ex('Band Wall Slide', 40, 'Slide overhead only through a symptom-free range with quiet ribs.', ['shoulders', 'serratus', 'upper back'], ['Resistance Bands']),
        ] },
        { name: 'Hip and Trunk Balance', rounds: 2, restBetweenRounds: 30, restBetweenExercises: 10, exercises: [
          ex('Supported Hip Airplane - Alternating', 70, 'Open from the left hip, then switch right halfway without forcing hamstring range.', ['glutes', 'hamstrings', 'hips', 'core'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Side Plank Reach - Alternating', 60, 'Reach from the left side, then switch right halfway with a long trunk line.', ['obliques', 'shoulders', 'glutes'], ['Yoga Mat'], { switchSides: true }),
        ] },
      ],
      partingWords: 'Build the shoulder and pistol patterns without borrowing from Friday.',
    },
    3: {
      name: 'Holiday Cossack and Core Reset',
      coachNotes: 'Optional Christmas Eve session at RPE 5-6. Keep it brief and restorative, with enough balance and trunk work to feel trained but no recovery debt.',
      circuits: [{ name: 'Holiday Movement Reset', rounds: 2, restBetweenRounds: 55, restBetweenExercises: 12, exercises: [
        ex('Counterbalanced Cossack Shift - Alternating', 70, 'Shift into the left side, then switch right halfway with no forced depth.', ['adductors', 'quads', 'hips', 'hamstrings'], ['Dumbbells'], { switchSides: true }),
        ex('Wall Handstand Line Drill', 35, 'Use an easy line hold or substitute a pike hold; no pressing is required.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
        ex('Band Reverse Fly Easy Tempo', 40, 'Open the band slowly with a relaxed neck.', ['rear delts', 'upper back'], ['Resistance Bands']),
        ex('Dead Bug with Reach', 40, 'Reach long while the low back stays heavy.', ['core', 'hip flexors'], ['Yoga Mat']),
        ex('Glute Bridge March', 45, 'Alternate legs while the pelvis stays level.', ['glutes', 'hamstrings', 'core'], ['Yoga Mat']),
      ] }],
      partingWords: 'A short holiday reset is enough; there is no training debt.',
    },
    4: {
      name: 'Year-End Movement Quality',
      coachNotes: 'Year-end Thursday at RPE 6-7. Rehearse strong single-leg, handstand, upper-back, and trunk positions without a max test or failure work.',
      circuits: [
        { name: 'Quality Positions', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Front-Rack Reverse Lunge - Alternating', 80, 'Use six to eight controlled reps on the left, then switch right halfway.', ['quads', 'glutes', 'hamstrings', 'core'], ['Kettlebell'], { switchSides: true, targetReps: 8 }),
          ex('Wall Handstand Heel Pull-Away', 40, 'Use brief balanced floats only while every warning signal stays quiet.', ['shoulders', 'triceps', 'core'], ['Yoga Mat']),
          ex('Band Pull-Apart', 40, 'Use fifteen smooth reps with a relaxed neck and quiet ribs.', ['rear delts', 'upper back'], ['Resistance Bands'], { targetReps: 15 }),
          ex('Hollow Body March', 40, 'Alternate feet without lifting the low back.', ['core', 'hip flexors'], ['Yoga Mat']),
        ] },
        { name: 'Adductor and Calf Support', rounds: 2, restBetweenRounds: 30, restBetweenExercises: 10, exercises: [
          ex('Supported Cossack Rock - Alternating', 70, 'Explore the left side, then switch right halfway without forcing depth.', ['adductors', 'quads', 'hips', 'hamstrings'], ['Gymnastic Rings'], { switchSides: true }),
          ex('Two-Leg Calf Raise Easy Tempo', 40, 'Use both feet and smooth reps; stop for arch or calf warning.', ['calves', 'ankles', 'feet'], undefined, { targetReps: 15 }),
        ] },
      ],
      partingWords: 'Close the year with confidence and reserve for January.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-12-${phase}-thursday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${DECEMBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: 'A compact Thursday lower-body, handstand-skill, upper-back, and trunk session designed to complement Monday and Friday.',
    difficulty: 'intermediate',
    targetDurationMinutes: phase === 3 ? 18 : 28,
    estimatedCalories: phase === 3 ? 145 : 215,
    calorieRange: phase === 3 ? { low: 110, high: 185 } : { low: 170, high: 265 },
    focusAreas: ['strength', 'single-leg control', 'handstand skill', 'shoulder balance', 'core'],
    muscleGroupsTargeted: ['quads', 'glutes', 'hamstrings', 'shoulders', 'upper back', 'core'],
    warmUp: decemberStrengthWarmUp('thursday', phase),
    circuits: variation.circuits,
    coolDown: decemberStrengthCoolDown('thursday'),
    partingWords: variation.partingWords,
  });
}

function decemberFridayStrength(date: string, phase: DecemberPhase): ProgrammedWorkout {
  const variations: Record<DecemberPhase, { name: string; coachNotes: string; circuits: CircuitSeed[]; partingWords: string }> = {
    0: {
      name: 'Fixed Rings and Hanging Core',
      coachNotes: 'Bridge Friday at RPE 7. Keep the fixed-ring pull and archer press combination that worked, then add the requested strict hanging trunk dose without repeating Thursday’s leg or handstand stress.',
      circuits: [
        { name: 'Fixed Rings and Ground Press', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Chest-Height Ring Row', 45, 'Use ten to twelve strict reps at one fixed ring height.', ['lats', 'upper back', 'biceps'], ['Gymnastic Rings'], { targetReps: 12 }),
          ex('Floor Archer Pushup - Alternating', 60, 'Use five to seven clean reps on the left, then switch right halfway.', ['chest', 'triceps', 'shoulders', 'core'], ['Yoga Mat'], { switchSides: true, targetReps: 7 }),
          ex('Kettlebell Romanian Deadlift', 45, 'Use ten slow reps and make the 50 lb load useful through position and tempo.', ['hamstrings', 'glutes', 'back', 'core'], ['Kettlebell'], { targetReps: 10 }),
          ex('Hanging Knee Raise or Pike', 40, 'Use strict reps with no swing and a comfortable shoulder hang.', ['core', 'hip flexors', 'lats'], ['Pull-up Bar']),
        ] },
        { name: 'Rotation and Hamstrings', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Half-Kneeling 5 lb Windmill - Alternating', 60, 'Reach on the left, then switch right halfway with quiet ribs.', ['obliques', 'shoulders', 'hips'], ['Dumbbells'], { switchSides: true }),
          ex('Fitness Ball Hamstring Curl', 45, 'Keep the hips lifted and curl smoothly.', ['hamstrings', 'glutes', 'core'], ['Fitness Ball', 'Yoga Mat']),
        ] },
      ],
      partingWords: 'Finish the bridge week with the Friday pattern that earned its place.',
    },
    1: {
      name: 'Ring Row and Weighted Push Foundation',
      coachNotes: 'Foundation Friday at RPE 7-8. Use the vest because ordinary pushups were too easy, keep ring rows strict, and finish with proven posterior-chain and trunk work.',
      circuits: [
        { name: 'Pull, Push, and Hinge', rounds: 3, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
          ex('Chest-Height Ring Row with Pause', 45, 'Use eight to ten reps with a one-second squeeze at one fixed ring height.', ['lats', 'upper back', 'biceps'], ['Gymnastic Rings'], { targetReps: 10 }),
          ex('Weighted Vest Tempo Pushup', 45, 'Use eight to twelve clean reps with a two-second descent; remove the vest before the plank changes.', ['chest', 'triceps', 'shoulders', 'core'], ['Weight Vest', 'Yoga Mat'], { targetReps: 10 }),
          ex('Kettlebell High Pull Technique', 40, 'Drive from the legs for eight crisp reps and keep the bell close.', ['glutes', 'hamstrings', 'upper back', 'shoulders'], ['Kettlebell'], { targetReps: 8 }),
          ex('Fitness Ball Stir-the-Pot', 40, 'Make small circles with quiet ribs and hips.', ['core', 'shoulders'], ['Fitness Ball', 'Yoga Mat']),
        ] },
        { name: 'Support and Posture', rounds: 2, restBetweenRounds: 35, restBetweenExercises: 10, exercises: [
          ex('Ring Tuck Support Hold', 35, 'Use one stable support height and stop before the shoulders sag.', ['core', 'hip flexors', 'shoulders', 'triceps'], ['Gymnastic Rings']),
          ex('Prone Swimmer', 45, 'Sweep slowly with a relaxed neck and only symptom-free shoulder range.', ['upper back', 'rear delts', 'shoulders'], ['Yoga Mat']),
        ] },
      ],
      partingWords: 'Use load where it is useful and keep every rep owned.',
    },
    2: {
      name: 'Archer Pull and Weighted Press Build',
      coachNotes: 'Build Friday at RPE 8. Keep archer rows at demanding but repeatable sets of four to five per side, make pressing appropriately hard with the vest, and preserve a strict trunk finish.',
      circuits: [
        { name: 'Archer Pull and Loaded Press', rounds: 3, restBetweenRounds: 65, restBetweenExercises: 12, exercises: [
          ex('Chest-Height Ring Archer Row - Alternating', 60, 'Use four to five strict reps on the left, then switch right halfway at one fixed ring height.', ['lats', 'upper back', 'biceps', 'core'], ['Gymnastic Rings'], { switchSides: true, targetReps: 5 }),
          ex('Weighted Vest Floor Pushup', 45, 'Use eight to twelve crisp reps and remove the vest before speed or plank changes.', ['chest', 'triceps', 'shoulders', 'core'], ['Weight Vest', 'Yoga Mat'], { targetReps: 10 }),
          ex('Kettlebell High Pull Technique', 40, 'Use eight explosive but controlled reps driven by the legs.', ['glutes', 'hamstrings', 'upper back', 'shoulders'], ['Kettlebell'], { targetReps: 8 }),
          ex('Fitness Ball Body Saw', 40, 'Use a short controlled range with the ribs down.', ['core', 'shoulders'], ['Fitness Ball', 'Yoga Mat']),
        ] },
        { name: 'Hanging and Carry Finish', rounds: 2, restBetweenRounds: 40, restBetweenExercises: 10, exercises: [
          ex('Hanging Knee Raise or Pike', 40, 'Use strict reps without swinging and stop before grip or shoulder position changes.', ['core', 'hip flexors', 'lats'], ['Pull-up Bar']),
          ex('Kettlebell Suitcase March - Alternating', 60, 'March with the bell on the left, then switch right halfway without leaning.', ['core', 'obliques', 'hips', 'shoulders'], ['Kettlebell'], { switchSides: true }),
        ] },
      ],
      partingWords: 'Friday can be hard without becoming another vertical-pull day.',
    },
    3: {
      name: 'Holiday Ring Pull and Core Deload',
      coachNotes: 'Optional Christmas Day session at RPE 5-6. Use easy fixed-ring pulling, a comfortable press, hinge, and trunk work; stop early if the holiday schedule or recovery calls for it.',
      circuits: [{ name: 'Holiday Fixed-Height Deload', rounds: 2, restBetweenRounds: 60, restBetweenExercises: 15, exercises: [
        ex('Chest-Height Ring Row Easy Tempo', 45, 'Use eight smooth reps at one fixed height with several still available.', ['lats', 'upper back', 'biceps'], ['Gymnastic Rings'], { targetReps: 8 }),
        ex('Floor Archer Pushup Easy Range - Alternating', 60, 'Use a comfortable range on the left, then switch right halfway.', ['chest', 'triceps', 'shoulders', 'core'], ['Yoga Mat'], { switchSides: true }),
        ex('Kettlebell Deadlift', 45, 'Use eight smooth reps with the bell close.', ['glutes', 'hamstrings', 'back', 'core'], ['Kettlebell'], { targetReps: 8 }),
        ex('Bird Dog with Reach - Alternating', 60, 'Reach on the left, then switch right halfway without rotating.', ['core', 'glutes', 'shoulders'], ['Yoga Mat'], { switchSides: true }),
        ex('Prone Swimmer', 40, 'Move through a small comfortable range with a relaxed neck.', ['upper back', 'rear delts', 'shoulders'], ['Yoga Mat']),
      ] }],
      partingWords: 'A compact holiday muscle signal is enough.',
    },
    4: {
      name: 'New-Year-Eve Complement',
      coachNotes: 'Unused December fallback: a complementary RPE 6-7 ring, hinge, and trunk session if the calendar extends. It is intentionally submaximal after Thursday.',
      circuits: [{ name: 'Complementary Reset', rounds: 2, restBetweenRounds: 60, restBetweenExercises: 12, exercises: [
        ex('Chest-Height Ring Row', 45, 'Use ten clean reps at one fixed height.', ['lats', 'upper back', 'biceps'], ['Gymnastic Rings'], { targetReps: 10 }),
        ex('Floor Pushup Easy Tempo', 40, 'Use eight controlled reps with reserve.', ['chest', 'triceps', 'core'], ['Yoga Mat'], { targetReps: 8 }),
        ex('Kettlebell Romanian Deadlift', 45, 'Use ten smooth reps.', ['hamstrings', 'glutes', 'back', 'core'], ['Kettlebell'], { targetReps: 10 }),
        ex('Cross-Body Dead Bug', 40, 'Reach opposite arm and leg with quiet ribs.', ['core', 'hip flexors'], ['Yoga Mat']),
      ] }],
      partingWords: 'Keep the year-end work complementary and clean.',
    },
  };
  const variation = variations[phase];
  return programmedWorkout({
    id: `program-2026-12-${phase}-friday-strength-${date}`,
    date,
    slot: 'Main',
    priority: 1,
    coachNotes: variation.coachNotes,
    name: `${DECEMBER_PHASE_LABELS[phase]}: ${variation.name}`,
    description: 'A complementary Friday using fixed-height rings, appropriately loaded horizontal pressing, posterior-chain work, and direct trunk training.',
    difficulty: phase === 2 ? 'advanced' : 'intermediate',
    targetDurationMinutes: phase === 3 ? 20 : 30,
    estimatedCalories: phase === 3 ? 175 : 240,
    calorieRange: phase === 3 ? { low: 135, high: 220 } : { low: 190, high: 295 },
    focusAreas: ['strength', 'horizontal pulling', 'horizontal pressing', 'posterior chain', 'core'],
    muscleGroupsTargeted: ['back', 'lats', 'chest', 'triceps', 'glutes', 'hamstrings', 'core'],
    warmUp: decemberStrengthWarmUp('friday', phase),
    circuits: variation.circuits,
    coolDown: decemberStrengthCoolDown('friday'),
    partingWords: variation.partingWords,
  });
}

function decemberClimbingWarmup(
  date: string,
  phase: DecemberPhase,
  style: DecemberClimbingStyle,
  sunday = false
): ProgrammedWorkout {
  const base = novemberClimbingWarmup(date, decemberTemplatePhase(phase), style, sunday);
  const id = `program-2026-12-${phase}-${sunday ? 'sunday' : 'wednesday'}-climbing-${style}-${date}`;
  const baseName = base.workout.name.replace(/^[^:]+:\s*/, '');
  return {
    ...base,
    id,
    coachNotes: `${DECEMBER_PHASE_LABELS[phase]} climbing primer. Keep this low fatigue: use easy recruitment, quiet positions, and no aggressive finger, elbow, right-biceps, head, neck, shoulder, or left-foot-arch loading.`,
    workout: {
      ...base.workout,
      id,
      name: `${DECEMBER_PHASE_LABELS[phase]}: ${baseName}`,
    },
  };
}

function decemberAntagonistSnack(date: string, phase: DecemberPhase): ProgrammedWorkout {
  const base = novemberAntagonistSnack(date, decemberTemplatePhase(phase));
  const id = `program-2026-12-${phase}-wednesday-antagonist-${date}`;
  return {
    ...base,
    id,
    coachNotes: 'Optional low-fatigue upper-back, external-rotation, and floor-trunk balance. Skip it when climbing volume or recovery already supplies enough work.',
    workout: { ...base.workout, id, name: `${DECEMBER_PHASE_LABELS[phase]}: Band and Floor Posture Snack` },
  };
}

function decemberZone2(date: string, phase: DecemberPhase): ProgrammedWorkout {
  const base = novemberZone2(date, decemberTemplatePhase(phase));
  const id = `program-2026-12-${phase}-winter-zone-2-${date}`;
  return {
    ...base,
    id,
    coachNotes: `${DECEMBER_PHASE_LABELS[phase]} Zone 2. Choose a brisk walk, easy run-walk, indoor march, or comfortable-weather ride and keep full-sentence conversation possible. Consistency supports the health and body-composition goals; do not turn this into a compensation workout.`,
    workout: {
      ...base.workout,
      id,
      name: `${DECEMBER_PHASE_LABELS[phase]}: Winter Zone 2`,
      description: 'A weather-independent conversational aerobic anchor. Choose walking, indoor marching, easy run-walk, or a comfortable ride without chasing pace.',
      partingWords: 'Boring, repeatable aerobic work is the win today.',
    },
  };
}

function decemberMobilitySnack(date: string, phase: DecemberPhase, sunday = false): ProgrammedWorkout {
  const base = novemberMobilitySnack(date, decemberTemplatePhase(phase), sunday);
  const id = `program-2026-12-${phase}-${sunday ? 'sunday' : 'tuesday'}-mobility-${date}`;
  return {
    ...base,
    id,
    workout: {
      ...base.workout,
      id,
      name: `${DECEMBER_PHASE_LABELS[phase]}: ${sunday ? 'Post-Climb Downshift' : 'Aerobic-Day Mobility Reset'}`,
    },
  };
}

function decemberJumpRopeVo2(date: string, phase: DecemberPhase): ProgrammedWorkout {
  const base = novemberJumpRopeVo2(date, decemberTemplatePhase(phase));
  const id = `program-2026-12-${phase}-jump-rope-${phase === 3 ? '4x3' : '4x4'}-${date}`;
  return {
    ...base,
    id,
    coachNotes: phase === 3
      ? 'Holiday consolidation: use four 3-minute rope intervals around RPE 7 with upright walking recovery. March instead if the left arch, calves, shins, coordination, space, or weather make rope a poor choice.'
      : 'Controlled four-by-four high-aerobic work around RPE 8. Progress repeatable coordination rather than reckless speed, recover upright, and march instead for left-arch, calf, shin, space, or weather warning.',
    workout: {
      ...base.workout,
      id,
      name: phase === 3
        ? 'December Holiday Rope Consolidation: 4 × 3 Minutes'
        : `${DECEMBER_PHASE_LABELS[phase]} Jump-Rope VO₂: 4 × 4 Minutes`,
    },
  };
}

function buildDecemberWeek(
  startDate: string,
  phase: DecemberFullPhase,
  wednesdayStyle: DecemberClimbingStyle,
  sundayStyle: DecemberClimbingStyle
): ProgrammedWorkout[] {
  return [
    decemberMondayStrength(startDate, phase),
    decemberZone2(addDays(startDate, 1), phase),
    decemberMobilitySnack(addDays(startDate, 1), phase),
    decemberClimbingWarmup(addDays(startDate, 2), phase, wednesdayStyle),
    decemberAntagonistSnack(addDays(startDate, 2), phase),
    decemberThursdayStrength(addDays(startDate, 3), phase),
    decemberFridayStrength(addDays(startDate, 4), phase),
    decemberJumpRopeVo2(addDays(startDate, 5), phase),
    decemberClimbingWarmup(addDays(startDate, 6), phase, sundayStyle, true),
    decemberMobilitySnack(addDays(startDate, 6), phase, true),
  ];
}

const DECEMBER_OPENING_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  decemberZone2('2026-12-01', 0),
  decemberMobilitySnack('2026-12-01', 0),
  decemberClimbingWarmup('2026-12-02', 0, 'footwork'),
  decemberAntagonistSnack('2026-12-02', 0),
  decemberThursdayStrength('2026-12-03', 0),
  decemberFridayStrength('2026-12-04', 0),
  decemberJumpRopeVo2('2026-12-05', 0),
  decemberClimbingWarmup('2026-12-06', 0, 'tension', true),
  decemberMobilitySnack('2026-12-06', 0, true),
];

const DECEMBER_FULL_WEEKS_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...buildDecemberWeek('2026-12-07', 1, 'compression', 'flow'),
  ...buildDecemberWeek('2026-12-14', 2, 'tension', 'footwork'),
  ...buildDecemberWeek('2026-12-21', 3, 'flow', 'compression'),
];

const DECEMBER_CLOSING_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  decemberMondayStrength('2026-12-28', 4),
  decemberZone2('2026-12-29', 4),
  decemberMobilitySnack('2026-12-29', 4),
  decemberClimbingWarmup('2026-12-30', 4, 'footwork'),
  decemberAntagonistSnack('2026-12-30', 4),
  decemberThursdayStrength('2026-12-31', 4),
];

const DECEMBER_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...DECEMBER_OPENING_PROGRAMMED_WORKOUTS,
  ...DECEMBER_FULL_WEEKS_PROGRAMMED_WORKOUTS,
  ...DECEMBER_CLOSING_PROGRAMMED_WORKOUTS,
];

function buildTrainingWeek(startDate: string, phase: Phase, includeWeekend: boolean): ProgrammedWorkout[] {
  const monday = startDate;
  const tuesday = addDays(startDate, 1);
  const wednesday = addDays(startDate, 2);
  const thursday = addDays(startDate, 3);
  const friday = addDays(startDate, 4);
  const saturday = addDays(startDate, 5);
  const sunday = addDays(startDate, 6);

  const workouts = [
    mondayStrength(monday, phase),
    tuesdayStrength(tuesday, phase),
    wednesdayClimbingWarmup(wednesday, phase),
    wednesdaySnack(wednesday, phase),
    thursdayCardio(thursday, phase),
    thursdayHealthSnack(thursday, phase),
    fridayStrength(friday, phase),
  ];

  if (includeWeekend) {
    workouts.push(
      saturdaySnack(saturday, phase),
      sundayClimbingWarmup(sunday, phase),
      sundayMobility(sunday, phase)
    );
  }

  return workouts;
}

export const PROGRAM_START_DATE = '2026-06-29';
export const PROGRAM_END_DATE = '2026-12-31';

const BASE_PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...buildTrainingWeek('2026-06-29', 1, true),
  ...buildTrainingWeek('2026-07-06', 2, true),
  ...buildTrainingWeek('2026-07-13', 3, true),
  ...buildTrainingWeek('2026-07-20', 4, true),
  ...buildTrainingWeek('2026-07-27', 5, false),
];

export const PROGRAMMED_WORKOUTS: ProgrammedWorkout[] = [
  ...BASE_PROGRAMMED_WORKOUTS.filter(
    (programmedWorkout) =>
      programmedWorkout.date < TRAVEL_OVERRIDE_START_DATE || programmedWorkout.date > TRAVEL_OVERRIDE_END_DATE
  ),
  ...TRAVEL_PROGRAMMED_WORKOUTS,
  ...AUGUST_PROGRAMMED_WORKOUTS,
  ...SEPTEMBER_PROGRAMMED_WORKOUTS,
  ...OCTOBER_PROGRAMMED_WORKOUTS,
  ...NOVEMBER_PROGRAMMED_WORKOUTS,
  ...DECEMBER_PROGRAMMED_WORKOUTS,
].sort((a, b) => a.date.localeCompare(b.date) || a.priority - b.priority);

export function getProgrammedWorkoutsForDate(date: Date | string = new Date()): ProgrammedWorkout[] {
  const dateKey = typeof date === 'string' ? date : getLocalDateKey(date);
  return PROGRAMMED_WORKOUTS.filter((programmedWorkout) => programmedWorkout.date === dateKey).sort(
    (a, b) => a.priority - b.priority
  );
}

export function getProgrammedWorkoutsForHome(date: Date = new Date()): HomeProgram | null {
  const todayKey = getLocalDateKey(date);
  const todaysWorkouts = getProgrammedWorkoutsForDate(todayKey);

  if (todaysWorkouts.length > 0) {
    return {
      date: todayKey,
      dateLabel: formatProgramDateLabel(todayKey),
      title: "Today's Program",
      isToday: true,
      workouts: todaysWorkouts,
    };
  }

  const nextDate = PROGRAMMED_WORKOUTS.find((programmedWorkout) => programmedWorkout.date >= todayKey)?.date;
  if (!nextDate) {
    return null;
  }

  return {
    date: nextDate,
    dateLabel: formatProgramDateLabel(nextDate),
    title: 'Next Program',
    isToday: false,
    workouts: getProgrammedWorkoutsForDate(nextDate),
  };
}
