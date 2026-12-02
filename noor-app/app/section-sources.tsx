import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { Fonts, Spacing, BorderRadius, Shadows, rtlRow, rtlAlign, rtlText } from '../constants/theme';
import Header from '../components/ui/Header';
import { SECTION_SOURCES } from '../constants/sectionSources';

export default function SectionSourcesScreen() {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={Platform.OS === 'ios' ? 'dark-content' : 'light-content'} backgroundColor={colors.primary} />
      <Header
        title="مصادر وتوثيق الأقسام"
        subtitle="توضيح المصدر، طريقة الاعتماد، وحدود التوثيق لكل قسم"
        showBack
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.introCard, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}>
          <Ionicons name="information-circle-outline" size={24} color={colors.primary} />
          <Text style={[styles.introText, { color: colors.text }]}>
            هذا القسم يوضح مصادر التطبيق قسمًا قسمًا، مع بيان ما تم التحقق منه رقميًا، وما يحتاج مراجعة علمية متخصصة.
          </Text>
        </View>

        {SECTION_SOURCES.map((item) => {
          const isExpanded = expanded === item.section;
          return (
            <TouchableOpacity
              key={item.section}
              activeOpacity={0.85}
              onPress={() => setExpanded(isExpanded ? null : item.section)}
              style={[
                styles.sourceItem,
                { backgroundColor: colors.surface, borderColor: colors.borderLight },
                Shadows.sm,
              ]}
            >
              <View style={styles.sourceHeader}>
                <View style={[styles.sourceIcon, { backgroundColor: colors.primaryLight }]}>
                  <Ionicons name={item.icon} size={20} color={colors.primary} />
                </View>
                <View style={styles.sourceHeaderBody}>
                  <Text style={[styles.sourceSection, { color: colors.text }]}>{item.section}</Text>
                  <Text style={[styles.sourceSummary, { color: colors.textSecondary }]} numberOfLines={isExpanded ? undefined : 2}>
                    {item.sources[0]}
                  </Text>
                </View>
                <Ionicons
                  name={isExpanded ? 'chevron-up' : 'chevron-down'}
                  size={22}
                  color={colors.textLight}
                />
              </View>

              {isExpanded && (
                <View style={styles.sourceBody}>
                  <Text style={[styles.bodyLabel, { color: colors.primary }]}>المصادر</Text>
                  {item.sources.map((source, i) => (
                    <Text key={`source-${i}`} style={[styles.sourceLine, { color: colors.textSecondary }]}>
                      • {source}
                    </Text>
                  ))}

                  {item.notes?.length ? (
                    <View style={[styles.notesBox, { backgroundColor: colors.surfaceVariant, borderColor: colors.border }]}>
                      <Text style={[styles.notesTitle, { color: colors.primary }]}>التوثيق وحدود الاعتماد</Text>
                      {item.notes.map((note, i) => (
                        <Text key={`note-${i}`} style={[styles.noteLine, { color: colors.textSecondary }]}>
                          {i + 1}. {note}
                        </Text>
                      ))}
                    </View>
                  ) : null}
                </View>
              )}
            </TouchableOpacity>
          );
        })}

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    paddingTop: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  introCard: {
    flexDirection: rtlRow,
    alignItems: 'flex-start',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    marginBottom: Spacing.lg,
  },
  introText: {
    flex: 1,
    fontSize: Fonts.sizes.md,
    fontWeight: '800',
    lineHeight: 24,
    textAlign: rtlText,
    writingDirection: 'rtl',
  },
  sourceItem: {
    marginBottom: Spacing.md,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
  },
  sourceHeader: {
    flexDirection: rtlRow,
    alignItems: 'center',
    gap: Spacing.md,
  },
  sourceIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceHeaderBody: {
    flex: 1,
    alignItems: rtlAlign,
    gap: 2,
  },
  sourceSection: {
    fontSize: Fonts.sizes.lg,
    fontWeight: '900',
    textAlign: rtlText,
    writingDirection: 'rtl',
    width: '100%',
  },
  sourceSummary: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 21,
    textAlign: rtlText,
    writingDirection: 'rtl',
    width: '100%',
  },
  sourceBody: {
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  bodyLabel: {
    fontSize: Fonts.sizes.md,
    fontWeight: '900',
    marginBottom: Spacing.sm,
    textAlign: rtlText,
    writingDirection: 'rtl',
    width: '100%',
  },
  sourceLine: {
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 23,
    textAlign: rtlText,
    writingDirection: 'rtl',
    marginTop: 2,
  },
  notesBox: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  notesTitle: {
    fontSize: Fonts.sizes.md,
    fontWeight: '900',
    marginBottom: Spacing.sm,
    textAlign: rtlText,
    writingDirection: 'rtl',
    width: '100%',
  },
  noteLine: {
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 23,
    textAlign: rtlText,
    writingDirection: 'rtl',
    marginTop: 2,
  },
});
