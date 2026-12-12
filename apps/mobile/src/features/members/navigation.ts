import type { Href } from 'expo-router';

/** J12 Members and its pages, inside the Projects tab (strings: typed routes regenerate in Metro). */
export function membersHref(projectId: string, page?: 'history' | 'transfer'): Href {
  const base = `/project/${encodeURIComponent(projectId)}/members`;
  return (page ? `${base}/${page}` : base) as Href;
}

/** J12 Members opening Add people once (the last-member Leave alert's "Add member", F-7b). */
export function membersAddHref(projectId: string): Href {
  return `/project/${encodeURIComponent(projectId)}/members?add=1` as Href;
}
