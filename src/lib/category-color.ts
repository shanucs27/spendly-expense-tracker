export const DEFAULT_CATEGORY_COLOR = '#64748b'

export function categoryColor(color?: string | null) {
  return color ?? DEFAULT_CATEGORY_COLOR
}

export function categoryTint(color?: string | null) {
  return `${categoryColor(color)}1f`
}
