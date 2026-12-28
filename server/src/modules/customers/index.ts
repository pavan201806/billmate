export { createCustomersRouter, type CustomersRouterDeps } from './customers.routes';
export { createCustomersService, type CustomersService } from './customers.service';
export {
  mongooseCustomersRepository,
  type CreateCustomerRecordInput,
  type CustomerDTO,
  type CustomerRecord,
  type CustomerSummaryCounts,
  type CustomersRepository,
  type PaginatedCustomersResult,
  type UpdateCustomerRecordInput,
} from './customers.repository';
