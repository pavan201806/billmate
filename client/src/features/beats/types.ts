export type BeatStatus = 'Active' | 'Inactive';
export type BackendBeatStatus = 'ACTIVE' | 'INACTIVE';

export type BeatSortField = 'name' | 'beatCode' | 'createdAt' | 'customerCount';

export interface Beat {
  id: string;
  beatCode: string;
  name: string;
  area?: string;
  description?: string;
  assignedSalespersonId: string | null;
  assignedSalespersonName?: string;
  status: BeatStatus;
  customerCount: number;
  activeCustomerCount: number;
  totalSalesPaise: number;
  totalOutstandingPaise: number;
  createdAt: string;
  updatedAt: string;
}

export interface BeatOption {
  id: string;
  beatCode: string;
  name: string;
  area?: string;
  assignedSalespersonName?: string;
  status: BeatStatus;
}

export interface BeatSalespersonOption {
  id: string;
  fullName: string;
  username: string;
}

export interface BeatCustomerItem {
  id: string;
  customerCode: string;
  name: string;
  phone: string;
  email?: string;
  customerType: 'Wholesale' | 'Retail';
  address?: string;
  status: 'Active' | 'Inactive';
  openingBalancePaise: number;
  outstandingBalancePaise: number;
  totalSalesPaise: number;
}

export interface BeatDetail extends Beat {
  totalCollectedPaise: number;
  customers: BeatCustomerItem[];
}

export interface BeatSummaryCounts {
  total: number;
  active: number;
  inactive: number;
  assignedCustomers: number;
  unassignedCustomers: number;
}

export interface BeatPaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface BeatListQuery {
  page?: number;
  limit?: number;
  search?: string;
  status?: 'ACTIVE' | 'INACTIVE' | 'ALL';
  assignedSalespersonId?: string;
  sortBy?: BeatSortField;
  sortOrder?: 'asc' | 'desc';
}

export interface BeatListResponse {
  items: Beat[];
  pagination: BeatPaginationMeta;
  summary: BeatSummaryCounts;
}

export interface CreateBeatInput {
  beatCode?: string;
  name: string;
  area?: string;
  description?: string;
  assignedSalespersonId?: string | null;
  status?: BeatStatus;
}

export interface UpdateBeatInput {
  beatCode: string;
  name: string;
  area?: string;
  description?: string;
  assignedSalespersonId?: string | null;
}
