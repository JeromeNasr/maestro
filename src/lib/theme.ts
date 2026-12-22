import type { SectionId } from '@/orchestra/sections'

/** Colours for canvases and SVG (the same values as tailwind.config.js). Each family of the orchestra has one colour, everywhere. */
export const VELVET = '#3a0a1e'
export const VELVET_DEEP = '#2b0615'
export const PAPER = '#fff1ec'
export const PAPER_DIM = '#e9c6c6'
export const BRASS = '#ffc83d'
export const FAMILY_COLOR: Record<SectionId, string> = { strings: '#ff9a4d', woodwinds: '#7cc6e8', brass: '#ffc83d', percussion: '#f7a8c9' }
/** The same colours resting: mixed into the velvet, flat, so nothing has to be blended while drawing. */
export const FAMILY_REST: Record<SectionId, string> = { strings: '#75352d', woodwinds: '#4e4257', brass: '#754328', percussion: '#734152' }
