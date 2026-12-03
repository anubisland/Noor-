import React from 'react';
import BookSectionScreen, { BookSectionConfig } from '../../components/books/BookSectionScreen';
import MutashabihCard from '../../components/mutashabihat/MutashabihCard';
import { placesLabel } from '../../services/arabicLabels';
import {
  MutashabihCard as CardData,
  SURAHS_WITH_MUTASHABIHAT,
  TOTAL_MUTASHABIH_CARDS,
  getMutashabihCards,
} from '../../services/mutashabihatBooks';

const MUTASHABIHAT_SECTION: BookSectionConfig<CardData> = {
  title: 'المتشابهات',
  surahs: SURAHS_WITH_MUTASHABIHAT,
  total: TOTAL_MUTASHABIH_CARDS,
  getItems: getMutashabihCards,
  keyOf: (c) => String(c.ayah),
  renderItem: (surahId, card) => <MutashabihCard surahId={surahId} card={card} />,
  emptyText: 'لم يذكر الكرماني ولا ابن جماعة متشابهًا في هذه السورة',
  pickerCountLabel: (n) => `${placesLabel(n)} في كتب المتشابه`,
  pickerEmptyLabel: 'لا يوجد فيها متشابه في الكتابين',
};

export default function MutashabihatScreen() {
  return <BookSectionScreen config={MUTASHABIHAT_SECTION} />;
}
