/**
 * 省市区三级行政区划(表单 region 字段用)。
 * 数据来自 china-division 包 pca-code.json(31省/342市/2978区县),
 * 动态 import 懒加载,不打进主包。
 */
export interface RegionNode {
  code: string
  name: string
  children?: RegionNode[]
}

let cache: RegionNode[] | null = null

export async function loadRegionTree(): Promise<RegionNode[]> {
  if (cache) return cache
  const mod = await import('china-division/dist/pca-code.json')
  cache = mod.default as RegionNode[]
  return cache
}
