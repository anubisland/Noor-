import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import AyahGroupCard from '../../components/asbab/AyahGroupCard';
import BookSectionScreen, { BookSectionConfig } from '../../components/books/BookSectionScreen';
import { placesLabel } from '../../services/arabicLabels';
import { AsbabGroup, SURAHS_WITH_ASBAB, TOTAL_ASBAB_GROUPS, getAsbabGroups } from '../../services/asbabBooks';

const ASBAB_SECTION: BookSectionConfig<AsbabGroup> = {
  title: 'أسباب النزول',
  surahs: SURAHS_WITH_ASBAB,
  total: TOTAL_ASBAB_GROUPS,
  getItems: getAsbabGroups,
  keyOf: (g, i) => `${g.ayahs.join('-')}-${i}`,
  renderItem: (surahId, group) => <AyahGroupCard surahId={surahId} group={group} />,
  emptyText: 'لم يذكر الواحدي ولا السيوطي سببَ نزولٍ لآيات هذه السورة',
  pickerCountLabel: (n) => `${placesLabel(n)} في كتب أسباب النزول`,
  pickerEmptyLabel: 'لا يوجد فيها سبب نزول في الكتابين',
};

export default function AsbabNuzulScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BookSectionScreen config={ASBAB_SECTION} initialSurahId={parseInt(id || '0', 10)} />;
}
