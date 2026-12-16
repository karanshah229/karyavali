import { useIsFocused } from 'expo-router';
import * as React from 'react';

const APP = 'Karyavali';

/** "{title} · Karyavali" while this screen is the one in front. */
export function useDocumentTitle(title: string | null | undefined): void {
  const focused = useIsFocused();
  const text = title?.trim();
  React.useEffect(() => {
    if (focused && text) document.title = `${text} · ${APP}`;
  }, [focused, text]);
}

function TitledScreen({ title, children }: { title?: string; children?: React.ReactNode }) {
  useDocumentTitle(title);
  return children;
}

export function titledScreenLayout({
  options,
  children,
}: {
  options: { title?: string };
  children: React.ReactElement;
}): React.ReactElement {
  return React.createElement(TitledScreen, { title: options.title }, children);
}
