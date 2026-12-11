export interface ListPageSearchParams {
  filter?: string;
  billType?: string;
  jobNumberApprovalDate?: string;
  tsAuthority?: string;
  tsYear?: string;
  search?: string;
  page?: string;
  limit?: string;
  debugPerf?: string;
  sort?: string;
  order?: string;
  // dashboard metadata filters
  natureOfWork?: string;
  subDivision?: string;
  estimateConsultant?: string;
  approvalYear?: string;
  roadCategory?: string;
  workType?: string;
  schemeName?: string;
  noticeYear?: string;
  noticeNo?: string;
  contractorName?: string;
  trialNo?: string;
  percentage?: string;
  amount?: string;
  amountDirection?: string;
  budgetHead?: string;
  dtpConsultant?: string;
  hasWorks?: string;
  buildingType?: string;
  committeeType?: string;
  hasLoa?: string;
  fromDate?: string;
  toDate?: string;
  loaFromDate?: string;
  loaToDate?: string;
}

export interface EntityFormProps<T = any> {
  initialData?: T;
  isEditing?: boolean;
}

export interface Column<T = any> {
  key: string;
  label: string;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  width?: string;
  minWidth?: string;
  maxWidth?: string;
  cellClassName?: string | ((row: T, index: number) => string);
  headerClassName?: string;
  footerClassName?: string;
  footer?: React.ReactNode | ((data: T[]) => React.ReactNode);
  render?: (row: T, index: number) => React.ReactNode;
}

