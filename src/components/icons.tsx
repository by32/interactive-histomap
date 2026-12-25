// The app's icons, drawn on a 20px grid with one stroke weight.
import type { ReactNode } from 'react'

const Line = ({ children, size = 20 }: { children: ReactNode; size?: number }) => (
  <svg
    className="icon"
    width={size}
    height={size}
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
)
const Solid = ({ children }: { children: ReactNode }) => (
  <svg className="icon" width={20} height={20} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    {children}
  </svg>
)

export const PlayIcon = () => <Solid><path d="M6.4 4.1c0-.9 1-1.4 1.7-.9l8 5.9c.6.5.6 1.4 0 1.8l-8 5.9c-.7.5-1.7 0-1.7-.9z" /></Solid>
export const PauseIcon = () => <Solid><rect x="5" y="3.5" width="3.6" height="13" rx="1.1" /><rect x="11.4" y="3.5" width="3.6" height="13" rx="1.1" /></Solid>
export const PreviousIcon = () => <Line><path d="M12.5 4.5 7 10l5.5 5.5" /></Line>
export const NextIcon = () => <Line><path d="M7.5 4.5 13 10l-5.5 5.5" /></Line>
export const PlusIcon = () => <Line><path d="M10 4.5v11M4.5 10h11" /></Line>
export const MinusIcon = () => <Line><path d="M4.5 10h11" /></Line>
export const CloseIcon = () => <Line><path d="m5.5 5.5 9 9m0-9-9 9" /></Line>
export const SearchIcon = () => <Line><circle cx="8.8" cy="8.8" r="5" /><path d="m12.6 12.6 3.9 3.9" /></Line>
export const MenuIcon = () => <Line><path d="M3.5 6h13M3.5 10h13M3.5 14h13" /></Line>
export const OptionsIcon = () => <Line><path d="M3.5 6.5h7M14.5 6.5h2M3.5 13.5h2M9.5 13.5h7" /><circle cx="12.5" cy="6.5" r="2" /><circle cx="7.5" cy="13.5" r="2" /></Line>
export const ExternalIcon = () => <Line size={16}><path d="M7 4.5H4.5v11h11V13M11 4.5h4.5V9M15 5l-6 6" /></Line>
export const PosterIcon = () => <Line><path d="M10 3.5v8.5m0 0 3.5-3.5M10 12 6.5 8.5M3.5 13v3.5h13V13" /></Line>
export const InfoIcon = () => <Line><circle cx="10" cy="10" r="6.7" /><path d="M10 9.4v3.8M10 6.7v.1" /></Line>
export const WalkIcon = () => <Line><path d="M10 2.8 16.5 6.4v7.2L10 17.2 3.5 13.6V6.4zM10 10v7.2M10 10l6.5-3.6M10 10 3.5 6.4" /></Line>
export const CityIcon = () => <Line><circle cx="10" cy="10" r="6.2" /><circle cx="10" cy="10" r="1.9" fill="currentColor" stroke="none" /></Line>
export const BattleIcon = ({ size }: { size?: number }) => <Line size={size}><path d="m4 4 9.6 9.6M16 4l-9.6 9.6M11.3 15.2l3.9-3.9M4.8 11.3l3.9 3.9M14 14l2.2 2.2M6 14l-2.2 2.2" /></Line>
export const EditIcon = () => <Line size={18}><path d="m12.6 4.2 3.2 3.2M4 16l.8-3.6 8.6-8.6a1.4 1.4 0 0 1 2 0l.8.8a1.4 1.4 0 0 1 0 2L7.6 15.2z" /></Line>
export const TraceIcon = () => <Line size={18}><path d="M3.5 7V3.5H7M13 3.5h3.5V7M16.5 13v3.5H13M7 16.5H3.5V13" /><circle cx="10" cy="10" r="2.4" /></Line>
