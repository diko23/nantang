const paths = {
  help: <><circle cx="12" cy="12" r="9" /><path d="M9 9a3 3 0 1 1 4.6 2.5Q12 12.5 12 14m0 3v.1" /></>,
  bot: <><rect x="3" y="7" width="18" height="14" rx="4" /><path d="M12 7V3m-2 0h4M8 13v2m8-2v2" strokeWidth="2.4" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 6 0 0 1 16 0" /></>,
  history: <path d="M3 10a9 9 0 1 1 2 8M3 5v5h5m4-3v6l4 2" />,
  play: <path fill="currentColor" d="M6 4q0-2 2-1l13 8q1 1 0 2L8 21q-2 1-2-1Z" stroke="none" />,
  flag: <path d="M5 21V4q4-3 8-1t7 0v11q-3 2-7 0t-8 1" />,
  new: <path d="M12 4v16M4 12h16" />,
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
