// M4 templates (ux-spec 12B.15–12B.17): J22/J23 inside J2, J24 Save as template.
export { SaveTemplateSheet, type SaveTemplateSheetProps } from './components/save-template-sheet';
export { TemplatesPage } from './components/templates-page';
export { TemplatePreview, fieldTypeIcon } from './components/template-preview';
export {
  createProjectFromTemplate,
  deleteTemplate,
  renameTemplate,
  saveProjectTemplate,
  useMyTemplates,
  type SavedTemplate,
} from './data/templates';
export {
  applyTemplateLook,
  builtInEntries,
  templateFootnote,
  type ChosenTemplate,
  type TemplateEntry,
} from './domain/templates';
export { TS as TemplateStrings } from './strings';
