import * as React from 'react';

import {
  DEFAULT_SHARE_TEMPLATE_ID,
  fallbackShareTemplate,
  shareTemplateUseAt,
  type ShareTemplateTarget,
} from '@karyavali/shared';

import { ActionSheet } from '@/components/ui/action-sheet';
import { TestIds } from '@/constants/test-ids';
import { setShareTemplateUse, type ShareTemplateUseDoc } from '@/data/share-templates';
import { fmt } from '@/i18n';

import { optionById, type TemplateOption } from '../domain/templates';
import { STS } from '../strings';

type Props = {
  open: boolean;
  onClose(): void;
  target: ShareTemplateTarget | null;
  title?: string;
  options: readonly TemplateOption[];
  uses: readonly ShareTemplateUseDoc[];
};

/** What a place shows: its own template, or "Default ({name})" when nothing is set there. */
export function templateAt(
  target: ShareTemplateTarget,
  options: readonly TemplateOption[],
  uses: readonly ShareTemplateUseDoc[],
): { id: string; label: string; own: boolean } {
  const exists = (id: string) => options.some((o) => o.id === id);
  const use = shareTemplateUseAt(uses, target);
  if (use && exists(use.templateId))
    return { id: use.templateId, label: optionById(options, use.templateId).name, own: true };
  const fallback = fallbackShareTemplate(uses, target, exists);
  const name = optionById(options, fallback.templateId).name;
  return {
    id: fallback.templateId,
    label: target.scope === 'global' ? name : fmt(STS.defaultOption, { name }),
    own: false,
  };
}

/**
 * Choose the template for one place (Settings default, a project, a status). Places other than
 * the global default offer "Default ({name})", which removes the choice there.
 */
export function TemplatePickerSheet({ open, onClose, target, title, options, uses }: Props) {
  if (!target) return null;
  const current = templateAt(target, options, uses);
  const global = target.scope === 'global';
  const actions = [
    ...(global
      ? []
      : [
          {
            key: 'default',
            label: fmt(STS.defaultOption, { name: defaultName(target, options, uses) }),
            checked: !current.own,
            testID: TestIds.shareTemplates.pickerDefault,
            onPress: () => setShareTemplateUse(target, null),
          },
        ]),
    ...options.map((o) => ({
      key: o.id,
      label: o.name,
      detail: o.builtin ? STS.builtIn : undefined,
      checked: global ? current.id === o.id : current.own && current.id === o.id,
      testID: TestIds.shareTemplates.pickerOption(o.id),
      onPress: () =>
        setShareTemplateUse(target, global && o.id === DEFAULT_SHARE_TEMPLATE_ID ? null : o.id),
    })),
  ];
  return (
    <ActionSheet
      open={open}
      onClose={onClose}
      title={title ?? STS.pickerTitle}
      message={STS.personalFootnote}
      actions={actions}
    />
  );
}

function defaultName(
  target: ShareTemplateTarget,
  options: readonly TemplateOption[],
  uses: readonly ShareTemplateUseDoc[],
): string {
  const exists = (id: string) => options.some((o) => o.id === id);
  return optionById(options, fallbackShareTemplate(uses, target, exists).templateId).name;
}
