export const CATEGORIES = [
  'ingles',
  'aws',
  'materias',
  'general',
  'movil',
  'visualizacion-datos',
  'innovacion-emprendimiento',
  'probabilidad',
  'ecuaciones',
  'distribuidos',
  'ingles-universidad',
] as const

export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABELS: Record<Category, string> = {
  ingles: 'Inglés',
  aws: 'AWS',
  materias: 'Materias',
  general: 'General',
  movil: 'Móvil',
  'visualizacion-datos': 'Visualización de Datos',
  'innovacion-emprendimiento': 'Innovación y Emprendimiento',
  probabilidad: 'Probabilidad',
  ecuaciones: 'Ecuaciones',
  distribuidos: 'Distribuidos',
  'ingles-universidad': 'Inglés Universidad',
}

export interface Doc {
  id: string
  user_id: string
  title: string
  category: Category
  storage_path: string
  created_at: string
  updated_at: string
  scroll_position: number | null
}
