import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ensureWeightHistoryLoaded, flushWeightStorage, useWeightStore } from '@/stores/useWeightStore';
import { mirrorWeightToProfile, useUserStore } from '@/stores/useUserStore';
import { borderRadius, colors, fonts, spacing, typography } from '@/theme';
import type { WeightEntry } from '@/types/workout';
import { uuid } from '@/utils/uuid';
import { localWeightDate, weightDay } from '@/utils/weightTrend';

interface WeightEntryModalProps {
  todayOnly?: boolean;
  onClose: () => void;
  onNotice?: (notice: string) => void;
  onSaveFailed?: () => void;
  onSaved?: () => void;
}

function dateLabel(date: Date) {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const day = localWeightDate(date);
  if (day === localWeightDate(today)) return 'Today';
  if (day === localWeightDate(yesterday)) return 'Yesterday';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function WeightEntryModal({ todayOnly, onClose, onNotice, onSaveFailed, onSaved }: WeightEntryModalProps) {
  const weightUnit = useUserStore(state => state.profile?.weightUnit) ?? 'lbs';
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const entries = useWeightStore(state => showDatePicker ? state.entries : undefined);
  const [newWeight, setNewWeight] = useState('');
  const [existingEntry, setExistingEntry] = useState<WeightEntry>();
  const [weightError, setWeightError] = useState('');
  const [weightBusy, setWeightBusy] = useState(false);
  const writingWeight = useRef(false);
  const close = () => { if (!writingWeight.current) onClose(); };

  const save = async () => {
    if (writingWeight.current) return;
    const weight = Number(newWeight.trim());
    if (!Number.isFinite(weight) || weight <= 0 || weight >= 100000) {
      setWeightError('Enter a weight greater than zero and below 100,000.');
      return;
    }
    writingWeight.current = true;
    setWeightBusy(true);
    setWeightError('');
    let attempted: WeightEntry | undefined;
    try {
      await ensureWeightHistoryLoaded();
      const { addEntry, getEntryForDate } = useWeightStore.getState();
      const existing = getEntryForDate(selectedDate);
      if (existing && (!existingEntry || existing.id !== existingEntry.id || existing.weight !== existingEntry.weight ||
        existing.unit !== existingEntry.unit || existing.date !== existingEntry.date)) {
        setExistingEntry(existing);
        setShowDatePicker(false);
        return;
      }
      attempted = {
        id: existing?.id ?? uuid(),
        date: selectedDate.toISOString(),
        localDate: localWeightDate(selectedDate),
        weight,
        unit: weightUnit,
      };
      addEntry(attempted);
      await flushWeightStorage();
      let notice = 'Weight saved on this device.';
      if (localWeightDate(selectedDate) === localWeightDate(new Date())) {
        try { await mirrorWeightToProfile(weight); }
        catch { notice = 'Weigh-in saved. Your profile weight could not be updated.'; }
      }
      onNotice?.(notice);
      onSaved?.();
      onClose();
    } catch {
      onNotice?.('Weight save could not be confirmed.');
      onSaveFailed?.();
      setWeightError('Could not save on this device. Keep this form open and try again.');
      if (attempted) setExistingEntry(attempted);
    } finally {
      writingWeight.current = false;
      setWeightBusy(false);
    }
  };

  const recentDates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - index);
    return date;
  });

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={close}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardAvoidingView}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={close}
        >
          <TouchableOpacity activeOpacity={1} style={styles.modalContent}>
            <Text style={styles.modalTitle}>{todayOnly ? 'Log today’s weight' : 'Log Weight'}</Text>

            {!todayOnly && (
              <>
                <TouchableOpacity
                  style={styles.dateSelector}
                  accessibilityRole="button"
                  accessibilityLabel={dateLabel(selectedDate)}
                  disabled={weightBusy}
                  onPress={() => setShowDatePicker(!showDatePicker)}
                >
                  <Ionicons name="calendar-outline" size={18} color={colors.primary} />
                  <Text style={styles.dateSelectorText}>{dateLabel(selectedDate)}</Text>
                  <Ionicons
                    name={showDatePicker ? 'chevron-up' : 'chevron-down'}
                    size={16}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
                {showDatePicker && (
                  <View style={styles.datePickerContainer}>
                    {recentDates.map(date => {
                      const dateStr = localWeightDate(date);
                      const isSelected = localWeightDate(selectedDate) === dateStr;
                      const entry = entries?.find(item => weightDay(item) === dateStr);
                      return (
                        <TouchableOpacity
                          key={dateStr}
                          style={[styles.dateOption, isSelected && styles.dateOptionSelected]}
                          accessibilityRole="button"
                          onPress={() => {
                            setSelectedDate(date);
                            setShowDatePicker(false);
                            setExistingEntry(undefined);
                            setWeightError('');
                          }}
                        >
                          <Text style={[styles.dateOptionText, isSelected && styles.dateOptionTextSelected]}>
                            {dateLabel(date)}
                          </Text>
                          {entry && <Text style={styles.dateOptionWeight}>{entry.weight} {entry.unit}</Text>}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </>
            )}
            <View style={styles.weightInputContainer}>
              <TextInput
                style={styles.weightInput}
                value={newWeight}
                editable={!weightBusy}
                onChangeText={(text) => {
                  setWeightError('');
                  setNewWeight(text);
                  setExistingEntry(undefined);
                }}
                accessibilityLabel="Weight"
                keyboardType="decimal-pad"
                onSubmitEditing={save}
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                autoFocus
              />
              <Text style={styles.weightInputUnit}>{weightUnit}</Text>
            </View>

            {!!weightError && <Text accessibilityRole="alert" style={styles.overwriteWarningText}>{weightError}</Text>}
            {!weightError && existingEntry && (
              <View style={styles.overwriteWarning}>
                <Ionicons name="warning" size={18} color={colors.warning} />
                <Text style={styles.overwriteWarningText}>
                  You already logged {existingEntry.weight} {existingEntry.unit} for {dateLabel(selectedDate).toLowerCase()}. Save to replace it.
                </Text>
              </View>
            )}

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.modalButtonCancel}
                onPress={close}
                accessibilityRole="button"
                disabled={weightBusy}
              >
                <Text style={styles.modalButtonCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalButtonSave}
                onPress={save}
                accessibilityRole="button"
                disabled={weightBusy}
              >
                <Text style={styles.modalButtonSaveText}>
                  {weightBusy ? 'Saving…' : weightError ? 'Try again' : existingEntry ? 'Replace' : 'Save'}
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  keyboardAvoidingView: {
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    borderColor: colors.hairline,
    padding: spacing.xl,
    width: '100%',
    maxWidth: 320,
  },
  modalTitle: {
    fontFamily: fonts.displaySemiBold,
    fontSize: typography.xl,
    color: colors.text,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginBottom: spacing.lg,
    textAlign: 'center',
  },
  dateSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  dateSelectorText: {
    fontSize: typography.base,
    color: colors.primary,
    fontWeight: typography.medium,
  },
  datePickerContainer: {
    backgroundColor: colors.background,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
    overflow: 'hidden',
  },
  dateOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  dateOptionSelected: {
    backgroundColor: colors.primary + '20',
  },
  dateOptionText: {
    fontSize: typography.sm,
    color: colors.text,
  },
  dateOptionTextSelected: {
    color: colors.primary,
    fontWeight: typography.semibold,
  },
  dateOptionWeight: {
    fontSize: typography.sm,
    color: colors.textMuted,
  },
  weightInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderRadius: borderRadius.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.xl,
    gap: spacing.sm,
  },
  weightInput: {
    fontFamily: fonts.display,
    fontSize: 36,
    color: colors.text,
    textAlign: 'right',
    minWidth: 80,
    padding: 0,
  },
  weightInputUnit: {
    fontSize: typography.xl,
    color: colors.textMuted,
    fontWeight: typography.medium,
  },
  overwriteWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.warning + '20',
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  overwriteWarningText: {
    flex: 1,
    fontSize: typography.sm,
    color: colors.warning,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  modalButtonCancel: {
    flex: 1,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceLight,
    alignItems: 'center',
  },
  modalButtonCancelText: {
    fontSize: typography.base,
    color: colors.textSecondary,
    fontWeight: typography.medium,
  },
  modalButtonSave: {
    flex: 1,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  modalButtonSaveText: {
    fontSize: typography.base,
    color: colors.text,
    fontWeight: typography.semibold,
  },
});

export { styles as weightModalStyles };
