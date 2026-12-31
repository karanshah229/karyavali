import type { Translation } from '@/i18n/catalog';

import type { MediaEditStrings } from './strings';

export const fr: Translation<MediaEditStrings> = {
  title: 'Photo',
  counter: '{n} sur {m}',
  close: 'Fermer',
  undo: 'Annuler la modification',
  redo: 'Rétablir',
  remove: 'Retirer la photo',
  tools: 'Outils',
  crop: 'Recadrer',
  gif: 'Les GIF ne peuvent pas être modifiés.',
  unreadable: "Impossible d'afficher cette photo.",
  loading: 'Chargement de la photo',
  photo: 'Photo {n} sur {m}',
  photoEdited: 'Photo {n} sur {m}, modifiée',
  more: "Ajouter d'autres photos",
  add: 'Ajouter',
  addMany: 'Ajouter {n}',
  done: 'OK',
  rotate: 'Pivoter',
  free: 'Libre',
  original: 'Original',
  square: 'Carré',
  frame: 'Cadre de recadrage',
  sides: { left: 'Gauche', top: 'Haut', right: 'Droite', bottom: 'Bas' },
  sideCut: '{side} {n} %',
  cutMore: {
    left: 'Couper plus à gauche',
    top: 'Couper plus en haut',
    right: 'Couper plus à droite',
    bottom: 'Couper plus en bas',
  },
  cutLess: {
    left: 'Couper moins à gauche',
    top: 'Couper moins en haut',
    right: 'Couper moins à droite',
    bottom: 'Couper moins en bas',
  },
  discard: {
    title: 'Abandonner les modifications ?',
    body: 'Rien ne sera ajouté.',
    confirm: 'Abandonner',
    cancel: 'Continuer',
  },
  removeEdited: {
    title: 'Retirer cette photo ?',
    body: 'Vos modifications seront perdues.',
    confirm: 'Retirer',
    cancel: 'Annuler',
  },
};
