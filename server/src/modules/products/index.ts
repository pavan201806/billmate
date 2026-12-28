export {
  createCategoriesRouter,
  createProductsRouter,
  type ProductsRouterDeps,
} from './products.routes';
export { createProductsService, type ProductsService } from './products.service';
export {
  mongooseProductsRepository,
  type CategoryRecord,
  type PaginatedProductsResult,
  type ProductCategoryDTO,
  type ProductDTO,
  type ProductRecord,
  type ProductSummaryCounts,
  type ProductsRepository,
} from './products.repository';
