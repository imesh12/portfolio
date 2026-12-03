export type IconName = 'reset' | 'cube' | 'hand' | 'debug'
export function Icon({ name }: { name: IconName }) {
  const paths = {
    reset: <><path d="M3.5 10a8 8 0 1 1 1.6 7.2"/><path d="M3.5 4.5V10H9"/></>,
    cube: <><path d="m12 2 9 5v10l-9 5-9-5V7z"/><path d="m3 7 9 5 9-5m-9 5v10"/></>,
    hand: <path d="M9 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-3a1.5 1.5 0 0 1 3 0v6c0 4-2.4 7-6.5 7H13c-2.3 0-4.2-1.5-5.8-3.6l-4.4-5.6a1.7 1.7 0 0 1 2.4-2.3L9 14z"/>,
    debug: <><path d="m12 2 8.7 5v10L12 22l-8.7-5V7zM3.3 7 12 12l8.7-5M12 12v10"/><path strokeDasharray="2 3" d="M12 2v10l-8.7 5M12 12l8.7 5"/></>
  }
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}