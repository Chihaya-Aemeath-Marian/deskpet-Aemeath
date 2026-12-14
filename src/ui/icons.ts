const paths = {
  talk: 'M20 14a4 4 0 0 1-4 4H9l-5 3v-4a4 4 0 0 1-1-3V8a4 4 0 0 1 4-4h9a4 4 0 0 1 4 4Z M8 10h8M8 13h4',
  expr: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M9 10v1m6-1v1m-6 3q3 4 6 0',
  history: 'M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v5l4 2',
  view: 'M3 8V4h4m10 0h4v4m0 8v4h-4M7 20H3v-4M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0M7 17q5-6 10 0',
  eye: 'M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  eyeOff: 'M3 3l18 18M9 5q7-2 13 7l-3 4M5 8l-3 4q6 9 14 6M10 10a3 3 0 0 0 4 4',
  settings: 'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  more: 'M5 12h.6m6 0h.6m6 0h.6',
  mic: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v3'
};
export function icon(name: keyof typeof paths) {
  return `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'more' ? 3 : 1.7}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
