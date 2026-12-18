import { describe, expect, test } from 'bun:test'
import { DEFAULT_CATEGORY_COLOR, categoryColor, categoryTint } from '../src/lib/category-color'

describe('category colour', () => {
  test('uses the colour stored on the category', () => {
    expect(categoryColor('#f97316')).toBe('#f97316')
    expect(categoryTint('#f97316')).toBe('#f973161f')
  })

  test('falls back to the shared default when a category has no colour', () => {
    expect(categoryColor(undefined)).toBe(DEFAULT_CATEGORY_COLOR)
    expect(categoryColor(null)).toBe(DEFAULT_CATEGORY_COLOR)
    expect(categoryTint(undefined)).toBe(`${DEFAULT_CATEGORY_COLOR}1f`)
  })
})
