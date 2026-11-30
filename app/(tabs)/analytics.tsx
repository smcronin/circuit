import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/common';
import { MuscleHeatMap } from '@/components/analytics/MuscleHeatMap';
import { useWeightConnection } from '@/services/weightDatabase';
import { colors, fonts, spacing, typography, borderRadius } from '@/theme';
import { useHistoryStore, useWeightStore, useUserStore } from '@/stores';
import { WeightEntryModal, weightModalStyles } from '@/components/weight/WeightEntryModal';
import { getWeightPhaseGuidance } from '@/data/weightPhaseGuidance';
import { dailyWeights, localWeightDate as getLocalDateString, weeklyWeightTrend } from '@/utils/weightTrend';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Helper functions
const getStartOfWeek = (date: Date): Date => {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day;
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
};

const getStartOfMonth = (date: Date): Date => {
  return new Date(date.getFullYear(), date.getMonth(), 1);
};

const getDaysInMonth = (date: Date): number => {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
};

const formatMonthYear = (date: Date): string => {
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

// Mini bar chart component
const MiniBarChart = ({
  data,
  maxValue,
  color,
  height = 80,
}: {
  data: number[];
  maxValue: number;
  color: string;
  height?: number;
}) => {
  const barWidth = Math.floor((SCREEN_WIDTH - spacing.lg * 2 - spacing.md * 2 - spacing.xs * 6) / 7);

  return (
    <View style={[styles.miniChart, { height }]}>
      {data.map((value, index) => {
        const barHeight = maxValue > 0 ? (value / maxValue) * (height - 20) : 0;
        return (
          <View key={index} style={styles.barContainer}>
            <View
              style={[
                styles.bar,
                {
                  height: Math.max(barHeight, value > 0 ? 4 : 0),
                  backgroundColor: value > 0 ? color : colors.surfaceLight,
                  width: barWidth,
                },
              ]}
            />
            <Text style={styles.barLabel}>
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'][index]}
            </Text>
          </View>
        );
      })}
    </View>
  );
};

// Helper to format date for display
const formatShortDate = (dateStr: string): string => {
  const date = new Date(dateStr + 'T12:00:00');
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

// Weight graph component
const WeightGraph = ({
  weightsByDay,
  recentDates,
  showFullHistory,
  onToggleHistory,
  goalWeight,
  sevenDayAvg,
}: {
  weightsByDay: ReadonlyMap<string, number>;
  recentDates: string[];
  showFullHistory: boolean;
  onToggleHistory: () => void;
  goalWeight?: number;
  sevenDayAvg?: number | null;
}) => {
  const dataPoints = showFullHistory
    ? Array.from(weightsByDay)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-30)
      .map(([date, weight]) => ({ date, weight }))
    : recentDates.map(date => ({ date, weight: weightsByDay.get(date) ?? null }));
  const historyToggle = (
    <TouchableOpacity style={styles.historyToggle} onPress={onToggleHistory} accessibilityRole="button">
      <Text style={styles.historyToggleText}>
        {showFullHistory ? 'Show Last 7 Days' : 'Show Full History'}
      </Text>
      <Ionicons
        name={showFullHistory ? 'chevron-up' : 'chevron-down'}
        size={14}
        color={colors.primary}
      />
    </TouchableOpacity>
  );

  // Filter to only points with data for graph drawing
  const pointsWithData = dataPoints.filter((p) => p.weight !== null) as {
    date: string;
    weight: number;
  }[];

  if (pointsWithData.length === 0) {
    return (
      <>
        <View style={styles.emptyGraph}>
          <Text style={styles.emptyGraphText}>
            {weightsByDay.size ? 'No weigh-ins in the last 7 days' : 'No weight data yet'}
          </Text>
          <Text style={styles.emptyGraphSubtext}>Tap + to log your weight</Text>
        </View>
        {weightsByDay.size > 0 && historyToggle}
      </>
    );
  }

  const weights = pointsWithData.map((p) => p.weight);
  // Include the goal and recent average in the range so both lines are visible.
  const allWeights = [
    ...weights,
    ...(goalWeight ? [goalWeight] : []),
    ...(sevenDayAvg ? [sevenDayAvg] : []),
  ];
  const minWeight = Math.min(...allWeights) - 2;
  const maxWeight = Math.max(...allWeights) + 2;
  const range = maxWeight - minWeight || 1;

  const graphWidth = SCREEN_WIDTH - spacing.lg * 2 - spacing.md * 2 - 40;
  const graphHeight = 100;

  // Calculate goal weight line position
  const goalWeightY = goalWeight
    ? graphHeight - ((goalWeight - minWeight) / range) * graphHeight
    : null;

  // Calculate 7-day average line positions
  const sevenDayAvgY = sevenDayAvg
    ? graphHeight - ((sevenDayAvg - minWeight) / range) * graphHeight
    : null;

  return (
    <View>
      <View style={styles.graphWrapper}>
        {/* Y-axis labels */}
        <View style={styles.yAxisLabels}>
          <Text style={styles.axisLabel}>{maxWeight.toFixed(0)}</Text>
          <Text style={styles.axisLabel}>{((maxWeight + minWeight) / 2).toFixed(0)}</Text>
          <Text style={styles.axisLabel}>{minWeight.toFixed(0)}</Text>
        </View>

        {/* Graph area */}
        <View style={[styles.graphArea, { height: graphHeight }]}>
          {/* Grid lines */}
          <View style={[styles.gridLine, { top: 0 }]} />
          <View style={[styles.gridLine, { top: graphHeight / 2 }]} />
          <View style={[styles.gridLine, { bottom: 0 }]} />

          {/* Goal weight dashed line */}
          {goalWeightY !== null && goalWeightY >= 0 && goalWeightY <= graphHeight && (
            <View style={[styles.goalWeightLine, { top: goalWeightY }]}>
              <View style={styles.goalWeightDashes} />
              <View style={styles.goalWeightLabel}>
                <Text style={styles.goalWeightLabelText}>Goal: {goalWeight}</Text>
              </View>
            </View>
          )}

          {sevenDayAvgY !== null && (
            <View style={[styles.avgWeightLine, { top: sevenDayAvgY }]}>
              <View style={styles.trendLineFlatDashed} />
              <View style={styles.avgWeightLabel}>
                <Text style={styles.avgWeightLabelText}>7d: {sevenDayAvg?.toFixed(1)}</Text>
              </View>
            </View>
          )}

          {/* Lines connecting points */}
          {pointsWithData.length > 1 &&
            pointsWithData.slice(0, -1).map((point, index) => {
              const nextPoint = pointsWithData[index + 1];
              const x1Index = dataPoints.findIndex((p) => p.date === point.date);
              const x2Index = dataPoints.findIndex((p) => p.date === nextPoint.date);
              const pointSpacing = graphWidth / Math.max(dataPoints.length - 1, 1);

              const x1 = x1Index * pointSpacing;
              const y1 = graphHeight - ((point.weight - minWeight) / range) * graphHeight;
              const x2 = x2Index * pointSpacing;
              const y2 = graphHeight - ((nextPoint.weight - minWeight) / range) * graphHeight;
              const length = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
              const angle = Math.atan2(y2 - y1, x2 - x1) * (180 / Math.PI);

              return (
                <View
                  key={point.date}
                  style={[
                    styles.graphLine,
                    {
                      left: x1,
                      top: y1,
                      width: length,
                      transform: [{ rotate: `${angle}deg` }],
                    },
                  ]}
                />
              );
            })}

          {/* Points */}
          {pointsWithData.map((point) => {
            const xIndex = dataPoints.findIndex((p) => p.date === point.date);
            const pointSpacing = graphWidth / Math.max(dataPoints.length - 1, 1);
            const x = xIndex * pointSpacing;
            const y = graphHeight - ((point.weight - minWeight) / range) * graphHeight;
            return (
              <View
                key={point.date}
                style={[
                  styles.graphPoint,
                  { left: x - 5, top: y - 5 },
                ]}
              />
            );
          })}
        </View>
      </View>

      {/* X-axis date labels */}
      <View style={styles.xAxisLabels}>
        <View style={{ width: 36 }} />
        {dataPoints.map((point, index) => {
          // Show fewer labels if many points
          const showLabel = dataPoints.length <= 7 || index % Math.ceil(dataPoints.length / 7) === 0 || index === dataPoints.length - 1;
          return (
            <View key={point.date} style={styles.xAxisLabelContainer}>
              {showLabel && (
                <Text style={styles.xAxisLabel}>
                  {new Date(point.date + 'T12:00:00').getDate()}
                </Text>
              )}
            </View>
          );
        })}
      </View>

      {historyToggle}
    </View>
  );
};

// Calendar widget
const CalendarWidget = ({
  exerciseDays,
  currentMonth,
  onPrevMonth,
  onNextMonth,
}: {
  exerciseDays: Set<string>;
  currentMonth: Date;
  onPrevMonth: () => void;
  onNextMonth: () => void;
}) => {
  const daysInMonth = getDaysInMonth(currentMonth);
  const startOfMonth = getStartOfMonth(currentMonth);
  const startDay = startOfMonth.getDay();
  const today = new Date();

  const days = [];
  for (let i = 0; i < startDay; i++) {
    days.push(null);
  }
  for (let i = 1; i <= daysInMonth; i++) {
    days.push(i);
  }

  const isExerciseDay = (day: number): boolean => {
    // Use local date string format to avoid timezone issues
    const year = currentMonth.getFullYear();
    const month = String(currentMonth.getMonth() + 1).padStart(2, '0');
    const dayStr = String(day).padStart(2, '0');
    const dateStr = `${year}-${month}-${dayStr}`;
    return exerciseDays.has(dateStr);
  };

  const isToday = (day: number): boolean => {
    return (
      today.getFullYear() === currentMonth.getFullYear() &&
      today.getMonth() === currentMonth.getMonth() &&
      today.getDate() === day
    );
  };

  return (
    <View>
      <View style={styles.calendarHeader}>
        <TouchableOpacity onPress={onPrevMonth} style={styles.calendarNav}>
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.calendarTitle}>{formatMonthYear(currentMonth)}</Text>
        <TouchableOpacity onPress={onNextMonth} style={styles.calendarNav}>
          <Ionicons name="chevron-forward" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      <View style={styles.calendarDaysHeader}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, i) => (
          <Text key={i} style={styles.calendarDayHeader}>
            {day}
          </Text>
        ))}
      </View>

      <View style={styles.calendarGrid}>
        {days.map((day, index) => (
          <View key={index} style={styles.calendarDayContainer}>
            {day && (
              <View
                style={[
                  styles.calendarDay,
                  isExerciseDay(day) && styles.calendarDayExercise,
                  isToday(day) && styles.calendarDayToday,
                ]}
              >
                {isExerciseDay(day) ? (
                  <Ionicons name="checkmark" size={16} color={colors.success} />
                ) : (
                  <Text
                    style={[
                      styles.calendarDayText,
                      isToday(day) && styles.calendarDayTextToday,
                    ]}
                  >
                    {day}
                  </Text>
                )}
              </View>
            )}
          </View>
        ))}
      </View>
    </View>
  );
};

export default function AnalyticsScreen() {
  const insets = useSafeAreaInsets();
  const history = useHistoryStore((state) => state.history);
  const weightEntries = useWeightStore((state) => state.entries);
  const weightConnection = useWeightConnection();
  const profile = useUserStore((state) => state.profile);
  const updateProfile = useUserStore((state) => state.updateProfile);

  const [currentMonth, setCurrentMonth] = useState<Date | null>(null);
  const [showWeightModal, setShowWeightModal] = useState(false);
  const [showFullWeightHistory, setShowFullWeightHistory] = useState(false);
  const [weightNotice, setWeightNotice] = useState('');
  const [showGoalWeightModal, setShowGoalWeightModal] = useState(false);
  const [newGoalWeight, setNewGoalWeight] = useState('');
  const [showMuscleBreakdown, setShowMuscleBreakdown] = useState(false);
  const [weightDayKey, setWeightDayKey] = useState<string | null>(null);

  const weightUnit = profile?.weightUnit || 'lbs';
  const weightsByDay = useMemo(() => dailyWeights(weightEntries, weightUnit), [weightEntries, weightUnit]);
  const sevenDay = useMemo(
    () => weightDayKey ? weeklyWeightTrend(weightsByDay, weightDayKey) : null,
    [weightsByDay, weightDayKey]
  );
  const weightPhase = weightDayKey ? getWeightPhaseGuidance(weightDayKey) : undefined;

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const refreshLocalDay = () => {
      const now = new Date();
      setWeightDayKey(getLocalDateString(now));
      // The export can pre-render this page months before a visit.
      setCurrentMonth(month => month ?? now);
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timeout = setTimeout(refreshLocalDay, tomorrow.getTime() - now.getTime());
    };
    refreshLocalDay();
    return () => clearTimeout(timeout);
  }, []);

  // Calculate exercise days for calendar
  const exerciseDays = useMemo(() => {
    const days = new Set<string>();
    history.sessions
      .filter((s) => s.status === 'completed' || s.status === 'stopped_early')
      .forEach((session) => {
        const date = new Date(session.completedAt || session.startedAt || session.workout.createdAt);
        // Use local date string to avoid timezone issues
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        days.add(`${year}-${month}-${day}`);
      });
    return days;
  }, [history.sessions]);

  // Calculate this week's data
  const weeklyData = useMemo(() => {
    const startOfWeek = getStartOfWeek(new Date());
    const days = Array(7).fill(0);
    const calories = Array(7).fill(0);
    const minutes = Array(7).fill(0);

    history.sessions
      .filter((s) => s.status === 'completed' || s.status === 'stopped_early')
      .forEach((session) => {
        const date = new Date(session.completedAt || session.startedAt || session.workout.createdAt);
        const dayOfWeek = date.getDay();
        const sessionStart = new Date(date);
        sessionStart.setHours(0, 0, 0, 0);

        if (sessionStart >= startOfWeek) {
          days[dayOfWeek]++;
          calories[dayOfWeek] += session.estimatedCaloriesBurned;
          minutes[dayOfWeek] += Math.round(session.actualDurationWorked / 60);
        }
      });

    return { days, calories, minutes };
  }, [history.sessions]);

  // Calculate this month's stats
  const monthlyStats = useMemo(() => {
    if (!currentMonth) return { workouts: 0, totalCalories: 0, totalMinutes: 0, avgRpe: '-', activeDays: 0, completionRate: 0 };
    const startOfMonth = getStartOfMonth(currentMonth);
    const endOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0, 23, 59, 59);

    let workouts = 0;
    let totalCalories = 0;
    let totalMinutes = 0;
    let totalRpe = 0;
    let rpeCount = 0;

    history.sessions
      .filter((s) => s.status === 'completed' || s.status === 'stopped_early')
      .forEach((session) => {
        const date = new Date(session.completedAt || session.startedAt || session.workout.createdAt);
        if (date >= startOfMonth && date <= endOfMonth) {
          workouts++;
          totalCalories += session.estimatedCaloriesBurned;
          totalMinutes += Math.round(session.actualDurationWorked / 60);
          if (session.feedback?.rpe) {
            totalRpe += session.feedback.rpe;
            rpeCount++;
          }
        }
      });

    const daysInMonth = getDaysInMonth(currentMonth);
    const targetYear = currentMonth.getFullYear();
    const targetMonth = currentMonth.getMonth() + 1;
    const uniqueDays = Array.from(exerciseDays).filter((d) => {
      // d is in format YYYY-MM-DD
      const [year, month] = d.split('-').map(Number);
      return year === targetYear && month === targetMonth;
    }).length;

    return {
      workouts,
      totalCalories,
      totalMinutes,
      avgRpe: rpeCount > 0 ? (totalRpe / rpeCount).toFixed(1) : '-',
      activeDays: uniqueDays,
      completionRate: Math.round((uniqueDays / daysInMonth) * 100),
    };
  }, [history.sessions, currentMonth, exerciseDays]);

  const currentWeight = useMemo(() => {
    let latestDay = '';
    for (const day of weightsByDay.keys()) {
      if (weightDayKey && day <= weightDayKey && day > latestDay) latestDay = day;
    }
    return weightsByDay.get(latestDay) ?? profile?.weight ?? null;
  }, [weightsByDay, weightDayKey, profile?.weight]);
  const weeklyChange = sevenDay?.change == null ? null : Math.round(sevenDay.change * 10) / 10;
  const weeklyAverage = sevenDay?.current.average ?? null;

  // Muscle group distribution (rolling 7-day count)
  const muscleGroupStats = useMemo(() => {
    const groups: Record<string, number> = {};
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    history.sessions
      .filter((s) => {
        if (s.status !== 'completed' && s.status !== 'stopped_early') return false;
        const sessionDate = new Date(s.completedAt || s.startedAt || s.workout.createdAt);
        return sessionDate >= sevenDaysAgo;
      })
      .forEach((session) => {
        session.workout.muscleGroupsTargeted.forEach((group) => {
          groups[group] = (groups[group] || 0) + 1;
        });
      });

    return Object.entries(groups)
      .sort((a, b) => b[1] - a[1]);
  }, [history.sessions]);

  // Focus areas distribution (rolling 7-day count)
  const focusAreaStats = useMemo(() => {
    const areas: Record<string, number> = {};
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    history.sessions
      .filter((s) => {
        if (s.status !== 'completed' && s.status !== 'stopped_early') return false;
        const sessionDate = new Date(s.completedAt || s.startedAt || s.workout.createdAt);
        return sessionDate >= sevenDaysAgo;
      })
      .forEach((session) => {
        session.workout.focusAreas?.forEach((area) => {
          areas[area] = (areas[area] || 0) + 1;
        });
      });

    return Object.entries(areas)
      .sort((a, b) => b[1] - a[1]);
  }, [history.sessions]);

  const handleOpenWeightModal = () => {
    setWeightNotice('');
    setShowWeightModal(true);
  };

  const handleOpenGoalWeightModal = () => {
    setNewGoalWeight(profile?.goalWeight?.toString() || '');
    setShowGoalWeightModal(true);
  };

  const handleSaveGoalWeight = () => {
    const goalWeight = parseFloat(newGoalWeight);
    if (!isNaN(goalWeight) && goalWeight > 0) {
      updateProfile({ goalWeight });
    } else if (newGoalWeight === '') {
      // Allow clearing goal weight
      updateProfile({ goalWeight: undefined });
    }
    setShowGoalWeightModal(false);
    setNewGoalWeight('');
  };

  const handlePrevMonth = () => {
    if (!currentMonth) return;
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    if (!currentMonth) return;
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1));
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Analytics</Text>

        {/* Monthly Overview */}
        <Card style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="calendar-outline" size={20} color={colors.primary} />
            <Text style={styles.sectionTitle}>Monthly Overview</Text>
          </View>

          <View style={styles.monthlyStatsGrid}>
            <View style={styles.monthlyStatItem}>
              <Text style={styles.monthlyStatValue}>{monthlyStats.workouts}</Text>
              <Text style={styles.monthlyStatLabel}>Workouts</Text>
            </View>
            <View style={styles.monthlyStatItem}>
              <Text style={styles.monthlyStatValue}>{monthlyStats.activeDays}</Text>
              <Text style={styles.monthlyStatLabel}>Active Days</Text>
            </View>
            <View style={styles.monthlyStatItem}>
              <Text style={styles.monthlyStatValue}>{monthlyStats.completionRate}%</Text>
              <Text style={styles.monthlyStatLabel}>Consistency</Text>
            </View>
            <View style={styles.monthlyStatItem}>
              <Text style={styles.monthlyStatValue}>{monthlyStats.avgRpe}</Text>
              <Text style={styles.monthlyStatLabel}>Avg RPE</Text>
            </View>
          </View>

          {currentMonth && (
            <CalendarWidget
              exerciseDays={exerciseDays}
              currentMonth={currentMonth}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
            />
          )}
        </Card>

        {/* Weekly Stats */}
        <Card style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="trending-up-outline" size={20} color={colors.accent} />
            <Text style={styles.sectionTitle}>This Week</Text>
          </View>

          <View style={styles.weeklyStats}>
            <View style={styles.weeklyStatRow}>
              <Text style={styles.weeklyStatLabel}>Workouts</Text>
              <Text style={styles.weeklyStatValue}>
                {weeklyData.days.reduce((a, b) => a + b, 0)}
              </Text>
            </View>
            <MiniBarChart
              data={weeklyData.days}
              maxValue={Math.max(...weeklyData.days, 1)}
              color={colors.primary}
            />
          </View>

          <View style={styles.weeklyStats}>
            <View style={styles.weeklyStatRow}>
              <Text style={styles.weeklyStatLabel}>Calories</Text>
              <Text style={styles.weeklyStatValue}>
                {weeklyData.calories.reduce((a, b) => a + b, 0)}
              </Text>
            </View>
            <MiniBarChart
              data={weeklyData.calories}
              maxValue={Math.max(...weeklyData.calories, 1)}
              color={colors.accent}
            />
          </View>

          <View style={styles.weeklyStats}>
            <View style={styles.weeklyStatRow}>
              <Text style={styles.weeklyStatLabel}>Minutes</Text>
              <Text style={styles.weeklyStatValue}>
                {weeklyData.minutes.reduce((a, b) => a + b, 0)}
              </Text>
            </View>
            <MiniBarChart
              data={weeklyData.minutes}
              maxValue={Math.max(...weeklyData.minutes, 1)}
              color={colors.success}
            />
          </View>
        </Card>

        {/* Weight Tracker */}
        <Card style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="scale-outline" size={20} color={colors.success} />
            <Text style={styles.sectionTitle}>Weight Tracker</Text>
            <TouchableOpacity
              style={styles.addButton}
              onPress={handleOpenWeightModal}
              accessibilityRole="button"
              accessibilityLabel="Log weight"
            >
              <Ionicons name="add" size={20} color={colors.primary} />
            </TouchableOpacity>
          </View>

          {!!weightNotice && <Text accessibilityLiveRegion="polite" style={styles.goalWeightHint}>{weightNotice}</Text>}
          <View style={styles.weightSummary}>
            <View style={styles.weightAvgContainer}>
              <Text style={styles.weightHeadlineValue}>
                {weeklyAverage === null ? '—' : `${weeklyAverage.toFixed(1)} ${weightUnit}`}
              </Text>
              <Text style={styles.weightAvgLabel}>7-day average · {sevenDay?.current.count ?? 0}/7 days</Text>
              {weeklyChange !== null && (
                <Text style={styles.weightAvgLabel}>
                  {weeklyChange > 0 ? '+' : ''}{weeklyChange.toFixed(1)} {weightUnit} vs prior 7 days
                </Text>
              )}
            </View>
            <View style={styles.weightCurrent}>
              <Text style={styles.weightLatestValue}>
                {currentWeight === null ? '—' : `${Number(currentWeight.toFixed(1))} ${weightUnit}`}
              </Text>
              <Text style={styles.weightCurrentLabel}>Latest weight</Text>
            </View>
          </View>

          {weightPhase && (
            <View style={styles.weightPhase}>
              <Text style={styles.weightAvgLabel}>{weightPhase.name}</Text>
              <Text style={styles.weightAvgValue}>{weightPhase.target}</Text>
              <Text style={styles.weightAvgLabel}>{weightPhase.detail}</Text>
            </View>
          )}

          <WeightGraph
            weightsByDay={weightsByDay}
            recentDates={sevenDay?.dates ?? []}
            showFullHistory={showFullWeightHistory}
            onToggleHistory={() => setShowFullWeightHistory(!showFullWeightHistory)}
            goalWeight={profile?.goalWeight}
            sevenDayAvg={weeklyAverage}
          />
          <TouchableOpacity style={styles.weightGoal} onPress={handleOpenGoalWeightModal} accessibilityRole="button">
            <Text style={styles.weightGoalLabel}>Personal goal</Text>
            <Text style={styles.weightGoalValue}>
              {profile?.goalWeight ? `${profile.goalWeight} ${weightUnit}` : 'Set goal'}
            </Text>
            <Ionicons name="pencil" size={14} color={colors.textMuted} />
          </TouchableOpacity>
          <Text accessibilityLiveRegion="polite" style={styles.goalWeightHint}>
            {weightConnection.status === 'saved' ? 'Synced with database' :
              weightConnection.status === 'unpaired' ? 'Link this device once to sync your weight history. Share this device code with your Circuit administrator.' :
              weightConnection.status === 'offline' ? 'Database unavailable. Circuit will retry automatically.' :
              weightConnection.status === 'saving' ? 'Syncing weigh-ins…' : 'Checking weight history…'}
          </Text>
          {weightConnection.status === 'unpaired' && <Text selectable style={styles.historyToggleText}>{weightConnection.code}</Text>}
        </Card>

        {/* Muscle Heat Map */}
        <Card style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="body-outline" size={20} color={colors.primaryLight} />
            <Text style={styles.sectionTitle}>Muscle Heat Map</Text>
          </View>
          <Text style={styles.sectionSubtitle}>Last 7 days</Text>

          <MuscleHeatMap stats={muscleGroupStats} />

          {muscleGroupStats.length > 0 && (
            <>
              <TouchableOpacity
                style={styles.breakdownToggle}
                onPress={() => setShowMuscleBreakdown(!showMuscleBreakdown)}
                activeOpacity={0.7}
              >
                <Text style={styles.breakdownToggleText}>
                  {showMuscleBreakdown ? 'Hide breakdown' : 'Full breakdown'}
                </Text>
                <Ionicons
                  name={showMuscleBreakdown ? 'chevron-up' : 'chevron-down'}
                  size={14}
                  color={colors.primary}
                />
              </TouchableOpacity>

              {showMuscleBreakdown && (
                <View style={styles.muscleGroupList}>
                  {muscleGroupStats.map(([group, count]) => {
                    const maxCount = muscleGroupStats[0][1];
                    const percentage = (count / maxCount) * 100;

                    return (
                      <View key={group} style={styles.muscleGroupItem}>
                        <View style={styles.muscleGroupHeader}>
                          <Text style={styles.muscleGroupName}>{group}</Text>
                          <Text style={styles.muscleGroupCount}>{count}x</Text>
                        </View>
                        <View style={styles.muscleGroupBarBg}>
                          <View
                            style={[
                              styles.muscleGroupBar,
                              { width: `${percentage}%` },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </>
          )}
        </Card>

        {/* Focus Areas Distribution */}
        {focusAreaStats.length > 0 && (
          <Card style={styles.section}>
            <View style={styles.sectionHeader}>
              <Ionicons name="fitness-outline" size={20} color={colors.accent} />
              <Text style={styles.sectionTitle}>Focus Areas</Text>
            </View>
            <Text style={styles.sectionSubtitle}>Last 7 days</Text>

            <View style={styles.muscleGroupList}>
              {focusAreaStats.map(([area, count]) => {
                const maxCount = focusAreaStats[0][1];
                const percentage = (count / maxCount) * 100;

                return (
                  <View key={area} style={styles.muscleGroupItem}>
                    <View style={styles.muscleGroupHeader}>
                      <Text style={styles.muscleGroupName}>{area}</Text>
                      <Text style={styles.muscleGroupCount}>{count}x</Text>
                    </View>
                    <View style={styles.muscleGroupBarBg}>
                      <View
                        style={[
                          styles.muscleGroupBar,
                          {
                            width: `${percentage}%`,
                            backgroundColor: colors.accent,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          </Card>
        )}

        {/* Lifetime Stats */}
        <Card style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="trophy-outline" size={20} color={colors.warning} />
            <Text style={styles.sectionTitle}>All Time</Text>
          </View>

          <View style={styles.lifetimeGrid}>
            <View style={styles.lifetimeItem}>
              <Text style={styles.lifetimeValue}>{history.totalWorkoutsCompleted}</Text>
              <Text style={styles.lifetimeLabel}>Total Workouts</Text>
            </View>
            <View style={styles.lifetimeItem}>
              <Text style={styles.lifetimeValue}>{history.totalMinutesWorked}</Text>
              <Text style={styles.lifetimeLabel}>Minutes</Text>
            </View>
            <View style={styles.lifetimeItem}>
              <Text style={styles.lifetimeValue}>{history.totalCaloriesBurned}</Text>
              <Text style={styles.lifetimeLabel}>Calories</Text>
            </View>
            <View style={styles.lifetimeItem}>
              <Text style={styles.lifetimeValue}>{history.streak.longest}</Text>
              <Text style={styles.lifetimeLabel}>Best Streak</Text>
            </View>
          </View>
        </Card>

        <View style={{ height: spacing.xxl }} />
      </ScrollView>

      {showWeightModal && (
        <WeightEntryModal onClose={() => setShowWeightModal(false)} onNotice={setWeightNotice} />
      )}

      {/* Goal Weight Modal */}
      <Modal
        visible={showGoalWeightModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowGoalWeightModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={weightModalStyles.keyboardAvoidingView}
        >
          <TouchableOpacity
            style={weightModalStyles.modalOverlay}
            activeOpacity={1}
            onPress={() => setShowGoalWeightModal(false)}
          >
            <TouchableOpacity activeOpacity={1} style={weightModalStyles.modalContent}>
              <Text style={weightModalStyles.modalTitle}>Goal Weight</Text>
              <Text style={styles.goalWeightHint}>
                Set a target weight to track your progress. Leave empty to remove your goal.
              </Text>

              <View style={weightModalStyles.weightInputContainer}>
                <TextInput
                  style={weightModalStyles.weightInput}
                  value={newGoalWeight}
                  onChangeText={setNewGoalWeight}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={colors.textMuted}
                  autoFocus
                />
                <Text style={weightModalStyles.weightInputUnit}>{weightUnit}</Text>
              </View>

              <View style={weightModalStyles.modalButtons}>
                <TouchableOpacity
                  style={weightModalStyles.modalButtonCancel}
                  onPress={() => {
                    setShowGoalWeightModal(false);
                    setNewGoalWeight('');
                  }}
                >
                  <Text style={weightModalStyles.modalButtonCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={weightModalStyles.modalButtonSave}
                  onPress={handleSaveGoalWeight}
                >
                  <Text style={weightModalStyles.modalButtonSaveText}>Save</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
  },
  title: {
    fontFamily: fonts.displayBlack,
    fontSize: 30,
    color: colors.text,
    textTransform: 'uppercase',
    letterSpacing: 2,
    marginBottom: spacing.lg,
  },
  section: {
    marginBottom: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontFamily: fonts.displaySemiBold,
    fontSize: typography.lg,
    color: colors.text,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    flex: 1,
  },
  sectionSubtitle: {
    fontSize: typography.xs,
    color: colors.textMuted,
    marginTop: -spacing.sm,
    marginBottom: spacing.md,
  },
  addButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primary + '20',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Monthly Overview
  monthlyStatsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  monthlyStatItem: {
    alignItems: 'center',
  },
  monthlyStatValue: {
    fontFamily: fonts.display,
    fontSize: 26,
    color: colors.text,
    letterSpacing: 0.5,
  },
  monthlyStatLabel: {
    fontSize: 10,
    fontWeight: typography.semibold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: 2,
  },

  // Calendar
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  calendarNav: {
    padding: spacing.xs,
  },
  calendarTitle: {
    fontSize: typography.base,
    fontWeight: typography.semibold,
    color: colors.text,
  },
  calendarDaysHeader: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: spacing.sm,
  },
  calendarDayHeader: {
    fontSize: typography.xs,
    color: colors.textMuted,
    fontWeight: typography.medium,
    width: 36,
    textAlign: 'center',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  calendarDayContainer: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    padding: 2,
  },
  calendarDay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.full,
  },
  calendarDayExercise: {
    backgroundColor: colors.success + '30',
  },
  calendarDayToday: {
    borderWidth: 2,
    borderColor: colors.primary,
  },
  calendarDayText: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  calendarDayTextToday: {
    color: colors.primary,
    fontWeight: typography.bold,
  },

  // Weekly Stats
  weeklyStats: {
    marginBottom: spacing.md,
  },
  weeklyStatRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  weeklyStatLabel: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  weeklyStatValue: {
    fontSize: typography.sm,
    fontWeight: typography.semibold,
    color: colors.text,
  },

  // Mini Chart
  miniChart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  barContainer: {
    alignItems: 'center',
  },
  bar: {
    borderRadius: borderRadius.xs,
    marginBottom: spacing.xs,
  },
  barLabel: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },

  // Weight Tracker
  weightSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  weightCurrent: {
    alignItems: 'flex-end',
  },
  weightHeadlineValue: {
    fontFamily: fonts.display,
    fontSize: 40,
    color: colors.text,
    letterSpacing: 0.5,
  },
  weightLatestValue: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    fontWeight: typography.semibold,
  },
  weightCurrentLabel: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },
  weightAvgContainer: {
    alignItems: 'flex-start',
  },
  weightAvgValue: {
    fontSize: typography.lg,
    fontWeight: typography.semibold,
    color: colors.text,
  },
  weightAvgLabel: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },
  weightPhase: {
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  weightGoal: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.primary + '15',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.primary + '30',
    borderStyle: 'dashed',
  },
  weightGoalValue: {
    fontSize: typography.base,
    fontWeight: typography.semibold,
    color: colors.primary,
  },
  weightGoalLabel: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },

  // Graph
  graphWrapper: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  yAxisLabels: {
    width: 36,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingRight: spacing.xs,
  },
  axisLabel: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },
  graphArea: {
    flex: 1,
    position: 'relative',
  },
  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: colors.border,
  },
  graphLine: {
    position: 'absolute',
    height: 2,
    backgroundColor: colors.success,
    transformOrigin: 'left center',
  },
  graphPoint: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.success,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  goalWeightLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  goalWeightDashes: {
    flex: 1,
    height: 2,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 1,
  },
  goalWeightLabel: {
    backgroundColor: colors.primary + '30',
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: borderRadius.xs,
    marginLeft: spacing.xs,
  },
  goalWeightLabelText: {
    fontSize: typography.xs,
    color: colors.primary,
    fontWeight: typography.medium,
  },
  trendLine: {
    position: 'absolute',
    height: 2,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: colors.accent,
    transformOrigin: 'left center',
  },
  trendLineFlatDashed: {
    flex: 1,
    height: 2,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: colors.accent,
  },
  avgWeightLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  avgWeightLabel: {
    position: 'absolute',
    backgroundColor: colors.accent + '30',
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: borderRadius.xs,
  },
  avgWeightLabelText: {
    fontSize: typography.xs,
    color: colors.accent,
    fontWeight: typography.medium,
  },
  xAxisLabels: {
    flexDirection: 'row',
    marginTop: spacing.xs,
  },
  xAxisLabelContainer: {
    flex: 1,
    alignItems: 'center',
  },
  xAxisLabel: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },
  historyToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  historyToggleText: {
    fontSize: typography.sm,
    color: colors.primary,
    fontWeight: typography.medium,
  },
  emptyGraph: {
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyGraphText: {
    fontSize: typography.sm,
    color: colors.textMuted,
  },
  emptyGraphSubtext: {
    fontSize: typography.xs,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },

  // Muscle Groups
  breakdownToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  breakdownToggleText: {
    fontSize: typography.sm,
    color: colors.primary,
    fontWeight: typography.medium,
  },
  muscleGroupList: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  muscleGroupItem: {
    gap: spacing.xs,
  },
  muscleGroupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  muscleGroupName: {
    fontSize: typography.sm,
    color: colors.text,
    textTransform: 'capitalize',
  },
  muscleGroupCount: {
    fontSize: typography.sm,
    color: colors.textMuted,
  },
  muscleGroupBarBg: {
    height: 6,
    backgroundColor: colors.surfaceLight,
    borderRadius: 3,
    overflow: 'hidden',
  },
  muscleGroupBar: {
    height: '100%',
    backgroundColor: colors.primaryLight,
    borderRadius: 3,
  },

  // Lifetime Stats
  lifetimeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  lifetimeItem: {
    width: '50%',
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  lifetimeValue: {
    fontFamily: fonts.display,
    fontSize: 32,
    color: colors.primaryLight,
    letterSpacing: 0.5,
  },
  lifetimeLabel: {
    fontSize: 11,
    fontWeight: typography.semibold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginTop: 2,
  },

  goalWeightHint: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.lg,
    lineHeight: 20,
  },
});
